// 缩放和取样。算法照着 Pillow 写，连取整都一样，这样才能和认可过的 41 张图逐个像素比。
import { clamp } from './numbers.ts';

/** 一张图：每个像素红、绿、蓝、透明度四个字节，颜色没有和透明度相乘。和网页的 ImageData 一样，可以直接传进来。 */
export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}

export type Filter = 'box' | 'bilinear' | 'bicubic' | 'lanczos';

const REACH: Record<Filter, number> = { box: 0.5, bilinear: 1, bicubic: 2, lanczos: 3 };

function sinc(x: number): number {
  return x === 0 ? 1 : Math.sin(x * Math.PI) / (x * Math.PI);
}

const CURVE: Record<Filter, (x: number) => number> = {
  box: (x) => (x > -0.5 && x <= 0.5 ? 1 : 0),
  bilinear: (x) => Math.max(0, 1 - Math.abs(x)),
  bicubic: (v) => {
    const a = -0.5;
    const x = Math.abs(v);
    if (x < 1) return ((a + 2) * x - (a + 3)) * x * x + 1;
    return x < 2 ? (((x - 5) * x + 8) * x - 4) * a : 0;
  },
  lanczos: (x) => (x >= -3 && x < 3 ? sinc(x) * sinc(x / 3) : 0),
};

/** 图垫在一大块灰底上一起缩放：底多大，图的左上角放在哪儿，底有多亮。 */
export interface Backing {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly grey: number;
}

/** 每个新像素由哪几个旧像素、各占多少算出来。 */
interface Mix {
  readonly first: Int32Array;
  readonly count: Int32Array;
  readonly stride: number;
  readonly share: Float64Array;
}

function mixFor(from: number, to: number, filter: Filter): Mix {
  const scale = from / to;
  const wide = Math.max(scale, 1);
  const reach = REACH[filter] * wide;
  const stride = Math.ceil(reach) * 2 + 1;
  const first = new Int32Array(to);
  const count = new Int32Array(to);
  const share = new Float64Array(to * stride);
  for (let i = 0; i < to; i++) {
    const centre = (i + 0.5) * scale;
    const a = Math.max(0, Math.trunc(centre - reach + 0.5));
    const n = Math.min(from, Math.trunc(centre + reach + 0.5)) - a;
    let total = 0;
    for (let k = 0; k < n; k++) total += share[i * stride + k] = CURVE[filter]((k + a - centre + 0.5) / wide);
    if (total !== 0) for (let k = 0; k < n; k++) share[i * stride + k] /= total;
    first[i] = a;
    count[i] = n;
  }
  return { first, count, stride, share };
}

const BITS = 22; // 8 位像素用整数算，小数部分留 22 位

/** 整数的比例。落在图外面、属于灰底的那几份先加好，放在 start 里，图里的照旧一个个加。 */
function wholeMix(mix: Mix, length: number, lead: number, grey: number) {
  const first = mix.first.slice();
  const count = mix.count.slice();
  const share = Int32Array.from(mix.share, (v) => Math.trunc(v * (1 << BITS) + (v < 0 ? -0.5 : 0.5)));
  const start = new Int32Array(first.length).fill(1 << (BITS - 1));
  for (let i = 0; i < first.length; i++) {
    const line = i * mix.stride;
    const own = share.slice(line, line + count[i]);
    const from = clamp(lead - first[i], 0, count[i]);
    const to = clamp(lead + length - first[i], from, count[i]);
    for (let k = 0; k < count[i]; k++) if (k < from || k >= to) start[i] += own[k] * grey;
    share.set(own.subarray(from, to), line);
    first[i] = first[i] + from - lead;
    count[i] = to - from;
  }
  return { first, count, stride: mix.stride, share, start };
}

/** 四个通道的图，每个像素都不透明。 */
export function isOpaque(data: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  return true;
}

