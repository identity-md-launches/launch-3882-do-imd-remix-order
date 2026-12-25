import { floorDepthAt, UNIT_KINDS, type Level, type Look } from "../../tools/level-rules.mjs";
import { drawPlayer, drawShip, drawSub } from "./craft.ts";
import { INK, PALETTES, type Palette } from "./looks.ts";
import { STATS, type GameEvent, type World } from "./world.ts";

interface Particle { x: number; y: number; vx: number; vy: number; r: number; life: number; full: number; kind: 0 | 1 | 2 }
interface Popup { x: number; y: number; text: string; note: string; age: number }
interface Ring { x: number; y: number; age: number; size: number }
interface Spark { x: number; y: number; age: number }
interface Plant { x: number; h: number; lean: number; rock: boolean }
type Scenery = Pick<Level, "width" | "depth" | "floor" | "layer">;

const MAX_PARTICLES = 260;
const SKY = 170;
const HOLD = 104;
const FONT = '"Barlow", system-ui, sans-serif';

export interface Stick { x: number; y: number; dx: number; dy: number }

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private maxDpr = 2;
  private width = 1; // CSS pixels
  private height = 1;
  private scale = 1;
  private camX = 0;
  private camY = 0;
  private viewW = 1;
  private viewH = 1;
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private rings: Ring[] = [];
  private sparks: Spark[] = [];
  private plants: Plant[] = [];
  private scenery: Scenery | null = null;
  private shake = 0;
  private hurtFlash = 0;
  private clock = 0;
  private slow = 0;
  private lastX = 0;
  private lastY = 0;
  calm = false; // the player asked for reduced motion

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.resize();
  }

  resize() {
    const box = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, box.width);
    this.height = Math.max(1, box.height);
    this.dpr = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.scale = Math.min(2.2, Math.max(0.72, Math.sqrt((this.width * this.height) / 620000)));
    this.viewW = this.width / this.scale;
    this.viewH = this.height / this.scale;
  }

  /** Room for the status panel at the top, which has a third row on very narrow screens. */
  private get head() {
    return this.width < 360 ? 164 : 122;
  }

  /** Lowers the resolution when frames keep arriving late, so weak devices stay smooth. */
  watchSpeed(dt: number) {
    this.slow = dt > 0.024 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 45 && this.dpr > 1) {
      this.maxDpr = Math.max(1, this.dpr - 0.5);
      this.slow = 0;
      this.resize();
    }
  }

  toWorld(px: number, py: number) {
    return { x: this.camX + px / this.scale, y: this.camY + py / this.scale };
  }

  reset(world: World) {
    this.particles = [];
    this.popups = [];
    this.rings = [];
    this.sparks = [];
    this.shake = this.hurtFlash = 0;
    this.lastX = world.player.x;
    this.lastY = world.player.y;
    this.follow(world, 1);
  }

  private grow(scenery: Scenery) {
    if (this.scenery === scenery) return;
    this.scenery = scenery;
    this.plants = [];
    let s = scenery.width;
    const next = () => (s = (s * 16807 + 11) % 2147483647) / 2147483647;
    for (let x = 20; x < scenery.width; x += 26 + next() * 90) {
      this.plants.push({ x, h: 22 + next() * 58, lean: next() * 6, rock: next() < 0.3 });
    }
  }

  react(events: GameEvent[]) {
    for (const e of events) {
      if (e.kind === "boom") {
        this.rings.push({ x: e.x, y: e.y, age: 0, size: e.size });
        const n = Math.round(16 * e.size);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, v = (40 + Math.random() * 150) * e.size;
          this.spray(e.x, e.y, Math.cos(a) * v, Math.sin(a) * v, 2 + Math.random() * 5 * e.size, 0.5 + Math.random() * 0.7, i % 3 === 0 ? 1 : 0);
        }
        if (e.size >= 1) this.shake = Math.min(9, this.shake + 4 * e.size);
      } else if (e.kind === "sunk") {
        this.popups.push({ x: e.x, y: Math.max(-40, e.y - 40), text: `+${e.points}`, note: e.note, age: 0 });
      } else if (e.kind === "points") {
        this.popups.push({ x: e.x, y: e.y - 16, text: `+${e.points}`, note: "", age: 0 });
      } else if (e.kind === "repair") {
        this.popups.push({ x: e.x, y: e.y - 26, text: "Hull +1", note: "", age: 0 });
      } else if (e.kind === "coin") {
        this.sparks.push({ x: e.x, y: e.y, age: 0 });
      } else if (e.kind === "task") {
        this.popups.push({ x: e.x, y: e.y - 44, text: "Task done", note: "", age: 0 });
        for (let i = 0; i < 12; i++) this.sparks.push({ x: e.x + Math.cos(i * 0.524) * 78, y: e.y + Math.sin(i * 0.524) * 56, age: -i * 0.03 });
      } else if (e.kind === "hurt") {
        this.hurtFlash = 1;
        this.shake = 10;
      } else if (e.kind === "splash" || e.kind === "crate" || e.kind === "drop") {
        for (let i = 0; i < 9; i++) this.spray(e.x, 0, (Math.random() - 0.5) * 90, -50 - Math.random() * 90, 1.5 + Math.random() * 2, 0.6, 2);
      } else if (e.kind === "fire" || e.kind === "enemyFire" || e.kind === "decoy") {
        for (let i = 0; i < 7; i++) this.spray(e.x, e.y, (Math.random() - 0.5) * 70, (Math.random() - 0.5) * 70, 1.5 + Math.random() * 3, 0.7, 0);
      }
    }
  }

  private spray(x: number, y: number, vx: number, vy: number, r: number, life: number, kind: 0 | 1 | 2) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({ x, y, vx, vy, r, life, full: life, kind });
  }

  private follow(world: World, ease: number) {
    const p = world.player, { width, depth } = world.level;
    const goalX = p.x + p.dir * Math.min(120, this.viewW * 0.14) + p.vx * 0.25;
    const x = this.viewW >= width ? (width - this.viewW) / 2 : Math.max(0, Math.min(width - this.viewW, goalX - this.viewW / 2));
    const range = depth + 60 + SKY;
    // Ships are the targets, so the view holds on to the surface with room for a whole ship above it.
    // Only a deeper dive lets go, and then the view catches up with the submarine.
    const raw = p.y - this.viewH * (this.height < 480 ? 0.68 : 0.56);
    const held = raw <= -HOLD ? raw : raw < 60 ? -HOLD : Math.min(raw, -HOLD + (raw - 60) * 2.2);
    const y = this.viewH >= range ? -SKY : Math.max(-SKY, Math.min(depth + 60 - this.viewH, held));
    this.camX += (x - this.camX) * ease;
    this.camY += (y - this.camY) * ease;
  }

  drawWorld(world: World, dt: number, stick: Stick | null) {
    const { ctx } = this;
    this.clock += dt;
    const t = this.clock;
    const { level } = world;
    this.grow(level);
    if (dt > 0) this.follow(world, Math.min(1, dt * 4));
    this.emit(world, dt);

    this.shake = Math.max(0, this.shake - dt * 26);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.4);
    const jolt = this.calm ? 0 : this.shake;
    const k = this.scale * this.dpr;
    const cx = this.camX + Math.sin(t * 71) * jolt * 0.5, cy = this.camY + Math.cos(t * 83) * jolt * 0.5;
    ctx.setTransform(k, 0, 0, k, -cx * k, -cy * k);
    const look = PALETTES[level.look];
    this.backdrop(look, level, cx, cy, t, cx + this.viewW * 0.7 - (cx - level.width / 2) * 0.05);

    for (const w of world.wrecks) {
      ctx.save();
      ctx.translate(w.x, w.y);
      ctx.rotate(w.tilt * w.dir);
      ctx.scale(w.dir, 1);
      ctx.globalAlpha = Math.max(0.3, 1 - w.age * 0.16);
      if (UNIT_KINDS[w.type] === "sub") drawSub(ctx, w.type, 0, 0);
      else drawShip(ctx, w.type);
      ctx.restore();
    }

    for (const c of world.floating) {
      if (c.x < cx - 30 || c.x > cx + this.viewW + 30 || c.y < cy - 30 || c.y > cy + this.viewH + 30) continue;
      const pop = this.calm ? 1 : Math.min(1, c.age * 3);
      const y = c.y + (this.calm ? 0 : Math.sin(t * 1.6 + c.phase) * 4);
      this.coin(c.x, y, 13 * pop, this.calm ? 1 : Math.cos(t * 1.8 + c.x * 0.012));
    }
    if (!world.result) this.noise(world, t);
    const aim = world.result ? null : world.aimedAt();
    for (const u of world.units) {
      const { half } = STATS[u.type];
      if (u.x < cx - half - 60 || u.x > cx + this.viewW + half + 60) continue;
      ctx.save();
      const lift = u.sub ? 0 : this.swell(u.x, t, look);
      ctx.translate(u.x, u.y + lift);
      if (u.sub) ctx.rotate(Math.max(-0.3, Math.min(0.3, u.vy / 200)) * (u.face >= 0 ? 1 : -1));
      else ctx.rotate(Math.sin(t * 1.3 + u.id) * 0.018 * look.sea);
      const face = Math.abs(u.face) < 0.12 ? 0.12 * u.dir : u.face;
      ctx.scale(face, 1);
      if (u.sub) drawSub(ctx, u.type, t * 14 + u.id, u.windup > 0 ? 1 - u.windup / 0.6 : 0);
      else drawShip(ctx, u.type);
      ctx.restore();
      if (u.flash > 0) { ctx.globalAlpha = u.flash * 3; this.circle(u.x, u.y, half * 0.7, INK.light); ctx.globalAlpha = 1; }
      const top = u.sub ? u.y - (u.type === "stalker" ? 50 : 42) : -74;
      if (STATS[u.type].hp > 1) {
        for (let i = 0; i < STATS[u.type].hp; i++) this.circle(u.x + (i - (STATS[u.type].hp - 1) / 2) * 11, u.y + (u.sub ? 34 : 32), 3.6, i < u.hp ? INK.light : INK.steelDeep);
      }
      if (u.aware > 0 && u.type !== "freighter" && u.type !== "tanker") {
        this.circle(u.x, top, 10, INK.danger);
        ctx.fillStyle = INK.dark;
        ctx.fillRect(u.x - 1.6, top - 6, 3.2, 7);
        ctx.fillRect(u.x - 1.6, top + 3, 3.2, 3.2);
      }
      if (aim?.unit === u) this.bracket(u.x, u.sub ? u.y : -8, half + 12, u.sub ? 28 : 36);
    }

    for (const m of world.mines) this.mine(m.x, m.y + Math.sin(t + m.phase) * 4, t + m.phase, level);
    for (const c of world.charges) this.charge(c.x, c.y, c.fuse, t);
    for (const c of world.crates) this.crate(c.x, c.y, t, c.life);
    for (const d of world.decoys) {
      ctx.strokeStyle = INK.light;
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const f = (t * 0.9 + i / 3) % 1;
        ctx.globalAlpha = (1 - f) * 0.7;
        ctx.beginPath(); ctx.arc(d.x, d.y, 8 + f * 52, 0, 7); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      this.circle(d.x, d.y, 7, INK.you);
      this.circle(d.x, d.y, 3, INK.light);
    }
    for (const s of world.shots) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = s.mine ? INK.light : INK.danger;
      ctx.beginPath(); ctx.roundRect(-13, -3.4, 25, 6.8, 3.4); ctx.fill();
      ctx.fillStyle = s.mine ? INK.you : INK.dark;
      ctx.fillRect(-15, -5, 5, 10);
      if (!s.mine && s.turn > 0) { ctx.strokeStyle = INK.danger; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 15 + Math.sin(t * 16) * 2, 0, 7); ctx.stroke(); }
      ctx.restore();
    }

    if (!world.result || world.result.won) this.player(world, t);
    this.effects(dt);
    this.surfaceFront(look, cx, t);
    this.popupText(dt);
    this.overlay(world, stick, cx, cy);
  }

  /** The scene behind the first screen. The waterline sits at a given screen height. */
  drawMenu(look: Look, dt: number, waterline: number, word: { right: number; height: number }) {
    const { ctx } = this;
    this.clock += dt;
    const t = this.clock;
    const width = 6000, depth = 1000;
    if (this.menuScene.floor.length === 0) {
      for (let x = 0; x <= width; x += 200) this.menuScene.floor.push([x, 640 + Math.sin(x * 0.011) * 60 + Math.sin(x * 0.0043) * 80]);
      this.menuScene.width = width;
      this.menuScene.depth = depth;
    }
    this.grow(this.menuScene);
    this.camX = 1400 + t * 6;
    if (this.camX > 4200) this.clock = 0;
    this.camY = -waterline / this.scale;
    const k = this.scale * this.dpr;
    ctx.setTransform(k, 0, 0, k, -this.camX * k, -this.camY * k);
    const p = PALETTES[look];
    // Beside the title where the levels sit in their own column, otherwise under its last letters.
    const flat = this.height < 480;
    const wide = this.width >= 864 || (this.width >= 608 && flat);
    const sx = this.camX + (wide ? (word.right + 12) / this.scale + 48 : this.viewW * 0.8);
    const shipX = sx + (wide ? 8 : 0);
    this.backdrop(p, this.menuScene, this.camX, this.camY, t, shipX);
    ctx.save();
    ctx.translate(shipX, this.swell(shipX, t, p));
    ctx.scale(-1, 1);
    drawShip(ctx, "freighter");
    ctx.restore();
    const sy = (wide ? word.height * 0.52 : word.height * 1.08) / this.scale + Math.sin(t * 0.6) * 5;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.12 + Math.sin(t * 0.6) * 0.03);
    if (!wide || flat) ctx.scale(0.85, 0.85);
    this.beam();
    drawPlayer(ctx, t * 10);
    ctx.restore();
    if (dt > 0 && Math.random() < dt * 9) this.spray(sx - 40, sy + 4, -20, -12, 1.5 + Math.random() * 2.5, 1.6, 0);
    this.effects(dt);
    this.surfaceFront(p, this.camX, t);
  }
  private readonly menuScene: Scenery = { width: 0, depth: 0, floor: [], layer: null };

  private swell(x: number, t: number, look: Palette) {
    return (Math.sin(x * 0.021 + t * 1.2) * 2.3 + Math.sin(x * 0.047 - t * 0.9) * 1.4) * look.sea;
  }

  private circle(x: number, y: number, r: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, 7);
    this.ctx.fill();
  }

  private backdrop(look: Palette, scene: Scenery, cx: number, cy: number, t: number, sun: number) {
    const { ctx, viewW: vw, viewH: vh } = this;
    const left = cx - 14, w = vw + 28;
    if (cy < 6) {
      const top = Math.min(cy - 14, -SKY);
      const sky = ctx.createLinearGradient(0, -360, 0, 0);
      sky.addColorStop(0, look.sky[0]);
      sky.addColorStop(0.55, look.sky[1]);
      sky.addColorStop(1, look.sky[2]);
      ctx.fillStyle = sky;
      ctx.fillRect(left, top, w, 8 - top);
      if (look.stars) {
        ctx.fillStyle = INK.light;
        for (let i = 0; i < 60; i++) {
          const x = left + ((i * 197.3 - cx * 0.04) % w + w) % w;
          ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(i * 7.1));
          ctx.fillRect(x, -24 - ((i * 61.7) % 420), 1.8, 1.8);
        }
        ctx.globalAlpha = 1;
      }
      const height = look.stars ? -108 : -14;
      ctx.globalAlpha = 0.16;
      this.circle(sun, height, 62, look.disc);
      ctx.globalAlpha = 1;
      this.circle(sun, height, 38, look.disc);
      ctx.fillStyle = look.far;
      ctx.beginPath();
      ctx.moveTo(left, 6);
      for (let x = 0; x <= w + 24; x += 24) {
        const wx = left + x + cx * -0.85;
        ctx.lineTo(left + x, -10 - Math.max(0, Math.sin(wx * 0.006) * 26 + Math.sin(wx * 0.019) * 9));
      }
      ctx.lineTo(left + w, 6);
      ctx.fill();
    }

    const water = ctx.createLinearGradient(0, 0, 0, scene.depth);
    water.addColorStop(0, look.water[0]);
    water.addColorStop(0.42, look.water[1]);
    water.addColorStop(1, look.water[2]);
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.moveTo(left, cy + vh + 14);
    if (cy < 12) for (let x = 0; x <= w + 16; x += 16) ctx.lineTo(left + x, this.swell(left + x, t, look));
    else { ctx.lineTo(left, cy - 14); ctx.lineTo(left + w, cy - 14); }
    ctx.lineTo(left + w, cy + vh + 14);
    ctx.fill();

    if (cy < 330) {
      const glow = ctx.createLinearGradient(0, 0, 0, 340);
      glow.addColorStop(0, `rgba(${look.shaft},0.17)`);
      glow.addColorStop(1, `rgba(${look.shaft},0)`);
      ctx.fillStyle = glow;
      const first = Math.floor((cx - 260) / 230);
      for (let i = first; i * 230 < cx + vw + 60; i++) {
        const x = i * 230 + Math.sin(t * 0.25 + i * 1.7) * 26;
        const wide = 34 + 26 * Math.abs(Math.sin(i * 2.3));
        ctx.beginPath();
        ctx.moveTo(x, 1); ctx.lineTo(x + wide, 1); ctx.lineTo(x + wide * 1.9 + 118, 340); ctx.lineTo(x + 96, 340);
        ctx.fill();
      }
    }

    ctx.fillStyle = look.ridge;
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(left, cy + vh + 14);
    for (let x = 0; x <= w + 30; x += 30) {
      const wx = left + x - cx * 0.45;
      ctx.lineTo(left + x, scene.depth * 0.72 - Math.sin(wx * 0.0052) * 58 - Math.sin(wx * 0.0131 + 2) * 26);
    }
    ctx.lineTo(left + w, cy + vh + 14);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (scene.layer !== null) this.layer(scene.layer, left, w, cy + vh, look, t);

    // Seabed, with plants and rocks only where they can be seen.
    ctx.lineCap = "round";
    for (const plant of this.plants) {
      if (plant.x < left - 60 || plant.x > left + w + 60) continue;
      const y = floorDepthAt(scene.floor, plant.x);
      if (plant.rock) { this.circle(plant.x, y + 6, plant.h * 0.3, look.floorEdge); continue; }
      ctx.strokeStyle = look.floorEdge;
      ctx.lineWidth = 3.4;
      const sway = Math.sin(t * 0.9 + plant.lean) * 9;
      ctx.beginPath();
      for (const side of [-5, 0, 6]) {
        ctx.moveTo(plant.x + side, y + 4);
        ctx.quadraticCurveTo(plant.x + side * 1.6, y - plant.h * 0.5, plant.x + side * 2 + sway, y - plant.h * (side === 0 ? 1 : 0.68));
      }
      ctx.stroke();
    }
    ctx.fillStyle = look.floor;
    ctx.strokeStyle = look.floorEdge;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(left - 20, scene.floor[0]![1]);
    for (const [x, y] of scene.floor) ctx.lineTo(x, y);
    ctx.lineTo(Math.max(left + w + 20, scene.width + 20), scene.floor.at(-1)![1]);
    ctx.stroke();
    ctx.lineTo(Math.max(left + w + 20, scene.width + 20), scene.depth + 2000);
    ctx.lineTo(left - 20, scene.depth + 2000);
    ctx.fill();

    if (look.rain && cy < 0) {
      ctx.strokeStyle = "rgba(214,230,232,0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        const x = left + ((i * 83.7 + t * -90) % w + w) % w, y = cy + ((i * 57.1 + t * 520) % (-cy + 10));
        ctx.moveTo(x, y); ctx.lineTo(x - 4, Math.min(0, y + 16));
      }
      ctx.stroke();
    }
  }

  private layer(depth: number, left: number, w: number, bottom: number, look: Palette, t: number) {
    const { ctx } = this;
    const edge = (x: number) => depth + Math.sin(x * 0.013 + t * 0.4) * 6 + Math.sin(x * 0.031 - t * 0.3) * 3;
    ctx.fillStyle = look.water[2];
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    ctx.moveTo(left, bottom + 14);
    for (let x = 0; x <= w + 20; x += 20) ctx.lineTo(left + x, edge(left + x));
    ctx.lineTo(left + w, bottom + 14);
    ctx.fill();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = INK.light;
    ctx.lineWidth = 2;
    for (const gap of [0, 9]) {
      ctx.beginPath();
      for (let x = 0; x <= w + 20; x += 20) ctx.lineTo(left + x, edge(left + x) + gap);
      ctx.stroke();
      ctx.globalAlpha = 0.2;
    }
    ctx.globalAlpha = 1;
  }

  private surfaceFront(look: Palette, cx: number, t: number) {
    if (this.camY > 14) return;
    const { ctx } = this;
    ctx.strokeStyle = INK.light;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = -14; x <= this.viewW + 30; x += 16) ctx.lineTo(cx + x, this.swell(cx + x, t, look));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** The dashed circle shows how far away you can be heard. It is smaller across the cold layer. */
  private noise(world: World, t: number) {
    const { ctx } = this;
    const p = world.player;
    const heard = world.units.some((u) => u.aware > 0);
    const near = world.noiseRadius;
    ctx.strokeStyle = heard ? INK.danger : INK.light;
    ctx.lineWidth = heard ? 2.4 : 1.8;
    ctx.globalAlpha = heard ? 0.75 : 0.45;
    ctx.setLineDash([9, 9]);
    ctx.lineDashOffset = -t * 14;
    const part = (top: number, bottom: number, r: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.camX - 20, top, this.viewW + 40, bottom - top);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 7);
      ctx.stroke();
      ctx.restore();
    };
    const { layer } = world.level;
    if (layer === null) part(0, 3000, near);
    else {
      part(0, layer, world.noiseRadiusAt(layer - 1));
      part(layer, 3000, world.noiseRadiusAt(layer + 1));
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  private beam() {
    const { ctx } = this;
    const light = ctx.createLinearGradient(30, 0, 230, 0);
    light.addColorStop(0, "rgba(255,243,223,0.3)");
    light.addColorStop(1, "rgba(255,243,223,0)");
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.moveTo(30, -5); ctx.lineTo(230, -46); ctx.lineTo(230, 46); ctx.lineTo(30, 5);
    ctx.fill();
  }

  private player(world: World, t: number) {
    const { ctx } = this;
    const p = world.player;
    if (!world.result) {
      const a = p.dir > 0 ? p.pitch : Math.PI - p.pitch;
      ctx.fillStyle = INK.light;
      for (let d = 70; d < 480; d += 34) {
        ctx.globalAlpha = 0.6 * (1 - d / 520);
        ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 2.2, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(Math.abs(p.face) < 0.15 ? 0.15 * p.dir : p.face, 1);
    ctx.rotate(p.pitch);
    this.beam();
    if (p.safe > 0 && !this.calm && Math.sin(t * 30) > 0.2) ctx.globalAlpha = 0.45;
    drawPlayer(ctx, t * (4 + p.noise * 26));
    ctx.restore();
    if (p.safe > 0) {
      ctx.strokeStyle = INK.light;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 50, 34, 0, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private bracket(x: number, y: number, w: number, h: number) {
    const { ctx } = this;
    ctx.strokeStyle = INK.light;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      ctx.moveTo(x + sx * w, y + sy * (h - 12));
      ctx.lineTo(x + sx * w, y + sy * h);
      ctx.lineTo(x + sx * (w - 12), y + sy * h);
    }
    ctx.stroke();
  }

  private mine(x: number, y: number, t: number, level: Level) {
    if (x < this.camX - 40 || x > this.camX + this.viewW + 40) return;
    const { ctx } = this;
    ctx.strokeStyle = "rgba(205,214,238,0.35)";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, floorDepthAt(level.floor, x)); ctx.stroke();
    ctx.strokeStyle = INK.steelLight;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); }
    ctx.stroke();
    this.circle(x, y, 13, INK.steelDeep);
    this.circle(x, y, 4.5, Math.sin(t * 3) > 0 ? INK.danger : INK.steelLight);
  }

  private charge(x: number, y: number, fuse: number, t: number) {
    const { ctx } = this;
    if (fuse - y < 130) {
      ctx.strokeStyle = INK.danger;
      ctx.globalAlpha = 0.25 + 0.45 * (1 - Math.max(0, fuse - y) / 130);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, fuse, 80, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 3 + x) * 0.4);
    ctx.fillStyle = INK.steelLight;
    ctx.beginPath(); ctx.roundRect(-7, -10, 14, 20, 4); ctx.fill();
    ctx.fillStyle = INK.danger;
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  }

  private crate(x: number, y: number, t: number, life: number) {
    const { ctx } = this;
    if (life < 5 && Math.sin(t * 12) > 0.4) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 1.4) * 0.14);
    ctx.globalAlpha = 0.25;
    this.circle(0, 0, 32, INK.light);
    ctx.globalAlpha = 1;
    ctx.fillStyle = INK.light;
    ctx.beginPath(); ctx.roundRect(-15, -15, 30, 30, 6); ctx.fill();
    ctx.fillStyle = INK.you;
    ctx.fillRect(-9, -3, 18, 6);
    ctx.fillRect(-3, -9, 6, 18);
    ctx.restore();
  }

  /** A gold coin with a wave stamped on it. turn runs from -1 to 1 while it spins. */
  private coin(x: number, y: number, r: number, turn: number) {
    if (r < 0.5) return;
    const { ctx } = this;
    ctx.globalAlpha = 0.2;
    this.circle(x, y, r * 1.6, INK.coin);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale((r / 13) * Math.max(0.28, Math.abs(turn)), r / 13);
    this.circle(0, 0, 13, INK.coinDark);
    this.circle(0, 0, 10.6, INK.coin);
    ctx.strokeStyle = INK.coinDark;
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const wy of [-2.6, 3]) { ctx.moveTo(-6, wy); ctx.quadraticCurveTo(-3, wy - 4.6, 0, wy); ctx.quadraticCurveTo(3, wy + 4.6, 6, wy); }
    ctx.stroke();
    ctx.restore();
  }

  /** Bubble trails. */
  private emit(world: World, dt: number) {
    if (dt <= 0) return;
    const p = world.player;
    const moved = Math.hypot(p.x - this.lastX, p.y - this.lastY);
    this.lastX = p.x;
    this.lastY = p.y;
    if (!world.result && Math.random() < moved * 0.14) this.spray(p.x - p.dir * 36, p.y + 3, -p.vx * 0.1, -14, 1.4 + Math.random() * 3, 1.1, 0);
    for (const s of world.shots) if (Math.random() < dt * 34) this.spray(s.x - Math.cos(s.angle) * 14, s.y - Math.sin(s.angle) * 14, 0, -10, 1.2 + Math.random() * 2, 0.7, 0);
    for (const d of world.decoys) if (Math.random() < dt * 26) this.spray(d.x, d.y, (Math.random() - 0.5) * 50, -30, 1.5 + Math.random() * 3, 0.9, 0);
    for (const w of world.wrecks) if (!w.rest && Math.random() < dt * 16) this.spray(w.x + (Math.random() - 0.5) * 70, w.y, 0, -40, 2 + Math.random() * 4, 1.2, 0);
    if (world.result && !world.result.won && world.time - world.result.time < 1.6 && Math.random() < dt * 60) this.spray(p.x + (Math.random() - 0.5) * 50, p.y, (Math.random() - 0.5) * 40, -60, 2 + Math.random() * 5, 1.2, 0);
  }

  private effects(dt: number) {
    const { ctx } = this;
    for (const r of this.rings) {
      r.age += dt;
      const f = r.age / 0.5;
      if (f >= 1) continue;
      const radius = 80 * r.size * (0.25 + 0.75 * (1 - (1 - f) ** 3));
      ctx.globalAlpha = (1 - f) * 0.55;
      this.circle(r.x, r.y, radius, INK.light);
      ctx.globalAlpha = 1 - f;
      this.circle(r.x, r.y, radius * 0.55 * (1 - f), INK.you);
    }
    this.rings = this.rings.filter((r) => r.age < 0.5);
    for (const s of this.sparks) {
      s.age += dt;
      const f = s.age / 0.45;
      if (f <= 0 || f >= 1) continue;
      ctx.globalAlpha = 1 - f;
      ctx.strokeStyle = INK.coin;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * 0.785 + 0.39, near = 13 + f * 14, far = near + 9 * (1 - f);
        ctx.moveTo(s.x + Math.cos(a) * near, s.y + Math.sin(a) * near);
        ctx.lineTo(s.x + Math.cos(a) * far, s.y + Math.sin(a) * far);
      }
      ctx.stroke();
      this.coin(s.x, s.y - f * 22, 13 * (1 - f), 1);
    }
    this.sparks = this.sparks.filter((s) => s.age < 0.45);
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = 1 - dt * 2.4;
      p.vx *= drag;
      if (p.kind === 2) p.vy += 260 * dt;
      else p.vy = p.vy * drag - 26 * dt;
      if (p.life <= 0 || (p.kind !== 2 && p.y < 2)) { p.life = 0; continue; }
      ctx.globalAlpha = Math.min(1, p.life / p.full) * (p.kind === 1 ? 0.9 : 0.6);
      ctx.fillStyle = p.kind === 1 ? INK.you : INK.light;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  private popupText(dt: number) {
    const { ctx } = this;
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    const size = Math.max(22, 18 / this.scale), small = Math.max(15, 14 / this.scale);
    for (const p of this.popups) {
      p.age += dt;
      ctx.globalAlpha = Math.min(1, (1.8 - p.age) * 2.5);
      if (ctx.globalAlpha <= 0 || p.age >= 1.8) continue;
      const y = Math.max(this.camY + this.head / this.scale, p.y - p.age * 26);
      const x = Math.max(this.camX + 80, Math.min(this.camX + this.viewW - 80, p.x));
      ctx.strokeStyle = INK.dark;
      ctx.fillStyle = INK.light;
      ctx.lineWidth = 5;
      ctx.font = `600 ${size}px ${FONT}`;
      ctx.strokeText(p.text, x, y); ctx.fillText(p.text, x, y);
      if (p.note) { ctx.font = `600 ${small}px ${FONT}`; ctx.strokeText(p.note, x, y + small * 1.25); ctx.fillText(p.note, x, y + small * 1.25); }
    }
    ctx.globalAlpha = 1;
    this.popups = this.popups.filter((p) => p.age < 1.8);
  }

  /** Screen space: arrows to what is out of view, the thumb stick and the damage frame. */
  private overlay(world: World, stick: Stick | null, cx: number, cy: number) {
    const { ctx, dpr, scale, width: w, height: h } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const point = (x: number, y: number, color: string, big: boolean, coin = false) => {
      const sx = (x - cx) * scale, sy = (y - cy) * scale;
      if (sx > -10 && sx < w + 10 && sy > -10 && sy < h + 10) return;
      const px = Math.max(18, Math.min(w - 18, sx)), py = Math.max(this.head - 12, Math.min(h - 150, sy));
      if (coin) this.coin(px - Math.sign(sx - px) * 22, py - (sx === px ? Math.sign(sy - py) * 22 : 0), 9, 1);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(sy - py, sx - px));
      const s = big ? 1.25 : 0.95;
      ctx.scale(s, s);
      ctx.fillStyle = color;
      ctx.strokeStyle = INK.dark;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-7, -9); ctx.lineTo(-2, 0); ctx.lineTo(-7, 9); ctx.closePath();
      ctx.stroke(); ctx.fill();
      ctx.restore();
    };
    if (!world.result) {
      for (const u of world.units) point(u.x, u.sub ? u.y : 0, u.aware > 0 ? INK.danger : INK.steelLight, u.aware > 0);
      for (const c of world.crates) point(c.x, c.y, INK.you, true);
      // With no coin in view, one arrow shows the way to the nearest.
      let next: { x: number; y: number } | null = null, near = Infinity;
      for (const c of world.floating) {
        const d = Math.hypot(c.x - world.player.x, c.y - world.player.y);
        if (d < near) { near = d; next = c; }
        const sx = (c.x - cx) * scale, sy = (c.y - cy) * scale;
        if (sx > 0 && sx < w && sy > 0 && sy < h) { next = null; break; }
      }
      if (next) point(next.x, next.y, INK.coin, true, true);
    }
    if (stick) {
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = INK.light;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(stick.x, stick.y, 56, 0, 7); ctx.stroke();
      ctx.globalAlpha = 0.8;
      this.circle(stick.x + stick.dx * 56, stick.y + stick.dy * 56, 24, INK.light);
      ctx.globalAlpha = 1;
    }
    if (this.hurtFlash > 0) {
      ctx.globalAlpha = this.hurtFlash * 0.8;
      ctx.strokeStyle = INK.danger;
      ctx.lineWidth = 22;
      ctx.strokeRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  }
}
