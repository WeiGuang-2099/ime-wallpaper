// 画一个候选框，和系统里的一样大：图铺在下面，字和按钮盖在上面。尺寸全部来自 windowModel。
import { BUTTONS, centreOf, ITEM_GAP, layoutWindow, type Button, type WindowLayout, type WindowSettings } from '../core/windowModel.ts';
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
  let layout = layoutWindow([1], { tier: 'medium', fontSize: 16 });
  /** 浏览器照系统的"文本大小"把整个网页放大了，这里要缩回去，才和真的一样大。 */
  let actual = 1;
  let shrink = 1;

  return {
    element,
    get area() {
      return { width: layout.areaWidth * actual * shrink, height: layout.areaHeight * actual * shrink };
    },
    get shrink() {
      return shrink;
    },
    show(words, settings, whiteText = false, background = '#f6f6f6') {
      layout = layoutWindow(lengthsOf(words), settings);
      actual = 1 / (settings.textScale ?? 1);
      frame.style.cssText = `width:${layout.width}px;height:${layout.height}px`;
      frame.classList.toggle('dark', whiteText);
      picture.style.background = background;
      ink.innerHTML = drawInk(words, layout, whiteText);
    },
    fit(room) {
      shrink = Math.min(1, room / (layout.width * actual));
      const scale = actual * shrink;
      frame.style.transform = scale === 1 ? '' : `scale(${scale})`;
      element.style.width = `${layout.width * scale}px`;
      element.style.height = `${layout.height * scale}px`;
    },
    paint(strip) {
      const width = Math.round(layout.areaWidth * actual * shrink * devicePixelRatio);
      const height = Math.round(layout.areaHeight * actual * shrink * devicePixelRatio);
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
function drawInk(words: readonly string[], layout: WindowLayout, white: boolean): string {
  const { width, height, margin, itemsStart, itemWidths, itemHeight, numberStart, textStart, textSize, iconGrowth } = layout;
  const colour = white ? '#fff' : '#000';
  const y = height / 2;
  let x = itemsStart + margin;
  const chosen = `<b style="left:${x}px;top:${(height - itemHeight) / 2}px;width:${itemWidths[0]}px;height:${itemHeight}px;border-radius:4px;background:${white ? 'rgb(255 255 255/.14)' : 'rgb(0 0 0/.055)'}"></b>
    <b style="left:${x}px;top:${y - 8}px;width:3px;height:16px;border-radius:1.5px;background:${white ? '#4cc2ff' : '#0067c0'}"></b>`;
  const type = `font-size:${textSize}px;line-height:${height}px`;
  const items = words.map((word, i) => {
    const item = `<span style="left:${x + numberStart}px;${type}">${i + 1}</span><span class="word" style="left:${x + textStart}px;${type}">${word}</span>`;
    x += itemWidths[i] + ITEM_GAP;
    return item;
  });
  const line = (fromRight: number, moves: number) => `M${centreOf({ fromRight, moves }, layout)} ${y - 14}v28`;
  const icon = (button: Button, shape: string) => `<g transform="translate(${centreOf(button, layout)} ${y}) scale(${1 + iconGrowth / 16})">${shape}</g>`;
  // 上一页（在第一页是灰的）、下一页、表情、展开
  const buttons = `<svg width="${width}" height="${height}" fill="${colour}">
    <path d="${line(112, 4)}${line(59, 2)}${line(30, 1)}" stroke="${colour}" stroke-opacity=".12"/>
    ${icon(BUTTONS.previous, '<path fill-opacity=".35" d="M3 -4.6L-3.6 0L3 4.6z"/>')}
    ${icon(BUTTONS.next, '<path d="M-3 -4.6L3.6 0L-3 4.6z"/>')}
    ${icon(BUTTONS.emoji, `<rect x="-6.7" y="-5.6" width="13.4" height="12.3" rx="3" fill="none" stroke="${colour}" stroke-width="1.3"/>
    <circle cx="1.1" cy="-4.7" r="2.5"/><circle cx="5.3" cy="-4.7" r="2.5"/><path d="M-1.2 -4h8.8l-4.4 4.6z"/>`)}
    ${icon(BUTTONS.expand, `<path d="M-5.6 -2.6l5.6 5.6l5.6 -5.6" fill="none" stroke="${colour}" stroke-width="1.3"/>`)}</svg>`;
  return chosen + items.join('') + buttons;
}
