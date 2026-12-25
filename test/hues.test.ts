// 从图里多挑几种底色。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, luminance } from '../src/core/colour.ts';
import { baseOf, huesOf, nameOfHue, type Hue } from '../src/core/hues.ts';
import { picture } from './pictures.ts';

const names = (made: Parameters<typeof huesOf>[0]) => huesOf(made).map((hue) => nameOfHue(hue, false)[0]);
const COLOURS = { 蓝: [60, 110, 220], 橙: [240, 150, 60], 绿: [60, 170, 80], 粉: [230, 90, 120], 紫: [150, 90, 210] } as const;

test('多的在前面，最多三种，一点点杂色不算', () => {
  // 从左到右：蓝一半，绿、橙、粉、紫越来越少
  const bands = picture(200, 40, (x) => (x < 100 ? COLOURS.蓝 : x < 140 ? COLOURS.绿 : x < 170 ? COLOURS.橙 : x < 190 ? COLOURS.粉 : COLOURS.紫));
  assert.deepEqual(names(bands), ['蓝', '绿', '橙']);
  assert.deepEqual(huesOf(bands).map((hue) => nameOfHue(hue, true)[1]), ['blue', 'green', 'brown'], '深的橙叫棕');
  const speck = picture(200, 40, (x, y) => (x < 4 && y < 10 ? COLOURS.橙 : COLOURS.蓝));
  assert.deepEqual(names(speck), ['蓝']);
});

test('差不多的颜色只算一种；黑白的图一种也没有；透明的地方不算', () => {
  const near = picture(200, 40, (x) => (x < 100 ? [60, 110, 220] : [40, 120, 210]));
  assert.deepEqual(names(near), ['蓝']);
  assert.deepEqual(names(picture(80, 40, (x) => [x, x, x])), []);
  assert.deepEqual(names(picture(80, 40, (x) => (x < 40 ? [...COLOURS.粉, 0] : [...COLOURS.绿, 255]))), ['绿']);
});

test('不管什么颜色，调成底色以后，浅的配黑字、深的配白字都很清楚，也看得出是有颜色的', () => {
  for (let degrees = -180; degrees <= 180; degrees += 3) {
    const angle = (degrees / 180) * Math.PI;
    const hue: Hue = [Math.cos(angle), Math.sin(angle)];
    for (const dark of [false, true]) {
      const base = baseOf(hue, dark);
      const clear = contrast(luminance(...base), dark ? 1 : 0);
      assert.ok(clear > 10, `${degrees} 度 ${base} 只有 ${clear}`);
      assert.ok(Math.max(...base) - Math.min(...base) >= 8, `${degrees} 度 ${base} 太灰`);
      assert.ok(nameOfHue(hue, dark).every(Boolean));
    }
  }
});
