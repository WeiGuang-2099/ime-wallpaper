// 小的数值工具。取整和取分位数的规则跟实验脚本（Python、numpy）完全一样：
// 用户认可的 41 张图是那边做的，规则差一点，淡出的位置就会差一个像素。

/** 四舍五入，正好一半时取偶数。 */
export function roundEven(v: number): number {
  const r = Math.round(v);
  return r - v === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

export function clamp(v: number, low: number, high: number): number {
  return v < low ? low : v > high ? high : v;
}

/** x 从 a 走到 b，结果由 0 平滑地升到 1。a 比 b 大时方向反过来。 */
export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a + 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export type Floats = Float32Array | Float64Array;

/** 从小到大排在 q%（0 到 100）处的值，落在两个数之间时按比例取。会把传进来的数组排好序。 */
export function percentile(values: Floats, q: number): number {
  values.sort();
  const at = (q / 100) * (values.length - 1);
  const i = Math.floor(at);
  const low = values[i];
  return i + 1 < values.length ? low + (values[i + 1] - low) * (at - i) : low;
}

/** 每个点换成前后 radius 个点以内的最大值（或最小值）。 */
export function spread(values: Float64Array, radius: number, pick: 'max' | 'min'): Float64Array {
  const n = values.length;
  const out = new Float64Array(n);
  const better = pick === 'max' ? Math.max : Math.min;
  for (let i = 0; i < n; i++) {
    let v = values[i];
    for (let j = Math.max(0, i - radius); j <= Math.min(n - 1, i + radius); j++) v = better(v, values[j]);
    out[i] = v;
  }
  return out;
}

/** 用一个 size 宽（单数）的钟形窗口抹平，两头用边上的值补。 */
export function soften(values: Float64Array, size: number): Float64Array {
  const n = values.length;
  const half = size >> 1;
  const bell = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 1)) / (size + 1)));
  const total = bell.reduce((a, b) => a + b, 0);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let k = 0; k < size; k++) sum += values[clamp(i + k - half, 0, n - 1)] * bell[k];
    out[i] = sum / total;
  }
  return out;
}

/** 方块模糊：每个点换成周围 (2 x radius + 1) 见方的平均值，边上用最边的值补。 */
export function boxBlur(data: Floats, width: number, height: number, channels: number, radius: number): Float32Array {
  const size = 2 * radius + 1;
  const run = (from: Floats, to: Floats, count: number, step: number, lines: number, lineStep: number) => {
    for (let line = 0; line < lines; line++) {
      for (let c = 0; c < channels; c++) {
        const base = line * lineStep + c;
        const at = (i: number) => from[base + clamp(i, 0, count - 1) * step];
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < count; i++) {
          to[base + i * step] = sum / size;
          sum += at(i + radius + 1) - at(i - radius);
        }
      }
    }
  };
  const middle = new Float64Array(data.length);
  const out = new Float32Array(data.length);
  run(data, middle, height, width * channels, width, channels);
  run(middle, out, width, channels, height, width * channels);
  return out;
}

/** 最大值第一次出现的位置。 */
export function indexOfMax(values: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}
