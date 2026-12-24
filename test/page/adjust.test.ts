// 打包好的网页，在真的浏览器里点一遍：挑样子、拖动、圈主体。没装 Edge 或 Chrome 的电脑上跳过。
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

  test('圈住头，脸就摆到最后一个字和按钮之间', async () => {
    await s.open('人.png');
    await s.circleHead();
    assert.equal(await s.phase(), 'ready');
    const { x, count } = await s.face();
    near(x, 0.795, 0.015, '脸的中间');
    assert.ok(count > 300, `脸有 ${count} 个像素`);
    assert.match(await s.text('.say'), /^字和按钮都看得清/);
  });

  test('拖图、拉大小、滚轮、改淡入，都跟着手走；恢复自动就和没动过一样', async () => {
    await s.open('人.png');
    await s.circleHead();
    const width = await s.page.read<number>(`document.querySelector('.look.on .pic').clientWidth`);
    const first = await s.face();
    assert.equal(await s.visible('.say button'), false);
    await s.page.drag('.look.on .win', -60, 0, async () => {
      await s.page.until(`document.querySelector('.looks').ariaBusy !== 'true'`);
      assert.equal(await s.page.read(`document.querySelector('.dragging') !== null`), true);
      near((await s.face()).x, first.x - 60 / width, 0.01, '松手以前');
    });
    await s.still();
    near((await s.face()).x, first.x - 60 / width, 0.01, '松手以后');
    await s.page.click('.say button');
    await s.still();
    assert.deepEqual(await s.face(), first);
    assert.equal(await s.visible('.say button'), false);

    await s.page.drag('.end-right', 12, 0);
    await s.still();
    const larger = await s.face();
    assert.ok(larger.count > first.count * 1.3, `${first.count} 变成 ${larger.count}`);
    near(larger.x, first.x, 0.01, '放大以后还在原地');
    await s.page.wheel('.look.on .win', 300);
    await s.page.until(`document.querySelector('.dragging') !== null`);
    await s.still();
    assert.ok((await s.face()).count < larger.count);

    const [from] = await s.page.middle('.fade-from');
    await s.page.drag('.fade-from', 25, 0);
    await s.still();
    near((await s.page.middle('.fade-from'))[0], from + 25, 1.5, '淡入的手柄');
  });

  test('大图里圈一张小脸，会重新取一张清楚的；拖的时候，外面露出来的图和候选框里的对得上', async () => {
    const [width, height, x, y, radius] = [2800, 700, 1700, 300, 50];
    await s.put('小脸.png', withPerson(sky(width, height, [70, 130, 220], [150, 190, 235]), { x, y, radius }).picture);
    await s.open('小脸.png');
    await s.circleHead({ x: x / width, y: y / height, radius: radius / height });
    await s.page.drag('.look.on .win', -40, 0, async () => {
      await s.still();
      near((await s.face('.ghost')).x, (await s.face()).x, 0.004);
    });
  });

  test('数字键、方向键、点一下都能换样子；没挑中的那几行拖不动', async () => {
    await s.open('人.png');
    await s.circleHead();
    await s.page.press('2');
    assert.equal(await s.chosen(), 'dark');
    await s.page.click('.look:not(.on) .pick');
    assert.equal(await s.chosen(), 'light');
    await s.page.press('ArrowDown', 2);
    assert.equal(await s.chosen(), 'whole');
    await s.still();
    await s.page.drag('.look:not(.on) .win', -60, 0);
    await s.still();
    assert.equal(await s.chosen(), 'light', '按下去只是挑中它');
    assert.equal(await s.visible('.say button'), false);
  });

  test('底色：白底是纯白的，深色底在第二行', async () => {
    await s.open('人.png');
    await s.page.click('.base label:last-child');
    await s.still();
    assert.equal(await s.chosen(), 'light');
    assert.deepEqual(await s.page.read(`[...document.querySelector('.look.on .pic canvas').getContext('2d').getImageData(40, 30, 1, 1).data]`), [255, 255, 255, 255]);
    await s.page.click('.base label:nth-of-type(2)');
    assert.equal(await s.chosen(), 'dark');
  });

  test('转 90 度、左右翻转，圈跟着头走；去掉圆圈又当风景', async () => {
    await s.open('人.png');
    await s.circleHead();
    const first = await s.ring();
    near(first.x, HEAD.x, 0.003);
    /** 圆圈正中间是脸的颜色。 */
    const onFace = async () =>
      assert.deepEqual(
        await s.page.read(`((canvas, { left, top, width, height }) => [...canvas.getContext('2d').getImageData(((parseFloat(left) + parseFloat(width) / 2) / 100) * canvas.width, ((parseFloat(top) + parseFloat(height) / 2) / 100) * canvas.height, 1, 1).data])(document.querySelector('.photo canvas'), document.querySelector('.ring').style)`),
        [242, 205, 186, 255],
      );
    await onFace();
    await s.page.click('#flip');
    await onFace();
    near((await s.ring()).x, 1 - first.x, 1e-4);
    await s.page.click('#turn');
    await onFace();
    const turned = await s.ring();
    near(turned.x, 1 - first.y, 1e-4);
    near(turned.y, 1 - first.x, 1e-4);
    await s.page.click('#unmark');
    assert.equal(await s.visible('.ring'), false);
    assert.equal(await s.phase(), 'ready');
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
});
