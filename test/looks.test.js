import test from 'node:test';
import assert from 'node:assert/strict';
import { Looks, similarity } from '../src/looks.js';

const A = [0, 0, 9, 9], B = [9, 0, 0, 9], A2 = [0, 1, 9, 7];

test('similarity ignores brightness and contrast', () => {
  assert.ok(similarity(A, A.map((v) => v * 2 + 5)) > 0.999);
  assert.ok(similarity(A, B) < 0.1);
  assert.equal(similarity([1, 1], [1, 1]), 1); // blank pictures must not give NaN
});
test('looks at both views, then rests until something moves', () => {
  const l = new Looks();
  assert.equal(l.next(A), 'full'); l.add('full', [1, 3], A);
  assert.equal(l.next(A), 'tight'); l.add('tight', [3, 5], A);
  assert.equal(l.next(A), null);
  assert.deepEqual([...l.scores(A)], [2, 4]);
});
test('never answers with looks at a different scene', () => {
  const l = new Looks();
  l.add('full', [1, 3], A); l.add('tight', [3, 5], A);
  assert.equal(l.scores(B), null);
  assert.equal(l.next(B), 'full');
  l.add('full', [7, 7], B);
  assert.deepEqual([...l.scores(B)], [7, 7]);
});
