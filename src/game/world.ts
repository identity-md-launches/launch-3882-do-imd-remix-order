// The simulation. No DOM, no canvas, no clock of its own: step() moves the world by dt seconds and
// queues events that the renderer, the sound and the interface react to.
import { UNIT_KINDS, floorDepthAt, type Level, type UnitSpec, type UnitType } from "../../tools/level-rules.mjs";
import { COIN_REACH, layCoins, type Coin } from "./coins.ts";

export interface Controls {
  /** Steering, each from -1 to 1. The length of the vector is the throttle. */
  x: number;
  y: number;
  fire: boolean;
  decoy: boolean;
}

export interface UnitStats {
  half: number; // half the length
  draft: number; // ships: depth below the waterline. subs: half the height
  hp: number;
  speed: number;
  points: number;
}

export const STATS: Record<UnitType, UnitStats> = {
  freighter: { half: 62, draft: 17, hp: 1, speed: 46, points: 100 },
  tanker: { half: 92, draft: 21, hp: 3, speed: 36, points: 200 },
  escort: { half: 44, draft: 11, hp: 1, speed: 96, points: 150 },
  destroyer: { half: 78, draft: 15, hp: 3, speed: 74, points: 300 },
  hunter: { half: 40, draft: 13, hp: 1, speed: 84, points: 200 },
  stalker: { half: 56, draft: 17, hp: 2, speed: 68, points: 350 },
};

export const PLAYER = { half: 34, radius: 13, speed: 205, tubes: 4, reload: 1.35, decoyWait: 9 };
const MINE_POINTS = 25;
const BLAST = 80;
const CHAIN_TIME = 6;
const REINFORCE_AFTER = 55;

export interface Unit {
  id: number;
  type: UnitType;
  sub: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: 1 | -1;
  face: number; // eased dir, for drawing the turn
  home: number; // patrol depth of a sub
  hp: number;
  aware: number; // seconds until it loses you
  heard: number; // how long it has been hearing you
  search: number; // seconds left of steaming to a rough position
  kx: number; // where it believes you are
  ky: number;
  cool: number;
  windup: number;
  flash: number;
}

export interface Shot {
  x: number;
  y: number;
  angle: number;
  speed: number;
  life: number;
  mine: boolean; // fired by the player
  from: number;
  turn: number; // homing, radians per second
  age: number;
}

export interface Charge { x: number; y: number; vx: number; fuse: number }
export interface Decoy { x: number; y: number; life: number }
export interface Crate { x: number; y: number; vy: number; life: number }
export interface Wreck { type: UnitType; x: number; y: number; dir: number; tilt: number; vy: number; rest: boolean; age: number }
export interface Mine { x: number; y: number; phase: number }

export type GameEvent =
  | { kind: "wave"; number: number; total: number | null; round: number }
  | { kind: "cleared"; bonus: number }
  | { kind: "reinforced" }
  | { kind: "boom"; x: number; y: number; size: number }
  | { kind: "sunk"; x: number; y: number; type: UnitType; points: number; note: string }
  | { kind: "dent"; x: number; y: number }
  | { kind: "points"; x: number; y: number; points: number }
  | { kind: "fire"; x: number; y: number; angle: number }
  | { kind: "enemyFire"; x: number; y: number; angle: number }
  | { kind: "drop"; x: number }
  | { kind: "dry" }
  | { kind: "loaded" }
  | { kind: "heard"; x: number; y: number }
  | { kind: "decoy"; x: number; y: number }
  | { kind: "crate"; x: number; y: number }
  | { kind: "repair"; x: number; y: number }
  | { kind: "hurt"; x: number; y: number; hull: number }
  | { kind: "splash"; x: number }
  | { kind: "coin"; x: number; y: number }
  | { kind: "task"; x: number; y: number }
  | { kind: "end"; won: boolean };

