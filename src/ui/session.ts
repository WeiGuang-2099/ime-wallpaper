// 一张打开的图：读出像素，裁掉黑边，转向，记住算过的配方。页面和后台线程都用它。
import { AllClear, analyse, salientPoint, type Analysis } from '../core/analyse.ts';
import { huesOf, type Hue } from '../core/hues.ts';
import { makeRecipes, type Recipes } from '../core/recipe.ts';
import { createRenderer, type Draw } from '../core/render.ts';
import { crop, type Raster } from '../core/resample.ts';
import { mirror, turnRight, withoutBars } from '../core/tidy.ts';
import type { WindowSettings } from '../core/windowModel.ts';
import { subjectFor, type Mark, type Ring, type Shape } from './looks.ts';
import { ALL_CLEAR, TOO_LARGE, type Trouble } from './trouble.ts';

/** 平时把图缩到最长边不超过这么多。圈的东西很小时多留一些，免得放大了糊，但也不超过 MOST。 */
const USUAL = 2600;
const MOST = 6000;
/** 圈的东西至少要有这么高，像素。候选框很宽、屏幕又很密的时候，头在屏幕上也就这么高。露全身时头小得多。 */
const ENOUGH: Readonly<Record<Shape, number>> = { subject: 150, body: 40, whole: 0 };

/** 图是怎么摆正的：先左右翻，再往右转几个 90 度。 */
export interface Way {
  readonly flipped: boolean;
  readonly turns: number;
}

export interface Session {
  readonly picture: Raster;
  readonly draw: Draw;
  /** 透明图和纯色底的图，没有左边的淡出。 */
  readonly cutout: boolean;
  /** 图里最多的几种颜色，怎么转都不变。 */
  readonly hues: readonly Hue[];
  recipes(shape: Shape, mark: Mark | undefined, settings: WindowSettings): Recipes;
  /** 转成这个方向。本来就是的话什么也不做，返回 false。 */
  turnTo(way: Way): boolean;
  /** 圈的东西太小，按这种摆法会糊，就从原来的大图里重新取一次。图变了返回 true。 */
  sharpen(ring: Ring, shape: Shape): boolean;
  close(): void;
}

/** 像素一读出来就交给 read，那边可以先忙起来，不用等这边把颜色这些都量好。 */
export function openSession(source: ImageBitmap, read?: (picture: Raster) => void): Session {
  const longest = Math.max(source.width, source.height);
  let limit = Math.min(longest, USUAL);
  let way: Way = { flipped: false, turns: 0 };
  let picture: Raster;
  let analysis: Analysis;
  let focus: { x: number; y: number };
  let draw: Draw;
  const made = new Map<Shape, { key: string; recipes: Recipes }>();

  const take = (next: Raster) => {
    picture = next;
    analysis = analyse(picture);
    focus = salientPoint(picture);
    draw = createRenderer(picture, analysis.cutout);
    made.clear();
  };
  const load = () => {
    let next = readPicture(source, limit);
    if (way.flipped) next = mirror(next);
    for (let i = 0; i < way.turns; i++) next = turnRight(next);
    return next;
  };
  const first = load();
  read?.(first);
  take(first);
  const hues = huesOf(analysis!.overview);

  return {
    hues,
    get picture() {
      return picture;
    },
    get draw() {
      return draw;
    },
    get cutout() {
      return analysis.cutout !== undefined;
    },
    recipes(shape, mark, settings) {
      const key = JSON.stringify([shape === 'whole' ? undefined : mark, settings]);
      const known = made.get(shape);
      if (known?.key === key) return known.recipes;
      const recipes = makeRecipes(picture, analysis, subjectFor(shape, mark, picture.width / picture.height, focus), settings);
      made.set(shape, { key, recipes });
      return recipes;
    },
    turnTo({ flipped, turns }) {
      if (flipped === way.flipped && turns === way.turns) return false;
      way = { flipped, turns };
      take(load());
      return true;
    },
    sharpen({ circle }, shape) {
      const high = 2 * circle.radius * picture.height;
      const wanted = Math.min(longest, MOST, Math.ceil((limit * ENOUGH[shape]) / Math.max(high, 1)));
      if (high >= ENOUGH[shape] || wanted < limit * 1.05) return false;
      limit = wanted;
      take(load());
      return true;
    },
    close: () => source.close(),
  };
}

/** 打不开时该说什么。不是图的毛病就接着往外抛。 */
export function whyNot(error: unknown, name: string): Trouble {
  if (error instanceof AllClear) return ALL_CLEAR(name);
  if (error instanceof RangeError || error instanceof DOMException) return TOO_LARGE(name);
  throw error;
}

function readPicture(source: ImageBitmap, limit: number): Raster {
  const k = Math.min(1, limit / Math.max(source.width, source.height));
  const width = Math.max(1, Math.round(source.width * k));
  const height = Math.max(1, Math.round(source.height * k));
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new RangeError('画布太大');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  const all = context.getImageData(0, 0, width, height);
  const box = withoutBars(all);
  return box[2] - box[0] === width && box[3] - box[1] === height ? all : crop(all, ...box);
}
