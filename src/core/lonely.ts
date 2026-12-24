// 图里没有人时，找一样孤零零的东西：比周围暗、亮或者鲜艳，自己又不大，周围干干净净。
// 树枝、太阳、山上的人都是这样找到的。不用模型。
import { labOf } from './analyse.ts';
import { boxBlur, clamp, indexOfMax, percentile, roundEven } from './numbers.ts';
import { resize, type Raster } from './resample.ts';

export interface Lonely {
  /** 中间在哪儿，占图的几分之几。 */
  readonly x: number;
  readonly y: number;
  /** 占图高的几分之几。 */
  readonly radius: number;
  /** 它自己有多显眼，周围一圈有多显眼。 */
  readonly inside: number;
  readonly around: number;
}

interface Spot extends Lonely {
  readonly score: number;
  readonly upright: Upright | undefined;
}

const SIDE = 360; // 缩到最长边这么大再找
/** 找多大的东西，小图上的像素，都是单数。 */
const SIZES = [9, 15, 25, 39];

export function lonely(picture: Raster): Lonely {
  const k = SIDE / Math.max(picture.width, picture.height);
  const w = Math.max(16, roundEven(picture.width * k));
  const h = Math.max(16, roundEven(picture.height * k));
  const lab = labOf(resize(picture, w, h, 'lanczos'));
  const layers = [1, 1.2, 1.2].map((weight, c) => Float32Array.from({ length: w * h }, (_, i) => lab[i * 3 + c] * weight));

  const spots: Spot[] = [];
  for (const wanted of SIZES) {
    const size = Math.min(wanted, Math.floor(Math.min(w, h) / 3) | 1);
    const spot = bestSpot(layers, w, h, size);
    if (spot) spots.push(spot);
  }
  if (spots.length === 0) return { x: 0.5, y: 0.5, radius: 0.12, inside: 0, around: 0 };
  spots.sort((a, b) => b.score - a.score);
  const [best, ...others] = spots;
  let { x, y } = best;
  // 大块里面还有一小块显眼的，往那边靠一半
  const inner = others.find((o) => o.radius < best.radius && Math.hypot(((o.x - x) * w) / h, o.y - y) < best.radius && o.score > 0.5 * best.score);
  if (inner) [x, y] = [(x + inner.x) / 2, (y + inner.y) / 2];
  // 竖着的一条很突出，多半是人，对准它
  const { upright } = best;
  if (upright && upright.score > 1.45) [x, y] = [(0.85 * (upright.x + 0.5)) / w + 0.15 * x, (0.7 * (upright.y + 0.5)) / h + 0.3 * y];
  return { x, y, radius: best.radius, inside: best.inside, around: best.around };
}

function bestSpot(layers: readonly Float32Array[], w: number, h: number, size: number): Spot | undefined {
  const r = size >> 1;
  // 比 size 窄的东西，暗的填平了会变亮，亮的磨掉了会变暗，变了多少就是有多显眼
  const [darker, brighter] = [layers.map((v) => differ(v, w, h, r, 1)), layers.map((v) => differ(v, w, h, r, -1))];
  const stand = new Float32Array(w * h);
  for (const layer of [...darker, ...brighter]) for (let i = 0; i < stand.length; i++) if (layer[i] > stand[i]) stand[i] = layer[i];

  const inner = boxBlur(stand, w, h, 1, r);
  const outer = boxBlur(stand, w, h, 1, r * 4);
  const [small, large] = [(2 * r + 1) ** 2, (8 * r + 1) ** 2];
  const around = (i: number) => (outer[i] * large - inner[i] * small) / (large - small);
  // 离中间越远越不算数，靠边的一圈不算
  const near = (length: number, middle: number) => Float64Array.from({ length }, (_, i) => Math.exp(-(((i / length - middle) / 0.42) ** 4)));
  const [nearX, nearY] = [near(w, 0.5), near(h, 0.55)];
  const score = new Float32Array(w * h);
  for (let y = r + 1; y < h - r - 1; y++) {
    for (let x = r + 1; x < w - r - 1; x++) {
      const i = y * w + x;
      score[i] = inner[i] * clamp(inner[i] / (around(i) + 3), 0, 6) * (0.35 + 0.65 * nearX[x] * nearY[y]);
    }
  }
  const best = indexOfMax(score);
  if (score[best] <= 1e-6) return undefined;
  const [x, y] = [best % w, Math.floor(best / w)];
  let [total, right, down] = [0, 0, 0];
  for (let row = y - r; row <= y + r; row++) {
    for (let col = x - r; col <= x + r; col++) {
      const v = stand[row * w + col] ** 2;
      total += v;
      right += col * v;
      down += row * v;
    }
  }
  return { score: score[best], x: right / total / w, y: down / total / h, radius: size / 2 / h, inside: inner[best], around: around(best), upright: uprightNear([darker[0], brighter[0]], w, h, x, y, r) };
}

