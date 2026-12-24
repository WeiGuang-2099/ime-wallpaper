// 小样：照配方画出成品正中间的一条，再量量字看不看得清。页面和后台线程都用它。
import { brightnessOf, CHECK_SCALE, checkList, checkTyping, type Brightness, type ListCheck } from '../core/check.ts';
import type { RGB } from '../core/colour.ts';
import type { Recipe } from '../core/recipe.ts';
import { crop, type Raster } from '../core/resample.ts';
import { layoutWindow, stripHeight } from '../core/windowModel.ts';
import { lengthsOf, wordsOf } from './samples.ts';
import { sayClarity, unclearWords, type Clarity } from './say.ts';
import type { Session } from './session.ts';

export interface Sheet {
  readonly recipe: Recipe;
  /** 左右画全。够高，候选再少也盖得住，所以换个词不用重画。 */
  readonly strip: Raster;
  readonly light: Brightness;
}

export function makeSheet({ draw }: Pick<Session, 'draw'>, recipe: Recipe): Sheet {
  const { tier, fontSize } = recipe.settings;
  const strip = draw(recipe, CHECK_SCALE, { strip: stripHeight(layoutWindow([1], tier, fontSize)) });
  return { recipe, strip, light: brightnessOf(strip) };
}

/** 打出这几个词时，每个字、每个按钮看不看得清。 */
export const measure = ({ light, recipe }: Sheet, words: readonly string[]): ListCheck => checkList(light, lengthsOf(words), recipe.settings, recipe.whiteText);

/** 候选框下面那句话。moved 是用户自己拖动过。 */
export const judge = (sheet: Sheet, words: readonly string[], moved: boolean): Clarity =>
  sayClarity({ shown: measure(sheet, words), typing: checkTyping(sheet.light, sheet.recipe.settings, sheet.recipe.whiteText) }, moved);

/** 一次放很多张时，每一张只留这些。 */
export interface Laid {
  /** 打"你好"时露出来的那一条。 */
  readonly strip: Raster;
  readonly base: RGB;
  readonly whiteText: boolean;
  /** 看不清的是第几个词，从 0 数。 */
  readonly unclear: readonly number[];
  readonly clarity: Clarity;
}

export function layOut(sheet: Sheet, moved: boolean): Laid {
  const { recipe: { settings, base, whiteText }, strip } = sheet;
  const words = wordsOf('hello', settings.perPage);
  const high = Math.ceil(stripHeight(layoutWindow(lengthsOf(words), settings.tier, settings.fontSize)) * CHECK_SCALE);
  const above = Math.max(0, Math.floor((strip.height - high) / 2));
  return {
    strip: crop(strip, 0, above, strip.width, strip.height - above),
    base,
    whiteText,
    unclear: unclearWords(measure(sheet, words)),
    clarity: judge(sheet, words, moved),
  };
}