export interface Result {
  won: boolean;
  score: number;
  sunk: number;
  wave: number;
  time: number;
  hullBonus: number;
  timeBonus: number;
  coins: number;
  tasks: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const toward = (v: number, goal: number, step: number) => (v < goal ? Math.min(goal, v + step) : Math.max(goal, v - step));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  readonly level: Level;
  readonly player: {
    x: number; y: number; vx: number; vy: number; dir: 1 | -1; face: number; pitch: number;
    hull: number; tubes: number; reload: number; wait: number; decoy: number; noise: number; safe: number;
  };
  units: Unit[] = [];
  shots: Shot[] = [];
  charges: Charge[] = [];
  mines: Mine[];
  decoys: Decoy[] = [];
  crates: Crate[] = [];
  floating: Coin[] = [];
  wrecks: Wreck[] = [];
  events: GameEvent[] = [];
  score = 0;
  sunk = 0;
  coins = 0; // picked up in this round
  tasks = 0; // levels finished in this round
  time = 0;
  wave = 0; // 0 before the first wave, then 1, 2, 3 ...
  round = 0; // how many times an endless level has started over
  chain = 0;
  chainLeft = 0;
  result: Result | null = null;
  private pending: { spec: UnitSpec; at: number }[] = [];
  private breather = 2;
  private quiet = 0;
  private stalled = 0;
  private nextId = 1;
  private readonly rand: () => number;
  private readonly coinRand: () => number; // apart from rand, so coins never change what the enemy does

  constructor(level: Level, seed: number) {
    this.level = level;
    this.rand = random(seed);
    this.coinRand = random(seed ^ 0x5f3759df);
    this.mines = level.mines.map((m) => ({ ...m, phase: this.rand() * 6 }));
    this.player = {
      x: level.start.x, y: level.start.y, vx: 0, vy: 0,
      dir: level.start.x > level.width / 2 ? -1 : 1, face: level.start.x > level.width / 2 ? -1 : 1, pitch: 0,
      hull: level.hull, tubes: PLAYER.tubes, reload: 0, wait: 0, decoy: 0, noise: 0, safe: 0,
    };
  }

  floorAt(x: number) {
    return floorDepthAt(this.level.floor, x);
  }

  /** Enemies left in this wave, counting those still on their way. */
  get targets() {
    return this.units.length + this.pending.length;
  }

  /** Later waves, later rounds and a higher challenge all make crews hear, move and shoot better. */
  private get pressure() {
    const { challenge } = this.level;
    const waveInRound = this.wave ? (this.wave - 1) % this.level.waves.length : 0;
    return 0.78 + challenge * 0.12 + waveInRound * 0.03 + Math.min(this.round, 8) * 0.13;
  }

  /** How far away the player can be heard by a crew on the same side of the cold layer. */
  get noiseRadius() {
    return (130 + 470 * this.player.noise) * (0.84 + this.level.challenge * 0.06 + Math.min(this.round, 6) * 0.04);
  }

  /** The cold layer muffles sound that has to cross it. */
  noiseRadiusAt(y: number) {
    const { layer } = this.level;
    return layer !== null && y < layer !== this.player.y < layer ? this.noiseRadius * 0.42 : this.noiseRadius;
  }

  step(dt: number, controls: Controls) {
    this.time += dt;
    if (!this.result) {
      this.steer(dt, controls);
      this.direct(dt);
    }
    for (const unit of this.units) this.command(unit, dt);
    this.moveShots(dt);
    this.moveCharges(dt);
    this.moveRest(dt);
    if (this.units.some((u) => u.hp <= 0)) this.units = this.units.filter((u) => u.hp > 0);
  }

