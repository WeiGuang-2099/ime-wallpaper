// 一张图在各种输入法设置下，平时打字看不看得清。readability.test.ts 用画出来的图，scripts/readability.ts 用本机的图。
import { parentPort, workerData } from 'node:worker_threads';
import { analyse } from '../src/core/analyse.ts';
import { brightnessOf, checkTyping, type Verdict } from '../src/core/check.ts';
import { makeRecipe, type Tone } from '../src/core/recipe.ts';
import { createRenderer } from '../src/core/render.ts';
import { stripHeight, usualLayout, type Tier, type WindowSettings } from '../src/core/windowModel.ts';
import { readPicture, type LookData } from './look-data.ts';
import { hardPicture } from './pictures.ts';

/** 四个高度、四种字号、每页 3 到 9 个，一共 112 种。 */
export const ALL_SETTINGS: readonly WindowSettings[] = (['small', 'medium', 'large', 'xlarge'] as Tier[]).flatMap((tier) =>
  [14, 16, 18, 20].flatMap((fontSize) => [3, 4, 5, 6, 7, 8, 9].map((perPage) => ({ tier, fontSize, perPage }))),
);

export interface Job {
  picture: string;
  tone: Tone;
  /** 按画布的几分之几来画。 */
  scale: number;
}

function sweep({ picture: name, tone, scale }: Job, data?: LookData): Verdict[] {
  const { picture, subject } = data ? readPicture(data, name) : hardPicture(name);
  const analysis = analyse(picture);
  const draw = createRenderer(picture, analysis.cutout);
  return ALL_SETTINGS.map((settings) => {
    const recipe = makeRecipe(picture, analysis, subject, settings, tone);
    return checkTyping(brightnessOf(draw(recipe, scale, { strip: stripHeight(usualLayout(settings)) })), settings, recipe.whiteText);
  });
}

if (parentPort) {
  const { jobs, shared } = workerData as { jobs: Job[]; shared?: LookData };
  parentPort.postMessage(jobs.map((job) => sweep(job, shared)));
}
