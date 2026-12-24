// 用户在自动摆好的结果上挪了多少、放大了多少。这里只管换算，画布像素，不碰页面。
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../core/canvas.ts';
import { clamp } from '../core/numbers.ts';
import { fadeEnd } from '../core/paint.ts';
import { adjust, type Recipe } from '../core/recipe.ts';

export interface Nudge {
  readonly zoom: number;
  readonly right: number;
  readonly down: number;
  /** 淡出多宽。没有就是没动过。 */
  readonly fade?: number;
}

export const STILL: Nudge = { zoom: 1, right: 0, down: 0 };
export const isStill = (n: Nudge) => n.zoom === 1 && n.right === 0 && n.down === 0 && n.fade === undefined;

export interface Span {
  readonly left: number;
  readonly right: number;
}

/** 主体占画布的哪一段。风景没有主体，拿最显眼的那一点左右各 150。 */
export function spanOf({ placement: p }: Recipe, { zoom, right }: Nudge): Span {
  const [from, to] = p.kind === 'scene' ? [p.toX - 150, p.toX + 150] : [p.left, p.right];
  const at = (x: number) => p.toX + (x - p.toX) * zoom + right;
  return { left: at(from), right: at(to) };
}

const middle = ({ left, right }: Span) => (left + right) / 2;

/** 放大到 zoom 倍，主体的中间留在原地。 */
export function zoomTo(recipe: Recipe, nudge: Nudge, zoom: number): Nudge {
  const next = { ...nudge, zoom: clamp(zoom, 0.4, 4) };
  return { ...next, right: nudge.right + middle(spanOf(recipe, nudge)) - middle(spanOf(recipe, next)) };
}

/** 拖主体的一头，让它跟着鼠标走，另一头对称地动。by 是往外拉了多少。 */
export function stretch(recipe: Recipe, start: Nudge, by: number): Nudge {
  const { left, right } = spanOf(recipe, start);
  const half = Math.max((right - left) / 2, 40);
  return zoomTo(recipe, start, (start.zoom * (half + by)) / half);
}

/** 往右、往下挪。主体不会挪出画布，图也不会从候选框里完全跑掉。pictureHeight 是原图多高，像素。 */
export function moveBy(recipe: Recipe, start: Nudge, right: number, down: number, pictureHeight: number): Nudge {
  const { placement: p } = recipe;
  const now = middle(spanOf(recipe, start));
  const size = p.scale * start.zoom;
  const top = p.toY - p.fromY * size;
  const spare = 40;
  return {
    ...start,
    right: start.right + clamp(now + right, 200, CANVAS_WIDTH - 50) - now,
    down: clamp(start.down + down, CANVAS_HEIGHT / 2 + spare - top - pictureHeight * size, CANVAS_HEIGHT / 2 - spare - top),
  };
}

/** 把淡出的起点拖到画布的 x。 */
export function fadeFrom(recipe: Recipe, nudge: Nudge, x: number): Nudge {
  return { ...nudge, fade: clamp(fadeEnd(adjust(recipe, nudge).placement) - x, 0, 2600) };
}
