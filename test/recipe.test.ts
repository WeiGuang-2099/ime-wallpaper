import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/core/analyse.ts';
import { luminance } from '../src/core/colour.ts';
import { adjust, makeRecipe, type Tone } from '../src/core/recipe.ts';
import type { Raster } from '../src/core/resample.ts';
import type { Subject } from '../src/core/subject.ts';
import { picture, sky, withPerson } from './pictures.ts';

const settings = { tier: 'medium', fontSize: 16, perPage: 7 } as const;
const recipeFor = (p: Raster, subject: Subject, tone?: Tone) => makeRecipe(p, analyse(p), subject, settings, tone);
const person = (back: Raster, more = {}) => {
  const { picture, head } = withPerson(back, { x: back.width / 2, y: back.height * 0.35, radius: back.width / 6, ...more });
  return { picture, subject: { kind: 'head', heads: [head] } as Subject };
};

test('浅色底很亮但不是纯白，带一点图的颜色，配黑字', () => {
  const { picture, subject } = person(sky(400, 700, [90, 150, 230], [120, 190, 240]));
  const { base, whiteText } = recipeFor(picture, subject);
  assert.equal(whiteText, false);
  assert.ok(luminance(...base) > 0.88 && Math.min(...base) < 253, String(base));
  assert.ok(base[2] > base[0], '蓝色的图，底色也偏蓝');
});

test('几乎全暗的图自动用深色底配白字，不是全黑；想要浅的也能选', () => {
  const { picture, subject } = person(sky(400, 700, [14, 20, 44], [8, 12, 30]), { skin: [70, 60, 66], coat: [20, 24, 50], hair: [12, 12, 20] });
  const auto = recipeFor(picture, subject);
  assert.equal(auto.whiteText, true);
  assert.ok(luminance(...auto.base) < 0.06 && Math.max(...auto.base) > 20, String(auto.base));
  assert.equal(recipeFor(picture, subject, 'light').whiteText, false);
});

test('选白底就是纯白，配黑字；选深底就配白字', () => {
  const { picture, subject } = person(sky(400, 700, [200, 150, 160], [230, 190, 180]));
  assert.deepEqual(recipeFor(picture, subject, 'white').base, [255, 255, 255]);
  assert.equal(recipeFor(picture, subject, 'dark').whiteText, true);
});

test('浅色纯底的图直接用它自己的底色，没有接缝；接近纯白的用纯白', () => {
  const on = (colour: number[]) => person(picture(500, 500, () => colour));
  const pink = on([250, 235, 240]);
  assert.deepEqual(recipeFor(pink.picture, pink.subject).base, [250, 235, 240]);
  const white = on([253, 253, 254]);
  assert.deepEqual(recipeFor(white.picture, white.subject).base, [255, 255, 255]);
});

test('透明图用白底；人物边上也是白的，就换浅色底加一圈阴影', () => {
  const clear = picture(500, 700, () => [0, 0, 0, 0]);
  const dark = person(clear);
  const normal = recipeFor(dark.picture, dark.subject);
  assert.deepEqual([normal.base, normal.shadow], [[255, 255, 255], false]);
  const pale = person(clear, { hair: [252, 250, 251], coat: [250, 250, 252], skin: [255, 236, 226] });
  const soft = recipeFor(pale.picture, pale.subject);
  assert.equal(soft.shadow, true);
  assert.ok(Math.min(...soft.base) < 250);
});

test('四边是同一种鲜艳颜色时，右边接着铺；太暗的不铺在黑字后面', () => {
  const on = (colour: number[], tone?: Tone) => {
    const { picture: p, subject } = person(picture(400, 700, () => colour));
    return recipeFor(p, subject, tone).flat;
  };
  assert.deepEqual(on([240, 120, 130]), [240, 120, 130]);
  assert.equal(on([30, 30, 60], 'light'), undefined);
  assert.deepEqual(on([30, 30, 60], 'dark'), [30, 30, 60]);
});

test('手动调整：放大绕着脸的中间，挪动整个跟着走，底色不变', () => {
  const { picture, subject } = person(sky(400, 700, [90, 150, 230], [120, 190, 240]));
  const before = recipeFor(picture, subject);
  const after = adjust(before, { zoom: 1.5, right: 40, down: -10, fade: 500 });
  const [p, q] = [before.placement, after.placement];
  assert.equal(q.scale, p.scale * 1.5);
  assert.deepEqual([q.toX, q.toY], [p.toX + 40, p.toY - 10]);
  assert.ok(Math.abs(q.right - q.left - 1.5 * (p.right - p.left)) < 1e-9);
  assert.deepEqual([after.fade, after.base], [500, before.base]);
  assert.deepEqual(adjust(before, {}), before);
});
