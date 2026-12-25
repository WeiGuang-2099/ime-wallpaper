// 多备几种底色：图里最多的几种颜色，调浅了配黑字，调深了配白字。
import { labOf } from './analyse.ts';
import { fromLab, type RGB } from './colour.ts';
import { roundEven } from './numbers.ts';
import type { Raster } from './resample.ts';

/** 一种颜色偏向哪边，不管深浅浓淡：CIELAB 里 a、b 的方向，长度是 1。 */
export type Hue = readonly [a: number, b: number];

/** 比这还淡的算灰，不算颜色。 */
const GREY = 7;
/** 把一圈颜色分成这么多格来数。 */
const PARTS = 12;
/** 一种颜色至少要占这么多，不然是杂点。 */
const LEAST = 0.02;
/** 两种颜色差不到 30 度，看着就是同一种。 */
const APART = Math.cos(Math.PI / 6);

/** overview 是缩小的整张图。最多挑 most 种，多的在前，彼此看得出差别。黑白的图一种也没有。 */
export function huesOf(overview: Raster, most = 3): Hue[] {
  const lab = labOf(overview);
  const parts = Array.from({ length: PARTS }, () => ({ a: 0, b: 0, much: 0 }));
  for (let i = 0; i < lab.length; i += 3) {
    const [a, b] = [lab[i + 1], lab[i + 2]];
    const chroma = Math.hypot(a, b);
    if (chroma < GREY || overview.data[(i / 3) * 4 + 3] < 128) continue; // 透明的地方没有颜色
    const part = parts[Math.floor(((Math.atan2(b, a) / Math.PI + 1) / 2) * PARTS) % PARTS];
    part.a += a;
    part.b += b;
    part.much += Math.sqrt(chroma); // 鲜艳的多算一点，但也不能让一小块盖过一大片
  }
  const enough = LEAST * Math.sqrt(GREY) * (lab.length / 3);
  const hues: Hue[] = [];
  for (const { a, b } of parts.filter(({ much }) => much > enough).sort((p, q) => q.much - p.much)) {
    const hue: Hue = [a / Math.hypot(a, b), b / Math.hypot(a, b)];
    if (hues.length < most && hues.every((other) => other[0] * hue[0] + other[1] * hue[1] < APART)) hues.push(hue);
  }
  return hues;
}

/** 用这种颜色做底：浅的给黑字，深的给白字，字放上去都看得清。 */
export function baseOf([a, b]: Hue, dark: boolean): RGB {
  const [light, strength] = dark ? [20, 20] : [93.5, 9];
  const [red, green, blue] = fromLab(light, a * strength, b * strength);
  return [roundEven(red), roundEven(green), roundEven(blue)];
}

/** 这种颜色叫什么，中文和英文。同一种颜色，浅的叫粉，深的就叫红了。 */
export function nameOfHue([a, b]: Hue, dark: boolean): [zh: string, en: string] {
  const angle = (Math.atan2(b, a) * 180) / Math.PI;
  const names: [upTo: number, zh: string, en: string][] = [
    [-135, '青', 'teal'],
    [-70, '蓝', 'blue'],
    [-15, '紫', 'purple'],
    dark ? [30, '红', 'red'] : [30, '粉', 'pink'],
    dark ? [75, '棕', 'brown'] : [75, '橙', 'orange'],
    [110, '黄', 'yellow'],
    [165, '绿', 'green'],
    [180, '青', 'teal'],
  ];
  const [, zh, en] = names.find(([upTo]) => angle <= upTo)!;
  return [zh, en];
}
