import assert from "node:assert/strict";
import { test } from "node:test";
import { listGradient } from "../src/lib/list-preview.ts";

const cover = (name, steam = 0, modpack = 0, other = 0) =>
  listGradient({ name, source_counts: { steam, modpack, other } });

test("the name seeds a stable gradient and renaming changes it", () => {
  assert.equal(cover("Игры", 4, 1), cover("Игры", 8, 2));
  assert.notEqual(cover("Игры", 4, 1), cover("Другой список", 4, 1));
  assert.notEqual(cover("Игры", 4, 1), cover("Игры", 1, 4));
});

test("empty and single-source lists always have at least two shades", () => {
  for (const gradient of [cover("А"), cover("Б", 3), cover("В", 0, 4), cover("Г", 0, 0, 2)]) {
    const colors = gradient.match(/hsl\([^)]+\)/g);
    assert.equal(new Set(colors).size, 2);
    assert.doesNotMatch(gradient, /NaN|undefined|Infinity/);
  }
});

test("all covers are diagonal, and colour boundaries match the 2:1 cover area", () => {
  for (const [steam, modpack, other] of [
    [7, 2, 1],
    [1, 1, 0],
    [1, 99, 0],
    [2, 0, 0],
    [0, 0, 0],
  ]) {
    const gradient = cover("Смешанный", steam, modpack, other);
    const angle = Number(gradient.match(/linear-gradient\((\d+)deg/)[1]);
    assert.ok(angle % 90 >= 33 && angle % 90 <= 57);
    if (!modpack) continue;

    const positions = Array.from(gradient.matchAll(/hsl\([^)]+\) ([\d.]+)%/g), (match) => Number(match[1]));
    assert.equal(positions.length, other ? 4 : 2);
    assert.deepEqual(
      positions,
      [...positions].sort((a, b) => a - b),
    );
    const dx = 2 * Math.abs(Math.sin((angle * Math.PI) / 180));
    const dy = Math.abs(Math.cos((angle * Math.PI) / 180));
    for (let i = 0; i < positions.length; i += 2) {
      const boundary = (positions[i] + positions[i + 1]) / 200;
      let pixels = 0;
      for (let x = 0; x < 200; x++) {
        for (let y = 0; y < 100; y++) {
          const t = ((dx * (x + 0.5)) / 200 + (dy * (y + 0.5)) / 100) / (dx + dy);
          if (t <= boundary) pixels++;
        }
      }
      const expected = (steam + (i ? modpack : 0)) / (steam + modpack + other);
      assert.ok(Math.abs(pixels / 20000 - expected) < 0.001);
    }
  }
});
