// 页面上的小工具。
import type { RGB } from '../core/colour.ts';
import type { Raster } from '../core/resample.ts';

/** 找页面里一定有的元素，没有就是网页写错了。 */
export function get<T extends HTMLElement = HTMLElement>(selector: string, inside: ParentNode = document): T {
  const found = inside.querySelector<T>(selector);
  if (!found) throw new Error(`页面里没有 ${selector}`);
  return found;
}

/** 照写死的一段 HTML 做一个元素。用户的文件名这类文字不能放进来，要用 textContent。 */
export function make(html: string): HTMLElement {
  const holder = document.createElement('template');
  holder.innerHTML = html;
  return holder.content.firstElementChild as HTMLElement;
}

/** 写成 CSS 的颜色。 */
export const rgb = (colour: RGB) => `rgb(${colour.join()})`;

export function pen(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器不给画布');
  context.imageSmoothingQuality = 'high';
  return context;
}

/** 把像素放到画布上，画布跟着变成一样大。 */
export function putPixels({ data, width, height }: Raster, canvas = document.createElement('canvas')): HTMLCanvasElement {
  canvas.width = width;
  canvas.height = height;
  pen(canvas).putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  return canvas;
}

/** 让页面先喘口气，把刚改的显示出来，再接着算。 */
export const breathe = () => new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

export interface Changes<T> {
  /** 改了一点。held 是鼠标还按着；滚轮和按键没有松手，停一会儿就算改完。 */
  change(to: T, held: boolean): void;
  /** 松手了。 */
  settled(): void;
}

export interface Drag {
  /** 从按下的地方算起，往右、往下挪了多少 CSS 像素。 */
  move(right: number, down: number): void;
  end(moved: boolean): void;
}

/** 按住拖。start 不返回东西，这一下就不算。 */
export function onDrag(element: HTMLElement, start: (event: PointerEvent) => Drag | undefined): void {
  element.addEventListener('pointerdown', (down) => {
    if (down.button !== 0 || !down.isPrimary) return;
    const drag = start(down);
    if (!drag) return;
    down.stopPropagation();
    element.setPointerCapture(down.pointerId);
    let moved = false;
    const move = (e: PointerEvent) => {
      const [x, y] = [e.clientX - down.clientX, e.clientY - down.clientY];
      if (!moved && Math.hypot(x, y) < 2) return; // 手抖不算
      moved = true;
      drag.move(x, y);
    };
    const over = new AbortController();
    const stop = () => {
      over.abort();
      drag.end(moved);
    };
    element.addEventListener('pointermove', move, over);
    element.addEventListener('pointerup', stop, over);
    element.addEventListener('pointercancel', stop, over);
  });
}