  private steer(dt: number, c: Controls) {
    const p = this.player;
    const throttle = Math.min(1, Math.hypot(c.x, c.y));
    const ease = Math.min(1, dt * 3);
    p.vx += (c.x * PLAYER.speed - p.vx) * ease;
    p.vy += (c.y * PLAYER.speed * 0.86 - p.vy) * ease;
    p.x = clamp(p.x + p.vx * dt, 50, this.level.width - 50);
    p.y += p.vy * dt;
    const bottom = this.floorAt(p.x) - 20;
    if (p.y > bottom) { p.y = bottom; p.vy = Math.min(0, p.vy); }
    if (p.y < 24) { p.y = 24; p.vy = Math.max(0, p.vy); }

    if (throttle > 0.12) {
      if (Math.abs(c.x) > 0.12 * throttle) p.dir = c.x < 0 ? -1 : 1;
      const want = clamp(Math.atan2(c.y, Math.abs(c.x)), -1.45, 1.45);
      p.pitch = toward(p.pitch, want, dt * 6);
    }
    p.face = toward(p.face, p.dir, dt * 9);

    const loud = 0.08 + 0.72 * throttle * throttle;
    p.noise = p.noise > loud ? Math.max(loud, p.noise - dt * 0.55) : Math.min(loud, p.noise + dt * 1.6);
    p.safe = Math.max(0, p.safe - dt);
    p.wait = Math.max(0, p.wait - dt);
    p.decoy = Math.max(0, p.decoy - dt);
    if (p.tubes < PLAYER.tubes) {
      p.reload += dt;
      if (p.reload >= PLAYER.reload) { p.reload = 0; p.tubes++; this.events.push({ kind: "loaded" }); }
    }

    if (c.fire && p.wait <= 0) {
      if (p.tubes > 0) {
        p.tubes--;
        p.wait = 0.3;
        p.noise = Math.min(1, p.noise + 0.3);
        const angle = p.dir > 0 ? p.pitch : Math.PI - p.pitch;
        const x = p.x + Math.cos(angle) * 40, y = p.y + Math.sin(angle) * 40;
        this.shots.push({ x, y, angle, speed: 370, life: 1.3, mine: true, from: 0, turn: 1.9, age: 0 });
        this.events.push({ kind: "fire", x, y, angle });
      } else {
        p.wait = 0.4;
        this.events.push({ kind: "dry" });
      }
    }
    if (c.decoy && p.decoy <= 0) {
      p.decoy = PLAYER.decoyWait;
      this.decoys.push({ x: p.x, y: p.y, life: 4.5 });
      this.events.push({ kind: "decoy", x: p.x, y: p.y });
      // Crews lose your trail and start over on the decoy.
      for (const u of this.units) u.heard = 0;
    }

    for (const mine of this.mines) {
      if (Math.hypot(mine.x - p.x, mine.y - p.y) < 30) { this.burst(mine); break; }
    }
    for (const u of this.units) {
      if (this.touches(u, p.x, p.y, 12) && p.safe <= 0) {
        this.hurt();
        const push = Math.sign(p.y - u.y) || 1;
        p.vy = push * 160;
        this.events.push({ kind: "dent", x: (p.x + u.x) / 2, y: (p.y + u.y) / 2 });
      }
    }
    for (const crate of this.crates) {
      if (Math.hypot(crate.x - p.x, crate.y - p.y) < 40) {
        crate.life = 0;
        p.hull = Math.min(this.level.hull, p.hull + 1);
        this.events.push({ kind: "repair", x: crate.x, y: crate.y });
      }
    }
    if (!this.result) this.floating = this.floating.filter((coin) => {
      if (Math.hypot(coin.x - p.x, coin.y - p.y) >= COIN_REACH) return true;
      this.coins++;
      this.events.push({ kind: "coin", x: coin.x, y: coin.y });
      return false;
    });
  }

  /** Sends in waves and decides when the round is over. */
  private direct(dt: number) {
    if (this.chainLeft > 0 && (this.chainLeft -= dt) <= 0) this.chain = 0;
    if (this.breather > 0) {
      if ((this.breather -= dt) <= 0) this.nextWave();
      return;
    }
    for (const entry of this.pending) entry.at -= dt;
    const due = this.pending.filter((e) => e.at <= 0);
    if (due.length) {
      this.pending = this.pending.filter((e) => e.at > 0);
      for (const { spec } of due) this.spawn(spec);
    }
    if (this.targets === 0) {
      const total = this.level.waves.length;
      const bonus = 100 + 50 * ((this.wave - 1) % total);
      this.score += bonus;
      if (!this.level.endless && this.wave >= total) return this.finish(true);
      // An endless level has no finish, so each time all its waves are cleared counts as one.
      if (this.wave % total === 0) this.completeTask();
      this.events.push({ kind: "cleared", bonus });
      this.breather = 3;
      if (this.player.hull < this.level.hull) {
        const side = this.player.x > this.level.width / 2 ? -1 : 1;
        const crate = { x: this.player.x + side * (120 + this.rand() * 120), y: 0, vy: 58, life: 30 };
        this.crates.push(crate);
        this.events.push({ kind: "crate", x: crate.x, y: 0 });
      }
      return;
    }
    // A wave that drags on calls for help, so waiting it out never works.
    if ((this.stalled += dt) > REINFORCE_AFTER) {
      this.stalled = REINFORCE_AFTER - 25;
      if (this.units.length < 8) {
        const from = this.player.x > this.level.width / 2 ? "left" : "right";
        this.spawn({ type: "escort", from, after: 0 });
        this.events.push({ kind: "reinforced" });
      }
    }
    // Hiding forever is not a plan: after a while crews get a rough idea of where you are.
    this.quiet = this.units.some((u) => u.aware > 0) ? 0 : this.quiet + dt;
    if (this.quiet > 9) {
      this.quiet = 2;
      for (const u of this.units) {
        u.search = 7;
        u.kx = clamp(this.player.x + (this.rand() - 0.5) * 260, 80, this.level.width - 80);
        u.ky = Math.max(90, this.player.y + (this.rand() - 0.5) * 140);
      }
    }
  }

