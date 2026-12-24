import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Raster } from '../src/core/resample.ts';
import { mirror, onWhite, turnRight, withoutBars } from '../src/core/tidy.ts';
import { noise, picture } from './pictures.ts';

const busy = (x: number, y: number) => [90 + 120 * noise(x >> 3, y >> 3), 140, 170];
/** 一张热闹的图，四周留出 left、top、right、bottom 这么宽的边。 */
const framed = (edge: (x: number, y: number) => readonly number[], [left, top, right, bottom]: readonly number[], width = 600, height = 400) =>
  picture(width, height, (x, y) => (x < left || y < top || x >= width - right || y >= height - bottom ? edge(x, y) : busy(x, y)));

test('黑边裁得正好，哪几边有就裁哪几边', () => {
  const black = () => [2, 2, 3];
  for (const bars of [[0, 50, 0, 50], [70, 0, 70, 0], [0, 40, 0, 0], [30, 30, 40, 60]]) {
    const [left, top, right, bottom] = bars;
    const box = withoutBars(framed(black, bars));
    const off = [box[0] - left, box[1] - top, 600 - right - box[2], 400 - bottom - box[3]];
    // 交界的那一行颜色是混过的，多裁一行没关系，少裁就会留下一条黑线
    assert.ok(off.every((v, i) => (bars[i] ? v >= 0 && v <= 2 : v === 0)), `边宽 ${bars}，差 ${off}`);
  }
});

test('大图先缩小了再找，换算回来也对得上', () => {
  const box = withoutBars(framed(() => [0, 0, 0], [0, 300, 0, 300], 1500, 2400));
  assert.ok(box[1] >= 300 && box[1] <= 304 && box[3] <= 2100 && box[3] >= 2096, String(box));
  assert.deepEqual([box[0], box[2]], [0, 1500]);
});

test('不是黑边的不裁：慢慢变黑的暗角、黑夜、全黑、白边、透明的边、太宽的黑边', () => {
  const whole = [0, 0, 600, 400];
  const all: Record<string, Raster> = {
    热闹的图: picture(600, 400, busy),
    暗角: picture(600, 400, (x, y) => busy(x, y).map((v) => v * Math.min(1, Math.min(y, 399 - y) / 90))),
    全黑: picture(600, 400, () => [0, 0, 0]),
    白边: framed(() => [255, 255, 255], [0, 50, 0, 50]),
    透明的边: framed(() => [0, 0, 0, 0], [60, 50, 60, 50]),
    一半是黑的: framed(() => [0, 0, 0], [0, 200, 0, 0]),
    不匀的黑: framed((x) => [x % 40 < 3 ? 60 : 0, 0, 0], [0, 50, 0, 50]),
  };
  for (const [name, p] of Object.entries(all)) assert.deepEqual(withoutBars(p), whole, name);
});

test('小得出奇的图也不出错', () => {
  for (const [w, h] of [[1, 1], [1, 300], [300, 1], [3, 2]]) assert.deepEqual(withoutBars(picture(w, h, () => [0, 0, 0])), [0, 0, w, h]);
});

test('顺时针转 90 度：左上角到右上角；转四次、翻两次，都回到原样', () => {
  const p = picture(3, 2, (x, y) => [x * 10, y * 10, 7, 100 + x]);
  const at = ({ data, width }: Raster, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
  const once = turnRight(p);
  assert.deepEqual([once.width, once.height], [2, 3]);
  assert.deepEqual(at(once, 1, 0), at(p, 0, 0));
  assert.deepEqual(at(once, 0, 0), at(p, 0, 1));
  assert.deepEqual(at(once, 1, 2), at(p, 2, 0));
  assert.deepEqual(turnRight(turnRight(turnRight(once))), p);
  assert.deepEqual(at(mirror(p), 0, 1), at(p, 2, 1));
  assert.deepEqual(mirror(mirror(p)), p);
});

test('透明的地方垫上白的，半透明的按比例混；不透明的图原样还回去', () => {
  const colours = [[200, 100, 0, 255], [200, 100, 0, 0], [200, 100, 0, 51]] as const;
  const { data } = onWhite(picture(3, 1, (x) => colours[x]));
  assert.deepEqual([...data], [200, 100, 0, 255, 255, 255, 255, 255, 244, 224, 204, 255]);
  const solid = picture(3, 2, () => [1, 2, 3]);
  assert.equal(onWhite(solid), solid);
});
