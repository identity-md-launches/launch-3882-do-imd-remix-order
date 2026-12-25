// Where the floating coins are. Every wave brings a few trails, so coins come from playing on, never from waiting.
import { floorDepthAt, type Level } from "../../tools/level-rules.mjs";

export interface Coin { x: number; y: number; phase: number; age: number }

/** Coins in all waves of a level together. With the finished level that makes a full round. */
export const COINS_PER_LEVEL = 100;
export const COIN_REACH = 36;
const GAP = 46;
const TRAIL = 8;
/** An endless level stops adding coins while this many are still waiting. */
const ENOUGH = 60;

type Spot = { x: number; y: number };

/** Later waves bring more coins than early ones. */
export function coinsInWave(level: Level, wave: number) {
  const waves = level.waves.length;
  const upTo = (n: number) => Math.round((COINS_PER_LEVEL * n * (n + 7)) / (waves * (waves + 7)));
  const n = (wave - 1) % waves;
  return upTo(n + 1) - upTo(n);
}

/** One trail around 0, 0. */
function shape(kind: number, count: number, bend: number): Spot[] {
  const wide = (count - 1) * GAP;
  return Array.from({ length: count }, (_, i) => {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const x = (t - 0.5) * wide;
    if (kind === 0) return { x, y: bend * 70 * (Math.sin(t * Math.PI) - 0.5) * 1.4 }; // an arc
    if (kind === 1) return { x, y: Math.sin(t * Math.PI * 2) * 42 * bend }; // a wave
    if (kind === 2) return { x: x * 0.78, y: x * 0.6 * bend }; // a slope
    const a = (i / count) * Math.PI * 2, r = (count * GAP) / (Math.PI * 2);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r }; // a ring
  });
}

/** Lays out the coins of one wave, spread over the whole width and clear of the seabed, mines and each other. */
export function layCoins(level: Level, wave: number, waiting: readonly Coin[], mines: readonly Spot[], from: Spot, rand: () => number): Coin[] {
  if (waiting.length >= ENOUGH) return [];
  const total = coinsInWave(level, wave);
  const trails = Math.max(1, Math.round(total / TRAIL));
  const laid: Coin[] = [];
  const fits = ({ x, y }: Spot) =>
    x > 90 && x < level.width - 90 && y > 80
    && y < Math.min(floorDepthAt(level.floor, x - 40), floorDepthAt(level.floor, x), floorDepthAt(level.floor, x + 40)) - 46
    && Math.hypot(x - from.x, y - from.y) > 150
    && mines.every((m) => Math.hypot(m.x - x, m.y - y) > 74)
    && waiting.every((c) => Math.hypot(c.x - x, c.y - y) > 40)
    && laid.every((c) => Math.hypot(c.x - x, c.y - y) > 40);
  for (let i = 0; i < trails; i++) {
    const count = Math.round((total * (i + 1)) / trails) - Math.round((total * i) / trails);
    let best: Spot[] = [];
    // The first tries stay in this trail's own part of the sea. After that anywhere will do.
    for (let n = 0; n < 60 && best.length < count; n++) {
      const x = n < 30 ? ((i + rand()) / trails) * level.width : rand() * level.width;
      const y = 90 + rand() * (floorDepthAt(level.floor, x) - 150);
      const spots = shape(Math.floor(rand() * 4), count, rand() < 0.5 ? -1 : 1).map((s) => ({ x: x + s.x, y: y + s.y })).filter(fits);
      if (spots.length > best.length) best = spots;
    }
    for (const spot of best) laid.push({ ...spot, phase: rand() * 6, age: 0 });
  }
  return laid;
}
