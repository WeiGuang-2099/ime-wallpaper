// 配方：一张图怎么做成背景，全在这里面，画的时候照着做就行。同一张图、同一份配方，画出来永远一样。
import { salientPoint, type Analysis, type Cutout } from './analyse.ts';
import { livelyTint, luminance, type RGB } from './colour.ts';
import { place, type Placement } from './layout.ts';
import { boxBlur, roundEven } from './numbers.ts';
import type { Raster } from './resample.ts';
import type { Subject } from './subject.ts';
import { tones } from './tones.ts';
import type { WindowSettings } from './windowModel.ts';

export interface Recipe {
  readonly settings: WindowSettings;
  readonly placement: Placement;
  readonly base: RGB;
  /** 底色和文字颜色必须成对：深底配白字，浅底配黑字。 */
  readonly whiteText: boolean;
  /** 左边淡出多宽，画布像素。 */
  readonly fade: number;
  /** 人物边缘和底色分不清时，外面加一圈淡阴影。只有透明图用。 */
  readonly shadow: boolean;
  /** 图的四边是同一种颜色时，右边接着铺这种颜色。 */
  readonly flat?: RGB;
}

/** auto 只在露出来的部分几乎全暗时用深色，别的都用浅色。 */
export type Tone = 'auto' | 'light' | 'dark' | 'white';

const WHITE: RGB = [255, 255, 255];
const FADE = 760;

export function makeRecipe(picture: Raster, { border, cutout, overview }: Analysis, subject: Subject, settings: WindowSettings, tone: Tone = 'auto'): Recipe {
  const focus = subject.kind !== 'scene' || cutout ? { x: 0.5, y: 0.5 } : (subject.focus ?? salientPoint(picture));
  const placement = place(picture, subject, focus, settings, cutout);
  const found = tones(picture, overview, placement, settings);
  const whiteText = tone === 'dark' || (tone === 'auto' && !cutout && found.bright < 0.18);

  let base = whiteText ? found.dark : tone === 'white' ? WHITE : found.light;
  let shadow = false;
  if (cutout && !whiteText && tone !== 'white') {
    base = WHITE;
    if (cutout.reason === 'plain' && Math.min(...border.colour) < 250) base = border.colour; // 用图自己的底色，没有接缝
    if (cutout.reason === 'transparent' && paleRim(picture, cutout.alpha, base) > 0.35) {
      base = softTint(picture, cutout);
      shadow = true;
    }
  }

  const recipe = { settings, placement, base, whiteText, fade: FADE, shadow };
  const light = luminance(...border.colour);
  // 太暗的颜色铺到黑字的按钮后面会看不清，太亮的铺到白字后面也是
  const useful = whiteText ? light <= 0.27 : light >= 0.115;
  return !cutout && border.share > 0.55 && useful ? { ...recipe, flat: border.colour } : recipe;
}

/** 主体边缘有几成和底色差不多。 */
function paleRim({ data, width, height }: Raster, alpha: Float32Array, base: RGB): number {
  const step = Math.max(1, Math.floor(Math.max(width, height) / 500));
  const w = Math.ceil(width / step);
  const h = Math.ceil(height / step);
  const small = Float32Array.from({ length: w * h }, (_, i) => alpha[(Math.floor(i / w) * width + (i % w)) * step]);
  const soft = boxBlur(small, w, h, 1, Math.max(2, roundEven(Math.min(w, h) * 0.012)));
  let rim = 0;
  let pale = 0;
  for (let i = 0; i < small.length; i++) {
    if (small[i] <= 0.9 || soft[i] >= 0.93) continue;
    const at = (Math.floor(i / w) * width + (i % w)) * step * 4;
    rim++;
    if (Math.abs(data[at] - base[0]) < 26 && Math.abs(data[at + 1] - base[1]) < 26 && Math.abs(data[at + 2] - base[2]) < 26) pale++;
  }
  return rim > 30 ? pale / rim : 0;
}

function softTint({ data }: Raster, { alpha }: Cutout): RGB {
  const colours: number[] = [];
  for (let i = 0, n = 0; i < alpha.length; i++) {
    if (alpha[i] > 0.6 && n++ % 11 === 0) colours.push(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  }
  const tint = livelyTint(colours);
  if (Math.max(...tint) - Math.min(...tint) <= 14) return [214, 225, 240];
  return [Math.trunc(tint[0]), Math.trunc(tint[1]), Math.trunc(tint[2])];
}

/** 用户在自动的结果上动手改。没写的就是不动。 */
export interface Adjustment {
  /** 主体放大几倍。 */
  readonly zoom?: number;
  /** 往右、往下挪多少，画布像素。 */
  readonly right?: number;
  readonly down?: number;
  /** 逆时针转多少度。 */
  readonly rotation?: number;
  /** 左边淡出多宽，画布像素。 */
  readonly fade?: number;
}

export function adjust(recipe: Recipe, { zoom = 1, right = 0, down = 0, rotation, fade = recipe.fade }: Adjustment): Recipe {
  const p = recipe.placement;
  // 风景没有主体，淡出的地方跟着字走，不跟着图走
  const move = (x: number) => (p.kind === 'scene' ? x : p.toX + (x - p.toX) * zoom + right);
  const turned = rotation ?? p.rotation;
  const placement: Placement = {
    ...p,
    scale: p.scale * zoom,
    toX: p.toX + right,
    toY: p.toY + down,
    rotation: Math.abs(turned) > 0.5 ? turned : 0, // 半度看不出来，不转，画得快
    left: move(p.left),
    right: move(p.right),
    faceX: move(p.faceX),
  };
  return { ...recipe, placement, fade };
}
