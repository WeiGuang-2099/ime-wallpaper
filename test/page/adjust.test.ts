// 打包好的网页，在真的浏览器里点一遍：挑样子、换底色、拖动、圈主体、撤销。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { sky, withPerson } from '../pictures.ts';
import { HEAD, near, noBrowser, Screen } from './screen.ts';

describe('挑样子、拖动、圈主体', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start();
  });
  after(() => s?.close());

  const base = () => s.page.read<string>(`document.documentElement.style.getPropertyValue('--base')`);
  const click = async (selector: string) => {
    await s.page.click(selector);
    await s.still();
  };
  /** 圈好头，回到平时的样子。 */
  const ready = async () => {
    await s.open('人.png');
    await s.circleHead();
    await click('#seen');
  };

  test('圈住头，脸就摆到最后一个字和按钮之间', async () => {
    await ready();
    assert.equal(await s.phase(), 'ready');
    const { x, count } = await s.face();
    near(x, 0.795, 0.015, '脸的中间');
    assert.ok(count > 300, `脸有 ${count} 个像素`);
    assert.match(await s.text('.say span'), /^字和按钮都看得清/);
  });

  test('拖图、滚轮、三根滑条都跟着手走；撤销一步一步退，恢复自动就和没动过一样', async () => {
    await ready();
    const width = await s.page.read<number>(`document.querySelector('.hero .pic').clientWidth`);
    const first = await s.face();
    assert.equal(await s.visible('#still'), false);
    await s.page.drag('.hero .win', -60, 0, async () => {
      await s.still();
      assert.equal(await s.page.read(`document.querySelector('.dragging') !== null`), true);
      near((await s.face()).x, first.x - 60 / width, 0.01, '松手以前');
    });
    await s.still();
    const moved = await s.face();
    near(moved.x, first.x - 60 / width, 0.01, '松手以后');

    await s.slide('#size', 0.5);
    const larger = await s.face();
    assert.ok(larger.count > moved.count * 1.3, `${moved.count} 变成 ${larger.count}`);
    near(larger.x, moved.x, 0.01, '放大以后还在原地');
    await s.page.undo();
    await s.still();
    assert.deepEqual(await s.face(), moved);
    await s.page.wheel('.hero .win', 300);
    await s.page.until(`document.querySelector('.dragging') !== null`);
    await s.page.undo(); // 还没停稳就撤销，只退这一步
    await s.still();
    assert.deepEqual(await s.face(), moved);
    await s.page.wheel('.hero .win', 300);
    await s.page.until(`document.querySelector('.dragging') === null`);
    await s.still();
    assert.ok((await s.face()).count < moved.count);

    await click('#still');
    assert.deepEqual(await s.face(), first);
    assert.equal(await s.visible('#still'), false);
    await s.slide('#right', -300);
    near((await s.face()).x, first.x - 300 / 3000, 0.01, '左右');
    await s.slide('#fade', 0);
    assert.ok(Number(await s.page.read(`document.querySelector('#fade').value`)) === 0);
    for (let i = 0; i < 4; i++) await click('#undo'); // 淡入、左右、恢复自动、滚轮
    assert.deepEqual(await s.face(), moved);
  });

  test('大图里圈一张小脸，会重新取一张清楚的', async () => {
    const [width, height, x, y, radius] = [5000, 700, 3000, 300, 28];
    await s.put('小脸.png', withPerson(sky(width, height, [110, 150, 230], [150, 190, 235]), { x, y, radius, hair: [140, 90, 100], coat: [120, 130, 180] }).picture);
    await s.open('小脸.png');
    await s.circleHead({ x: x / width, y: y / height, radius: radius / height });
    // 整张图里就数眼睛最黑，原图上只有三四个像素宽。不重新取，就和脸混在一起，最黑也有 118
    const darkest = await s.page.read<number>(`((canvas) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.reduce((least, v, i) => (i % 4 ? least : Math.min(least, v)), 255))(document.querySelector('.hero .pic canvas'))`);
    assert.ok(darkest < 70, `最黑的是 ${darkest}`);
  });

  test('数字键、方向键、点一下都能换样子', async () => {
    await ready();
    assert.deepEqual(await s.looks(), ['subject-light', 'whole-light', 'subject-dark', 'whole-dark']);
    await s.page.press('3');
    assert.equal(await s.chosen(), 'subject-dark');
    assert.equal(await s.page.read(`document.documentElement.dataset.tone`), 'dark');
    await s.page.click('.chip[data-look=subject-light]');
    assert.equal(await s.chosen(), 'subject-light');
    await s.page.press('ArrowRight');
    assert.equal(await s.chosen(), 'whole-light');
    await s.page.press('ArrowDown');
    assert.equal(await s.chosen(), 'whole-dark');
    assert.equal(await s.page.read(`document.activeElement.dataset.look`), 'whole-dark');
    await s.still();
    for (const back of ['whole-light', 'subject-light', 'subject-dark', 'subject-light']) {
      await s.page.undo();
      assert.equal(await s.chosen(), back);
    }
  });

  test('底色：自动取的、白的，再加图里最多的几种；浅的深的各记各的，撤销能换回来', async () => {
    await ready();
    const names = await s.page.read<string[]>(`[...document.querySelectorAll('.swatch')].map((swatch) => swatch.title)`);
    assert.deepEqual(names.slice(0, 3), ['自动', '白', '图里的蓝']);
    const auto = await base();
    const left = () => s.page.read(`[...document.querySelector('.hero .pic canvas').getContext('2d').getImageData(40, 30, 1, 1).data]`);
    await click('.swatch[title=白]');
    assert.equal(await base(), 'rgb(255,255,255)');
    assert.deepEqual(await left(), [255, 255, 255, 255]);
    await click('.swatch[title=图里的蓝]');
    const blue = await base();
    const [r, , b] = (await left()) as number[];
    assert.ok(b > r + 5 && blue !== auto, `${blue} 该偏蓝`);

    await s.page.press('3');
    const dark = await base();
    assert.equal(await s.page.read(`document.querySelector('.swatch[aria-pressed=true]').title`), '自动');
    await click('.swatch[title=图里的蓝]');
    assert.notEqual(await base(), dark);
    await s.page.press('1');
    assert.equal(await base(), blue);
    for (const back of [undefined, dark, blue, 'rgb(255,255,255)', auto]) {
      await click('#undo');
      if (back) assert.equal(await base(), back);
    }
  });

  test('转 90 度、左右翻转，圈跟着头走；去掉圆圈又当风景；一步步撤销，圈都回到老地方', async () => {
    await s.open('人.png');
    await s.circleHead();
    /** 圆圈正中间是脸的颜色。 */
    const onFace = async () =>
      assert.deepEqual(
        await s.page.read(`((canvas, { left, top, width, height }) => [...canvas.getContext('2d').getImageData(((parseFloat(left) + parseFloat(width) / 2) / 100) * canvas.width, ((parseFloat(top) + parseFloat(height) / 2) / 100) * canvas.height, 1, 1).data])(document.querySelector('.photo canvas'), document.querySelector('.ring').style)`),
        [242, 205, 186, 255],
      );
    const rings = [await s.ring()];
    near(rings[0].x, HEAD.x, 0.003);
    await onFace();
    await click('#flip');
    await onFace();
    rings.push(await s.ring());
    near(rings[1].x, 1 - rings[0].x, 1e-4);
    await click('#turn');
    await onFace();
    rings.push(await s.ring());
    near(rings[2].x, 1 - rings[0].y, 1e-4);
    near(rings[2].y, 1 - rings[0].x, 1e-4);
    await click('#unmark');
    assert.equal(await s.visible('.ring'), false);
    assert.equal(await s.phase(), 'ready');
    for (const ring of rings.reverse()) {
      await s.page.undo();
      await s.still();
      assert.deepEqual(await s.ring(), ring);
      await onFace();
    }
  });

  test('圆圈能挪、能改大小、能转正；不用鼠标也行', async () => {
    await s.open('人.png');
    await s.circleHead();
    const { height } = await s.photo();
    const first = await s.ring();
    await s.page.drag('.ring', 0, 20);
    near((await s.ring()).y, first.y + 20 / height, 0.002, '往下挪');
    const { point } = await s.photo(first.x, first.y + 20 / height);
    await s.page.drag([point[0] + first.radius * height + 3, point[1]], 15, 0);
    near((await s.ring()).radius, first.radius + 15 / height, 0.002, '拖圈边，点偏了一点也行');
    await s.page.drag('.dot', 30, 10);
    assert.ok((await s.ring()).tilt > 10, '拖小圆点');

    await s.page.click('#unmark');
    await s.page.read(`document.querySelector('.photo').focus()`);
    await s.page.press('Enter');
    const start = await s.ring();
    await s.page.press('ArrowLeft', 3);
    await s.page.press('+', 2);
    await s.page.press(']', 2);
    const now = await s.ring();
    assert.ok(now.x < start.x && now.radius > start.radius && now.tilt === 10, JSON.stringify(now));
    await s.page.press('Delete');
    assert.equal(await s.visible('.ring'), false);
  });

  test('看整张图：整张都露出来，不被候选框和按钮挡住；按 Esc 回去', async () => {
    await ready();
    const inside = () => s.page.read<boolean>(`((photo, stage) => photo.left >= 0 && photo.top >= 0 && photo.right <= innerWidth && photo.bottom <= stage.top)(...['.photo', '.stage'].map((name) => document.querySelector(name).getBoundingClientRect()))`);
    assert.equal(await inside(), false);
    for (const [width, height] of [[1707, 904], [1280, 620], [700, 900]]) {
      await s.page.resize(width, height);
      await s.page.click('#see-all');
      assert.equal(await s.visible('.looks'), false);
      assert.equal(await inside(), true, `窗口 ${width} x ${height}`);
      await s.page.press('Escape');
      assert.equal(await s.visible('.looks'), true);
    }
    await s.page.resize(1707, 904);
  });
});
