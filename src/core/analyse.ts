// 看图本身的特点：是不是透明图、四边是不是同一种颜色、主体占哪一块、哪里最显眼。每张图只用算一次。
import { toLab, type RGB } from './colour.ts';
import { boxBlur, clamp, indexOfMax, percentile, roundEven } from './numbers.ts';
import { resize, resizeBytes, type Raster } from './resample.ts';

export type Side = 'left' | 'right' | 'top' | 'bottom';

/** 透明图，或者四边是同一种浅色的图：主体和底能分开，不用淡出，直接放在底色上。 */
export interface Cutout {
  readonly reason: 'transparent' | 'plain';
  /** 每个像素有多少属于主体，0 到 1。 */
  readonly alpha: Float32Array;
  /** 主体的范围，像素：左、上、右、下。 */
  readonly box: readonly [number, number, number, number];
  /** 范围里有几成是主体。花枝这种空隙多的形状很低。 */
  readonly density: number;
  /** 主体里最热闹的地方，像素。 */
  readonly core: readonly [number, number];
  /** 主体在图的哪几边被切断。 */
  readonly touching: readonly Side[];
}

export interface Analysis {
  /** 四边最多的那种颜色，和它占四边的几成。 */
  readonly border: { readonly colour: RGB; readonly share: number };
  readonly cutout?: Cutout;
  /** 整张图缩成 64 x 64，取深色底时用。 */
  readonly overview: Raster;
}

/** 全透明的图，里面什么都没有。 */
export class AllClear extends Error {
  constructor() {
    super('这张图是全透明的，里面没有东西。');
  }
}

export function analyse(picture: Raster): Analysis {
  const { data, width, height } = picture;
  let clear = 0;
  let most = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 127.5) clear++;
    if (data[i] > most) most = data[i];
  }
  if (most < 0.05 * 255) throw new AllClear();

  const border = borderColour(picture);
  const overview = resize(picture, 64, 64, 'box');
  let reason: Cutout['reason'];
  let alpha: Float32Array;
  if (clear / (width * height) > 0.02) {
    reason = 'transparent';
    alpha = new Float32Array(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3] / 255;
  } else if (border.share > 0.55 && Math.min(...border.colour) > 200) {
    reason = 'plain';
    alpha = withoutBackground(picture, border.colour);
  } else {
    return { border, overview };
  }

  let [x0, y0, x1, y1, count] = [width, height, 0, 0, 0];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (alpha[i] <= 0.5) continue;
      count++;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < y0) y0 = y;
      if (y >= y1) y1 = y + 1;
    }
  }
  if (count <= 50) return { border, overview }; // 去掉底色以后什么都不剩，当普通的图处理
  const box = [x0, y0, x1, y1] as const;
  const cutout: Cutout = { reason, alpha, box, density: count / ((x1 - x0) * (y1 - y0)), core: busiestPart(picture, alpha, box), touching: cutSides(alpha, width, height) };
  return { border, overview, cutout };
}

function borderColour(picture: Raster): Analysis['border'] {
  const width = 200;
  const height = Math.max(8, roundEven((200 * picture.height) / picture.width));
  const { data } = resize(picture, width, height, 'bilinear');
  const deep = 3;
  const ring: RGB[] = [];
  const take = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) ring.push([data[(y * width + x) * 4], data[(y * width + x) * 4 + 1], data[(y * width + x) * 4 + 2]]);
  };
  take(0, 0, width, deep);
  take(0, height - deep, width, height);
  take(0, 0, deep, height);
  take(width - deep, 0, width, height);

  const groups = new Map<number, RGB[]>(); // 差不多的颜色算一种
  for (const c of ring) {
    const key = (c[0] >> 3) * 1024 + (c[1] >> 3) * 32 + (c[2] >> 3);
    const group = groups.get(key);
    if (group) group.push(c);
    else groups.set(key, [c]);
  }
  const [, most] = [...groups].sort(([a, m], [b, n]) => n.length - m.length || a - b)[0];
  const middle = [0, 1, 2].map((ch) => percentile(Float64Array.from(most, (c) => c[ch]), 50));
  const same = ring.filter((c) => c.every((v, ch) => Math.abs(v - middle[ch]) <= 10)).length;
  return { colour: [Math.trunc(middle[0]), Math.trunc(middle[1]), Math.trunc(middle[2])], share: same / ring.length };
}