interface Upright {
  readonly x: number;
  readonly y: number;
  /** 比旁边的竖条突出多少。 */
  readonly score: number;
}

/** 附近有没有竖着的影子：哪一列上暗的（或亮的）窄东西摞得最高。 */
function uprightNear(kinds: readonly Float32Array[], w: number, h: number, x: number, y: number, r: number): Upright | undefined {
  const [x0, x1] = [Math.max(0, x - 2 * r), Math.min(w, x + 2 * r + 1)];
  const [y0, y1] = [Math.max(0, y - roundEven(1.6 * r)), Math.min(h, y + roundEven(1.6 * r) + 1)];
  let best: Upright | undefined;
  for (const kind of kinds) {
    const at = (row: number, col: number) => clamp(kind[row * w + col], 0, 60);
    const columns = Float64Array.from({ length: x1 - x0 }, (_, i) => {
      let sum = 0;
      for (let row = y0; row < y1; row++) sum += at(row, x0 + i);
      return sum;
    });
    const smooth = Float64Array.from({ length: Math.max(0, columns.length - 2) }, (_, i) => 0.5 * columns[i] + columns[i + 1] + 0.5 * columns[i + 2]);
    if (smooth.length < 8) continue;
    const j = indexOfMax(smooth);
    const score = smooth[j] / (percentile(smooth.slice(), 60) + 30);
    if (best && score <= best.score) continue;
    let [total, down] = [0, 0];
    for (let row = y0; row < y1; row++) {
      const v = at(row, x0 + j) + at(row, x0 + j + 1) + at(row, x0 + j + 2);
      total += v;
      down += (row - y0) * v;
    }
    best = { x: x0 + 1 + j, y: y0 + down / Math.max(total, 1e-6), score };
  }
  return best;
}

/** sign 是 1 时把窄的暗处填平，-1 时把窄的亮处磨掉，返回每个点变了多少。 */
function differ(values: Float32Array, w: number, h: number, r: number, sign: 1 | -1): Float32Array {
  const flat = values.map((v) => v * sign);
  highest(flat, w, h, r);
  for (let i = 0; i < flat.length; i++) flat[i] = -flat[i];
  highest(flat, w, h, r);
  for (let i = 0; i < flat.length; i++) flat[i] = -flat[i] - values[i] * sign;
  return flat;
}

/** 每个点换成周围 (2 x r + 1) 见方里最大的。先横着找，再竖着找。 */
function highest(values: Float32Array, w: number, h: number, r: number): void {
  slide(values, w, 1, h, w, r);
  slide(values, h, w, w, 1, r);
}

/** 一行一行地找。每 (2 x r + 1) 个一段，段里从前往后、从后往前各记一遍最大的，任意一扇窗就只用比两个数。 */
function slide(values: Float32Array, count: number, step: number, lines: number, lineStep: number, r: number): void {
  const size = 2 * r + 1;
  const long = count + 2 * r;
  const row = new Float32Array(long);
  const ahead = new Float32Array(long);
  const back = new Float32Array(long);
  for (let line = 0; line < lines; line++) {
    const base = line * lineStep;
    for (let i = 0; i < count; i++) row[r + i] = values[base + i * step];
    row.fill(row[r], 0, r); // 两头用边上的值补
    row.fill(row[r + count - 1], r + count);
    for (let i = 0; i < long; i++) ahead[i] = i % size === 0 || row[i] > ahead[i - 1] ? row[i] : ahead[i - 1];
    for (let i = long - 1; i >= 0; i--) back[i] = i === long - 1 || (i + 1) % size === 0 || row[i] > back[i + 1] ? row[i] : back[i + 1];
    for (let i = 0; i < count; i++) values[base + i * step] = Math.max(back[i], ahead[i + 2 * r]);
  }
}
