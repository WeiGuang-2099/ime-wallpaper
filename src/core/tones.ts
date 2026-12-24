// 底色：从图里取，不用纯白和近黑。浅的配黑字，深的配白字。
import { labOf } from './analyse.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './canvas.ts';
import { fromLab, luminance, type RGB } from './colour.ts';
import type { Placement } from './layout.ts';
import { clamp, percentile, roundEven } from './numbers.ts';
import { crop, resize, type Raster } from './resample.ts';
import { stripHeight, usualLayout, type WindowSettings } from './windowModel.ts';

export interface Tones {
  readonly light: RGB;
  readonly dark: RGB;
  /** 露出来的部分里，八成的像素不比这更亮（0 到 1）。很低就是几乎全暗，该用深色底。 */
  readonly bright: number;
}

/** 候选框会露出来的那一块图，从主体左边一点到画布右边。只用来取色，所以缩得很小。 */
function shownPart(picture: Raster, { fromX, fromY, toX, toY, scale }: Placement, settings: WindowSettings): Raster {
  const half = stripHeight(usualLayout(settings)) / 2;
  const x = (at: number) => clamp((at - toX) / scale + fromX, 0, picture.width);
  const y = (at: number) => clamp((at - toY) / scale + fromY, 0, picture.height);
  const left = Math.trunc(x(toX - 430));
  const top = Math.trunc(y(CANVAS_HEIGHT / 2 - half));
  const part = crop(picture, left, top, Math.max(left + 2, roundEven(x(CANVAS_WIDTH))), Math.max(top + 2, roundEven(y(CANVAS_HEIGHT / 2 + half))));
  return resize(part, clamp(part.width, 8, 240), clamp(part.height, 8, 120), 'box');
}

/** 按权重平均。每三个数一个颜色，weigh 返回 0 就是不算它。 */
function average(colours: Float32Array, weigh: (l: number, chroma: number) => number): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < colours.length; i += 3) {
    const w = weigh(colours[i], Math.hypot(colours[i + 1], colours[i + 2]));
    for (let c = 0; c < 3; c++) sum[c] += colours[i + c] * w;
    total += w;
  }
  return [sum[0] / total, sum[1] / total, sum[2] / total];
}

const whole = (colour: RGB): RGB => [roundEven(colour[0]), roundEven(colour[1]), roundEven(colour[2])];

export function tones(picture: Raster, overview: Raster, placement: Placement, settings: WindowSettings): Tones {
  const shown = shownPart(picture, placement, settings);
  const lab = labOf(shown);
  const [, a, b] = average(lab, (_, chroma) => chroma + 2);
  const strength = Math.hypot(a, b);
  const light = Math.min(strength * 0.16, 3.2) / Math.max(strength, 1e-6);

  // 深色取整张图最暗的四成，露出来的部分再多算一份
  const step = Math.max(1, Math.floor(lab.length / 3 / 2000));
  const all = [...labOf(overview)];
  for (let i = 0; i < lab.length; i += 3 * step) all.push(lab[i], lab[i + 1], lab[i + 2]);
  const limit = percentile(Float32Array.from({ length: all.length / 3 }, (_, i) => all[i * 3]), 40);
  const [deepL, deepA, deepB] = average(Float32Array.from(all), (l) => (l <= limit ? Math.sqrt(Math.max(l, 4)) : 0));
  const deepStrength = Math.hypot(deepA, deepB);
  const dark = Math.min(deepStrength * 1.1, 15) / Math.max(deepStrength, 1e-6);

  const brightness = new Float32Array(lab.length / 3);
  for (let i = 0; i < brightness.length; i++) brightness[i] = luminance(shown.data[i * 4], shown.data[i * 4 + 1], shown.data[i * 4 + 2]);
  return {
    light: whole(fromLab(97.2, a * light, b * light)),
    dark: whole(fromLab(clamp(deepL * 0.8 + 5, 12, 21), deepA * dark, deepB * dark)),
    bright: percentile(brightness, 80),
  };
}
