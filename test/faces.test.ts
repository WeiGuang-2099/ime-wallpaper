// 在头里找眼睛：识脸的模型和 LBP 级联。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cascadeFaces, readCascade } from '../src/core/cascade.ts';
import { anyFace, eyesIn } from '../src/core/faces.ts';
import { blank, noCascade, noFaces } from './finders.ts';
import { picture, sky } from './pictures.ts';

const about = (actual: number, expected: number, by: number, what = '') => assert.ok(Math.abs(actual - expected) <= by, `${what} ${actual} 应该是 ${expected}`);

/** 一关、一条规则的级联：中间那一格比周围八格都亮，就算脸。 */
const BRIGHT_MIDDLE = readCascade(`<opencv_storage><cascade>
  <!-- <maxWeakCount>9</maxWeakCount> 注释里的不算 -->
  <stages><_><maxWeakCount>1</maxWeakCount><stageThreshold>5.0e-01</stageThreshold>
    <weakClassifiers><_><internalNodes> 0 -1 0 1 0 0 0 0 0 0 0</internalNodes><leafValues> 1. -1.</leafValues></_></weakClassifiers></_></stages>
  <features><_><rect>0 0 8 8</rect></_></features></cascade></opencv_storage>`);

/** 暗处有一块亮的，按规则它就是一张脸，脸有它的三倍大。 */
const spot = (W: number, H: number, x: number, y: number, half: number) => picture(W, H, (px, py) => (Math.abs(px - x) < half && Math.abs(py - y) < half ? [230, 230, 230] : [40, 40, 40]));

test('级联按文件里写的规则找脸，位置和大小都对', () => {
  const [face] = cascadeFaces(spot(200, 160, 120, 70, 12), BRIGHT_MIDDLE);
  assert.ok(face.times >= 2);
  about((face.left + face.right) / 2, 120 / 200, 0.03);
  about((face.top + face.bottom) / 2, 70 / 160, 0.03);
  assert.ok(face.right - face.left > 0.2 && face.right - face.left < 0.55, `宽 ${face.right - face.left}`);
  assert.deepEqual(cascadeFaces(picture(200, 160, () => [90, 90, 90]), BRIGHT_MIDDLE), []);
  assert.deepEqual(cascadeFaces(spot(200, 160, 120, 70, 12), noCascade), []);
});

const head = { left: 0.3, top: 0.2, right: 0.7, bottom: 0.7, score: 0.9 };

test('给识脸模型的是蓝、绿、红三层，0 到 255，缩小的图放在左上角；它说的眼睛换成头里的位置', async () => {
  const plain = picture(400, 400, (x, y) => (x < 120 || x >= 280 || y < 80 || y >= 280 ? [10, 20, 30] : [200, 100, 50]));
  const sizes: number[] = [];
  const eyes = await eyesIn(plain, head, {
    cascade: noCascade,
    async faces(planes) {
      const at = (x: number, y: number) => [0, 1, 2].map((c) => planes[(c * 640 + y) * 640 + x]);
      const wide = planes.subarray(0, 640).findIndex((v, x) => v === 0 && x > 0);
      sizes.push(wide);
      assert.deepEqual(at(wide >> 1, 60), [50, 100, 200]);
      const out = blank();
      if (wide < 150) return out;
      // 头的框左右各多留四分之一，所以剪出来的图是头的 1.5 倍宽、1.5 倍高。脸占满头，眼睛在头的 (0.6, 0.55)
      const [w, h] = [wide, wide * 1.25];
      const [x, y] = [(0.25 + 0.6) / 1.5 * w, (0.25 + 0.55) / 1.5 * h];
      const [col, row] = [Math.floor(x / 8), Math.floor(y / 8)];
      const i = row * 80 + col;
      out['cls_8'][i] = 0.9;
      out['obj_8'][i] = 0.9;
      out['bbox_8'].set([0, 0, Math.log(w / 2 / 8), Math.log(h / 2 / 8)], i * 4);
      out['kps_8'].set([x / 8 - col - 1, y / 8 - row, x / 8 - col + 1, y / 8 - row], i * 10);
      return out;
    },
  });
  assert.deepEqual(sizes, [88, 136, 208], '三种大小都看');
  assert.ok(eyes);
  about(eyes.x, 0.6, 0.01);
  about(eyes.y, 0.55, 0.01);
});

test('模型找不到，就用级联；都找不到就没有', async () => {
  // 剪出来的图缩成 160 高，亮块占头的三分之一，正好是一张脸的中间
  const lit = spot(400, 400, 200, 190, 24);
  const eyes = await eyesIn(lit, head, { faces: noFaces, cascade: BRIGHT_MIDDLE });
  assert.ok(eyes);
  about(eyes.x, 0.5, 0.05);
  assert.ok(eyes.y > 0.3 && eyes.y < 0.6, `${eyes.y}`);
  assert.equal(await anyFace(lit, head, { faces: noFaces, cascade: BRIGHT_MIDDLE }), true);
  assert.equal(await eyesIn(lit, head, { faces: noFaces, cascade: noCascade }), undefined);
  assert.equal(await anyFace(sky(200, 200, [0, 0, 0], [9, 9, 9]), head, { faces: noFaces, cascade: noCascade }), false);
});
