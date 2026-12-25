// 打包好的网页，在真的浏览器里点一遍：放图、导出、打不开的图、设置。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { analyse } from '../../src/core/analyse.ts';
import { makeRecipe } from '../../src/core/recipe.ts';
import { createRenderer } from '../../src/core/render.ts';
import { circledFace } from '../../src/core/subject.ts';
import { layoutWindow } from '../../src/core/windowModel.ts';
import { picture, withPerson } from '../pictures.ts';
import { decodePng } from './png.ts';
import { near, noBrowser, PERSON, Screen } from './screen.ts';

describe('放图和导出', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start();
  });
  after(() => s?.close());

  test('还没放图时，候选框里已经摆着一只猫，打的字就是要做的事', async () => {
    await s.open();
    assert.equal(await s.phase(), 'empty');
    assert.equal(await s.text('.hero .word'), '拖进来');
    const colours = await s.page.read<number>(`((c) => new Set(new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)).size)(document.querySelector('.hero .pic canvas'))`);
    assert.ok(colours > 1000, `猫画出来了：${colours} 种颜色`);
    for (const hidden of ['.looks', '.tune', '#save', '#undo', '.bar', '.wall']) assert.equal(await s.visible(hidden), false, hidden);
  });

  test('拖进一张图，几种样子都画好了，先当风景，整张摆出来问有没有人', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'asking');
    assert.equal(await s.page.read(`document.title`), '人.png - 输入法壁纸');
    assert.match(await s.text('#tell'), /^图里有人物的话，在头的中间按住往外拉/);
    assert.match(await s.text('.say span'), /^字和按钮都看得清/);
    await s.page.click('#nobody');
    await s.still();
    assert.equal(await s.phase(), 'ready');
    assert.deepEqual(await s.looks(), ['subject-light', 'whole-light', 'subject-dark', 'whole-dark']);
    const colours = await s.page.read<number[]>(`[...document.querySelectorAll('.chip canvas, .hero .pic canvas')].map((c) => new Set(new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)).size)`);
    assert.equal(colours.length, 5);
    assert.ok(colours.every((n) => n > 200), `每一种都该有图：${colours}`);
  });

  test('导出的是整张成品，和直接算出来的一样；照着步骤的字色也对', async () => {
    await s.open('人.png');
    await s.circleHead();
    const circle = await s.ring();
    await s.page.click('#seen');
    await s.still();
    await s.page.click('#save');
    await s.page.press('3'); // 存好以前按什么都不算
    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    assert.equal(await s.chosen(), 'subject-light');
    assert.equal(await s.text('#keep b'), '人-候选框背景.png');
    assert.equal(await s.text('#text-colour'), '黑色');

    const saved = decodePng(await s.saved('人-候选框背景.png'));
    assert.deepEqual([saved.width, saved.height], [3000, 2183]);
    const analysis = analyse(PERSON);
    const recipe = makeRecipe(PERSON, analysis, circledFace(circle, PERSON.width / PERSON.height), { tier: 'medium', fontSize: 16, perPage: 7 });
    const expected = createRenderer(PERSON, analysis.cutout)(recipe, 1).data;
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - saved.data[i]));
    assert.ok(worst <= 1, `最多差 ${worst}`);

    await s.page.click('#again');
    assert.equal(await s.phase(), 'ready');
    await s.page.press('3');
    await s.still();
    await s.page.click('#save');
    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    assert.equal(await s.text('#text-colour'), '白色');
    await s.saved('人-候选框背景-白字.png');
  });

  test('打不开的说清楚，原来那张还在；接着做别的，就不再提了', async () => {
    await s.put('说明.txt', '只是文字');
    await s.put('照片.heic', '\0\0\0\x18ftypheic\0\0\0\0mif1heic');
    await s.put('全透明.png', picture(50, 50, () => [0, 0, 0, 0]));
    await mkdir(s.file('文件夹'));
    await s.open('人.png');
    for (const [name, says] of [['说明.txt', '不是图片'], ['照片.heic', 'HEIC'], ['全透明.png', '是全透明的'], ['文件夹', '这是一个文件夹']]) {
      await s.page.dropFiles([s.file(name)]);
      await s.page.until(`document.querySelector('.trouble').textContent.includes('${says}')`);
      assert.match(await s.page.read(`document.title`), /^人\.png/);
    }
    await s.page.press('2');
    assert.equal(await s.text('.trouble'), '');

    await s.open();
    await s.page.dropFiles([s.file('说明.txt')]);
    await s.page.until(`document.querySelector('.start .trouble').textContent.includes('不是图片')`);
    assert.equal(await s.phase(), 'empty');
    await s.page.dropFiles([s.file('人.png')]);
    await s.shows('人.png');
    assert.equal(await s.text('.trouble'), '');
  });

  test('选文件、粘贴也能放图；说了没有人物，再圈就不当脸', async () => {
    await s.open();
    assert.equal(await s.page.choose('#choose', [s.file('人.png')]), true, '一次能选很多张');
    await s.shows('人.png');
    await s.page.click('#nobody');
    assert.equal(await s.phase(), 'ready');
    await s.still();
    await s.page.click('#see-all');
    await s.circleHead();
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), true);
    await s.page.press('Escape');
    await s.put('换的.png', PERSON);
    assert.equal(await s.page.choose('#change', [s.file('换的.png')]), false, '换一张只能选一张');
    await s.shows('换的.png');

    await s.page.read(`(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
      canvas.getContext('2d').fillRect(50, 50, 100, 100);
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await new Promise((done) => canvas.toBlob(done))], 'image.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    })()`);
    await s.shows('粘贴的图片');
    assert.equal(await s.phase(), 'asking');

    // 从别的网页上拖图过来，还带着网址和一段网页，也只算一张
    await s.page.read(`(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add('https://example.com/a.png', 'text/uri-list');
      dataTransfer.items.add('<img src="https://example.com/a.png">', 'text/html');
      dataTransfer.items.add(new File(['图'], 'a.png', { type: 'image/png' }));
      document.body.dispatchEvent(new DragEvent('dragover', { dataTransfer, bubbles: true, cancelable: true }));
    })()`);
    assert.equal(await s.page.read(`document.querySelector('main').dataset.drop`), '松手就用这张');
  });

  test('输入法设置改了就重新摆，下次打开还记得', async () => {
    await s.open('人.png');
    await s.page.read(`((select) => { select.value = '3'; select.dispatchEvent(new Event('change')); })(document.querySelector('#per-page'))`);
    assert.equal(await s.page.read(`document.querySelectorAll('.hero .word').length`), 3);
    await s.open();
    assert.equal(await s.page.read(`document.querySelector('#per-page').value`), '3');
    await s.page.read(`localStorage.clear()`);
  });

  test('系统的"文本大小"是 110% 时，候选框照着变宽，显示出来还是和真的一样大', async () => {
    // 浏览器会照着它把整个网页放大，网页加上 text-scale 标签就不放大。测试用的浏览器没有这一项，这里装成有。
    const { identifier } = await s.page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'devicePixelRatio', { get: () => (document.querySelector('meta[name=text-scale]') ? 1.5 : 1.65) })` });
    await s.open('人.png');
    const [drawn, shown, pixels] = await s.page.read<number[]>(`[parseFloat(document.querySelector('.hero .win').style.width), document.querySelector('.hero .fit').getBoundingClientRect().width, document.querySelector('.hero canvas').width]`);
    const { width, areaWidth } = layoutWindow([2, 2, 1, 1, 1, 1, 1], { tier: 'medium', fontSize: 16, textScale: 1.1 });
    near(drawn, width, 0.01, '按多宽画的');
    near(shown * 1.1, width, 0.1, '显示多宽');
    near(pixels, areaWidth * 1.5, 1, '真的有几个像素');
    await s.page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await s.open('人.png');
    near(await s.page.read(`document.querySelector('.hero .fit').getBoundingClientRect().width`), layoutWindow([2, 2, 1, 1, 1, 1, 1], { tier: 'medium', fontSize: 16 }).width, 0.1, '没有放大时');
  });

  test('很小、很细、全黑、全白、透明的图都放得进去', async () => {
    const odd = {
      '一点.png': picture(1, 1, () => [200, 30, 30]),
      '竖线.png': picture(2, 3000, (_, y) => [20, 30, y % 256]),
      '横线.png': picture(3000, 2, (x) => [20, x % 256, 30]),
      '全黑.png': picture(300, 200, () => [0, 0, 0]),
      '全白.png': picture(300, 200, () => [255, 255, 255]),
      '透明底.png': withPerson(picture(300, 500, () => [0, 0, 0, 0]), { x: 150, y: 150, radius: 60 }).picture,
    };
    for (const [name, raster] of Object.entries(odd)) await s.put(name, raster);
    await s.open(...Object.keys(odd));
    assert.equal(await s.text('.trouble'), '');
    assert.equal(await s.text('.chip .t'), '图案');
    assert.equal(await s.visible('#fade'), false, '没有底的图，不用淡入');
  });
});
