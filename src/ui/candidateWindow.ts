// 画一个候选框，和系统里的一样大：图铺在下面，字和按钮盖在上面。尺寸全部来自 windowModel。
import { ITEM_GAP, ITEMS_START, layoutWindow, TEXT_START, type WindowLayout, type WindowSettings } from '../core/windowModel.ts';
import { make, pen } from './dom.ts';
import { lengthsOf } from './samples.ts';

export interface CandidateWindow {
  readonly element: HTMLElement;
  /** 铺图的那一块在屏幕上多宽、多高，CSS 像素。 */
  readonly area: { readonly width: number; readonly height: number };
  /** 屏幕放不下时缩小到几成。 */
  readonly shrink: number;
  /** background 不写就是系统原来的灰白色。 */
  show(words: readonly string[], settings: WindowSettings, whiteText?: boolean, background?: string): void;
  /** room 是最多能占多宽。 */
  fit(room: number): void;
  /** strip 是成品正中间的一条，左右画全。不写就擦掉。 */
  paint(strip?: HTMLCanvasElement): void;
  /** 看不清的词下面画红色的波浪线。 */
  underline(unclear: readonly number[]): void;
}

export function createCandidateWindow(): CandidateWindow {
  const element = make('<div class="fit"><div class="win" aria-hidden="true" lang="zh-CN"><div class="pic"><canvas></canvas></div><div class="ink"></div></div></div>');
  const frame = element.firstElementChild as HTMLElement;
  const [picture, ink] = [...frame.children] as HTMLElement[];
  const canvas = picture.firstElementChild as HTMLCanvasElement;
  let layout = layoutWindow([1], 'medium', 16);
  let shrink = 1;

  return {
    element,
    get area() {
      return { width: layout.areaWidth * shrink, height: layout.areaHeight * shrink };
    },
    get shrink() {
      return shrink;
    },
    show(words, settings, whiteText = false, background = '#f6f6f6') {
      layout = layoutWindow(lengthsOf(words), settings.tier, settings.fontSize);
      frame.style.cssText = `width:${layout.width}px;height:${layout.height}px`;
      frame.classList.toggle('dark', whiteText);
      picture.style.background = background;
      ink.innerHTML = drawInk(words, layout, settings.fontSize, whiteText);
    },
    fit(room) {
      shrink = Math.min(1, room / layout.width);
      frame.style.transform = shrink < 1 ? `scale(${shrink})` : '';
      element.style.width = `${layout.width * shrink}px`;
      element.style.height = `${layout.height * shrink}px`;
    },
    paint(strip) {
      const width = Math.round(layout.areaWidth * shrink * devicePixelRatio);
      const height = Math.round(layout.areaHeight * shrink * devicePixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = pen(canvas);
      context.clearRect(0, 0, width, height);
      if (!strip) return;
      const tall = (strip.height * width) / strip.width;
      const top = (height - tall) / 2;
      context.drawImage(strip, 0, strip.width === width ? Math.round(top) : top, width, tall);
    },
    underline(unclear) {
      ink.querySelectorAll('.word').forEach((word, i) => word.classList.toggle('bad', unclear.includes(i)));
    },
  };
}

/** 字和按钮。words 只来自写死的例子。 */
function drawInk(words: readonly string[], { width, height, margin, itemWidths, itemHeight }: WindowLayout, size: number, white: boolean): string {
  const colour = white ? '#fff' : '#000';
  const y = height / 2;
  let x = ITEMS_START + margin;
  const chosen = `<b style="left:${x}px;top:${(height - itemHeight) / 2}px;width:${itemWidths[0]}px;height:${itemHeight}px;border-radius:4px;background:${white ? 'rgb(255 255 255/.14)' : 'rgb(0 0 0/.055)'}"></b>
    <b style="left:${x}px;top:${y - 8}px;width:3px;height:16px;border-radius:1.5px;background:${white ? '#4cc2ff' : '#0067c0'}"></b>`;
  const type = `font-size:${size}px;line-height:${height}px`;
  const items = words.map((word, i) => {
    const item = `<span class="n" style="left:${x + TEXT_START / 2}px;${type}">${i + 1}</span><span class="word" style="left:${x + TEXT_START}px;${type}">${word}</span>`;
    x += itemWidths[i] + ITEM_GAP;
    return item;
  });
  // 上一页（在第一页是灰的）、下一页、表情、展开
  const buttons = `<svg width="118" height="${height}" style="left:${width - margin - 118}px" fill="${colour}">
    <path d="M6 ${y - 14}v28M59 ${y - 14}v28M88 ${y - 14}v28" stroke="${colour}" stroke-opacity=".12"/>
    <path fill-opacity=".35" d="M23.7 ${y - 4.6}L17.1 ${y}L23.7 ${y + 4.6}z"/><path d="M41.7 ${y - 4.6}L48.3 ${y}L41.7 ${y + 4.6}z"/>
    <rect x="67.3" y="${y - 5.6}" width="13.4" height="12.3" rx="3" fill="none" stroke="${colour}" stroke-width="1.3"/>
    <circle cx="75.1" cy="${y - 4.7}" r="2.5"/><circle cx="79.3" cy="${y - 4.7}" r="2.5"/><path d="M72.8 ${y - 4}h8.8l-4.4 4.6z"/>
    <path d="M96.7 ${y - 2.6}l5.6 5.6l5.6-5.6" fill="none" stroke="${colour}" stroke-width="1.3"/></svg>`;
  return chosen + items.join('') + buttons;
}
