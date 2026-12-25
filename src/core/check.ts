// 看不看得清：量每个字、每个按钮和它后面的图差多少。对比度 1 是完全看不见，21 是黑字白底。
import { contrast, luminance } from './colour.ts';
import { clamp, percentile, roundEven } from './numbers.ts';
import type { Raster } from './resample.ts';
import { BUTTONS, centreOf, ITEM_GAP, layoutWindow, type WindowSettings } from './windowModel.ts';
import { sentenceLists, typicalLists } from './wordLists.ts';

/** 及格线，是通用的易读标准：字 4.5，图标 3。 */
export const WORD_LIMIT = 4.5;
export const BUTTON_LIMIT = 3;

/**
 * 要量的那一张按这个比例画，也就是 1500 宽，和预览有多大没有关系。
 * 画得太小，一个字后面只剩几行像素，量出来会差很多；及格线也是按这个大小试出来的。
 */
export const CHECK_SCALE = 0.5;

/** 每个像素的亮度。同一张成品要量很多次，先算好。 */
export interface Brightness {
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
  /** 量过的地方记在这里。很多候选的开头几个字一样长，位置也一样，不用重复量。 */
  readonly measured: Map<string, number>;
}

/** strip 是按 CHECK_SCALE 画出来的成品，左右要画全，上下可以只画正中间一条，盖住候选框就行。 */
export function brightnessOf({ data, width, height }: Raster): Brightness {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return { data: light, width, height, measured: new Map() };
}

export interface ListCheck {
  /** 每个候选字的对比度。 */
  readonly words: readonly number[];
  /** "下一页"、表情、展开。"上一页"在第一页本来就是灰的，不算。 */
  readonly buttons: readonly number[];
}

/** 打出这几个候选时（lengths 是每个几个字），每个字、每个按钮看不看得清。window 不写就是真的候选框。 */
export function checkList(light: Brightness, lengths: readonly number[], settings: WindowSettings, whiteText: boolean, window = layoutWindow(lengths, settings)): ListCheck {
  const { numberStart, textStart, textSize } = window;
  const pixel = light.width / window.areaWidth;
  const ink = whiteText ? 1 : 0;
  /** 左右从 from 到 to、上下离中线 half 以内，取其中最不利的一小部分，免得一两个杂点就算不及格。 */
  const measure = (from: number, to: number, half: number, unfavourable: number) => {
    const x0 = clamp(roundEven(from * pixel), 0, light.width);
    const x1 = clamp(roundEven(to * pixel), x0, light.width);
    const y0 = clamp(roundEven(light.height / 2 - half * pixel), 0, light.height);
    const y1 = clamp(roundEven(light.height / 2 + half * pixel), y0, light.height);
    const share = whiteText ? 100 - unfavourable : unfavourable;
    const place = `${x0} ${x1} ${y0} ${y1} ${share}`;
    let level = light.measured.get(place);
    if (level === undefined) {
      const part = new Float32Array((x1 - x0) * (y1 - y0));
      for (let y = y0; y < y1; y++) part.set(light.data.subarray(y * light.width + x0, y * light.width + x1), (y - y0) * (x1 - x0));
      level = percentile(part, share);
      light.measured.set(place, level);
    }
    return contrast(ink, level);
  };

  let left = window.itemsStart - 1 + window.margin;
  const words = lengths.map((n, i) => {
    const value = measure(left + numberStart - 1, left + textStart + 1 + textSize * n, textSize * 0.65, 10);
    left += window.itemWidths[i] + ITEM_GAP;
    return value;
  });
  const buttons = [BUTTONS.next, BUTTONS.emoji, BUTTONS.expand].map((button) => {
    const centre = centreOf(button, window) - 1;
    return measure(centre - button.half, centre + button.half, 7, 25);
  });
  return { words, buttons };
}

export interface Tally {
  /** 看不清的占几成，0 到 1。 */
  readonly unclear: number;
  /** 最差的一个。 */
  readonly worst: number;
}

export interface Verdict {
  /** 平时打字。 */
  readonly words: Tally;
  readonly buttons: Tally;
  /** 打整句时的最后一个候选。它常常压在图上，这种版式避免不了，只提醒，不算不合格。 */
  readonly lastWords: Tally;
}

/** 拿常见的候选挨个试。 */
export function checkTyping(light: Brightness, settings: WindowSettings, whiteText: boolean): Verdict {
  const check = (lengths: readonly number[]) => checkList(light, lengths, settings, whiteText);
  const typical = typicalLists(settings.perPage).map(check);
  const sentences = sentenceLists(settings.perPage).map(check);
  return {
    words: tally(typical.flatMap((c) => c.words), WORD_LIMIT),
    buttons: tally(typical.flatMap((c) => c.buttons), BUTTON_LIMIT),
    lastWords: tally(sentences.map((c) => c.words[c.words.length - 1]), WORD_LIMIT),
  };
}

function tally(values: readonly number[], limit: number): Tally {
  return { unclear: values.filter((v) => v < limit).length / values.length, worst: Math.min(...values) };
}
