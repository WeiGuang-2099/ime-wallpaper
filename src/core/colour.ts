// 颜色换算：sRGB、亮度、CIELAB。
import { clamp } from './numbers.ts';

/** 红、绿、蓝，0 到 255，可以有小数。 */
export type RGB = readonly [r: number, g: number, b: number];

const FINE = 16;
const LINEAR = Float64Array.from({ length: 255 * FINE + 2 }, (_, i) => {
  const v = i / FINE / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** 一个通道（0 到 255，可以有小数）换成光的强弱（0 到 1）。查表，整数处分毫不差。 */
export function linear(v: number): number {
  const at = v * FINE;
  const i = Math.floor(at);
  return LINEAR[i] + (LINEAR[i + 1] - LINEAR[i]) * (at - i);
}

/** 亮度，0 全黑，1 全白。算对比度用的就是它。 */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** 亮度换成人眼感觉的明暗，0 到 1。 */
export function perceived(light: number): number {
  return light <= 0.0031308 ? light * 12.92 : 1.055 * Math.max(light, 1e-6) ** (1 / 2.4) - 0.055;
}

/** 两种亮度的对比度，1 到 21。 */
export function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const WHITE: RGB = [0.95047, 1, 1.08883];

export function toLab(r: number, g: number, b: number): [l: number, a: number, b: number] {
  const lr = linear(r), lg = linear(g), lb = linear(b);
  const f = (v: number) => (v > 216 / 24389 ? Math.cbrt(v) : ((24389 / 27) * v + 16) / 116);
  const x = f((0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / WHITE[0]);
  const y = f(0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb);
  const z = f((0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / WHITE[2]);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export function fromLab(l: number, a: number, b: number): RGB {
  const fy = (l + 16) / 116;
  const f = (v: number) => (v ** 3 > 216 / 24389 ? v ** 3 : (116 * v - 16) / (24389 / 27));
  const x = f(fy + a / 500) * WHITE[0], y = f(fy), z = f(fy - b / 200) * WHITE[2];
  const out = (v: number) => clamp(perceived(clamp(v, 0, 1)) * 255, 0, 255);
  return [out(3.2404542 * x - 1.5371385 * y - 0.4985314 * z), out(-0.969266 * x + 1.8760108 * y + 0.041556 * z), out(0.0556434 * x - 0.2040259 * y + 1.0572252 * z)];
}

/** 这些像素里最鲜艳的那种颜色的浅色版。补淡和光晕用它，文字后面才不会灰蒙蒙的。colours 每三个数一个像素。 */
export function livelyTint(colours: ArrayLike<number>): RGB {
  const sum = [0, 0, 0];
  let weight = 0;
  let vivid = 0;
  for (let i = 0; i < colours.length; i += 3) {
    const r = colours[i], g = colours[i + 1], b = colours[i + 2];
    const high = Math.max(r, g, b);
    const strength = (high - Math.min(r, g, b)) / 255;
    const k = strength ** 1.5 * (high / 255) + 1e-4;
    sum[0] += r * k;
    sum[1] += g * k;
    sum[2] += b * k;
    weight += k;
    if (high > 40) vivid += strength;
  }
  const mean = sum.map((v) => v / weight);
  const top = Math.max(...mean, 1);
  const amount = 0.1 + 0.22 * clamp((vivid / (colours.length / 3)) * 3.2, 0, 1);
  const tint = (v: number) => 255 - (255 - (v / top) * 255) * amount;
  return [tint(mean[0]), tint(mean[1]), tint(mean[2])];
}
