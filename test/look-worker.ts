// look.test.ts 的帮手：把一个成品重新做一遍，和原型做的比。
import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../src/core/analyse.ts';
import { brightnessOf, checkList, CHECK_SCALE } from '../src/core/check.ts';
import { adjust, makeRecipe } from '../src/core/recipe.ts';
import { createRenderer } from '../src/core/render.ts';
import { plannedWindow } from '../src/core/windowModel.ts';
import { readPicture, type Case, type LookData } from './look-data.ts';

export interface Difference {
  /** 差得最多的一个数差几级，一共 256 级。 */
  largest: number;
  /** 不一样的数占几成。 */
  share: number;
  /** 位置最多差多少画布像素，放大倍数差千分之几。 */
  moved: number;
  /** 量出来的对比度最多差几成。只比按 CHECK_SCALE 画的，原型都是缩放到那么大才量。字的位置也按原型的来，那时还没有真截图。 */
  contrast: number;
  sameBase: boolean;
}

function compare(c: Case, data: LookData): Difference {
  const { picture, subject } = readPicture(data, c.picture);
  const analysis = analyse(picture);
  const settings = { tier: c.settings.tier, fontSize: c.settings.fs, perPage: c.settings.n };
  const auto = makeRecipe(picture, analysis, c.subject === 0 ? { kind: 'scene' } : subject, settings, c.look);
  const recipe = c.rot === undefined ? auto : adjust(auto, { rotation: c.rot });
  const made = createRenderer(picture, analysis.cutout)(recipe, c.u, { strip: (2 * c.rows) / c.u });

  const wanted = readFileSync(`${data.folder}/${c.id}.rgb`);
  const skip = (made.height >> 1) - c.rows;
  if (made.width !== c.width || skip < 0) throw new Error(`${c.id} 的大小不对：${made.width} x ${made.height}`);
  let largest = 0;
  let different = 0;
  for (let i = 0; i < wanted.length; i++) {
    const d = Math.abs(made.data[(skip * c.width + Math.floor(i / 3)) * 4 + (i % 3)] - wanted[i]);
    if (d > 0) different++;
    if (d > largest) largest = d;
  }

  const light = brightnessOf(made);
  const ratios = (c.u === CHECK_SCALE ? c.lists : []).flatMap((list) => {
    const got = checkList(light, list.lengths, settings, recipe.whiteText, plannedWindow(list.lengths, settings));
    return [...got.words.map((v, i) => v / list.words[i]), ...got.buttons.map((v, i) => v / list.buttons[i])];
  });
  const { placement } = recipe;
  return {
    largest,
    share: different / wanted.length,
    moved: Math.max(Math.abs(placement.toX - c.plan.X), Math.abs(placement.toY - c.plan.Y), 1000 * Math.abs(placement.scale / c.plan.s - 1)),
    contrast: Math.max(0, ...ratios.map((v) => Math.abs(v - 1))),
    sameBase: recipe.base.join() === c.plan.base.join() && recipe.whiteText === c.plan.text[0] > 128,
  };
}

const { jobs, shared } = workerData as { jobs: Case[]; shared: LookData };
parentPort?.postMessage(jobs.map((c) => compare(c, shared)));