  private nextWave() {
    const { waves, endless } = this.level;
    this.wave++;
    this.round = Math.floor((this.wave - 1) / waves.length);
    this.pending = waves[(this.wave - 1) % waves.length]!.units.map((spec) => ({ spec, at: spec.after }));
    // Every new round of an endless level brings more company.
    for (let i = 0; i < Math.min(this.round, 4); i++) {
      const from = i % 2 ? "left" : "right";
      const deep = this.floorAt(from === "left" ? 0 : this.level.width) - 80;
      this.pending.push({ spec: i % 2 ? { type: "escort", from, after: 0 } : { type: "hunter", from, after: 0, depth: Math.min(deep, 200 + i * 110) }, at: 5 + i * 3 });
    }
    this.floating.push(...layCoins(this.level, this.wave, this.floating, this.mines, this.player, this.coinRand));
    this.quiet = 0;
    this.stalled = 0;
    this.events.push({ kind: "wave", number: this.wave, total: endless ? null : waves.length, round: this.round });
  }

  private spawn(spec: UnitSpec) {
    const stats = STATS[spec.type];
    const left = spec.from === "left";
    const dir = left ? 1 : -1;
    const y = spec.depth ?? 0;
    this.units.push({
      id: this.nextId++, type: spec.type, sub: UNIT_KINDS[spec.type] === "sub",
      x: left ? -stats.half - 10 : this.level.width + stats.half + 10, y,
      vx: dir * stats.speed, vy: 0, dir, face: dir, home: y, hp: stats.hp,
      aware: 0, heard: 0, search: 0, kx: 0, ky: 0, cool: 0.6 + this.rand() * 0.8, windup: 0, flash: 0,
    });
  }

