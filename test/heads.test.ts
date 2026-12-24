// 认头：图缩成模型要的样子，模型给的框再换回图上的位置。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOSE_LOOK, gather, lookForHeads, USUAL_LOOKS, type Box } from '../src/core/heads.ts';
import { headsBySkin, rows } from './finders.ts';
import { picture, sky, withPerson } from './pictures.ts';

const about = (actual: number, expected: number, by: number, what = '') => assert.ok(Math.abs(actual - expected) <= by, `${what} ${actual} 应该是 ${expected}`);
const skin = [242, 205, 186] as const;

test('给模型的是红、绿、蓝三层，0 到 1；宽高凑成 32 的倍数，多出来的是灰的', async () => {
  const plain = picture(1000, 510, () => [200, 100, 50]);
  let seen: { planes: Float32Array; width: number; height: number } | undefined;
  await lookForHeads(plain, { wide: 1, size: 640 }, async (planes, width, height) => {
    seen = { planes, width, height };
    return new Float32Array(0);
  });
  assert.ok(seen);
  const { planes, width, height } = seen;
  assert.deepEqual([width, height, planes.length], [640, 352, 3 * 640 * 352]);
  const at = (x: number, y: number) => [0, 1, 2].map((c) => Math.round(planes[(c * height + y) * width + x] * 255));
  assert.deepEqual(at(300, 100), [200, 100, 50]);
  assert.deepEqual(at(300, 325), [200, 100, 50], '图的最后一行');
  assert.deepEqual(at(300, 326), [114, 114, 114]);
});

test('每一遍看到的头，换回图上都在同一个地方', async () => {
  const [W, H, x, y, radius] = [900, 1400, 320, 500, 130];
  const { picture: made, head } = withPerson(sky(W, H, [70, 130, 220], [150, 190, 235]), { x, y, radius });
  for (const look of [...USUAL_LOOKS, CLOSE_LOOK]) {
    const [box, ...more] = await lookForHeads(made, look, headsBySkin({ skin, score: 0.9 }));
    assert.equal(more.length, 0);
    const what = `${look.wide} 倍宽，${look.size}`;
    about((box.left + box.right) / 2, head.x, 0.01, what);
    about((box.right - box.left) / 2, head.halfWidth, 0.012, what);
    // 模型的框比头高一点
    about(box.top + 0.1 * (box.bottom - box.top), head.top, 0.01, what);
    about(box.top + 0.97 * (box.bottom - box.top), head.chin, 0.01, what);
  }
});

test('最细的一遍也有个限度，方图不会看得比 3:4 的图多', async () => {
  const sizeOf = async (w: number, h: number) => {
    let size: number[] = [];
    await lookForHeads(sky(w, h, [9, 9, 9], [99, 99, 99]), CLOSE_LOOK, async (_, width, height) => {
      size = [width, height];
      return new Float32Array(0);
    });
    return size;
  };
  assert.deepEqual(await sizeOf(300, 400), [1920, 2560]);
  assert.deepEqual(await sizeOf(400, 225), [2560, 1440]);
  const [w, h] = await sizeOf(400, 400);
  assert.ok(w === h && w < 2300 && w * h > 0.95 * 2560 * 1920, `${w} x ${h}`);
});

test('没把握的、太小的、太扁的、把整张图当成头的，都不要；重叠的只留一个', async () => {
  const plain = sky(640, 640, [90, 90, 90], [120, 120, 120]);
  const boxes = [
    [200, 200, 100, 120, 0.8],
    [205, 204, 100, 120, 0.7], // 和上面是同一个
    [500, 200, 100, 120, 0.11], // 没把握
    [500, 500, 6, 7, 0.9], // 太小
    [320, 600, 300, 60, 0.9], // 太扁
    [320, 320, 640, 640, 0.5], // 整张图
    [450, 450, 80, 90, 0.3],
  ];
  const seen = await lookForHeads(plain, { wide: 1, size: 640 }, async () => rows(boxes));
  assert.deepEqual(seen.map(({ score }) => Math.round(score * 100)), [80, 30]);
  assert.deepEqual([seen[0].left, seen[0].top, seen[0].right, seen[0].bottom].map((v) => Math.round(v * 640)), [150, 140, 250, 260]);
});

test('几遍看到的同一个头合成一个，把握大的说了算', () => {
  const box = (left: number, score: number): Box => ({ left, top: 0.2, right: left + 0.2, bottom: 0.5, score });
  const [same, other, ...more] = gather([box(0.12, 0.4), box(0.1, 0.8), box(0.6, 0.5)]);
  assert.equal(more.length, 0);
  assert.deepEqual([same.score, same.times], [0.8, 2]);
  about(same.total, 1.2, 1e-9);
  about(same.left, (0.1 * 0.8 ** 3 + 0.12 * 0.4 ** 3) / (0.8 ** 3 + 0.4 ** 3), 1e-9);
  assert.deepEqual([other.left, other.times], [0.6, 1]);
});
