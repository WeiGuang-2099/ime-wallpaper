// 找动漫脸的另一个办法：OpenCV 的 LBP 级联。一扇 24 x 24 的小窗在图上挪，一关一关地比九个格子的明暗，
// 每一关都过了才算脸。比什么、几分过关，都写在一个 XML 文件里。
import { roundEven } from './numbers.ts';
import { resizeBytes, type Raster } from './resample.ts';

interface Stump {
  /** 九宫格左上那一格的位置和大小。 */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** 周围八格比中间亮还是暗，一共 256 种情况，各得几分。 */
  readonly points: Float64Array;
}

export interface Cascade {
  readonly stages: readonly { readonly pass: number; readonly stumps: readonly Stump[] }[];
}

/** 找到的脸，都是占图的几分之几。times 是挨着的几扇窗都说是。 */
export interface CascadeFace {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly times: number;
}

const WINDOW = 24;
const LONGEST = 200;
const STEP = 1.1; // 每次把图缩小这么多，再找一遍

export function readCascade(xml: string): Cascade {
  const text = xml.replace(/<!--[^]*?-->/g, '');
  const numbers = (part: string, tag: string) => [...part.matchAll(new RegExp(`<${tag}>([^<]+)</${tag}>`, 'g'))].map(([, v]) => v.trim().split(/\s+/).map(Number));
  const cut = text.indexOf('<features>');
  const rects = numbers(text.slice(cut), 'rect');
  const stages = text
    .slice(text.indexOf('<stages>'), cut)
    .split('<maxWeakCount>')
    .slice(1)
    .map((part) => {
      const scores = numbers(part, 'leafValues');
      return {
        pass: numbers(part, 'stageThreshold')[0][0] - 1e-5,
        stumps: numbers(part, 'internalNodes').map(([, , feature, ...bits], i): Stump => {
          const [x, y, w, h] = rects[feature];
          return { x, y, w, h, points: Float64Array.from({ length: 256 }, (_, code) => scores[i][(bits[code >> 5] >> (code & 31)) & 1 ? 0 : 1]) };
        }),
      };
    });
  return { stages };
}

/** 在一张小图里找脸，挨得最多的排前面。 */
export function cascadeFaces(picture: Raster, { stages }: Cascade): CascadeFace[] {
  const k = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const W = Math.max(WINDOW, roundEven(picture.width * k));
  const H = Math.max(WINDOW, roundEven(picture.height * k));
  const grey = evened(resizeBytes(greyOf(picture), 1, picture.width, picture.height, W, H, 'lanczos'));
  const hits: number[][] = [];
  for (let f = 1; Math.min(W, H) / f >= WINDOW; f *= STEP) {
    const w = Math.trunc(W / f);
    const h = Math.trunc(H / f);
    const sums = runningSums(resizeBytes(grey, 1, W, H, w, h, 'bilinear'), w, h);
    const line = w + 1;
    // 九宫格有 16 个角，先算好它们离窗口左上角多远
    const ready = stages.map(({ pass, stumps }) => ({
      pass,
      stumps: stumps.map((s) => ({ points: s.points, corners: Int32Array.from({ length: 16 }, (_, i) => (s.y + (i >> 2) * s.h) * line + s.x + (i & 3) * s.w) })),
    }));
    const inside = (at: number) =>
      ready.every(({ pass, stumps }) => {
        let score = 0;
        for (const { points, corners } of stumps) score += points[pattern(sums, at, corners)];
        return score >= pass;
      });
    const step = f > 2 ? 1 : 2;
    for (let y = 0; y < h - WINDOW + 1; y += step) {
      for (let x = 0; x < w - WINDOW + 1; x += step) if (inside(y * line + x)) hits.push([x * f, y * f, (x + WINDOW) * f, (y + WINDOW) * f]);
    }
  }
  return neighbours(hits)
    .map((group) => {
      const [left, top, right, bottom] = [0, 1, 2, 3].map((side) => group.reduce((sum, hit) => sum + hit[side], 0) / group.length);
      return { left: left / W, top: top / H, right: right / W, bottom: bottom / H, times: group.length };
    })
    .sort((a, b) => b.times - a.times);
}

function greyOf({ data, width, height }: Raster): Uint8Array {
  const grey = new Uint8Array(width * height);
  for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] * 19595 + data[i * 4 + 1] * 38470 + data[i * 4 + 2] * 7471 + 0x8000) >> 16;
  return grey;
}

/** 把明暗拉匀，太暗太亮的图也能比。 */
function evened(grey: Uint8ClampedArray): Uint8ClampedArray {
  const count = new Float64Array(256);
  for (const v of grey) count[v]++;
  const least = count.find((n) => n > 0) ?? 0;
  let sum = 0;
  const to = Uint8Array.from(count, (n) => {
    sum += n;
    return Math.max(0, roundEven(((sum - least) / Math.max(1, grey.length - least)) * 255));
  });
  return grey.map((v) => to[v]);
}

/** 每一格是它左上方所有像素的和。任意一块的和，只用减三次。 */
function runningSums(grey: ArrayLike<number>, w: number, h: number): Int32Array {
  const sums = new Int32Array((w + 1) * (h + 1));
  for (let y = 0, i = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++, i++) {
      row += grey[i];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  return sums;
}

/** 周围八格各占一位，不比中间暗就是 1。 */
function pattern(sums: Int32Array, at: number, corners: Int32Array): number {
  const cell = (i: number) => sums[at + corners[i]] - sums[at + corners[i + 1]] - sums[at + corners[i + 4]] + sums[at + corners[i + 5]];
  const middle = cell(5);
  let code = 0;
  if (cell(0) >= middle) code += 128;
  if (cell(1) >= middle) code += 64;
  if (cell(2) >= middle) code += 32;
  if (cell(6) >= middle) code += 16;
  if (cell(10) >= middle) code += 8;
  if (cell(9) >= middle) code += 4;
  if (cell(8) >= middle) code += 2;
  if (cell(4) >= middle) code += 1;
  return code;
}

/** 位置和大小差不多的窗归成一堆。甲挨着乙、乙挨着丙，三个就是一堆。 */
function neighbours(hits: readonly number[][]): number[][][] {
  const near = (a: readonly number[], b: readonly number[]) => {
    const most = 0.1 * (Math.min(a[2] - a[0], b[2] - b[0]) + Math.min(a[3] - a[1], b[3] - b[1]));
    return a.every((v, side) => Math.abs(v - b[side]) <= most);
  };
  let rest = [...hits];
  const groups: number[][][] = [];
  while (rest.length > 0) {
    const group = [rest[0]];
    rest = rest.slice(1);
    for (const hit of group) {
      group.push(...rest.filter((other) => near(hit, other)));
      rest = rest.filter((other) => !near(hit, other));
    }
    groups.push(group);
  }
  return groups;
}
