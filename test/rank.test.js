import test from 'node:test';
import assert from 'node:assert/strict';
import { average, normalize, rank, score } from '../src/rank.js';

test('score is cosine similarity divided by std', () => {
  const text = new Float32Array([1, 0, 0, 1]);
  const s = score([3, 4], text, 0.5);
  assert.ok(Math.abs(s[0] - 1.2) < 1e-6 && Math.abs(s[1] - 1.6) < 1e-6);
});
test('rank orders instruments and never returns a non-instrument', () => {
  assert.deepEqual(rank([0.1, 0.9, 0.5, 0.2], [0, 0, 0]), { best: [1, 2, 0], confident: true });
  assert.deepEqual(rank([0.1, 0.4, 0.3, 0.8], [0, 0, 0]), { best: [1, 2, 0], confident: false });
});
test('slack tolerates a slightly better non-instrument', () => {
  assert.equal(rank([1, 0, 1.5], [0, 0], 1, 0.8).confident, true);
  assert.equal(rank([1, 0, 1.9], [0, 0], 1, 0.8).confident, false);
});
test('prior decides close calls but not confidence', () => {
  assert.deepEqual(rank([1, 0.9, 0.95], [-0.3, 0], 1), { best: [1], confident: true });
  assert.deepEqual(rank([2, 0.9, 0.95], [-0.3, 0], 1).best, [0]);
});
test('helpers', () => {
  assert.deepEqual([...average([[1, 3], [3, 5]])], [2, 4]);
  assert.ok(Math.abs(Math.hypot(...normalize([3, 4])) - 1) < 1e-6);
});
