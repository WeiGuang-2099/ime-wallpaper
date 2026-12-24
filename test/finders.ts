// 测试用的假模型，算得快，也好指定答案。认头的这个真的在图上找肤色，所以缩放、留边、换算位置有一步错了都会露出来。
import type { Cascade } from '../src/core/cascade.ts';
import type { FaceModel } from '../src/core/faces.ts';
import type { Finders } from '../src/core/find.ts';
import type { HeadModel } from '../src/core/heads.ts';

export interface Known {
  /** 脸的颜色，每个人不一样。 */
  readonly skin: readonly [r: number, g: number, b: number];
  /** 有几成把握。可以按这一遍看得多细来说。 */
  readonly score: number | ((longest: number) => number);
}

/** 图是用 withPerson 画的：看到哪种肤色，就说那里有一个头。 */
export const headsBySkin =
  (...people: readonly Known[]): HeadModel =>
  async (planes, width, height) => {
    const layer = width * height;
    const found: number[][] = [];
    for (const { skin, score } of people) {
      let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < layer; i++) {
        if (skin.some((v, c) => Math.abs(planes[c * layer + i] * 255 - v) > 6)) continue;
        const [x, y] = [i % width, Math.floor(i / width)];
        [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
      }
      if (right < 0) continue;
      // 脸占头的上下 1.52 / 2；模型的框比头高一点，顶上多出 0.23 个半径，下面多出 0.07 个
      const r = (bottom - top) / 1.52;
      const y = bottom - r;
      found.push([(left + right) / 2, y - 0.08 * r, 2 * r, 2.3 * r, typeof score === 'number' ? score : score(Math.max(width, height))]);
    }
    return rows(found);
  };

/** 每个框写成 [中间 x, 中间 y, 宽, 高, 把握]，像素，换成模型给的那种五行的数。 */
export const rows = (boxes: readonly (readonly number[])[]) => Float32Array.from({ length: 5 * boxes.length }, (_, i) => boxes[i % boxes.length][Math.floor(i / boxes.length)]);

export const nothing: HeadModel = async () => new Float32Array(0);

/** 识脸模型给的一组数，一张脸也没有。 */
export const blank = () =>
  Object.fromEntries(
    [8, 16, 32].flatMap((step) => {
      const n = (640 / step) ** 2;
      return [['cls', 1], ['obj', 1], ['bbox', 4], ['kps', 10]].map(([name, each]) => [`${name}_${step}`, new Float32Array(n * (each as number))]);
    }),
  );
export const noFaces: FaceModel = async () => blank();
/** 永远过不了关。 */
export const noCascade: Cascade = { stages: [{ pass: 1, stumps: [] }] };

export const finders = (heads: HeadModel, more: Partial<Finders> = {}): Finders => ({ heads, faces: noFaces, cascade: noCascade, ...more });