/** 去掉纯色底：从四边往里找相连的同色区域。先在小图上找，再回到原图上把边修细。 */
function withoutBackground(picture: Raster, colour: RGB): Float32Array {
  const { data, width: W, height: H } = picture;
  const near = 16;
  const far = (d: ArrayLike<number>, i: number) => Math.max(Math.abs(d[i] - colour[0]), Math.abs(d[i + 1] - colour[1]), Math.abs(d[i + 2] - colour[2]));

  const s = Math.min(1, 700 / Math.max(W, H));
  const small = resize(picture, roundEven(W * s), roundEven(H * s), 'bilinear');
  const { width: w, height: h } = small;
  const ground = new Uint8Array(w * h);
  const todo: number[] = [];
  const visit = (i: number) => {
    if (ground[i] || far(small.data, i * 4) > near) return;
    ground[i] = 255;
    todo.push(i);
  };
  for (let x = 0; x < w; x++) (visit(x), visit((h - 1) * w + x));
  for (let y = 0; y < h; y++) (visit(y * w), visit(y * w + w - 1));
  for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
    const x = i % w;
    if (x > 0) visit(i - 1);
    if (x < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i < w * (h - 1)) visit(i + w);
  }

  const large = resizeBytes(ground, 1, w, h, W, H, 'bilinear');
  // 底色不是白的时候，被树枝、手臂围住的同色小块也去掉。纯白的不去，免得把白衣服挖掉。
  const holes = Math.min(...colour) < 245;
  const alpha = new Float32Array(W * H);
  for (let i = 0; i < alpha.length; i++) {
    const g = large[i] / 255;
    const d = far(data, i * 4);
    let a = 1;
    if (g > 0.98) a = 0;
    else if (g >= 0.02) a = clamp(Math.max((d - near * 0.4) / (near * 1.2), 1 - g * 1.02), 0, 1);
    alpha[i] = holes ? Math.min(a, clamp((d - 6) / 18, 0, 1)) : a;
  }
  return alpha;
}

function cutSides(alpha: Float32Array, width: number, height: number): Side[] {
  const deep = Math.max(2, roundEven(Math.min(width, height) * 0.01));
  const filled = (x0: number, y0: number, x1: number, y1: number) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (alpha[y * width + x] > 0.5) n++;
    return n / ((x1 - x0) * (y1 - y0)) > 0.08;
  };
  const sides: [Side, boolean][] = [
    ['left', filled(0, 0, deep, height)],
    ['right', filled(width - deep, 0, width, height)],
    ['top', filled(0, 0, width, deep)],
    ['bottom', filled(0, height - deep, width, height)],
  ];
  return sides.filter(([, cut]) => cut).map(([side]) => side);
}

/** 每个像素的 CIELAB，每三个数一个像素。 */
export function labOf({ data, width, height }: Raster): Float32Array {
  const lab = new Float32Array(width * height * 3);
  for (let i = 0, o = 0; o < lab.length; i += 4, o += 3) lab.set(toLab(data[i], data[i + 1], data[i + 2]), o);
  return lab;
}

const distance = (a: ArrayLike<number>, b: ArrayLike<number>, i: number) => Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);

function busiestPart(picture: Raster, alpha: Float32Array, [x0, y0, x1, y1]: Cutout['box']): [number, number] {
  const step = Math.max(1, Math.floor(Math.max(picture.width, picture.height) / 200));
  const w = Math.ceil(picture.width / step);
  const h = Math.ceil(picture.height / step);
  const lab = labOf(resize(picture, w, h, 'box'));
  const soft = boxBlur(lab, w, h, 3, 2);
  const detail = new Float32Array(w * h);
  let total = 0;
  let level = 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      if (alpha[(y * picture.width + x) * step] > 0.3) detail[i] = distance(lab, soft, i * 3);
      total += detail[i];
      level += detail[i] * y;
    }
  }
  const best = indexOfMax(boxBlur(detail, w, h, 1, Math.max(2, roundEven((Math.min(x1 - x0, y1 - y0) * 0.2) / step))));
  return [(best % w) * step, (Math.floor(best / w) * 0.5 + (0.5 * level) / Math.max(total, 1e-6)) * step];
}

