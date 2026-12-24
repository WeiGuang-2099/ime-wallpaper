// 一张图在各种输入法设置下，平时打字看不看得清。readability.test.ts 用画出来的图，scripts/readability.ts 用本机的图。
import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../src/core/analyse.ts';
import { brightnessOf, CHECK_SCALE, checkTyping, type Verdict } from '../src/core/check.ts';
import { makeRecipe, type Tone } from '../src/core/recipe.ts';
import { createRenderer } from '../src/core/render.ts';
import { stripHeight, usualLayout, type Tier, type WindowSettings } from '../src/core/windowModel.ts';
import { readPicture, type LookData } from './look-data.ts';
import { hardPicture } from './pictures.ts';

export const TIERS: readonly Tier[] = ['small', 'medium', 'large', 'xlarge'];
export const FONT_SIZES: readonly number[] = [14, 16, 18, 20];
export const PER_PAGE: readonly number[] = [3, 4, 5, 6, 7, 8, 9];

/** 一张图、一个高度，配上所有的字号和每页个数。分得细一点，几个线程才不会有的忙有的闲。 */
export interface Job {
  picture: string;
  tone: Tone | 'auto';
  tier: Tier;
}

export interface Finding {
  picture: string;
  tone: Tone | 'auto';
  settings: WindowSettings;
  verdict: Verdict;
}

function sweep({ picture: name, tone, tier }: Job, data?: LookData): Finding[] {
  const { picture, subject } = data ? readPicture(data, name) : hardPicture(name);
  const analysis = analyse(picture);
  const draw = createRenderer(picture, analysis.cutout);
  return FONT_SIZES.flatMap((fontSize) =>
    PER_PAGE.map((perPage) => {
      const settings = { tier, fontSize, perPage };
      const recipe = makeRecipe(picture, analysis, subject, settings, tone);
      const strip = draw(recipe, CHECK_SCALE, { strip: stripHeight(usualLayout(settings)) });
      return { picture: name, tone, settings, verdict: checkTyping(brightnessOf(strip), settings, recipe.whiteText) };
    }),
  );
}

if (parentPort) {
  const { jobs, shared } = workerData as { jobs: Job[]; shared?: LookData };
  parentPort.postMessage(jobs.map((job) => sweep(job, shared)));
}
