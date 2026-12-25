// 候选框下面的那一句话：字和按钮看不看得清，不清楚该怎么办。
import { BUTTON_LIMIT, WORD_LIMIT, type ListCheck, type Verdict } from '../core/check.ts';
import type { Both } from './language.ts';

export interface Reading {
  /** 正在试打的这几个候选。 */
  readonly shown: ListCheck;
  /** 平时会打的各种候选。拖动的时候来不及量，就没有。 */
  readonly typing?: Verdict;
}

/** 看不清的是第几个，从 0 数。 */
export const unclearWords = ({ words }: ListCheck): number[] => words.flatMap((v, i) => (v < WORD_LIMIT ? [i] : []));

export interface Clarity {
  readonly text: Both;
  /** 有看不清的。 */
  readonly bad: boolean;
}

/** nudged 是用户自己拖动过。 */
export function sayClarity({ shown, typing }: Reading, nudged: boolean): Clarity {
  const bad = unclearWords(shown).map((i) => String(i + 1));
  const words: Both = nudged
    ? ['把图往右拖一点，或者缩小一点。', 'Drag the picture right a little, or make it smaller.']
    : ['换一种底色，或者把图往右拖一点。', 'Try another color, or drag the picture right a little.'];
  const buttons: Both = nudged ? ['把图往左拖一点，或者换一种底色。', 'Drag the picture left a little, or try another color.'] : ['换一种底色试试。', 'Try another color.'];
  const unclear = (what: Both, then: Both): Clarity => ({ text: [what[0] + then[0], `${what[1]} ${then[1]}`], bad: true });

  if (bad.length) return unclear([`第 ${bad.join('、')} 个词压在图上，看不清。`, `${bad.length > 1 ? 'Words' : 'Word'} ${new Intl.ListFormat('en').format(bad)} ${bad.length > 1 ? 'are' : 'is'} on top of the picture and hard to read.`], words);
  if (typing && typing.words.unclear > 0.005) return unclear(['这几个词看得清，打别的词时有的会压在图上。', 'These words are fine, but some others will sit on top of the picture.'], words);
  if (shown.buttons.some((v) => v < BUTTON_LIMIT) || (typing && typing.buttons.unclear > 0.02)) return unclear(['右边的按钮看不清。', 'The buttons on the right are hard to see.'], buttons);
  const sentence = typing && typing.lastWords.unclear > 0.1;
  return { text: sentence ? ['字和按钮都看得清。打整句时，最后一个词可能看不清。', 'Words and buttons are easy to read. In a whole sentence, the last word may be hard to read.'] : ['字和按钮都看得清。', 'Words and buttons are easy to read.'], bad: false };
}
