// 把图融进底色，一行一行地画。普通的图四边淡出，后面垫一层原图颜色的光晕；抠出来的主体直接放在底色上。
import type { Side } from './analyse.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './canvas.ts';
import type { RGB } from './colour.ts';
import type { Placement } from './layout.ts';
import { boxBlur, clamp, roundEven, smooth } from './numbers.ts';
import type { Recipe } from './recipe.ts';
import { enlarge, type Affine, type Raster, type RowReader } from './resample.ts';

/** 这一次要画的画面。 */
export interface View {
  /** 整张画布画出来是多大，和画布的比例。 */
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** 只会画到这几行。 */
  readonly from: number;
  readonly to: number;
  /** 画出来的 (x, y) 离图的左边、上边多远，画布像素。 */
  readonly distance: Affine;
  /** 图在画布上多宽多高。 */
  readonly across: number;
  readonly down: number;
}

/** picture 是铺好的一行图，每个像素四个数；out 每个像素三个数。 */
export type Paint = (y: number, picture: Float32Array, out: Float32Array) => void;

const MIDDLE = CANVAS_HEIGHT / 2;

/** 图的四边在画布的哪儿。没有算歪了多少。 */
function edgesOf({ across, down }: View, { fromX, fromY, toX, toY, scale }: Placement): Readonly<Record<Side, number>> {
  const left = toX - fromX * scale;
  const top = toY - fromY * scale;
  return { left, right: left + across, top, bottom: top + down };
}

function fillWith(colour: RGB, out: Float32Array): void {
  for (let i = 0; i < out.length; i += 3) {
    out[i] = colour[0];
    out[i + 1] = colour[1];
    out[i + 2] = colour[2];
  }
}

/** 左边的淡出到这里为止，再往右图就全显出来了。 */
export const fadeEnd = (p: Placement) => (p.kind === 'face' ? p.left - 30 : CANVAS_WIDTH * 0.8);

/** 左边的淡出从画布的哪儿到哪儿。图不够宽时窄一点。 */
export function leftFade({ placement: p, fade }: Recipe): [from: number, to: number] {
  const pictureLeft = p.toX - p.fromX * p.scale;
  const from = Math.max(pictureLeft, fadeEnd(p) - fade);
  return [from, Math.max(fadeEnd(p), from + (p.kind === 'face' && p.left < pictureLeft ? 75 : 140))];
}

const glowFrom = (p: Placement) => Math.max(p.left - 640, 0);

/** 从第几列开始才有图。左边全是底色，不用算，差不多能省一半时间。 */
export function firstColumn(view: View, recipe: Recipe, cut: boolean): number {
  const { placement: p, shadow } = recipe;
  let from = Math.min(leftFade(recipe)[0], glowFrom(p));
  if (cut) from = p.rotation || shadow ? 0 : edgesOf(view, p).left;
  return clamp(Math.floor(from * view.scale) - 1, 0, view.width);
}

