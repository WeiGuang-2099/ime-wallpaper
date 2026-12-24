// 本机的比对数据：读进来的图、原型认出来的主体、原型做出来的成品。
// 是用用户自己的图做的，不能放进公开的仓库，所以只在有数据的电脑上用，文件夹由环境变量 IME_LOOK_DIR 指定。
// 里面都是原始像素：<图>.rgba 是读进来的图，<成品>.rgb 是成品正中间的一条，index.json 写着大小、主体和原型用的数。
import { existsSync, readFileSync } from 'node:fs';
import type { Tone } from '../src/core/recipe.ts';
import type { Raster } from '../src/core/resample.ts';
import type { Head, Subject } from '../src/core/subject.ts';
import type { Tier } from '../src/core/windowModel.ts';

export interface Source {
  width: number;
  height: number;
  /** 头写成 [中间, 头发顶, 眼睛, 下巴, 半宽]。 */
  subject: { kind: string; heads?: [number, number, number, number, number][]; circle?: [number, number, number] };
}

/** 一个成品，和原型做它时用的数。 */
export interface Case {
  id: string;
  picture: string;
  look: Tone | 'auto';
  /** 用户认可过的那一张叫什么，空的是另外加的。 */
  accepted: string;
  settings: { tier: Tier; fs: number; n: number };
  /** 画布的比例，参考图的宽，正中间上下各几行。 */
  u: number;
  width: number;
  rows: number;
  /** 0 是不告诉它主体，当风景自己找重点。 */
  subject?: number;
  rot?: number;
  plan: { s: number; X: number; Y: number; base: [number, number, number]; text: number[] };
  lists: { lengths: number[]; words: number[]; buttons: number[] }[];
}

export interface LookData {
  folder: string;
  pictures: Record<string, Source>;
  cases: Case[];
}

/** 没有数据时返回 undefined。 */
export function lookData(folder = process.env['IME_LOOK_DIR'] ?? ''): LookData | undefined {
  if (!folder || !existsSync(`${folder}/index.json`)) return undefined;
  return { folder, ...(JSON.parse(readFileSync(`${folder}/index.json`, 'utf8')) as Omit<LookData, 'folder'>) };
}

export function readPicture({ folder, pictures }: LookData, id: string): { picture: Raster; subject: Subject } {
  const { width, height, subject } = pictures[id];
  return { picture: { width, height, data: new Uint8Array(readFileSync(`${folder}/${id}.rgba`)) }, subject: subjectOf(subject) };
}

function subjectOf({ kind, heads = [], circle = [0.5, 0.5, 0.5] }: Source['subject']): Subject {
  const [first, second] = heads.map(([x, top, eyes, chin, halfWidth]): Head => ({ x, top, eyes, chin, halfWidth }));
  if (first) return { kind: 'head', heads: second ? [first, second] : [first] };
  const [x, y, radius] = circle;
  return kind === 'scene' ? { kind, focus: { x, y } } : { kind: kind as 'figure' | 'thing' | 'text' | 'whole', circle: { x, y, radius } };
}
