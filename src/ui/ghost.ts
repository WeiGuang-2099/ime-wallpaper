// 拖的时候，整张图在候选框外面淡淡地露出来，好知道往哪边拖。
import { CANVAS_HEIGHT } from '../core/canvas.ts';
import { leftFade } from '../core/paint.ts';
import type { Recipe } from '../core/recipe.ts';
import type { Raster } from '../core/resample.ts';
import { pen, putPixels } from './dom.ts';

export interface Ghost {
  readonly element: HTMLCanvasElement;
  use(picture: Raster, cutout: boolean): void;
  /** window 是候选框里铺图的那一块，pixel 是画布的 1 个像素在屏幕上占多少 CSS 像素。 */
  draw(recipe: Recipe, window: { readonly width: number; readonly height: number }, pixel: number): void;
}

export function createGhost(): Ghost {
  const element = document.createElement('canvas');
  element.className = 'ghost';
  const small = document.createElement('canvas');
  let size = { width: 1, height: 1 };
  let cut = false;

  return {
    element,
    use(picture, cutout) {
      size = { width: picture.width, height: picture.height };
      cut = cutout;
      const k = Math.min(1, 900 / Math.max(picture.width, picture.height));
      small.width = Math.max(1, Math.round(picture.width * k));
      small.height = Math.max(1, Math.round(picture.height * k));
      pen(small).drawImage(putPixels(picture), 0, 0, small.width, small.height);
    },
    draw(recipe, { width, height }, pixel) {
      const tall = CANVAS_HEIGHT * pixel;
      element.width = Math.round(width);
      element.height = Math.round(tall);
      element.style.top = `${(height - tall) / 2}px`;
      const { fromX, fromY, toX, toY, scale, rotation } = recipe.placement;
      const context = pen(element);
      context.scale(pixel, pixel);
      context.translate(toX, toY);
      context.rotate((-rotation * Math.PI) / 180);
      context.scale(scale, scale);
      context.drawImage(small, -fromX, -fromY, size.width, size.height);
      if (cut) return;
      const [from, to] = leftFade(recipe).map((x) => x * pixel);
      const fade = context.createLinearGradient(from, 0, to, 0);
      fade.addColorStop(0, 'transparent');
      fade.addColorStop(1, '#000');
      context.resetTransform();
      context.globalCompositeOperation = 'destination-in';
      context.fillStyle = fade;
      context.fillRect(0, 0, element.width, element.height);
    },
  };
}
