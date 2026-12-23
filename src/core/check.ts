// 看不看得清：量每个字、每个按钮和它后面的图差多少。对比度 1 是完全看不见，21 是黑字白底。
import { contrast, luminance } from './colour.ts';
import { clamp, percentile, roundEven } from './numbers.ts';
import type { Raster } from './resample.ts';
import { BUTTONS, ITEM_GAP, ITEMS_START, layoutWindow, TEXT_START, type WindowSettings } from './windowModel.ts';
import { sentenceLists, typicalLists } from './wordLists.ts';

/** 及格线，是通用的易读标准：字 4.5，图标 3。 */
export const WORD_LIMIT = 4.5;
export const BUTTON_LIMIT = 3;

/** 每个像素的亮度。同一张成品要量很多次，先算好。 */
export interface Brightness {
  readonly data: Float32Array;
  readonly width: number;
  readonly height: number;
}

/** strip 是画出来的成品，左右要画全，上下可以只画正中间一条，盖住候选框就行。 */
export function brightnessOf({ data, width, height }: Raster): Brightness {
  const light = new Float32Array(width * height);
  for (let i = 0; i < light.length; i++) light[i] = luminance(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return { data: light, width, height };
}

export interface ListCheck {
  /** 每个候选字的对比度。 */
  readonly words: readonly number[];
  /** "下一页"、表情、展开。"上一页"在第一页本来就是灰的，不算。 */
  readonly buttons: readonly number[];
}

/** 打出这几个候选时（lengths 是每个几个字），每个字、每个按钮看不看得清。 */
export function checkList(light: Brightness, lengths: readonly number[], { tier, fontSize }: WindowSettings, whiteText: boolean): ListCheck {
  const window = layoutWindow(lengths, tier, fontSize);
  const pixel = light.width / window.areaWidth;
  const ink = whiteText ? 1 : 0;
  /** 左右从 from 到 to、上下离中线 half 以内，取其中最不利的一小部分，免得一两个杂点就算不及格。 */
  const measure = (from: number, to: number, half: number, unfavourable: number) => {
    const x0 = clamp(roundEven(from * pixel), 0, light.width);
    const x1 = clamp(roundEven(to * pixel), x0, light.width);
    const y0 = clamp(roundEven(light.height / 2 - half * pixel), 0, light.height);
    const y1 = clamp(roundEven(light.height / 2 + half * pixel), y0, light.height);
    const part = new Float32Array((x1 - x0) * (y1 - y0));
    for (let y = y0; y < y1; y++) part.set(light.data.subarray(y * light.width + x0, y * light.width + x1), (y - y0) * (x1 - x0));
    return contrast(ink, percentile(part, whiteText ? 100 - unfavourable : unfavourable));
  };

  let left = ITEMS_START - 1 + window.margin;
  const words = lengths.map((n, i) => {
    const value = measure(left + TEXT_START / 2 - 1, left + TEXT_START + 1 + fontSize * n, fontSize * 0.65, 10);
    left += window.itemWidths[i] + ITEM_GAP;
    return value;
  });
  const buttons = [BUTTONS.next, BUTTONS.emoji, BUTTONS.expand].map(({ fromRight, half }) => {
    const centre = window.areaWidth + 1 - window.margin - fromRight;
    return measure(centre - half, centre + half, 7, 25);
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
