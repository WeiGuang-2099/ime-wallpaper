import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, fromLab, livelyTint, luminance, perceived, toLab } from '../src/core/colour.ts';

const near = (got: readonly number[], wanted: readonly number[], within: number) => got.forEach((v, i) => assert.ok(Math.abs(v - (wanted[i] ?? NaN)) <= within, `得到 ${got}，应该是 ${wanted}`));

test('黑字白底的对比度是 21，同色是 1', () => {
  assert.equal(luminance(0, 0, 0), 0);
  near([contrast(luminance(255, 255, 255), 0)], [21], 1e-9);
  assert.equal(contrast(0.3, 0.3), 1);
});

/** 红绿蓝，然后是标准的 CIELAB。 */
const LAB: [[number, number, number], [number, number, number]][] = [[[255, 255, 255], [100.0, -0.0, 0.0]], [[0, 0, 0], [0.0, 0.0, 0.0]], [[255, 0, 0], [53.241, 80.092, 67.203]], [[12, 200, 97], [71.041, -63.772, 39.796]], [[90, 60, 30], [28.113, 9.682, 23.552]]];

test('颜色换成 CIELAB，再换回来还是它', () => {
  for (const [rgb, lab] of LAB) {
    near(toLab(...rgb), lab, 0.002);
    near(fromLab(...toLab(...rgb)), rgb, 0.01);
  }
});

test('亮度换成人眼感觉的明暗：和 sRGB 的数是一回事', () => {
  for (const v of [0, 5, 64, 128, 200, 255]) near([perceived(luminance(v, v, v)) * 255], [v], 0.01);
});

test('取最鲜艳的那种颜色的浅色版，和原型一样', () => {
  near(livelyTint([200, 40, 60, 90, 120, 200, 250, 250, 250, 20, 20, 20]), [255.0, 213.493, 232.551], 0.01);
});
