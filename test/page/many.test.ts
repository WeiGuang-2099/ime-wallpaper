// 一次放很多张：都摆好排成一面，点哪张改哪张，最后一起导出。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { analyse } from '../../src/core/analyse.ts';
import type { Found } from '../../src/core/find.ts';
import { makeRecipe } from '../../src/core/recipe.ts';
import { createRenderer } from '../../src/core/render.ts';
import type { Head } from '../../src/core/subject.ts';
import { picture, sky, withPerson } from '../pictures.ts';
import { crc32 } from '../../src/ui/zip.ts';
import { decodePng } from './png.ts';
import { near, noBrowser, PERSON, Screen } from './screen.ts';

const FACE: Head = { x: 0.4, top: 0.24, eyes: 0.36, chin: 0.42, halfWidth: 0.13 };
const FOUND: Found = { subject: { kind: 'head', heads: [FACE] }, people: [{ head: FACE, alone: { kind: 'head', heads: [FACE] } }] };
const SCENE: Found = { subject: { kind: 'scene', focus: { x: 0.5, y: 0.5 } }, people: [] };

describe('一次放很多张', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start('pretend');
    await s.put('天 2.png', sky(900, 500, [70, 130, 220], [150, 190, 235]));
    await s.put('天 10.png', sky(900, 500, [230, 150, 120], [250, 210, 180]));
    await s.put('坏的.png', 'PNG 其实不是');
    await s.put('夜.png', withPerson(sky(500, 800, [16, 20, 40], [40, 30, 60]), { x: 250, y: 300, radius: 80 }).picture);
  });
  after(() => s?.close());

  const names = () => s.page.read<string[]>(`[...document.querySelectorAll('.tile .open')].map((tile) => tile.title)`);
  const notes = () => s.page.read<string[]>(`[...document.querySelectorAll('.tile p span')].map((note) => note.textContent)`);
  const said = (text: string) => s.page.until(`document.querySelector('#said').textContent.startsWith(${JSON.stringify(text)})`);
  const tile = (name: string) => `.tile .open[title="${name}"]`;
  const face = (name: string) => s.face(`${tile(name)} .pic canvas`);
  /** 照拿到的图多高多宽回答：600 x 1000 的有人，别的都是风景。answered 是已经回答过几个。 */
  const answer = async (many: number, answered = 0) => {
    for (let i = answered; i < answered + many; i++) {
      await s.page.until(`window.finding.answers.length > ${i}`);
      const [width] = await s.page.read<number[]>(`window.finding.sizes[${i}]`);
      await s.page.read(`window.finding.answers[${i}](${JSON.stringify(width === 600 ? FOUND : SCENE)})`);
    }
  };

  test('照名字排好，一张张摆出来；没找到人的说一声，打不开的写清楚为什么', async () => {
    await s.page.dropFiles([s.file('人.png'), s.file('天 2.png')], async () => assert.equal(await s.page.read(`document.querySelector('main').dataset.drop`), '松手就放这 2 张'));
    await s.openAll('天 10.png', '坏的.png', '人.png', '夜.png', '天 2.png');
    assert.deepEqual(await names(), ['坏的.png', '人.png', '天 2.png', '天 10.png', '夜.png']);
    assert.equal(await s.page.read(`document.querySelector('#save-all').disabled`), true);
    await answer(4);
    await said('4 张都摆好了，点哪张改哪张。有 1 张没放进来。');
    const [bad, person, sky2, sky10, night] = await notes();
    assert.match(bad, /^坏的\.png 不是图片。/);
    assert.deepEqual([person, sky2, sky10], ['', '', '']);
    assert.equal(night, '没找到人，先当风景摆的。');
    assert.equal(await s.visible(tile('坏的.png')), false);
    near((await face('人.png')).x, 0.795, 0.015, '脸的中间');
    assert.equal(await s.page.read('window.finding.queued.length'), 4);
    assert.equal(await s.page.read(`document.querySelector('#save-all').disabled`), false);
  });

  test('点一张进去改，改完回来就是改过的样子，再进去也还在，也还能撤销', async () => {
    await s.openAll('人.png', '天 2.png');
    await answer(2);
    await said('2 张都摆好了');
    const before = await face('人.png');
    await s.page.click(tile('人.png'));
    await s.shows('人.png');
    await s.still();
    assert.equal(await s.phase(), 'ready');
    assert.equal(await s.page.read('window.finding.answers.length'), 2, '认过的不用再认');
    near((await s.face()).x, before.x, 0.004, '和墙上的一样');
    assert.equal(await s.visible('#undo'), false);
    for (const gone of ['#change', '#many']) assert.equal(await s.visible(gone), false);
    await s.slide('#right', -300);
    await s.page.click('#to-wall');
    assert.equal(await s.phase(), 'many');
    await said('2 张都摆好了');
    near((await face('人.png')).x, before.x - 0.1, 0.01, '挪过了');

    await s.page.click(tile('人.png'));
    await s.shows('人.png');
    await s.still();
    await s.page.click('#undo');
    await s.still();
    await s.page.press('Escape');
    await said('2 张都摆好了');
    near((await face('人.png')).x, before.x, 0.004, '撤销了');

    // 正在改其中一张，又拖进来一张，就看新的这张，也一起放到墙上
    await s.page.click(tile('人.png'));
    await s.shows('人.png');
    await s.page.dropFiles([s.file('天 10.png')]);
    await s.shows('天 10.png');
    assert.equal(await s.text('#to-wall'), '回到那 3 张');
  });

  test('改了输入法设置，全部重新摆，不用再认；去掉一张，撤销又放回来；还能再加', async () => {
    await s.openAll('人.png', '天 2.png', '天 10.png');
    await answer(3);
    await said('3 张都摆好了');
    const wide = () => s.page.read<number>(`document.querySelectorAll('${tile('人.png')} .word').length`);
    assert.equal(await wide(), 7);
    await s.page.read(`((select) => { select.value = '4'; select.dispatchEvent(new Event('change')); })(document.querySelector('#per-page'))`);
    await said('正在摆');
    await said('3 张都摆好了');
    assert.equal(await wide(), 4);
    assert.equal(await s.page.read('window.finding.answers.length'), 3);

    await s.page.read(`document.querySelector('[aria-label="去掉 天 2.png"]').click()`);
    assert.deepEqual(await names(), ['人.png', '天 10.png']);
    await said('2 张都摆好了');
    await s.page.undo();
    assert.deepEqual(await names(), ['人.png', '天 2.png', '天 10.png']);

    await s.page.choose('#add', [s.file('夜.png')]);
    await answer(1, 3);
    await said('4 张都摆好了');
    assert.deepEqual(await names(), ['人.png', '天 2.png', '天 10.png', '夜.png']);
    await s.page.read(`localStorage.clear()`);
  });

  test('先改着一张，再加几张：原来那张和它的改动都带过去', async () => {
    await s.open('人.png');
    await s.page.read(`window.finding.answers[0](${JSON.stringify(FOUND)})`);
    await s.still();
    await s.page.press('3');
    await s.still();
    assert.equal(await s.page.choose('#many', [s.file('天 10.png'), s.file('天 2.png')]), true);
    await answer(2, 1);
    await said('3 张都摆好了');
    assert.deepEqual(await names(), ['人.png', '天 2.png', '天 10.png']);
    assert.equal(await s.page.read(`document.querySelector('${tile('人.png')} .win').classList.contains('dark')`), true);
  });

  test('全部导出：一个压缩包，每张都和单独导出的一样；改过没导出的，关网页前会问', async () => {
    await s.put('人.jpg', PERSON); // 后缀不一样，名字一样
    await s.openAll('人.png', '人.jpg', '天 2.png');
    await answer(3);
    await said('3 张都摆好了');
    await s.page.click(tile('人.png'));
    await s.shows('人.png');
    await s.still();
    await s.page.press('3');
    await s.still();
    await s.page.click('#to-wall');
    await said('3 张都摆好了');

    const asked = s.page.asked;
    const focused = () => s.page.read(`document.activeElement.id`);
    await s.page.click('#save-all');
    assert.equal(await focused(), 'stop');
    await s.page.click('#stop');
    await said('3 张都摆好了');
    assert.equal(await focused(), 'save-all');
    await s.page.click('#save-all');
    await s.page.until(`document.querySelector('main').dataset.exported === 'true'`, 30_000);
    const files = unzip(await s.saved('候选框背景 3 张.zip'));
    assert.deepEqual([...files.keys()], ['人-候选框背景.png', '人-候选框背景-白字.png', '天 2-候选框背景.png']);
    const analysis = analyse(PERSON);
    const recipe = makeRecipe(PERSON, analysis, FOUND.subject, { tier: 'medium', fontSize: 16, perPage: 7 });
    const expected = createRenderer(PERSON, analysis.cutout)(recipe, 1).data;
    const saved = decodePng(files.get('人-候选框背景.png')!);
    assert.deepEqual([saved.width, saved.height], [3000, 2183]);
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - saved.data[i]));
    assert.ok(worst <= 1, `最多差 ${worst}`);
    assert.match(await s.text('.steps ol'), /解压到一个不会删的文件夹/);
    assert.equal(await s.text('#text-colour'), '名字带“白字”的选白色，别的选黑色');
    await s.page.click('#again');
    assert.equal(await s.visible('.steps'), false);
    assert.equal(await focused(), 'save-all');

    await s.page.open('about:blank');
    assert.equal(s.page.asked, asked, '都导出过了，不用问');
    await s.openAll('人.png', '天 2.png');
    await answer(2);
    await said('2 张都摆好了');
    await s.page.click(tile('人.png'));
    await s.shows('人.png');
    await s.still();
    await s.page.press('3');
    await s.page.open('about:blank');
    assert.equal(s.page.asked, asked + 1);
  });

  test('放得太多，只收前面一百张，多出来的说清楚', async () => {
    const tiny = picture(2, 2, () => [90, 120, 200]);
    const list = Array.from({ length: 103 }, (_, i) => `小 ${i}.png`);
    await Promise.all(list.map((name) => s.put(name, tiny)));
    await s.openAll(...list);
    await s.page.until(`document.querySelector('.trouble').textContent !== ''`);
    assert.equal((await names()).length, 100);
    assert.match(await s.text('.trouble'), /一次最多放 100 张.*多出来的 3 张没放进来/);
  });
});

/** 拆开压缩包。只认没有压过的，顺便核对每个文件的校验码。 */
function unzip(zip: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const [crc, size, nameSize, moreSize] = [zip.readUInt32LE(at + 14), zip.readUInt32LE(at + 18), zip.readUInt16LE(at + 26), zip.readUInt16LE(at + 28)];
    const from = at + 30 + nameSize + moreSize;
    const file = zip.subarray(from, from + size);
    assert.equal(crc32(file), crc);
    files.set(zip.subarray(at + 30, at + 30 + nameSize).toString('utf8'), file);
    at = from + size;
  }
  return files;
}
