// 收拾刚读进来的图：找黑边，转 90 度，左右翻转，垫白底。
import { percentile } from './numbers.ts';
import { isOpaque, resizeBytes, type Raster } from './resample.ts';

/** 图里的一块，像素：左、上、右、下。 */
export type Box = readonly [left: number, top: number, right: number, bottom: number];

/**
 * 视频截图四周常有黑边，返回去掉黑边以后剩下的那一块，没有黑边就是整张。
 * 要整行（列）又黑又匀，而且到头的地方猛地变亮，才算黑边。暗角是慢慢变黑的，不算。
 */
export function withoutBars({ data, width: W, height: H }: Raster): Box {
  const grey = new Uint8ClampedArray(W * H);
  for (let i = 0, p = 0; i < grey.length; i++, p += 4) {
    // 透明的地方不算黑
    grey[i] = data[p + 3] < 255 ? 255 : (data[p] * 19595 + data[p + 1] * 38470 + data[p + 2] * 7471 + 0x8000) >> 16;
  }
  const w = Math.min(W, 1200);
  const h = Math.min(H, 1200);
  const small = resizeBytes(grey, 1, W, H, w, h, 'bicubic');

  /** 从一边往里数，黑边有几行。line 取第几行。 */
  const deep = (count: number, line: (i: number) => Float32Array): number => {
    const level = (i: number, share: number) => percentile(line(i), share);
    let n = 0;
    while (n < count * 0.25 && level(n, 98) < 20 && unevenness(line(n)) < 4) n++;
    if (n < 2 || n >= count * 0.25) return 0;
    return level(Math.min(n + 2, count - 1), 90) - level(Math.max(n - 3, 0), 90) >= 14 ? n + 1 : 0;
  };
  const row = (y: number) => Float32Array.from(small.subarray(y * w, (y + 1) * w));
  const column = (x: number) => Float32Array.from({ length: h }, (_, y) => small[y * w + x]);
  const across = (n: number) => Math.round((n * W) / w);
  const down = (n: number) => Math.round((n * H) / h);
  return [
    across(deep(w, column)),
    down(deep(h, row)),
    W - across(deep(w, (i) => column(w - 1 - i))),
    H - down(deep(h, (i) => row(h - 1 - i))),
  ];
}

/** 标准差。 */
function unevenness(values: Float32Array): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

/** 按 from 说的位置，一个像素一个像素地搬。 */
function rearranged({ data, width: W, height: H }: Raster, width: number, height: number, from: (x: number, y: number) => number): Raster {
  const old = new Uint32Array(data.buffer, data.byteOffset, W * H);
  const moved = new Uint32Array(W * H);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) moved[i] = old[from(x, y)];
  return { width, height, data: new Uint8ClampedArray(moved.buffer) };
}

/** 顺时针转 90 度。 */
export function turnRight(picture: Raster): Raster {
  const { width: W, height: H } = picture;
  return rearranged(picture, H, W, (x, y) => (H - 1 - x) * W + y);
}

/** 透明的地方垫上白的。不透明的图原样还回去。 */
export function onWhite(picture: Raster): Raster {
  const { data, width, height } = picture;
  if (isOpaque(data)) return picture;
  const solid = new Uint8ClampedArray(data.length).fill(255);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    for (let c = 0; c < 3; c++) solid[i + c] = (data[i + c] * alpha + 255 * (255 - alpha)) / 255;
  }
  return { width, height, data: solid };
}

/** 左右翻转。 */
export function mirror(picture: Raster): Raster {
  const { width: W, height: H } = picture;
  return rearranged(picture, W, H, (x, y) => y * W + W - 1 - x);
}
