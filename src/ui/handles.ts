// 候选框下面的手柄，每个都正对着它管的那一段：楔形是淡入，方括号是主体。直接在候选框里拖图、滚轮缩放也行。
import { CANVAS_WIDTH } from '../core/canvas.ts';
import { clamp } from '../core/numbers.ts';
import { leftFade } from '../core/paint.ts';
import { adjust, type Recipe } from '../core/recipe.ts';
import { get, onDrag, type Changes, type Drag } from './dom.ts';
import { fadeFrom, moveBy, spanOf, stretch, zoomTo, type Nudge } from './nudge.ts';

/** 正在改的是哪张、改成什么样了。 */
export interface Subject {
  /** 自动摆好的，没有动过的。 */
  readonly recipe: Recipe;
  readonly nudge: Nudge;
  readonly pictureHeight: number;
  readonly cutout: boolean;
  /** 画布的 1 个像素在屏幕上占多少 CSS 像素，和候选框里铺图的地方从哪儿开始。 */
  readonly pixel: number;
  readonly start: number;
}

export interface Handles {
  place(on: Subject, dragging: boolean): void;
  /** 让一个候选框里能拖图、滚轮缩放。now 不返回东西，就是现在不归它管。 */
  attach(frame: HTMLElement, now: () => Subject | undefined): void;
}

export function createHandles(element: HTMLElement, now: () => Subject | undefined, { change, settled }: Changes<Nudge>): Handles {
  const part = (name: string) => get(`.${name}`, element);
  const [wedge, fade, fadeName, span, left, middle, right, sizeName, base] = ['wedge', 'fade-from', 'fade-name', 'span', 'end-left', 'middle', 'end-right', 'size-name', 'base'].map(part);

  /** 拖一个手柄。by 说往右、往下挪了多少画布像素时该变成什么样。 */
  const drag = (handle: HTMLElement, by: (on: Subject, right: number, down: number) => Nudge, what = now) =>
    onDrag(handle, (): Drag | undefined => {
      const on = what();
      if (!on) return undefined;
      return {
        move: (x, y) => change(by(on, x / on.pixel, y / on.pixel), true),
        end: (moved) => moved && settled(),
      };
    });
  drag(left, (on, x) => stretch(on.recipe, on.nudge, -x));
  drag(right, (on, x) => stretch(on.recipe, on.nudge, x));
  drag(middle, (on, x) => moveBy(on.recipe, on.nudge, x, 0, on.pictureHeight));
  drag(fade, (on, x) => fadeFrom(on.recipe, on.nudge, leftFade(adjust(on.recipe, on.nudge))[0] + x));

  const keys = (handle: HTMLElement, by: (on: Subject, right: number, up: number) => Nudge) =>
    handle.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      const on = now();
      if (!step || !on) return;
      e.preventDefault();
      const far = e.shiftKey ? 5 : 1;
      change(by(on, step[0] * far, step[1] * far), false);
    });
  keys(right, (on, x, up) => zoomTo(on.recipe, on.nudge, on.nudge.zoom * 1.02 ** (x + up)));
  keys(middle, (on, x, up) => moveBy(on.recipe, on.nudge, x * 12, -up * 12, on.pictureHeight));
  keys(fade, (on, x, up) => fadeFrom(on.recipe, on.nudge, leftFade(adjust(on.recipe, on.nudge))[0] + (x + up) * 24));

  return {
    place({ recipe, nudge, cutout, pixel, start }, dragging) {
      const width = CANVAS_WIDTH * pixel;
      const at = (x: number) => clamp(start + x * pixel, 0, start + width + 24);
      const subject = spanOf(recipe, nudge);
      const [from, to] = leftFade(adjust(recipe, nudge)).map(at);
      const [a, b] = [at(subject.left), at(subject.right)];
      for (const part of [wedge, fade, fadeName]) part.hidden = cutout;
      wedge.style.cssText = `left:${from}px;width:${Math.max(to - from, 1)}px`;
      fade.style.left = `${from}px`;
      fadeName.style.right = `${element.clientWidth - from + 10}px`;
      span.style.cssText = `left:${a}px;width:${b - a}px`;
      left.style.left = `${a}px`;
      middle.style.left = `${(a + b) / 2}px`;
      right.style.left = `${b}px`;
      sizeName.style.left = `${b + 12}px`;
      sizeName.textContent = dragging && nudge.zoom !== 1 ? `大小 ${Math.round(nudge.zoom * 100)}%` : '大小、位置';
      // 手柄会撞上左边的底色时，把底色挪到下一行。拖的时候先不挪，免得页面跳
      const reach = Math.min(a, cutout ? a : from - fadeName.offsetWidth - 10);
      if (!dragging) element.classList.toggle('stacked', reach < base.offsetWidth + 16);
      right.setAttribute('aria-valuenow', String(Math.round(nudge.zoom * 100)));
      right.setAttribute('aria-valuetext', `${Math.round(nudge.zoom * 100)}%`);
      middle.setAttribute('aria-valuenow', String(Math.round(nudge.right)));
      middle.setAttribute('aria-valuetext', `往右 ${Math.round(nudge.right)}，往下 ${Math.round(nudge.down)}`);
      fade.setAttribute('aria-valuenow', String(Math.round(((from - start) / width) * 100)));
    },
    attach(frame, what) {
      drag(frame, (on, x, y) => moveBy(on.recipe, on.nudge, x, y, on.pictureHeight), what);
      const zoom = (e: WheelEvent) => {
        const on = what();
        if (!on || e.ctrlKey) return; // 按着 Ctrl 是缩放整个网页
        e.preventDefault();
        change(zoomTo(on.recipe, on.nudge, on.nudge.zoom * Math.exp(-clamp(e.deltaY, -100, 100) * 0.0006)), false);
      };
      frame.addEventListener('wheel', zoom, { passive: false });
    },
  };
}
