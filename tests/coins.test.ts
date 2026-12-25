import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { floorDepthAt, type Level } from "../tools/level-rules.mjs";
import { COINS_PER_LEVEL, coinsInWave, layCoins, type Coin } from "../src/game/coins.ts";
import { World, type Controls } from "../src/game/world.ts";
import { collector, pilot } from "./pilot.ts";

const ids = ["first-patrol", "cold-layer", "broken-ridge", "long-night"];
const level = (id: string) => JSON.parse(readFileSync(new URL(`../levels/${id}.json`, import.meta.url), "utf8")) as Level;
const idle: Controls = { x: 0, y: 0, fire: false, decoy: false };

for (const id of ids) {
  test(`${id} lays its coins in reach, clear of mines and the seabed`, () => {
    const l = level(id);
    const waves = l.waves.map((_, i) => coinsInWave(l, i + 1));
    assert.equal(waves.reduce((a, b) => a + b), COINS_PER_LEVEL);
    assert.ok(waves.at(-1)! > waves[0]!);
    for (let seed = 0; seed < 60; seed++) {
      let s = seed + 1;
      const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (const [i, count] of waves.entries()) {
        const laid = layCoins(l, i + 1, [], l.mines, l.start, rand);
        assert.ok(laid.length >= count - 3, `${laid.length} of ${count}`);
        for (const c of laid) {
          assert.ok(c.x > 50 && c.x < l.width - 50 && c.y > 60 && c.y < floorDepthAt(l.floor, c.x) - 20);
          for (const m of l.mines) assert.ok(Math.hypot(m.x - c.x, m.y - c.y) > 70);
        }
      }
    }
  });
}

test("a coin counts once, only when reached, and leaves the score alone", () => {
  const w = new World(level("first-patrol"), 1);
  const coin: Coin = { x: w.player.x + 60, y: w.player.y, phase: 0, age: 0 };
  w.floating.push(coin);
  for (let i = 0; i < 30; i++) w.step(1 / 60, idle);
  assert.equal(w.coins, 0);
  for (let i = 0; i < 60; i++) w.step(1 / 60, { ...idle, x: 1 });
  assert.equal(w.coins, 1);
  assert.equal(w.score, 0);
  assert.equal(w.events.filter((e) => e.kind === "coin").length, 1);
});

test("waiting brings no coins and no task", () => {
  for (const id of ids) {
    const w = new World(level(id), 3);
    for (let i = 0; i < 400 * 60 && !w.result; i++) w.step(1 / 60, idle);
    assert.equal(w.coins, 0);
    assert.equal(w.tasks, 0);
  }
});

test("finishing a level is one task, reported before the end", () => {
  const w = new World(level("first-patrol"), 7);
  const kinds: string[] = [];
  for (let i = 0; i < 400 * 60 && !w.result; i++) {
    w.step(1 / 60, pilot(w));
    kinds.push(...w.events.map((e) => e.kind).filter((k) => k === "task" || k === "end"));
    w.events = [];
  }
  assert.equal(w.result?.won, true);
  assert.equal(w.result?.tasks, 1);
  assert.deepEqual(kinds, ["task", "end"]);
});

test("an endless level counts a task each time its waves are cleared", () => {
  const w = new World(level("long-night"), 7);
  while (!w.result && w.time < 500) {
    w.player.hull = 5;
    w.step(1 / 60, pilot(w));
    if (w.wave % 5 === 0 && w.wave > 0 && w.targets > 0) assert.equal(w.tasks, w.wave / 5 - 1);
  }
  assert.equal(w.tasks, Math.floor((w.targets === 0 ? w.wave : w.wave - 1) / 5));
  assert.ok(w.tasks >= 1);
});

test("a good round is worth about 1000", (t) => {
  for (const id of ids.slice(0, 2)) {
    const worth: number[] = [];
    let won = 0, seconds = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const w = new World(level(id), seed);
      while (!w.result && w.time < 600) { w.step(1 / 60, collector(w)); w.events = []; }
      if (w.result?.won) { won++; worth.push(w.coins * 10 + w.tasks * 50); seconds += w.time; }
    }
    const mean = worth.reduce((a, b) => a + b, 0) / worth.length;
    t.diagnostic(`${id}: won ${won} of 20, worth ${Math.min(...worth)} to ${Math.max(...worth)}, mean ${Math.round(mean)}, ${Math.round(seconds / won)} s`);
    assert.ok(won >= 5);
    assert.ok(mean > 700 && mean <= 1050);
  }
});
