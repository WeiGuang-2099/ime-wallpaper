// 微调：大小、左右、淡入三根滑条，和几种底色。候选框里拖图、滚轮缩放、方向键，管的也是同一件事。
import { baseOf, nameOfHue, type Hue } from '../core/hues.ts';
import { CANVAS_WIDTH } from '../core/canvas.ts';
import type { RGB } from '../core/colour.ts';
import { clamp } from '../core/numbers.ts';
import type { Recipe, Recipes } from '../core/recipe.ts';
import { get, make, onDrag, rgb, type Changes } from './dom.ts';
import { t } from './language.ts';
import { moveBy, zoomTo, type Nudge } from './nudge.ts';

/** 正在改的是哪张、改成什么样了。 */
export interface Subject {
  /** 自动摆好的，没有动过的。 */
  readonly recipe: Recipe;
  readonly nudge: Nudge;
  readonly pictureHeight: number;
  /** 候选框里铺图的地方在屏幕上多宽，CSS 像素。 */
  readonly width: number;
}

/** 没有就是取自图的。 */
export type Base = RGB | 'white' | undefined;

export interface Swatch {
  readonly value: Base;
  readonly colour: RGB;
  readonly name: string;
}

/** 有哪几种底色能挑：自动取的、白的，和图里最多的几种颜色。 */
export function swatchesFor(recipes: Recipes, hues: readonly Hue[], dark: boolean): Swatch[] {
  const list: Swatch[] = [{ value: undefined, colour: recipes[dark ? 'dark' : 'light'].base, name: t('自动', 'Automatic') }];
  if (!dark && Math.min(...recipes.light.base) < 255) list.push({ value: 'white', colour: recipes.white.base, name: t('白', 'White') });
  for (const hue of hues) {
    const colour = baseOf(hue, dark);
    const [zh, en] = nameOfHue(hue, dark);
    list.push({ value: colour, colour, name: t(`图里的${zh}`, `The ${en} in the picture`) });
  }
  return list;
}

export interface Tune {
  /** 滑条对准现在的样子。cutout 是没有底的图，左边不用淡入。 */
  show(on: Subject, fade: number, cutout: boolean): void;
  swatches(list: readonly Swatch[], own: Base): void;
}

/** now 不返回东西，就是现在不让动。frame 是候选框。 */
export function createTune(box: HTMLElement, frame: HTMLElement, now: () => Subject | undefined, { change, settled }: Changes<Nudge>, choose: (base: Base) => void): Tune {
  const [size, right, fade] = ['#size', '#right', '#fade'].map((id) => get<HTMLInputElement>(id, box));
  const put = (slider: HTMLInputElement, value: number) => {
    slider.value = String(value);
    const [low, high] = [Number(slider.min), Number(slider.max)];
    slider.style.setProperty('--at', `${clamp((value - low) / (high - low), 0, 1) * 100}%`);
  };
  const slide = (slider: HTMLInputElement, to: (on: Subject, value: number) => Nudge) => {
    slider.addEventListener('input', () => {
      const on = now();
      if (on) change(to(on, Number(slider.value)), true);
    });
    slider.addEventListener('change', settled);
  };
  slide(size, ({ recipe, nudge }, value) => zoomTo(recipe, nudge, 2 ** value));
  slide(right, ({ recipe, nudge, pictureHeight }, value) => moveBy(recipe, { ...nudge, right: 0 }, value, 0, pictureHeight));
  slide(fade, ({ nudge }, value) => ({ ...nudge, fade: value }));

  onDrag(frame, () => {
    const on = now();
    if (!on) return undefined;
    const pixel = on.width / CANVAS_WIDTH;
    return {
      move: (x, y) => change(moveBy(on.recipe, on.nudge, x / pixel, y / pixel, on.pictureHeight), true),
      end: (moved) => moved && settled(),
    };
  });
  frame.addEventListener('wheel', (e) => {
    const on = now();
    if (!on || e.ctrlKey) return; // 按着 Ctrl 是缩放整个网页
    e.preventDefault();
    change(zoomTo(on.recipe, on.nudge, on.nudge.zoom * Math.exp(-clamp(e.deltaY, -100, 100) * 0.0006)), false);
  }, { passive: false });
  frame.addEventListener('keydown', (e) => {
    const on = now();
    if (!on || e.ctrlKey || e.altKey || e.metaKey) return;
    const { recipe, nudge, pictureHeight } = on;
    const step = e.shiftKey ? 60 : 12;
    const move = (x: number, y: number) => () => moveBy(recipe, nudge, x * step, y * step, pictureHeight);
    const zoom = (times: number) => () => zoomTo(recipe, nudge, nudge.zoom * times);
    const next = { ArrowLeft: move(-1, 0), ArrowRight: move(1, 0), ArrowUp: move(0, -1), ArrowDown: move(0, 1), '+': zoom(1.05), '=': zoom(1.05), '-': zoom(1 / 1.05) }[e.key];
    if (!next) return;
    e.preventDefault();
    change(next(), false);
  });

  const colours = get('.swatches', box);
  let shown = '';
  return {
    show({ nudge }, wide, cutout) {
      put(size, Math.log2(nudge.zoom));
      put(right, nudge.right);
      put(fade, wide);
      (fade.parentElement as HTMLElement).hidden = cutout;
    },
    swatches(list, own) {
      get('.tones', box).hidden = list.length < 2;
      const text = JSON.stringify(list);
      if (text !== shown) {
        shown = text;
        colours.replaceChildren(...list.map(({ value, colour, name }) => {
          const swatch = make('<button type="button" class="swatch"></button>');
          swatch.style.setProperty('--own', rgb(colour));
          swatch.title = name;
          swatch.setAttribute('aria-label', name);
          swatch.addEventListener('click', () => choose(value));
          return swatch;
        }));
      }
      [...colours.children].forEach((swatch, i) => swatch.setAttribute('aria-pressed', String(String(list[i].value) === String(own))));
    },
  };
}