/** 缩放 8 位像素，channels 是每个像素几个字节，各算各的。 */
export function resizeBytes(data: Uint8ClampedArray | Uint8Array, channels: number, width: number, height: number, toWidth: number, toHeight: number, filter: Filter, on: Backing = { width, height, left: 0, top: 0, grey: 0 }): Uint8ClampedArray {
  let src = data;
  const opaque = channels === 4 && isOpaque(data); // 不透明的图缩完还是不透明，少算一样，快两成
  if (toWidth !== width || on.width !== width) {
    const mix = wholeMix(mixFor(on.width, toWidth, filter), width, on.left, on.grey);
    const { share } = mix;
    const out = new Uint8ClampedArray(toWidth * height * channels);
    for (let y = 0, o = 0; y < height; y++) {
      const line = y * width * channels;
      for (let x = 0; x < toWidth; x++) {
        const from = line + mix.first[x] * channels;
        const n = mix.count[x];
        const k = x * mix.stride;
        const half = mix.start[x];
        if (channels === 4) {
          let r = half, g = half, b = half;
          for (let i = 0, p = from; i < n; i++, p += 4) {
            const s = share[k + i];
            r = (r + Math.imul(src[p], s)) | 0;
            g = (g + Math.imul(src[p + 1], s)) | 0;
            b = (b + Math.imul(src[p + 2], s)) | 0;
          }
          out[o] = r >> BITS;
          out[o + 1] = g >> BITS;
          out[o + 2] = b >> BITS;
          if (opaque) out[o + 3] = 255;
          else {
            let a = half;
            for (let i = 0, p = from + 3; i < n; i++, p += 4) a = (a + Math.imul(src[p], share[k + i])) | 0;
            out[o + 3] = a >> BITS;
          }
          o += 4;
        } else {
          for (let c = 0; c < channels; c++) {
            let v = half;
            for (let i = 0; i < n; i++) v += src[from + i * channels + c] * share[k + i];
            out[o++] = v >> BITS;
          }
        }
      }
    }
    src = out;
  }
  if (toHeight !== height || on.height !== height) {
    const mix = wholeMix(mixFor(on.height, toHeight, filter), height, on.top, on.grey);
    const { share } = mix;
    const line = toWidth * channels;
    const out = new Uint8ClampedArray(line * toHeight);
    const sum = new Int32Array(line);
    for (let y = 0; y < toHeight; y++) {
      sum.fill(mix.start[y]);
      for (let k = 0; k < mix.count[y]; k++) {
        const s = share[y * mix.stride + k];
        const from = (mix.first[y] + k) * line;
        if (!opaque) for (let i = 0; i < line; i++) sum[i] = (sum[i] + Math.imul(src[from + i], s)) | 0;
        else {
          for (let i = 0; i < line; i += 4) {
            sum[i] = (sum[i] + Math.imul(src[from + i], s)) | 0;
            sum[i + 1] = (sum[i + 1] + Math.imul(src[from + i + 1], s)) | 0;
            sum[i + 2] = (sum[i + 2] + Math.imul(src[from + i + 2], s)) | 0;
          }
        }
      }
      if (opaque) for (let i = 3; i < line; i += 4) sum[i] = 255 << BITS;
      for (let i = 0; i < line; i++) out[y * line + i] = sum[i] >> BITS;
    }
    src = out;
  }
  return src === data ? new Uint8ClampedArray(data) : (src as Uint8ClampedArray);
}

export function resize(picture: Raster, width: number, height: number, filter: Filter, on?: Backing): Raster {
  return { width, height, data: resizeBytes(picture.data, 4, picture.width, picture.height, width, height, filter, on) };
}

/** 从图里剪一块。超出图的地方是全黑、全透明。 */
export function crop(picture: Raster, left: number, top: number, right: number, bottom: number): Raster {
  const width = right - left;
  const data = new Uint8ClampedArray(width * (bottom - top) * 4);
  const x0 = Math.max(left, 0);
  const x1 = Math.min(right, picture.width);
  for (let y = Math.max(top, 0); y < Math.min(bottom, picture.height) && x1 > x0; y++) {
    data.set(picture.data.subarray((y * picture.width + x0) * 4, (y * picture.width + x1) * 4), ((y - top) * width + x0 - left) * 4);
  }
  return { width, height: bottom - top, data };
}

/** 一行一行地取，省内存。first 左边的几列用不着，不算。 */
export type RowReader = (y: number, out: Float32Array) => void;

/** 把一小块三通道的浮点数放大到 toWidth x toHeight。 */
export function enlarge(data: Float32Array, width: number, height: number, toWidth: number, toHeight: number, first = 0): RowReader {
  const across = mixFor(width, toWidth, 'bicubic');
  const down = mixFor(height, toHeight, 'bicubic');
  const line = toWidth * 3;
  const wide = new Float32Array(line * height);
  for (let y = 0; y < height; y++) {
    for (let x = first; x < toWidth; x++) {
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (let i = 0; i < across.count[x]; i++) v += data[(y * width + across.first[x] + i) * 3 + c] * across.share[x * across.stride + i];
        wide[y * line + x * 3 + c] = v;
      }
    }
  }
  return (y, out) => {
    out.fill(0);
    for (let k = 0; k < down.count[y]; k++) {
      const s = down.share[y * down.stride + k];
      const from = (down.first[y] + k) * line;
      for (let i = first * 3; i < line; i++) out[i] += wide[from + i] * s;
    }
  };
}

/** 画布上的 (x, y) 对应图里的 (a x + b y + c, d x + e y + f)。 */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** 四个点的三次插值。四个点一样大时要一点不差地还是那个数，所以写成这个次序。 */
function cubic(p: number, q: number, r: number, s: number, t: number): number {
  return q + t * (r - p + t * (2 * (p - q) + r - s + t * (q - p - r + s)));
}

