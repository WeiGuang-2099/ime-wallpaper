// 候选框下面的那一句话：字和按钮看不看得清，不清楚该怎么办。
import { BUTTON_LIMIT, WORD_LIMIT, type ListCheck, type Verdict } from '../core/check.ts';

export interface Reading {
  /** 正在试打的这几个候选。 */
  readonly shown: ListCheck;
  /** 平时会打的各种候选。拖动的时候来不及量，就没有。 */
  readonly typing?: Verdict;
}

/** 看不清的是第几个，从 0 数。 */
export const unclearWords = ({ words }: ListCheck): number[] => words.flatMap((v, i) => (v < WORD_LIMIT ? [i] : []));

export interface Clarity {
  readonly text: string;
  /** 有看不清的。 */
  readonly bad: boolean;
}

/** nudged 是用户自己拖动过。 */
export function sayClarity({ shown, typing }: Reading, nudged: boolean): Clarity {
  const bad = unclearWords(shown);
  const words = nudged ? '把图往右拖一点，或者缩小一点。' : '换一种底色，或者把图往右拖一点。';
  const buttons = nudged ? '把图往左拖一点，或者换一种底色。' : '换一种底色试试。';
  if (bad.length) return { text: `第 ${bad.map((i) => i + 1).join('、')} 个词压在图上，看不清。${words}`, bad: true };
  if (typing && typing.words.unclear > 0.005) return { text: `这几个词看得清，打别的词时有的会压在图上。${words}`, bad: true };
  if (shown.buttons.some((v) => v < BUTTON_LIMIT) || (typing && typing.buttons.unclear > 0.02)) return { text: `右边的按钮看不清。${buttons}`, bad: true };
  const sentence = typing && typing.lastWords.unclear > 0.1 ? '打整句时，最后一个词可能看不清。' : '';
  return { text: `字和按钮都看得清。${sentence}`, bad: false };
}