/** 不靠识别，找一处最显眼的地方：颜色和周围差别大、细节多、离中间不太远。返回占图的几分之几。 */
export function salientPoint(picture: Raster): { x: number; y: number } {
  const s = 160 / Math.max(picture.width, picture.height);
  const w = Math.max(8, roundEven(picture.width * s));
  const h = Math.max(8, roundEven(picture.height * s));
  const lab = labOf(resize(picture, w, h, 'box'));
  const n = w * h;

  // 四边最常见的六种颜色当作背景
  const deep = Math.max(2, roundEven(Math.min(w, h) * 0.06));
  const groups = new Map<number, { count: number; sum: [number, number, number] }>();
  let ring = 0;
  const take = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++, ring++) {
        const i = (y * w + x) * 3;
        const key = Math.floor(lab[i] / 24) * 256 + Math.floor(lab[i + 1] / 24) * 16 + Math.floor(lab[i + 2] / 24);
        const group = groups.get(key) ?? { count: 0, sum: [0, 0, 0] };
        group.count++;
        for (let c = 0; c < 3; c++) group.sum[c] += lab[i + c];
        groups.set(key, group);
      }
    }
  };
  take(0, 0, w, deep);
  take(0, 0, deep, h);
  take(w - deep, 0, w, h);
  take(0, h - deep, w, h);
  const grounds = [...groups]
    .sort(([a, m], [b, k]) => k.count - m.count || a - b)
    .slice(0, 6)
    .map(([, { count, sum }]) => ({ share: count / ring, colour: sum.map((v) => v / count) }));
  const known = grounds.reduce((sum, g) => sum + g.share, 0);

  const unlike = new Float32Array(n); // 和背景平均差多少
  const unlikeAll = new Float32Array(n); // 和最接近的那种背景差多少
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let least = Infinity;
    for (const { share, colour } of grounds) {
      const d = Math.hypot(lab[i * 3] - colour[0], 1.3 * (lab[i * 3 + 1] - colour[1]), 1.3 * (lab[i * 3 + 2] - colour[2]));
      sum += d * share;
      least = Math.min(least, d);
    }
    unlike[i] = sum / known;
    unlikeAll[i] = least;
    light[i] = lab[i * 3];
  }
  const soft = boxBlur(light, w, h, 1, 2);
  const detail = boxBlur(light.map((v, i) => Math.abs(v - soft[i])), w, h, 1, 3);
  const close = boxBlur(lab, w, h, 3, 2);
  const around = boxBlur(lab, w, h, 3, Math.max(6, Math.floor(Math.min(w, h) / 5)));
  const apart = new Float32Array(n).map((_, i) => distance(close, around, i * 3));

  const parts = ([[unlike, 0.45], [unlikeAll, 0.35], [detail, 0.55], [apart, 0.55]] as const).map(([v, k]) => ({ v, k: k / (percentile(v.slice(), 98) + 1e-6) }));
  const score = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const central = 0.45 + 0.55 * Math.exp(-(((x / w - 0.5) / 0.42) ** 2 + ((y / h - 0.48) / 0.42) ** 2));
      score[i] = clamp(parts.reduce((sum, { v, k }) => sum + v[i] * k, 0), 0, 3) * central;
    }
  }
  const best = indexOfMax(boxBlur(boxBlur(score, w, h, 1, Math.max(1, deep >> 1)), w, h, 1, Math.max(3, roundEven(Math.min(w, h) * 0.16))));
  return { x: (best % w) / w, y: Math.floor(best / w) / h };
}
