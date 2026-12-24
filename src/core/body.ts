// 模型拿不准的头，看看下面有没有连着身子：头、胸、腿三段，要和左右两边的背景都不一样。
import { labOf } from './analyse.ts';
import { percentile, roundEven } from './numbers.ts';
import { crop, resize, warp, type Raster } from './resample.ts';

const SIDE = 96; // 把头连同身子剪出来，缩成这么大。一个头正好 12 个小像素高
const HEAD = 12;
const ABOVE = 20;
/** 三段各从哪一行到哪一行，中间取多宽（一半）。 */
const PARTS = [
  [15, 26, 4],
  [29, 46, 5],
  [50, 76, 4],
] as const;

/** 头、胸、腿各有多突出。x、y、height 是头的中间和高，像素。 */
export function standsOut(picture: Raster, x: number, y: number, height: number): readonly [head: number, chest: number, legs: number] {
  const lab = labOf(cut(picture, x, y, height / HEAD));
  const block = (from: number, to: number, left: number, right: number) => {
    const points: number[][] = [];
    for (let row = from; row < to; row++) for (let col = left; col < right; col++) points.push([0, 1, 2].map((c) => lab[(row * SIDE + col) * 3 + c]));
    return points;
  };
  const [head, chest, legs] = PARTS.map(([from, to, half]) => {
    const own = middle(block(from, to, SIDE / 2 - half, SIDE / 2 + half));
    const apart = [block(from, to, 12, 33), block(from, to, 63, 84)].map((side) => {
      const usual = middle(side);
      const uneven = side.reduce((sum, p) => sum + distance(p, usual), 0) / side.length;
      return distance(own, usual) / (uneven + 6);
    });
    return Math.round(Math.min(...apart) * 100) / 100;
  });
  return [head, chest, legs];
}

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const middle = (points: readonly number[][]) => [0, 1, 2].map((c) => percentile(Float64Array.from(points, (p) => p[c]), 50));

/** unit 是一个小像素等于图里几个像素。 */
function cut(picture: Raster, x: number, y: number, unit: number): Raster {
  const left = x - (unit * SIDE) / 2;
  const top = y - unit * ABOVE;
  if (unit > 1.5) return resize(crop(picture, roundEven(left), roundEven(top), roundEven(left + unit * SIDE), roundEven(top + unit * SIDE)), SIDE, SIDE, 'box');
  const read = warp(picture, [unit, 0, left, 0, unit, top], SIDE, true);
  const data = new Uint8ClampedArray(SIDE * SIDE * 4);
  const row = new Float32Array(SIDE * 4);
  for (let i = 0; i < SIDE; i++) {
    read(i, row);
    data.set(row, i * SIDE * 4);
  }
  return { width: SIDE, height: SIDE, data };
}
