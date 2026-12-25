// A simple automatic captain, used to check that levels can be won. It only does what a player can.
import { STATS, type Controls, type World } from "../src/game/world.ts";

export function pilot(w: World, dodge = 1): Controls {
  const p = w.player;
  const c: Controls = { x: 0, y: 0, fire: false, decoy: false };
  let fx = 0, fy = 0;
  let danger = false;
  for (const s of w.shots) {
    if (s.mine) continue;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
    if (d < 260 * dodge && Math.cos(s.angle) * dx + Math.sin(s.angle) * dy > 0) {
      fy += (dy >= 0 ? 1 : -1) * 2;
      danger = true;
      if (s.turn > 0 && d < 220) c.decoy = true;
    }
  }
  for (const h of w.charges) {
    const dx = p.x - h.x;
    if (Math.abs(dx) < 120 * dodge && h.y < p.y + 60 && p.y - h.y < 240) { fx += dx >= 0 ? 2 : -2; danger = true; }
  }
  for (const m of w.mines) {
    const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
    if (d < 120) { fx += (dx / d) * 1.6; fy += (dy / d) * 1.6; }
  }
  const crate = w.crates[0];
  let best = null, score = Infinity;
  for (const u of w.units) {
    if (u.x < 0 || u.x > w.level.width) continue;
    const d = Math.abs(u.x - p.x) + (u.sub ? Math.abs(u.y - p.y) : 0);
    if (d < score) { score = d; best = u; }
  }
  if (crate) { fx += Math.sign(crate.x - p.x) * 0.9; fy += Math.sign(crate.y - p.y) * 0.9; }
  else if (best) {
    const lead = best.vx * 0.55;
    const tx = best.x + lead, ty = best.sub ? best.y : 5;
    const dx = tx - p.x, dy = ty - p.y;
    const angle = p.dir > 0 ? p.pitch : Math.PI - p.pitch;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle)));
    const d = Math.hypot(dx, dy);
    if (off < 0.35 && d < 420 && d > 60) c.fire = Math.floor(w.time * 2) % 2 === 0 && w.shots.filter((s) => s.mine).length < STATS[best.type].hp;
    if (!danger) {
      if (d > 300) { fx += (dx / d) * 0.95; fy += best.sub ? (dy / d) * 0.95 : p.y > 260 ? -0.6 : 0.2; }
      else { fx += (dx / d) * 0.2; fy += (dy / d) * 0.2; }
    }
  }
  const len = Math.max(1, Math.hypot(fx, fy));
  c.x = fx / len;
  c.y = fy / len;
  return c;
}

/** The same captain, who also goes for the nearest coin while nothing threatens. */
export function collector(w: World): Controls {
  const c = pilot(w, 0.8);
  const p = w.player;
  const danger = w.shots.some((s) => !s.mine && Math.hypot(s.x - p.x, s.y - p.y) < 240)
    || w.charges.some((h) => Math.abs(h.x - p.x) < 110 && h.y < p.y + 60 && p.y - h.y < 240)
    || w.mines.some((m) => Math.hypot(m.x - p.x, m.y - p.y) < 100);
  if (danger || w.crates.length || !w.floating.length) return c;
  // The last enemy stays afloat until the coins are in.
  if (w.wave === w.level.waves.length && w.targets === 1 && !w.level.endless) c.fire = false;
  const near = w.floating.reduce((a, b) => (Math.hypot(a.x - p.x, a.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? a : b));
  const d = Math.max(1, Math.hypot(near.x - p.x, near.y - p.y));
  return { ...c, x: (near.x - p.x) / d, y: (near.y - p.y) / d };
}