  private command(u: Unit, dt: number) {
    const stats = STATS[u.type];
    const p = this.player;
    const pressure = this.pressure;
    u.flash = Math.max(0, u.flash - dt);
    u.cool -= dt;
    u.search = Math.max(0, u.search - dt);

    // Listening. A decoy in earshot is always louder than you.
    let decoy: Decoy | null = null;
    for (const d of this.decoys) if (Math.hypot(d.x - u.x, d.y - u.y) < 640) decoy = d;
    if (decoy) {
      if (u.aware > 0 || u.sub || u.type === "escort" || u.type === "destroyer") { u.aware = 1.6; u.kx = decoy.x; u.ky = decoy.y; }
    } else if (!this.result) {
      const reach = Math.max(80, this.noiseRadiusAt(u.y));
      if (Math.hypot(p.x - u.x, p.y - u.y) < reach + stats.half * 0.5) {
        u.heard += dt;
        if (u.heard > 0.35) {
          if (u.aware <= 0 && u.type !== "freighter" && u.type !== "tanker") this.events.push({ kind: "heard", x: u.x, y: u.y - (u.sub ? 34 : 60) });
          u.aware = 4.5;
          u.kx = p.x + p.vx * 0.45;
          u.ky = p.y + p.vy * 0.45;
        }
      } else u.heard = Math.max(0, u.heard - dt);
    }
    u.aware = Math.max(0, u.aware - dt);
    if (this.result) u.aware = 0;

    const alert = u.aware > 0;
    const hunting = alert || u.search > 0;
    const speed = stats.speed * (0.8 + pressure * 0.22);
    let goal = u.dir * speed;

    if (u.type === "freighter" || u.type === "tanker") {
      if (alert) goal *= 1.5;
      this.turnBack(u);
    } else if (!u.sub) {
      if (hunting) {
        const dx = u.kx - u.x;
        if (Math.abs(dx) > 60) u.dir = dx > 0 ? 1 : -1;
        goal = u.dir * speed * (alert ? 1.25 : 1);
        if (Math.abs(dx) < (alert ? 110 : 50) && u.cool <= 0) this.dropCharges(u, pressure);
      } else this.turnBack(u);
    } else {
      let depth = u.home;
      if (hunting) {
        const dx = u.kx - u.x;
        u.dir = dx > 0 ? 1 : -1;
        const gap = u.type === "hunter" ? 280 : 360;
        goal = Math.abs(dx) > gap ? u.dir * speed * 1.15 : Math.abs(dx) < gap - 110 ? -u.dir * speed * 0.7 : 0;
        depth = u.ky;
        if (alert) this.aim(u, dt, pressure);
      } else {
        u.windup = 0;
        this.turnBack(u);
        depth += Math.sin(this.time * 0.5 + u.id) * 46;
      }
      const ground = Math.min(this.floorAt(u.x), this.floorAt(u.x + Math.sign(u.vx) * 130)) - 42;
      depth = clamp(depth, 74, ground);
      // A crew that has heard you also hears your torpedo coming, and tries to get out of its way.
      const threat = alert ? this.shots.find((s) => s.mine && Math.hypot(s.x - u.x, s.y - u.y) < 230) : undefined;
      if (threat) depth = clamp(u.y + (u.y >= threat.y ? 140 : -140), 74, ground);
      const top = threat ? 125 : 72;
      const climb = clamp((depth - u.y) * 1.2, -top, top);
      u.vy += (climb - u.vy) * Math.min(1, dt * (threat ? 5 : 2.4));
      u.y = Math.min(u.y + u.vy * dt, this.floorAt(u.x) - 22);
      if (u.type === "hunter" || u.type === "stalker") this.spread(u, dt);
    }
    u.vx += (goal - u.vx) * Math.min(1, dt * 1.7);
    u.x += u.vx * dt;
    u.face = toward(u.face, u.dir, dt * (u.sub ? 5 : 2.4));
    if (u.sub && !this.result) u.x = clamp(u.x, -stats.half - 12, this.level.width + stats.half + 12);
  }

  /** Subs keep clear of each other so two never sit in one spot. */
  private spread(u: Unit, dt: number) {
    for (const o of this.units) {
      if (o === u || !o.sub) continue;
      if (Math.abs(o.x - u.x) < 110 && Math.abs(o.y - u.y) < 56) u.y += (u.y > o.y || (u.y === o.y && u.id > o.id) ? 40 : -40) * dt;
    }
  }

  private turnBack(u: Unit) {
    const edge = STATS[u.type].half + 30;
    if (u.x < edge) u.dir = 1;
    else if (u.x > this.level.width - edge) u.dir = -1;
  }

  private dropCharges(u: Unit, pressure: number) {
    const big = u.type === "destroyer";
    u.cool = (big ? 3 : 2.3) / pressure;
    const spots = big ? [-1, 0, 1] : [0];
    for (const spot of spots) {
      const fuse = clamp(u.ky + (this.rand() - 0.5) * 50, 70, this.floorAt(clamp(u.x, 0, this.level.width)) - 8);
      this.charges.push({ x: u.x - u.dir * 20 + spot * 14, y: 8, vx: spot * 38 + u.vx * 0.15, fuse });
    }
    this.events.push({ kind: "drop", x: u.x });
  }

  private aim(u: Unit, dt: number, pressure: number) {
    const dx = u.kx - u.x, dy = u.ky - u.y;
    if (u.windup > 0) {
      u.windup -= dt;
      if (u.windup > 0) return;
      const homing = u.type === "stalker";
      const angle = Math.atan2(clamp(dy, -Math.abs(dx) * 0.5, Math.abs(dx) * 0.5), dx);
      const reach = STATS[u.type].half + 12;
      const x = u.x + Math.cos(angle) * reach, y = u.y + Math.sin(angle) * reach;
      this.shots.push({
        x, y, angle, speed: (homing ? 185 : 255) * (0.86 + pressure * 0.14), life: homing ? 5.5 : 4,
        mine: false, from: u.id, turn: homing ? 1.15 : 0, age: 0,
      });
      this.events.push({ kind: "enemyFire", x, y, angle });
      u.cool = (homing ? 4.4 : 2.7) / pressure;
    } else if (u.cool <= 0 && Math.abs(dx) < 640 && Math.abs(dx) > 70 && Math.abs(dy) < (u.type === "stalker" ? 260 : 130)) {
      u.windup = 0.6;
    }
  }

