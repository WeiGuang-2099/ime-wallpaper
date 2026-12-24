import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boxBlur, percentile, roundEven, smooth, soften, spread } from '../src/core/numbers.ts';

test('正好一半时取偶数，和 numpy 一样', () => {
  assert.deepEqual([0.5, 1.5, 2.5, 3.5, 2.4, 2.6, 1091.5].map(roundEven), [0, 2, 2, 4, 2, 3, 1092]);
});

test('排在百分之几的值，落在两个数之间时按比例取', () => {
  assert.equal(percentile(Float64Array.of(4, 1, 3, 2), 50), 2.5);
  assert.ok(Math.abs(percentile(Float64Array.of(4, 1, 3, 2), 10) - 1.3) < 1e-12);
  assert.deepEqual([0, 100].map((q) => percentile(Float64Array.of(4, 1, 3, 2), q)), [1, 4]);
});

test('平滑地从 0 到 1，两头是平的，也可以反过来', () => {
  assert.deepEqual([-5, 0, 10, 99].map((x) => Math.round(smooth(0, 10, x) * 1e4) / 1e4), [0, 0, 1, 1]);
  assert.ok(Math.abs(smooth(0, 10, 5) - 0.5) < 1e-6);
  assert.ok(smooth(10, 0, 2) > 0.8);
});

test('往两边扩、抹平、方块模糊，边上用最边的值补', () => {
  assert.deepEqual([...spread(Float64Array.of(0, 0, 5, 1, 0), 1, 'max')], [0, 5, 5, 5, 1]);
  assert.deepEqual([...spread(Float64Array.of(3, 3, 5, 1, 4), 1, 'min')], [3, 3, 1, 1, 1]);
  assert.deepEqual([...soften(Float64Array.of(0, 0, 4, 0, 0), 3)].map((v) => Math.round(v * 1e9) / 1e9), [0, 1, 2, 1, 0]);
  assert.deepEqual([...boxBlur(Float32Array.of(9, 0, 0, 0, 9), 5, 1, 1, 1)], [6, 3, 0, 3, 6]);
  assert.deepEqual([...boxBlur(Float32Array.of(9, 0, 0), 1, 3, 1, 1)], [6, 3, 0]);
});
