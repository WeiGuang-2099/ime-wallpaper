// 补淡：文字和按钮后面不够亮（白字时是不够暗）的地方，往底色方向提一点，够亮的不动。
// 按竖条算：每一列缺多少补多少，正好补到能看清。
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './canvas.ts';
import { luminance, perceived, type RGB } from './colour.ts';
import { clamp, percentile, roundEven, smooth, soften, spread } from './numbers.ts';
import type { Recipe } from './recipe.ts';
import { usualLayout, wordsEnd, wordsReach } from './windowModel.ts';

/** 量正中间上下各这么高的一条，画布像素。 */
export const BAND = 150;

/** 已经合成好、还没有补淡的一条。 */
export interface Band {
  /** 每个像素红绿蓝三个数，0 到 255。 */
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
  /** 第一行是整张画布的第几行。 */
  readonly top: number;
  /** 这一列左边全是底色，不用逐列量。 */
  readonly first: number;
}

export interface Veil {
  /** 每一列补多少，0 到 1。 */
  readonly amount: Float64Array;
  readonly colour: RGB;
}

/** 目标亮度和脸能分到的比例。黑字怕暗，白字怕亮。 */
const BLACK_TEXT = { words: 0.25, buttons: 0.115, face: 0.6 };
const WHITE_TEXT = { words: 0.125, buttons: 0.27, face: 0.3 };

/** scale 是画出来的图和画布的比例，tint 是从图里取的浅色。 */
export function veilFor(band: Band, { settings, placement, base, whiteText }: Recipe, tint: RGB, scale: number): Veil {
  const { width, height } = band;
  const target = whiteText ? WHITE_TEXT : BLACK_TEXT;
  const colour: RGB = [tint[0] * 0.55 + base[0] * 0.45, tint[1] * 0.55 + base[1] * 0.45, tint[2] * 0.55 + base[2] * 0.45];
  const best = perceived(luminance(...colour));
  const odd = (canvasPixels: number) => Math.max(3, roundEven(canvasPixels * scale)) | 1;
  const at = (x: number) => (x + 0.5) / scale; // 这一列在画布的哪儿

  /** 从现在的明暗补到 goal，要掺多少。 */
  const missing = (now: Float64Array, goal: number) =>
    now.map((v) => (whiteText ? v <= goal : v >= goal) ? 0 : clamp((goal - v) / (whiteText ? Math.min(best - v, -1e-6) : Math.max(best - v, 1e-6)), 0, 1));
  const evened = (values: Float64Array, size: number) => soften(spread(values, size >> 2, 'max'), size);

  const window = usualLayout(settings);
  const windowPixel = CANVAS_WIDTH / window.areaWidth;
  const light = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = band.first; x < width; x++) {
      const i = y * width + x;
      light[i] = luminance(band.data[i * 3], band.data[i * 3 + 1], band.data[i * 3 + 2]);
    }
  }
  const plain = luminance(...base);
  const levels = (from: number, to: number, share: number) => {
    const column = new Float32Array(to - from);
    return new Float64Array(width).map((_, x) => {
      if (x < band.first) return plain;
      for (let y = from; y < to; y++) column[y - from] = light[y * width + x];
      return percentile(column, share);
    });
  };

  const words = spread(levels(0, height, whiteText ? 90 : 10), Math.max(1, roundEven(45 * scale)), whiteText ? 'max' : 'min').map(perceived);
  const need = evened(missing(words, perceived(target.words)), odd(200));

  // 候选字后面补满，到常见的最后一个字为止，再慢慢降到 0
  const end = wordsEnd(settings) * CANVAS_WIDTH;
  const face = placement.kind === 'face';
  const typical = median(need, (x) => at(x) > end - 450);
  // 整张都偏暗时，脸也分到一部分，免得它成了一道突兀的暗条
  const shared = face ? target.face * smooth(0.12, 0.42, typical) : 0;
  let from = end - 20;
  let to = CANVAS_WIDTH * 0.97;
  if (placement.kind !== 'scene') {
    const reach = wordsReach(settings);
    from = end + reach * windowPixel;
    to = Math.max(end + (reach + 22) * windowPixel, Math.min(placement.left + 80, end + 190));
    if (face) {
      // 字和脸补得差很多时，过渡拉长，脸上才不会有一道竖着的接缝
      const step = Math.max(0, need[roundEven(end * scale) - roundEven(60 * scale)] - shared * typical);
      to = Math.max(to, from + Math.min(800 * step * smooth(0.12, 0.42, typical), 420));
    }
  }
  let amount = need.map((v, x) => v * (1 - smooth(from, to, at(x))));

  // 按钮后面另外量正中间那几行
  const row = (windowPixels: number) => clamp(roundEven((CANVAS_HEIGHT / 2 + windowPixels * windowPixel) * scale) - band.top, 0, height);
  const behind = levels(row(-9), row(9), whiteText ? 85 : 15);
  const buttons = words.map((v, x) => (whiteText ? Math.max(v, perceived(behind[x])) : Math.min(v, perceived(behind[x]))));
  const extra = evened(missing(buttons, perceived(target.buttons)), roundEven(130 * scale) | 1);
  amount = amount.map((v, x) => {
    const past = face ? smooth(placement.faceX + 8 * windowPixel, placement.faceX + 26 * windowPixel, at(x)) : 1;
    return Math.max(v, extra[x] * smooth(end, end + 60, at(x)) * past);
  });

  if (shared > 0.01) {
    const softened = soften(amount.map((v, x) => Math.max(v, need[x] * shared * smooth(end - 200, end, at(x)))), odd(90));
    amount = amount.map((v, x) => Math.max(v, softened[x]));
  }
  return { amount, colour };
}

function median(values: Float64Array, keep: (index: number) => boolean): number {
  return percentile(values.filter((_, i) => keep(i)), 50);
}