/** 结果取整成 0 到 255，小数去掉。 */
const whole = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : Math.trunc(v));

/**
 * 把图铺到画布上。读出来的每个像素四个数：颜色 0 到 255，透明度 0 到 1，没有图的地方是 0。
 * opaque 是不管图自己的透明度，有图的地方都算不透明。
 */
export function warp(picture: Raster, m: Affine, width: number, opaque: boolean, first = 0): RowReader {
  return m[1] === 0 && m[3] === 0 ? warpStraight(picture, m, width, opaque, first) : warpTurned(picture, m, width, opaque, first);
}

/** 没有歪的图：原图的每一行只用横着算一次，留着给上下几行用，快得多。 */
function warpStraight({ data, width: w, height: h }: Raster, [a, , c, , e, f]: Affine, width: number, opaque: boolean, first: number): RowReader {
  // 画布上只有 x0 到 x1 这几列有图
  let x0 = first;
  while (x0 < width && a * (x0 + 0.5) + c < 0) x0++;
  let x1 = width;
  while (x1 > x0 && a * (x1 - 0.5) + c >= w) x1--;
  const near = new Int32Array(width * 4); // 每一列用到原图的哪四列
  const rest = new Float64Array(width);
  for (let x = x0; x < x1; x++) {
    const at = a * (x + 0.5) + c - 0.5;
    const i = Math.floor(at);
    rest[x] = at - i;
    for (let k = 0; k < 4; k++) near[x * 4 + k] = clamp(i - 1 + k, 0, w - 1) * 4;
  }
  const channels = opaque ? 3 : 4;
  const held = [-1, -1, -1, -1];
  const lines = held.map(() => new Float64Array(width * 4));
  const lineOf = (row: number): Float64Array => {
    const line = lines[row % 4];
    if (held[row % 4] === row) return line;
    held[row % 4] = row;
    const from = row * w * 4;
    for (let x = x0; x < x1; x++) {
      const o = x * 4;
      const i = from + near[o], j = from + near[o + 1], k = from + near[o + 2], l = from + near[o + 3], t = rest[x];
      for (let ch = 0; ch < channels; ch++) line[o + ch] = cubic(data[i + ch], data[j + ch], data[k + ch], data[l + ch], t);
    }
    return line;
  };
  return (y, out) => {
    out.fill(0);
    const at = e * (y + 0.5) + f;
    if (at < 0 || at >= h) return;
    const i = Math.floor(at - 0.5);
    const t = at - 0.5 - i;
    const row = (k: number) => lineOf(clamp(i + k, 0, h - 1));
    const p = row(-1), q = row(0), r = row(1), s = row(2);
    for (let o = x0 * 4; o < x1 * 4; o += 4) {
      out[o] = whole(cubic(p[o], q[o], r[o], s[o], t));
      out[o + 1] = whole(cubic(p[o + 1], q[o + 1], r[o + 1], s[o + 1], t));
      out[o + 2] = whole(cubic(p[o + 2], q[o + 2], r[o + 2], s[o + 2], t));
      out[o + 3] = opaque ? 1 : whole(cubic(p[o + 3], q[o + 3], r[o + 3], s[o + 3], t)) / 255;
    }
  };
}

function warpTurned({ data, width: w, height: h }: Raster, [a, b, c, d, e, f]: Affine, width: number, opaque: boolean, first: number): RowReader {
  const v = new Float64Array(4);
  return (y, out) => {
    out.fill(0);
    for (let x = first; x < width; x++) {
      const px = a * (x + 0.5) + b * (y + 0.5) + c;
      const py = d * (x + 0.5) + e * (y + 0.5) + f;
      if (px < 0 || px >= w || py < 0 || py >= h) continue;
      const i = Math.floor(px - 0.5);
      const j = Math.floor(py - 0.5);
      const x0 = clamp(i - 1, 0, w - 1) * 4, x1 = clamp(i, 0, w - 1) * 4, x2 = clamp(i + 1, 0, w - 1) * 4, x3 = clamp(i + 2, 0, w - 1) * 4;
      for (let ch = 0; ch < (opaque ? 3 : 4); ch++) {
        for (let k = 0; k < 4; k++) {
          const from = clamp(j - 1 + k, 0, h - 1) * w * 4 + ch;
          v[k] = cubic(data[from + x0], data[from + x1], data[from + x2], data[from + x3], px - 0.5 - i);
        }
        out[x * 4 + ch] = whole(cubic(v[0], v[1], v[2], v[3], py - 0.5 - j));
      }
      out[x * 4 + 3] = opaque ? 1 : out[x * 4 + 3] / 255;
    }
  };
}
