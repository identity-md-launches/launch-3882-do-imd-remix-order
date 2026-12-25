// Every sound is made here with oscillators and noise. Nothing exists until unlock(), which the
// first click, tap or key press calls.
import type { GameEvent } from "./world.ts";

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  private engine: { gain: GainNode; tone: OscillatorNode; filter: BiquadFilterNode } | null = null;
  private last = new Map<string, number>();
  private run = 0; // coins picked up in quick succession, each a step higher
  private runAt = 0;
  private muted: boolean;

  constructor(muted: boolean) {
    this.muted = muted;
  }

  unlock() {
    if (!this.ctx) {
      if (typeof AudioContext === "undefined") return;
      const ctx = (this.ctx = new AudioContext());
      const limit = ctx.createDynamicsCompressor();
      limit.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(limit);
      this.hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 160;
      const tone = ctx.createOscillator();
      tone.type = "sawtooth";
      tone.frequency.value = 42;
      tone.connect(filter).connect(gain).connect(this.master);
      tone.start();
      this.engine = { gain, tone, filter };
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  /** The hum of your own engine follows your noise. Pass 0 to silence it. */
  hum(noise: number) {
    if (!this.ctx || !this.engine) return;
    const now = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(noise * 0.16, now, 0.12);
    this.engine.tone.frequency.setTargetAtTime(38 + noise * 40, now, 0.12);
    this.engine.filter.frequency.setTargetAtTime(110 + noise * 260, now, 0.12);
  }

  private tone(from: number, to: number, time: number, volume: number, type: OscillatorType = "sine", delay = 0) {
    if (!this.ctx || !this.master) return;
    const at = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + time);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + time);
    osc.connect(gain).connect(this.master);
    osc.start(at);
    osc.stop(at + time + 0.05);
  }

  private noise(from: number, to: number, time: number, volume: number, type: BiquadFilterType = "lowpass") {
    if (!this.ctx || !this.master) return;
    const at = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    src.buffer = this.hiss;
    src.loop = true;
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + time);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + time);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(at, Math.random());
    src.stop(at + time + 0.05);
  }

  click() {
    this.tone(520, 700, 0.07, 0.16, "triangle");
  }

  react(events: GameEvent[]) {
    if (!this.ctx) return;
    for (const e of events) {
      // The same sound twice within a moment only adds noise.
      const now = this.ctx.currentTime;
      if (now - (this.last.get(e.kind) ?? -1) < 0.045) continue;
      this.last.set(e.kind, now);
      switch (e.kind) {
        case "fire": this.noise(1800, 260, 0.38, 0.32, "bandpass"); this.tone(210, 70, 0.22, 0.34); break;
        case "enemyFire": this.noise(900, 200, 0.4, 0.2, "bandpass"); this.tone(320, 120, 0.3, 0.14, "square"); break;
        case "dry": this.tone(150, 120, 0.09, 0.2, "square"); break;
        case "loaded": this.tone(330, 440, 0.06, 0.09, "triangle"); break;
        case "drop": this.noise(500, 120, 0.25, 0.25); break;
        case "splash": this.noise(2600, 700, 0.25, 0.14, "highpass"); break;
        case "boom": this.noise(1100 * e.size + 200, 60, 0.35 + e.size * 0.5, 0.35 + e.size * 0.25); this.tone(120, 32, 0.3 + e.size * 0.3, 0.45 * e.size + 0.1); break;
        case "sunk": this.tone(392, 392, 0.14, 0.16, "triangle", 0.08); this.tone(587, 587, 0.22, 0.16, "triangle", 0.18); break;
        case "points": this.tone(587, 587, 0.12, 0.14, "triangle"); break;
        case "dent": this.tone(180, 60, 0.25, 0.3, "square"); break;
        case "hurt": this.tone(260, 60, 0.5, 0.4, "sawtooth"); this.noise(700, 80, 0.5, 0.4); break;
        case "heard": this.tone(1320, 1320, 0.55, 0.16); this.tone(1320, 1320, 0.5, 0.07, "sine", 0.3); break;
        case "decoy": for (let i = 0; i < 5; i++) this.tone(300 + i * 90, 700 + i * 60, 0.1, 0.12, "sine", i * 0.06); break;
        case "repair": this.tone(440, 440, 0.12, 0.18, "triangle"); this.tone(660, 660, 0.2, 0.18, "triangle", 0.1); break;
        case "wave": this.tone(880, 860, 0.9, 0.2); this.tone(880, 860, 0.8, 0.07, "sine", 0.45); break;
        case "reinforced": this.tone(220, 220, 0.2, 0.2, "square"); this.tone(220, 220, 0.25, 0.2, "square", 0.28); break;
        case "cleared": [392, 494, 587].forEach((f, i) => this.tone(f, f, 0.2, 0.18, "triangle", i * 0.1)); break;
        case "end":
          if (e.won) [392, 494, 587, 784].forEach((f, i) => this.tone(f, f, 0.42, 0.22, "triangle", i * 0.14));
          else [330, 262, 196, 131].forEach((f, i) => this.tone(f, f * 0.94, 0.5, 0.22, "triangle", i * 0.2));
          break;
        case "coin": {
          this.run = now - this.runAt < 0.9 ? Math.min(this.run + 1, 9) : 0;
          this.runAt = now;
          const note = 1047 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][this.run]! / 12);
          this.tone(note, note, 0.1, 0.13);
          this.tone(note * 1.5, note * 1.5, 0.26, 0.1, "sine", 0.05);
          break;
        }
        case "task": [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, f, 0.5, 0.12, "sine", 0.05 + i * 0.09)); break;
        case "crate": break;
      }
    }
  }
}
