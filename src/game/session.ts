// Owns the frame loop and connects the simulation to the screen, the sound and the interface.
import type { Level, Look } from "../../tools/level-rules.mjs";
import { arcade } from "../arcade.ts";
import { Input } from "./input.ts";
import { Renderer } from "./render.ts";
import { Sound } from "./sound.ts";
import { PLAYER, World, type GameEvent, type Result } from "./world.ts";

export interface Hud {
  score: number;
  wave: number;
  waves: number | null;
  targets: number;
  hull: number;
  maxHull: number;
  tubes: number;
  decoy: number; // 0 to 10, 10 is ready
  chain: number;
  coins: number;
  tasks: number;
  heard: boolean;
}

export interface SessionEvents {
  hud(hud: Hud): void;
  event(event: GameEvent): void;
  end(result: Result): void;
  autoPause(): void;
  touch(): void;
}

const MAX_STEP = 1 / 60;
const END_DELAY = 1.5;

export class Session {
  readonly sound: Sound;
  readonly input: Input;
  private readonly renderer: Renderer;
  private readonly events: SessionEvents;
  private world: World | null = null;
  private paused = false;
  private ended = false;
  private frame = 0;
  private last = 0;
  private hud: Hud | null = null;
  private menuLook: Look = "dusk";
  private waterline = 260;
  private word = { right: 300, height: 100 }; // the part of the title under water
  private readonly still = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement, muted: boolean, events: SessionEvents) {
    this.events = events;
    this.renderer = new Renderer(canvas);
    this.sound = new Sound(muted);
    this.input = new Input(canvas, () => events.touch());
    this.renderer.calm = this.still.matches;
    this.still.addEventListener("change", this.motionChanged);
    window.addEventListener("resize", this.resized);
    window.addEventListener("blur", this.lostFocus);
    document.addEventListener("visibilitychange", this.lostFocus);
    this.frame = requestAnimationFrame(this.tick);
  }

  destroy() {
    arcade.end();
    cancelAnimationFrame(this.frame);
    this.still.removeEventListener("change", this.motionChanged);
    window.removeEventListener("resize", this.resized);
    window.removeEventListener("blur", this.lostFocus);
    document.removeEventListener("visibilitychange", this.lostFocus);
    this.input.destroy();
    this.sound.hum(0);
  }

  play(level: Level) {
    this.world = new World(level, (Math.random() * 2 ** 31) | 0);
    this.paused = this.ended = false;
    this.hud = null;
    this.renderer.reset(this.world);
    this.input.setActive(true);
    this.publish(this.world);
    arcade.start();
  }

  pause(paused: boolean) {
    if (!this.world || this.world.result) return;
    this.paused = paused;
    this.input.setActive(!paused);
    if (paused) this.sound.hum(0);
  }

  menu() {
    arcade.end();
    this.world = null;
    this.paused = false;
    this.input.setActive(false);
    this.sound.hum(0);
  }

  setWaterline(y: number, word: { right: number; height: number }) {
    this.waterline = y;
    this.word = word;
  }

  private readonly motionChanged = () => {
    this.renderer.calm = this.still.matches;
  };

  private readonly resized = () => {
    this.renderer.resize();
  };

  private readonly lostFocus = (e: Event) => {
    if (e.type === "visibilitychange" && !document.hidden) return;
    if (this.world && !this.paused && !this.world.result) {
      this.pause(true);
      this.events.autoPause();
    }
  };

  private readonly tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (document.hidden) return;
    const { world, renderer } = this;
    if (!world) {
      renderer.drawMenu(this.menuLook, renderer.calm ? 0 : dt, this.waterline, this.word);
      return;
    }
    if (!this.paused) {
      renderer.watchSpeed(dt);
      const controls = this.input.read(world, renderer);
      for (let left = dt; left > 1e-6; left -= MAX_STEP) {
        world.step(Math.min(left, MAX_STEP), controls);
        controls.decoy = false;
      }
      if (world.events.length) {
        const events = world.events;
        world.events = [];
        renderer.react(events);
        this.sound.react(events);
        for (const e of events) {
          if (e.kind === "coin" || e.kind === "task" || e.kind === "end") arcade[e.kind]();
          this.events.event(e);
        }
      }
      this.sound.hum(world.result ? 0 : world.player.noise);
      this.publish(world);
      if (world.result && !this.ended) {
        this.input.setActive(false);
        if (world.time - world.result.time > END_DELAY) {
          this.ended = true;
          this.events.end(world.result);
        }
      }
    }
    renderer.drawWorld(world, this.paused ? 0 : dt, this.input.stick);
  };

  /** Tells the interface about the numbers it shows, and only when one of them changed. */
  private publish(world: World) {
    const p = world.player;
    const next: Hud = {
      score: world.score,
      wave: world.wave,
      waves: world.level.endless ? null : world.level.waves.length,
      targets: world.targets,
      hull: Math.max(0, p.hull),
      maxHull: world.level.hull,
      tubes: p.tubes,
      decoy: Math.floor((1 - p.decoy / PLAYER.decoyWait) * 10),
      chain: world.chain,
      coins: world.coins,
      tasks: world.tasks,
      heard: world.units.some((u) => u.aware > 0),
    };
    const old = this.hud;
    if (old && (Object.keys(next) as (keyof Hud)[]).every((k) => old[k] === next[k])) return;
    this.hud = next;
    this.events.hud(next);
  }
}
