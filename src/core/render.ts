// 合成：照配方把图画到画布上。预览只画中间一条，导出画整张，走的是同一段代码。
import type { Cutout } from './analyse.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './canvas.ts';
import { livelyTint, type RGB } from './colour.ts';
import type { Placement } from './layout.ts';
import { clamp, roundEven } from './numbers.ts';
import { firstColumn, paintCutout, paintFaded, type View } from './paint.ts';
import type { Recipe } from './recipe.ts';
import { resize, warp, type Affine, type Raster } from './resample.ts';
import { BAND, veilFor, type Veil } from './veil.ts';

export interface DrawOptions {
  /** 只画正中间这么高的一条，画布像素。不写就画整张。 */
  readonly strip?: number;
  /** 拖动时用：缩小过的原图只留几档，每一档只缩一次，画得快，细看会糙一点。 */
  readonly quick?: boolean;
}

/** scale 是画出来的图和画布的比例，1 就是 3000 x 2183。 */
export type Draw = (recipe: Recipe, scale: number, options?: DrawOptions) => Raster;

/** 同一张图反复画时用同一个，缩小过的原图留着不用重算。cutout 是 analyse 得到的那个。 */
export function createRenderer(picture: Raster, cutout?: Cutout): Draw {
  // 网页的 ImageData 用 { ...picture } 抄不出宽高，要一个个写
  const source: Raster = cutout ? { width: picture.width, height: picture.height, data: withAlpha(picture, cutout.alpha) } : picture;
  const hues = resize(picture, 48, Math.max(4, roundEven((48 * picture.height) / picture.width)), 'box');
  const halves = [source];
  /** 最近缩出来的几种大小。只看头和整张放进去的大小不一样，来回换时不用重新缩。 */
  const recent: Raster[] = [];

  /** 先缩到比要画的大一点，再铺上去，才不会有锯齿。 */
  const reduced = (shrink: number, quick: boolean): Raster => {
    if (shrink >= 0.7) return source;
    if (quick) {
      const level = Math.max(0, Math.floor(Math.log2(0.9 / shrink)));
      while (halves.length <= level) {
        const last = halves[halves.length - 1];
        halves.push(resize(last, Math.ceil(last.width / 2), Math.ceil(last.height / 2), 'box'));
      }
      return halves[level];
    }
    const k = Math.max(shrink / 0.9, 0.02);
    const width = Math.max(1, roundEven(source.width * k));
    const height = Math.max(1, roundEven(source.height * k));
    let small = recent.find((r) => r.width === width && r.height === height);
    if (!small) {
      small = resize(source, width, height, 'lanczos');
      recent.push(small);
      if (recent.length > 3) recent.shift();
    }
    return small;
  };

  return (recipe, scale, { strip = CANVAS_HEIGHT, quick = false } = {}) => {
    const { placement, base } = recipe;
    const width = roundEven(CANVAS_WIDTH * scale);
    const height = roundEven(CANVAS_HEIGHT * scale);
    const middle = CANVAS_HEIGHT / 2;
    const from = clamp(Math.floor((middle - strip / 2) * scale), 0, (height >> 1) - 1);
    const to = height - from;
    const bandFrom = roundEven((middle - BAND) * scale);
    const bandTo = roundEven((middle + BAND) * scale);
    const band = bandTo - bandFrom;

    const small = reduced(placement.scale * scale, quick);
    const matrix = matrixFor(placement, picture, small, scale);
    const across = picture.width * placement.scale;
    const down = picture.height * placement.scale;
    const [kx, ky] = [across / small.width, down / small.height];
    const distance: Affine = [matrix[0] * kx, matrix[1] * kx, matrix[2] * kx, matrix[3] * ky, matrix[4] * ky, matrix[5] * ky];
    const view: View = { width, height, scale, from: Math.min(from, bandFrom), to: Math.max(to, bandTo), distance, across, down };

    // 先画中间一条：光晕用什么颜色、补多少淡，都从这一条量出来
    const first = firstColumn(view, recipe, cutout !== undefined);
    const read = warp(small, matrix, width, !cutout, first);
    const pixels = new Float32Array(band * width * 4);
    const row = (buffer: Float32Array, y: number, channels: number) => buffer.subarray(y * width * channels, (y + 1) * width * channels);
    for (let y = 0; y < band; y++) read(bandFrom + y, row(pixels, y, 4));
    const tint = recipe.whiteText ? base : tintOf(pixels, width, scale);
    const paint = cutout ? paintCutout(view, recipe, cutout.touching, read, first) : paintFaded(view, recipe, hues, tint, first);
    const painted = new Float32Array(band * width * 3);
    for (let y = 0; y < band; y++) paint(bandFrom + y, row(pixels, y, 4), row(painted, y, 3));
    const veil = veilFor({ data: painted, width, height: band, top: bandFrom, first }, recipe, tint, scale);

    const data = new Uint8ClampedArray(width * (to - from) * 4);
    const finish = finisher(veil, base, first, width);
    const pixel = new Float32Array(width * 4);
    const line = new Float32Array(width * 3);
    for (let y = from; y < to; y++) {
      const out = data.subarray((y - from) * width * 4, (y - from + 1) * width * 4);
      if (y >= bandFrom && y < bandTo) finish(row(painted, y - bandFrom, 3), out);
      else {
        read(y, pixel);
        paint(y, pixel, line);
        finish(line, out);
      }
    }
    return { width, height: to - from, data };
  };
}

