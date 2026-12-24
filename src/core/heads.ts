// 认头：把图缩成模型要的样子，再把模型给的一串数读成一个个框。模型在哪儿跑，这里不管。
import { clamp, roundEven } from './numbers.ts';
import { resize, type Raster } from './resample.ts';

/** 一个框，都是占图的几分之几。 */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** 有几成把握，0 到 1。 */
  readonly score: number;
}

/** 几遍都看到的同一个头，合成一个。 */
export interface Sighting extends Box {
  /** 几遍的把握加起来。 */
  readonly total: number;
  readonly times: number;
}

/**
 * 认头的模型。planes 是红、绿、蓝三层，0 到 1，每层 width x height，宽高都是 32 的倍数。
 * 返回 5 行，每行 n 个数：n 个框的中间 x、中间 y、宽、高（像素）、把握。
 */
export type HeadModel = (planes: Float32Array, width: number, height: number) => Promise<Float32Array>;

/** 看一遍：四周留灰边，连边一共是图的 wide 倍大，再缩放到最长边 size 像素。 */
export interface Look {
  readonly wide: number;
  readonly size: number;
  /** 一共最多看这么多像素，太多了慢。 */
  readonly most?: number;
}

/** 留宽边是找占满画面的大头，放大了看是找小头。 */
export const USUAL_LOOKS: readonly Look[] = [
  { wide: 3, size: 640 },
  { wide: 1.5, size: 640 },
  { wide: 1, size: 640 },
  { wide: 1, size: 1280 },
];
/** 最细的一遍，也最慢。前面几遍没看准，才用它。3:4 的图正好用满，再方一点的就看得小一点。 */
export const CLOSE_LOOK: Look = { wide: 1, size: 2560, most: 2560 * 1920 };

const GREY = 114;
const STEP = 32;
const LEAST_SCORE = 0.12;
const LEAST_PIXELS = 8;

export const widthOf = (b: Box) => b.right - b.left;
export const heightOf = (b: Box) => b.bottom - b.top;
export const middleOf = (b: Box) => (b.left + b.right) / 2;

/** 两个框重叠的部分，占它们合起来的几成。 */
export function overlap(a: Box, b: Box): number {
  const shared = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return shared / (widthOf(a) * heightOf(a) + widthOf(b) * heightOf(b) - shared + 1e-9);
}

/** 框住同一个东西的，只留把握最大的。重叠超过 most 就算同一个。 */
export function withoutRepeats<T extends Box>(boxes: readonly T[], most: number): T[] {
  const kept: T[] = [];
  for (const box of boxes.toSorted((a, b) => b.score - a.score)) if (kept.every((k) => overlap(k, box) <= most)) kept.push(box);
  return kept;
}

/**
 * 看一遍，返回看到的头。
 * 模型对拿不准的头很敏感，图在灰底上差半个像素，把握就能差一倍。所以连缩放带取整都和当初试的时候一样。
 */
export async function lookForHeads(picture: Raster, { wide, size, most = Infinity }: Look, model: HeadModel): Promise<Box[]> {
  const { width: W, height: H } = picture;
  const side = roundEven(Math.max(W, H) * wide);
  const on = wide === 1 ? { width: W, height: H, left: 0, top: 0, grey: GREY } : { width: side, height: side, left: (side - W) >> 1, top: (side - H) >> 1, grey: GREY };
  const k = Math.min(size / side, Math.sqrt(most / (on.width * on.height)));
  const w = Math.max(1, roundEven(on.width * k));
  const h = Math.max(1, roundEven(on.height * k));
  const { data } = resize(picture, w, h, k > 1 ? 'bilinear' : 'lanczos', on);
  const across = Math.ceil(w / STEP) * STEP;
  const down = Math.ceil(h / STEP) * STEP;
  const layer = across * down;
  const planes = new Float32Array(3 * layer).fill(GREY / 255);
  for (let y = 0, i = 0; y < h; y++) {
    for (let at = y * across, end = at + w; at < end; at++, i += 4) {
      planes[at] = data[i] / 255;
      planes[at + layer] = data[i + 1] / 255;
      planes[at + 2 * layer] = data[i + 2] / 255;
    }
  }

  const out = await model(planes, across, down);
  const n = out.length / 5;
  const shareX = (x: number) => clamp(((x / w) * on.width - on.left) / W, 0, 1);
  const shareY = (y: number) => clamp(((y / h) * on.height - on.top) / H, 0, 1);
  const seen: Box[] = [];
  for (let i = 0; i < n; i++) {
    const score = out[4 * n + i];
    if (score >= LEAST_SCORE) seen.push({ left: out[i] - out[2 * n + i] / 2, top: out[n + i] - out[3 * n + i] / 2, right: out[i] + out[2 * n + i] / 2, bottom: out[n + i] + out[3 * n + i] / 2, score });
  }
  return withoutRepeats(seen, 0.5)
    .map((b) => ({ left: shareX(b.left), top: shareY(b.top), right: shareX(b.right), bottom: shareY(b.bottom), score: b.score }))
    .filter((b) => likely(b, picture));
}

/** 太小的、太扁太长的、把整张图当成一个头的，都不要。 */
function likely(box: Box, { width, height }: Raster): boolean {
  const w = widthOf(box) * width;
  const h = heightOf(box) * height;
  if (w < LEAST_PIXELS || h < LEAST_PIXELS) return false;
  if (w > 0.97 * width && h > 0.97 * height && box.score < 0.6) return false;
  return w / h > 0.4 && w / h < 2.6;
}

/** 几遍看到的合起来：同一个头的框取平均，把握大的多算。 */
export function gather(boxes: readonly Box[]): Sighting[] {
  let rest = boxes.toSorted((a, b) => b.score - a.score);
  const out: Sighting[] = [];
  while (rest.length > 0) {
    const [first] = rest;
    const same = rest.filter((b) => b === first || overlap(first, b) > 0.3);
    rest = rest.filter((b) => !same.includes(b));
    const total = same.reduce((sum, b) => sum + b.score ** 3, 0);
    const mean = (side: 'left' | 'top' | 'right' | 'bottom') => same.reduce((sum, b) => sum + b[side] * b.score ** 3, 0) / total;
    out.push({ left: mean('left'), top: mean('top'), right: mean('right'), bottom: mean('bottom'), score: first.score, total: same.reduce((sum, b) => sum + b.score, 0), times: same.length });
  }
  return out;
}