/** 普通的图。hues 是整张图缩成 48 像素宽，tint 是从图里取的浅色。 */
export function paintFaded(view: View, recipe: Recipe, hues: Raster, tint: RGB, first: number): Paint {
  const { placement: p, base, whiteText, flat } = recipe;
  const { width, scale, across, down, distance: [a, b, c, d, e, f] } = view;
  const edges = edgesOf(view, p);
  const face = p.kind === 'face';
  const straight = p.rotation === 0;
  const [fadeFrom, fadeTo] = leftFade(recipe);
  const glowStart = glowFrom(p);
  /** 主体离图的边还有多远，边上就淡出多宽。 */
  const room = (free: number) => clamp(free * 0.8, p.tight ? 32 : 60, 260);

  // 只和哪一列有关的先算好
  const at = Float64Array.from({ length: width }, (_, x) => (x + 0.5) / scale);
  const rightEdge = at.map((x) => (straight && edges.right < CANVAS_WIDTH - 1 ? smooth(0, room(edges.right - p.right), edges.right - x) : 1));
  const keep = new Float64Array(width); // 光晕自己的颜色留多少
  const added = new Float64Array(width * 3); // 再加上多少别的颜色
  const cutOff = face && p.right > edges.right + 10; // 脸被图的右边切掉一半，别把半张脸的颜色往外拖
  for (let x = first; x < width; x++) {
    // 往文字那边，光晕变成浅色；图的右边外面也变浅，纯色边的图就接着铺那种颜色
    const words = whiteText ? 0 : 0.75 * smooth(CANVAS_WIDTH * 0.95, face ? p.left - 80 : CANVAS_WIDTH * 0.74, at[x]);
    const from = edges.right - room(edges.right - p.right) * 0.9;
    let outside = 0;
    if (flat) outside = smooth(from, edges.right + 10, at[x]);
    else if (edges.right < CANVAS_WIDTH - 1) outside = smooth(from, edges.right + (cutOff ? 15 : 120), at[x]) * (cutOff ? 1 : 0.85);
    const beyond = flat ?? tint;
    keep[x] = (1 - words) * (1 - outside);
    for (let ch = 0; ch < 3; ch++) added[x * 3 + ch] = tint[ch] * words * (1 - outside) + beyond[ch] * outside;
  }
  const glow = glowRows(view, hues, first);
  const light = new Float32Array(width * 3);

  return (y, picture, out) => {
    fillWith(base, out);
    glow(y, light);
    const level = (y + 0.5) / scale;
    const off = Math.abs(level - MIDDLE);
    const bend = (off / 900) ** 2 * 420; // 淡出的边是弯的，离中线越远越靠右
    const glowing = 0.9 * Math.exp(-((Math.max(off - Math.max(320, down * 0.4), 0) / 420) ** 2));
    let rowEdge = 1;
    if (straight && edges.top > 1) rowEdge *= smooth(0, room(MIDDLE - 130 - edges.top), level - edges.top);
    if (straight && edges.bottom < CANVAS_HEIGHT - 1) rowEdge *= smooth(0, room(edges.bottom - MIDDLE - 130), edges.bottom - level);
    for (let x = first; x < width; x++) {
      const i = x * 3;
      let r = base[0], g = base[1], bl = base[2];
      const k = glowing * smooth(glowStart, p.left + 80, at[x] - bend * 1.2);
      if (k > 0) {
        r += (light[i] * keep[x] + added[i] - r) * k;
        g += (light[i + 1] * keep[x] + added[i + 1] - g) * k;
        bl += (light[i + 2] * keep[x] + added[i + 2] - bl) * k;
      }
      let m = picture[x * 4 + 3];
      if (m > 0) {
        m *= rowEdge * rightEdge[x] * smooth(fadeFrom, fadeTo, at[x] - bend);
        if (!straight) {
          const px = a * (x + 0.5) + b * (y + 0.5) + c;
          const py = d * (x + 0.5) + e * (y + 0.5) + f;
          m *= smooth(0, 150, px) * smooth(0, 150, across - px) * smooth(0, 150, py) * smooth(0, 150, down - py);
        }
        r += (picture[x * 4] - r) * m;
        g += (picture[x * 4 + 1] - g) * m;
        bl += (picture[x * 4 + 2] - bl) * m;
      }
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = bl;
    }
  };
}

