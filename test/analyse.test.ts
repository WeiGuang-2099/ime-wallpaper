import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse, salientPoint } from '../src/core/analyse.ts';
import { noise, picture, sky, withPerson } from './pictures.ts';

test('普通的图没有抠图', () => {
  const { cutout, border } = analyse(sky(300, 400, [120, 160, 220], [240, 200, 180]));
  assert.equal(cutout, undefined);
  assert.ok(border.share < 0.55);
});

test('透明图：主体的范围就是不透明的那一块', () => {
  const { cutout } = analyse(picture(300, 200, (x, y) => (x >= 100 && x < 180 && y >= 40 && y < 200 ? [200, 80, 90] : [0, 0, 0, 0])));
  assert.equal(cutout?.reason, 'transparent');
  assert.deepEqual(cutout?.box, [100, 40, 180, 200]);
  assert.equal(cutout?.density, 1);
  assert.deepEqual(cutout?.touching, ['bottom']); // 只有下面是切断的，那一边要淡出
});

test('浅色纯底的图：底色去掉，主体留下', () => {
  const back = picture(300, 300, () => [250, 235, 240]);
  const { cutout, border } = analyse(withPerson(back, { x: 150, y: 120, radius: 50 }).picture);
  assert.equal(cutout?.reason, 'plain');
  assert.deepEqual(border.colour, [250, 235, 240]);
  const at = (x: number, y: number) => cutout?.alpha[y * 300 + x];
  assert.equal(at(5, 5), 0);
  assert.equal(at(150, 90), 1);
});

test('带颜色的底，被圈住的小块也去掉；纯白的不去，免得把白衣服挖掉', () => {
  const ring = (ground: number[]) => picture(300, 300, (x, y) => {
    const d = Math.hypot(x - 150, y - 150);
    return d > 50 && d < 90 ? [90, 60, 40] : ground;
  });
  const middle = (ground: number[]) => analyse(ring(ground)).cutout?.alpha[150 * 300 + 150];
  assert.equal(middle([240, 225, 230]), 0);
  assert.equal(middle([255, 255, 255]), 1);
});

test('鲜艳或者深色的纯底不抠，但记下四边是什么颜色', () => {
  for (const colour of [[30, 40, 90], [240, 60, 60]] as const) {
    const { cutout, border } = analyse(picture(200, 300, (x, y) => (Math.hypot(x - 100, y - 150) < 60 ? [200, 200, 90] : colour)));
    assert.equal(cutout, undefined);
    assert.deepEqual(border.colour, [...colour]);
    assert.ok(border.share > 0.9);
  }
});

test('全透明的图直接说明，不硬做', () => {
  assert.throws(() => analyse(picture(50, 50, () => [10, 20, 30, 0])), /全透明/);
});

test('整张都是同一种浅色，去掉底色就没东西了，当普通的图', () => {
  assert.equal(analyse(picture(100, 100, () => [250, 250, 250])).cutout, undefined);
});

test('最显眼的地方：一片天里的一个红点', () => {
  const back = sky(480, 320, [150, 190, 235], [205, 220, 240]);
  const at = salientPoint(picture(480, 320, (x, y) => {
    const i = (y * 480 + x) * 4;
    return Math.hypot(x - 320, y - 130) < 22 ? [230, 60 + 60 * noise(x, y), 40] : [...back.data.subarray(i, i + 3)];
  }));
  assert.ok(Math.abs(at.x - 320 / 480) < 0.06 && Math.abs(at.y - 130 / 320) < 0.09, JSON.stringify(at));
});
