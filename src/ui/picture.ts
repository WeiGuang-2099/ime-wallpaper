// 放进来的一张图，和它被改成了什么样。
import type { WindowSettings } from '../core/windowModel.ts';
import { START, type Edits } from './edits.ts';
import type { Laid } from './sheet.ts';
import type { Trouble } from './trouble.ts';

export interface Picture {
  readonly file: File;
  readonly name: string;
  /** 每改完一步留一份，最后一份是现在的样子。撤销就是去掉最后一份。 */
  past: readonly Edits[];
  /** 一次放很多张时显示的小样，和它是照哪一份、哪套设置摆的。 */
  laid?: Laid & { readonly edits: Edits; readonly settings: WindowSettings };
  /** 打不开的原因。 */
  trouble?: Trouble;
  /** 导出过的是哪一份。 */
  saved?: Edits;
}

export const pictureOf = (file: File, name = file.name): Picture => ({ file, name, past: [START] });

/** 现在的样子。 */
export const latest = ({ past }: Picture): Edits => past[past.length - 1];