/** 颜色照原图，透明度换成"有多少属于主体"。 */
function withAlpha(picture: Raster, alpha: Float32Array): Uint8ClampedArray {
  const data = new Uint8ClampedArray(picture.data);
  for (let i = 0; i < alpha.length; i++) data[i * 4 + 3] = Math.trunc(alpha[i] * 255);
  return data;
}

/** 画出来的 (x, y) 对应缩小过的原图的哪一点。 */
function matrixFor({ fromX, fromY, toX, toY, scale: enlarged, rotation }: Placement, picture: Raster, small: Raster, scale: number): Affine {
  const kx = small.width / picture.width;
  const ky = small.height / picture.height;
  const size = (enlarged / kx) * scale;
  const angle = (rotation * Math.PI) / 180;
  const c = Math.cos(angle) / size;
  const d = Math.sin(angle) / size;
  const x = toX * scale;
  const y = toY * scale;
  return [c, -d, fromX * kx - c * x + d * y, d, c, fromY * ky - d * x - c * y];
}

/** 中间这一条的右半边，图里最鲜艳的那种颜色的浅色版。 */
function tintOf(pixels: Float32Array, width: number, scale: number): RGB {
  const colours: number[] = [];
  let count = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] <= 0.5 || (((i / 4) % width) + 0.5) / scale <= CANVAS_WIDTH / 2) continue;
    if (count++ % 7 === 0) colours.push(pixels[i], pixels[i + 1], pixels[i + 2]);
  }
  return count > 200 ? livelyTint(colours) : [255, 255, 255];
}

/** 最后一步：补淡，变成整数。被补淡的地方颜色稍微提鲜一点，免得发灰。 */
function finisher({ amount, colour }: Veil, base: RGB, first: number, width: number): (line: Float32Array, out: Uint8ClampedArray) => void {
  const write = (line: Float32Array, out: Uint8ClampedArray, from: number, to: number) => {
    for (let x = from; x < to; x++) {
      const i = x * 3;
      const o = x * 4;
      const k = amount[x];
      const grey = (line[i] + line[i + 1] + line[i + 2]) / 3;
      const vivid = 1 + 0.35 * k;
      for (let ch = 0; ch < 3; ch++) out[o + ch] = Math.floor(clamp(grey + (line[i + ch] - grey) * vivid, 0, 255) * (1 - k) + colour[ch] * k + 0.5);
      out[o + 3] = 255;
    }
  };
  // 左边全是底色，每一行都一样，只算一次
  const plain = new Uint8ClampedArray(first * 4);
  write(new Float32Array(first * 3).map((_, i) => base[i % 3]), plain, 0, first);
  return (line, out) => {
    out.set(plain);
    write(line, out, first, width);
  };
}
