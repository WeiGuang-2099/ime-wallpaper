// 打包好的网页，在真的浏览器里点一遍：放图、导出、打不开的图、设置。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { analyse } from '../../src/core/analyse.ts';
import { makeRecipe } from '../../src/core/recipe.ts';
import { createRenderer } from '../../src/core/render.ts';
import { circledFace } from '../../src/core/subject.ts';
import { picture, withPerson } from '../pictures.ts';
import { decodePng } from './png.ts';
import { noBrowser, PERSON, Screen } from './screen.ts';

describe('放图和导出', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start();
  });
  after(() => s?.close());

  test('拖进一张图，几种样子都画好了，先当风景，再问有没有人', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'asking');
    assert.deepEqual(await s.page.read(`[...document.querySelectorAll('.look:not([hidden]) .pick input')].map((e) => e.value)`), ['light', 'dark', 'whole']);
    assert.match(await s.text('#told'), /图里有人物吗/);
    assert.match(await s.text('.say'), /先当风景摆了一版。字和按钮都看得清/);
    const colours = await s.page.read<number[]>(`[...document.querySelectorAll('.look:not([hidden]) .pic canvas, .others .pic canvas')].map((c) => new Set(new Uint32Array(c.getContext('2d').getImageData(0, 0, c.width, c.height).data.buffer)).size)`);
    assert.equal(colours.length, 6);
    assert.ok(colours.every((n) => n > 200), `每个候选框里都该有图：${colours}`);
  });

  test('导出的是整张成品，和直接算出来的一样；照着步骤的字色也对', async () => {
    await s.open('人.png');
    await s.circleHead();
    const circle = await s.ring();
    await s.page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: s.folder });
    await s.page.click('#save');
    await s.page.press('2'); // 存好以前按什么都不算
    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    assert.equal(await s.chosen(), 'light');
    const file = await s.text('#file');
    assert.equal(file, '人-候选框背景.png');
    assert.equal(await s.text('#text-colour'), '黑色');
    while (!existsSync(s.file(file))) await new Promise((resolve) => setTimeout(resolve, 20));

    const saved = decodePng(await readFile(s.file(file)));
    assert.deepEqual([saved.width, saved.height], [3000, 2183]);
    const analysis = analyse(PERSON);
    const recipe = makeRecipe(PERSON, analysis, circledFace(circle, PERSON.width / PERSON.height), { tier: 'medium', fontSize: 16, perPage: 7 });
    const expected = createRenderer(PERSON, analysis.cutout)(recipe, 1).data;
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - saved.data[i]));
    assert.ok(worst <= 1, `最多差 ${worst}`);

    await s.page.click('#back');
    assert.equal(await s.phase(), 'ready');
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
      assert.equal(await s.text('#name'), '人.png');
    }
    await s.page.press('2');
    assert.equal(await s.text('.trouble'), '');
  });

  test('选文件、粘贴也能放图；说了没有人物，再圈就不当脸', async () => {
    await s.open();
    const { root } = await s.page.send('DOM.getDocument');
    const { nodeId } = await s.page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#file-input' });
    await s.page.send('DOM.setFileInputFiles', { nodeId, files: [s.file('人.png')] });
    await s.page.until(`document.querySelector('#name').textContent === '人.png'`);
    await s.page.click('#nobody');
    assert.equal(await s.phase(), 'ready');
    await s.circleHead();
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), true);

    await s.page.read(`(async () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 200 });
      canvas.getContext('2d').fillRect(50, 50, 100, 100);
      const clipboardData = new DataTransfer();
      clipboardData.items.add(new File([await new Promise((done) => canvas.toBlob(done))], 'image.png', { type: 'image/png' }));
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    })()`);
    await s.page.until(`document.querySelector('#name').textContent === '粘贴的图片'`);
    assert.equal(await s.phase(), 'asking');
  });

  test('输入法设置改了就重新摆，下次打开还记得', async () => {
    await s.open('人.png');
    await s.page.read(`((select) => { select.value = '3'; select.dispatchEvent(new Event('change')); })(document.querySelector('#per-page'))`);
    assert.equal(await s.page.read(`document.querySelectorAll('.look.on .word').length`), 3);
    await s.open();
    assert.equal(await s.page.read(`document.querySelector('#per-page').value`), '3');
    await s.page.read(`localStorage.clear()`);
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
    assert.match(await s.text('.say'), /先按整个图案摆了一版/);
  });
});