/** 光晕：原图的颜色糊成一片。图的右边外面，把颜色左右翻过来接着铺。 */
function glowRows({ width, height, scale, distance: [a, b, c, d, e, f], across, down }: View, hues: Raster, first: number): RowReader {
  const step = Math.max(1, roundEven(16 * scale));
  const columns = Math.ceil(width / step);
  const rows = Math.ceil(height / step);
  const data = new Float32Array(columns * rows * 3);
  for (let j = 0, o = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const x = i * step + 0.5;
      const y = j * step + 0.5;
      const px = (a * x + b * y + c) / across;
      const py = (d * x + e * y + f) / down;
      const hx = clamp((px > 1 ? clamp(2 - px, 0, 1) : px) * hues.width - 0.5, 0, hues.width - 1.001);
      const hy = clamp(py * hues.height - 0.5, 0, hues.height - 1.001);
      const x0 = Math.floor(hx), y0 = Math.floor(hy), wx = hx - x0, wy = hy - y0;
      const at = (y0 * hues.width + x0) * 4;
      const below = at + hues.width * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = hues.data[at + ch] * (1 - wx) + hues.data[at + 4 + ch] * wx;
        const bottom = hues.data[below + ch] * (1 - wx) + hues.data[below + 4 + ch] * wx;
        data[o++] = top * (1 - wy) + bottom * wy;
      }
    }
  }
  const radius = Math.max(2, roundEven((100 * scale) / step));
  const soft = boxBlur(boxBlur(data, columns, rows, 3, radius), columns, rows, 3, radius);
  return enlarge(soft, columns, rows, width, height, first);
}

/** 抠出来的主体。touching 是主体在图的哪几边被切断，那几边要淡出。 */
export function paintCutout(view: View, { placement: p, base, shadow }: Recipe, touching: readonly Side[], read: RowReader, first: number): Paint {
  const { width, across, down, distance: [a, b, c, d, e, f] } = view;
  const edges = edgesOf(view, p);
  // 切口正好在画布的边上，就不用淡出
  const soften = {
    left: touching.includes('left') && edges.left > 1,
    right: touching.includes('right') && edges.right < CANVAS_WIDTH - 1,
    top: touching.includes('top') && edges.top > 1,
    bottom: touching.includes('bottom') && edges.bottom < CANVAS_HEIGHT - 1,
  };
  const shade = shadow ? shadowRows(view, read) : undefined;

  return (y, picture, out) => {
    fillWith(base, out);
    const dark = shade?.(y);
    for (let x = first; x < width; x++) {
      const i = x * 3;
      let r = base[0], g = base[1], bl = base[2];
      if (dark) {
        r += (84 - r) * dark[x];
        g += (98 - g) * dark[x];
        bl += (124 - bl) * dark[x];
      }
      let m = picture[x * 4 + 3];
      if (m > 0) {
        const px = a * (x + 0.5) + b * (y + 0.5) + c;
        const py = d * (x + 0.5) + e * (y + 0.5) + f;
        if (soften.left) m *= smooth(0, 130, px);
        if (soften.right) m *= smooth(0, 130, across - px);
        if (soften.top) m *= smooth(0, 130, py);
        if (soften.bottom) m *= smooth(0, 130, down - py);
        r += (picture[x * 4] - r) * m;
        g += (picture[x * 4 + 1] - g) * m;
        bl += (picture[x * 4 + 2] - bl) * m;
      }
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = bl;
    }
  };
}

/** 主体外面的一圈淡阴影，往下错开一点。 */
function shadowRows({ width, height, scale, from, to }: View, read: RowReader): (y: number) => Float32Array {
  const lower = roundEven(8 * scale);
  const radius = Math.max(1, roundEven(16 * scale));
  const top = Math.max(0, from - 3 * radius);
  const rows = Math.min(height, to + 3 * radius) - top;
  let shade = new Float32Array(rows * width);
  const pixel = new Float32Array(width * 4);
  for (let y = 0; y < rows; y++) {
    read(Math.max(0, top + y - lower), pixel);
    for (let x = 0; x < width; x++) shade[y * width + x] = pixel[x * 4 + 3];
  }
  for (let i = 0; i < 3; i++) shade = boxBlur(shade, width, rows, 1, radius) as Float32Array<ArrayBuffer>;
  shade.forEach((v, i) => (shade[i] = clamp(v, 0, 1) * 0.42));
  return (y) => shade.subarray((y - top) * width, (y - top + 1) * width);
}