  private moveShots(dt: number) {
    for (const s of this.shots) {
      s.age += dt;
      s.life -= dt;
      if (s.turn > 0) {
        const goal = s.mine ? this.lockOn(s) : this.chase(s);
        if (goal) {
          const off = wrap(Math.atan2(goal.y - s.y, goal.x - s.x) - s.angle);
          s.angle += clamp(off, -s.turn * dt, s.turn * dt);
        }
      }
      s.x += Math.cos(s.angle) * s.speed * dt;
      s.y += Math.sin(s.angle) * s.speed * dt;
      if (this.strike(s)) s.life = -1;
      else if (s.life <= 0) this.events.push({ kind: "boom", x: s.x, y: s.y, size: 0.35 });
      else if (s.y < 2) { s.life = -1; this.events.push({ kind: "splash", x: s.x }); }
      else if (s.x < -60 || s.x > this.level.width + 60) s.life = -1;
      else if (s.y > this.floorAt(s.x)) { s.life = -1; this.events.push({ kind: "boom", x: s.x, y: s.y, size: 0.5 }); }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  /** The nearest target roughly ahead of one of the player's torpedoes. */
  private lockOn(s: Shot) {
    let best: { x: number; y: number; unit: Unit } | null = null, near = 300;
    for (const u of this.units) {
      const y = u.sub ? u.y : 7;
      const d = Math.hypot(u.x - s.x, y - s.y);
      if (d < near && Math.abs(wrap(Math.atan2(y - s.y, u.x - s.x) - s.angle)) < 0.75) { near = d; best = { x: u.x, y, unit: u }; }
    }
    return best;
  }

  /** What a torpedo fired right now would home in on. The renderer marks it. */
  aimedAt() {
    const p = this.player;
    const angle = p.dir > 0 ? p.pitch : Math.PI - p.pitch;
    const shot = { x: p.x + Math.cos(angle) * 40, y: p.y + Math.sin(angle) * 40, angle } as Shot;
    return this.lockOn(shot);
  }

  private chase(s: Shot) {
    for (const d of this.decoys) if (Math.hypot(d.x - s.x, d.y - s.y) < 560) return d;
    return !this.result && Math.hypot(this.player.x - s.x, this.player.y - s.y) < 520 ? this.player : null;
  }

  private touches(u: Unit, x: number, y: number, pad: number) {
    const { half, draft } = STATS[u.type];
    if (Math.abs(x - u.x) > half + pad) return false;
    return u.sub ? Math.abs(y - u.y) < draft + pad : y < draft + pad;
  }

  /** Torpedoes hit whatever is in their way, so enemy crews can sink each other. */
  private strike(s: Shot) {
    for (const u of this.units) {
      if (u.hp <= 0 || (u.id === s.from && s.age < 1) || !this.touches(u, s.x, s.y, 5)) continue;
      this.damage(u, s.x, s.y, s.mine ? "torpedo" : "crossfire");
      return true;
    }
    if (!s.mine && !this.result && Math.hypot((this.player.x - s.x) / 1.7, this.player.y - s.y) < 18) {
      this.events.push({ kind: "boom", x: s.x, y: s.y, size: 0.7 });
      this.hurt();
      return true;
    }
    for (const d of this.decoys) {
      if (!s.mine && Math.hypot(d.x - s.x, d.y - s.y) < 16) {
        d.life = 0;
        this.events.push({ kind: "boom", x: s.x, y: s.y, size: 0.6 });
        return true;
      }
    }
    for (const mine of this.mines) {
      if (Math.hypot(mine.x - s.x, mine.y - s.y) < 20) {
        if (s.mine) { this.score += MINE_POINTS; this.events.push({ kind: "points", x: mine.x, y: mine.y, points: MINE_POINTS }); }
        this.burst(mine);
        return true;
      }
    }
    return false;
  }

  private damage(u: Unit, x: number, y: number, cause: "torpedo" | "crossfire") {
    const unheard = cause === "torpedo" && u.aware <= 0;
    u.hp--;
    u.flash = 0.25;
    if (u.hp > 0) {
      u.aware = 4.5;
      u.kx = this.player.x;
      u.ky = this.player.y;
      this.events.push({ kind: "boom", x, y, size: 0.7 });
      return;
    }
    this.chain = Math.min(5, this.chain + 1);
    this.chainLeft = CHAIN_TIME;
    const points = Math.round(STATS[u.type].points * (unheard ? 2 : 1) * (1 + (this.chain - 1) * 0.5));
    if (!this.result) { this.score += points; this.sunk++; }
    const notes = [];
    if (cause === "crossfire") notes.push("Crossfire");
    if (unheard) notes.push("Unheard ×2");
    if (this.chain > 1) notes.push(`Chain ${this.chain}`);
    this.events.push({ kind: "boom", x, y, size: 1.25 });
    this.events.push({ kind: "sunk", x: u.x, y: u.y, type: u.type, points, note: notes.join(", ") });
    this.wrecks.push({ type: u.type, x: u.x, y: u.y, dir: u.dir, tilt: 0, vy: 6, rest: false, age: 0 });
    if (this.wrecks.length > 14) this.wrecks.shift();
  }

  /** A mine or a depth charge goes off and hurts everything under water nearby. */
  private explode(x: number, y: number) {
    this.events.push({ kind: "boom", x, y, size: 1 });
    const p = this.player;
    if (!this.result && Math.hypot(p.x - x, p.y - y) < BLAST) this.hurt();
    for (const u of this.units) if (u.sub && u.hp > 0 && Math.hypot(u.x - x, u.y - y) < BLAST + 14) this.damage(u, u.x, u.y, "crossfire");
    for (const mine of this.mines) if (Math.hypot(mine.x - x, mine.y - y) < BLAST) { this.burst(mine); break; }
  }

  private burst(mine: Mine) {
    if (!this.mines.includes(mine)) return;
    this.mines = this.mines.filter((m) => m !== mine);
    this.explode(mine.x, mine.y);
  }

  private moveCharges(dt: number) {
    const live: Charge[] = [];
    for (const c of this.charges) {
      c.vx *= 1 - dt * 0.9;
      c.x += c.vx * dt;
      c.y += 145 * dt;
      const close = !this.result && Math.hypot(this.player.x - c.x, this.player.y - c.y) < 26;
      if (c.y >= c.fuse || c.y >= this.floorAt(c.x) || close) this.explode(c.x, c.y);
      else live.push(c);
    }
    this.charges = live;
  }

  private moveRest(dt: number) {
    for (const coin of this.floating) coin.age += dt;
    for (const d of this.decoys) { d.life -= dt; d.y += Math.sin(this.time * 3) * 8 * dt; }
    this.decoys = this.decoys.filter((d) => d.life > 0);
    for (const c of this.crates) {
      c.life -= dt;
      c.y = Math.min(c.y + c.vy * dt, this.floorAt(c.x) - 14);
    }
    this.crates = this.crates.filter((c) => c.life > 0);
    for (const w of this.wrecks) {
      w.age += dt;
      if (w.rest) continue;
      w.vy = Math.min(70, w.vy + 26 * dt);
      w.y += w.vy * dt;
      w.tilt = Math.min(0.5, w.tilt + dt * 0.16);
      const ground = this.floorAt(clamp(w.x, 0, this.level.width)) - 4;
      if (w.y >= ground) { w.y = ground; w.rest = true; }
    }
  }

  private hurt() {
    const p = this.player;
    if (p.safe > 0 || this.result) return;
    p.hull--;
    p.safe = 1.7;
    this.chain = 0;
    this.chainLeft = 0;
    this.events.push({ kind: "hurt", x: p.x, y: p.y, hull: p.hull });
    if (p.hull <= 0) this.finish(false);
  }

  private completeTask() {
    if (this.result) return;
    this.tasks++;
    this.events.push({ kind: "task", x: this.player.x, y: this.player.y });
  }

  private finish(won: boolean) {
    if (this.result) return;
    if (won) this.completeTask();
    const hullBonus = won ? this.player.hull * 200 : 0;
    const timeBonus = won ? Math.max(0, Math.round(this.level.par - this.time)) * 5 : 0;
    this.score += hullBonus + timeBonus;
    this.result = { won, score: this.score, sunk: this.sunk, wave: this.wave, time: this.time, hullBonus, timeBonus, coins: this.coins, tasks: this.tasks };
    this.events.push({ kind: "end", won });
  }
}
