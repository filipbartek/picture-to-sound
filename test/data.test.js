import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { instruments } = JSON.parse(fs.readFileSync(new URL('../src/data/instruments.json', import.meta.url)));
const lines = (f) => fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));

test('every instrument has both names and a unique ID', () => {
  assert.equal(new Set(instruments.map((i) => i.id)).size, instruments.length);
  for (const i of instruments) assert.ok(i.en && i.cs && i.prior <= 0, i.id);
});
test('generated vocabulary matches data/*.txt (otherwise run `npm run vocab`)', () => {
  assert.deepEqual(instruments.map((i) => `${i.id}|${i.en}|${i.cs}`), lines('instruments.txt').map((l) => l.split('|').slice(0, 3).join('|')));
  const n = fs.statSync(new URL('../public/vocab/live.bin', import.meta.url)).size;
  assert.equal(n, (instruments.length + lines('negatives.txt').length) * 768 * 4);
});
