import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Cutout } from '../src/core/analyse.ts';
import { place, type Placement } from '../src/core/layout.ts';
import { circledFace, WHOLE_PICTURE, wholeBody, type Head } from '../src/core/subject.ts';
import { gapPosition, stripHeight, usualLayout } from '../src/core/windowModel.ts';

const settings = { tier: 'medium', fontSize: 16, perPage: 7 } as const;
const gap = gapPosition(settings) * 3000;
const strip = stripHeight(usualLayout(settings));
const middle = 2183 / 2;
const centre = { x: 0.5, y: 0.5 };
const phone = { width: 1080, height: 2340 };

const near = (got: number, wanted: number, within = 0.001) => assert.ok(Math.abs(got - wanted) <= within, `得到 ${got}，应该是 ${wanted}`);
const head = (x: number, y: number, height: number): Head => ({ x, top: y - height / 2, eyes: y + 0.12 * height, chin: y + height / 2, halfWidth: 0.1 });
const topOf = (p: Placement) => p.toY - p.fromY * p.scale;
const bottomOf = (p: Placement, height: number) => p.toY + (height - p.fromY) * p.scale;

test('一般的人物：脸在空位里，眼睛在中线上方 25', () => {
  const p = place(phone, { kind: 'head', heads: [head(0.5, 0.3, 0.12)] }, centre, settings);
  near(p.toX, gap);
  near(p.toY, middle - 25);
  near(p.fromX, 540);
  near(p.fromY, (0.3 + 0.12 * 0.12) * 2340);
});

test('头缩放到 240 高，右边离画布不远时再放大一点让它够到，头不超过 350', () => {
  const height = (h: Head, size = phone) => place(size, { kind: 'head', heads: [h] }, centre, settings).scale * (h.chin - h.top) * size.height;
  near(height(head(0.5, 0.3, 0.15), { width: 2400, height: 1500 }), 240); // 右边本来就超出画布
  assert.ok(height(head(0.5, 0.3, 0.12)) > 240);
  for (const x of [0.2, 0.5, 0.8]) for (const h of [0.08, 0.15, 0.25]) assert.ok(height(head(x, 0.3, h)) <= 350.001);
});

test('很小的头最多放大 3.7 倍', () => {
  near(place({ width: 4000, height: 3000 }, { kind: 'head', heads: [head(0.2, 0.5, 0.01)] }, centre, settings).scale, 3.7);
});

test('大特写要从上到下盖满候选框', () => {
  const size = { width: 1600, height: 900 };
  const p = place(size, { kind: 'head', heads: [head(0.5, 0.5, 1.1)] }, centre, settings);
  assert.ok(p.tight);
  assert.ok(topOf(p) <= middle - strip / 2 && bottomOf(p, 900) >= middle + strip / 2);
});

test('露全身和用户圈的东西，整个圆都露出来', () => {
  const p = place({ width: 2000, height: 3000 }, wholeBody(head(0.5, 0.2, 0.08)), centre, settings);
  const across = 2 * 3.2 * 0.08 * 3000 * p.scale;
  assert.ok(across <= strip, `${across} 应该不超过 ${strip}`);
  near(p.fromY, (0.2 + 2.6 * 0.08) * 3000);
});

test('整张放进去：上下几乎正好', () => {
  const p = place({ width: 1600, height: 900 }, WHOLE_PICTURE, centre, settings);
  near(p.scale * 900, strip + 16);
  near(p.toY, middle);
});

test('用户圈一张脸，等于告诉它头在哪儿', () => {
  const subject = circledFace({ x: 0.4, y: 0.3, radius: 0.05 }, 0.5);
  assert.deepEqual(subject, { kind: 'head', heads: [{ x: 0.4, top: 0.25, eyes: 0.312, chin: 0.35, halfWidth: 0.1 }] });
});

test('两张脸：左边的放进空位，总宽不超过 560；歪着又是纯色底时转正', () => {
  const heads = [head(0.65, 0.36, 0.2), head(0.35, 0.3, 0.2)] as const;
  const size = { width: 1200, height: 1200 };
  const level = place(size, { kind: 'head', heads }, centre, settings);
  assert.equal(level.rotation, 0);
  near(level.fromX, 0.35 * 1200);
  assert.ok(level.right - level.left <= 560.001);

  const cutout = { box: [200, 100, 1000, 1200] } as unknown as Cutout;
  const turned = place(size, { kind: 'head', heads }, centre, settings, cutout);
  near(turned.rotation, (Math.atan2(0.06, 0.3) * 180) / Math.PI);
  near(turned.fromX, 600);
});

test('透明图里没有脸：竖的露上半截，横的整个露出来；但用户圈了就听用户的', () => {
  const size = { width: 1000, height: 1000 };
  const cutout = (box: readonly [number, number, number, number]) => ({ box, density: 0.8, core: [500, 500] }) as unknown as Cutout;
  const tall = place(size, { kind: 'scene' }, centre, settings, cutout([300, 0, 600, 1000]));
  near(tall.scale, 0.62);
  near(tall.fromY, 300);
  const wide = place(size, { kind: 'scene' }, centre, settings, cutout([0, 300, 1000, 600]));
  near(wide.scale, 0.9);
  near(wide.fromY, 450);
  assert.ok(wide.right <= 3000);
  const marked = place(size, { kind: 'marked', circle: { x: 0.2, y: 0.2, radius: 0.1 } }, centre, settings, cutout([0, 300, 1000, 600]));
  assert.deepEqual([marked.fromX, marked.fromY], [200, 200]);
});

test('风景：横图 1350 宽，竖图 1050 宽，小图最多放大 6 倍，上下不会露出图外', () => {
  near(place({ width: 2700, height: 1500 }, { kind: 'scene' }, centre, settings).scale, 0.5);
  near(place({ width: 1050, height: 2000 }, { kind: 'scene' }, centre, settings).scale, 1);
  near(place({ width: 60, height: 60 }, { kind: 'scene' }, centre, settings).scale, 6);
  const p = place({ width: 2700, height: 1500 }, { kind: 'scene' }, { x: 0.5, y: 0.02 }, settings);
  assert.ok(topOf(p) <= middle - strip / 2);
});
