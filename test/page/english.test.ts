// 英文版：一屏一屏走一遍，看有没有漏掉的中文，有没有挤出去、叠在一起。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import type { Found, Person } from '../../src/core/find.ts';
import type { Head } from '../../src/core/subject.ts';
import { hardPicture, picture, sky, withPerson } from '../pictures.ts';
import { noBrowser, PERSON, Screen } from './screen.ts';

const FACE: Head = { x: 0.4, top: 0.24, eyes: 0.36, chin: 0.42, halfWidth: 0.13 };
const person = (head: Head): Person => ({ head, alone: { kind: 'head', heads: [head] } });
/** 只认到一个人，头在这儿。 */
const only = (head: Head): Found => ({ subject: person(head).alone, people: [person(head)] });
const FOUND = only(FACE);
const OTHER = person({ ...FACE, x: 0.75 });
const SCENE: Found = { subject: { kind: 'scene', focus: { x: 0.5, y: 0.5 } }, people: [] };

describe('英文版', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start('pretend');
    await s.put('person.png', PERSON);
    await s.put('dark.png', hardPicture('很暗').picture);
    await s.put('small.png', withPerson(sky(500, 900, [90, 150, 230], [230, 220, 210]), { x: 250, y: 200, radius: 40 }).picture);
    await s.put('sky.png', sky(900, 500, [70, 130, 220], [150, 190, 235]));
    await s.put('bands.png', picture(900, 600, (x) => ([[60, 110, 220], [60, 170, 80], [240, 150, 60]] as const)[Math.floor(x / 300)]));
    await s.put('clear.png', picture(50, 50, () => [0, 0, 0, 0]));
    await s.put('notes.txt', 'just text');
    await s.put('empty.png', '');
    await s.put('broken.gif', 'GIF89a');
    await s.put('drawing.svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    await s.put('phone.heic', '\0\0\0\x18ftypheic\0\0\0\0mif1heic');
    await mkdir(s.file('folder'));
  });
  after(() => s?.close());

  const language = () => s.page.read<string>('document.documentElement.lang');
  const answer = async (found?: Found, which = -1) => {
    await s.page.until(`window.finding.answers.length > ${Math.max(which, 0)}`);
    await s.page.read(`window.finding.answers.at(${which})(${JSON.stringify(found)})`);
    await s.still();
  };
  const said = (text: string) => s.page.until(`document.querySelector('#said').textContent.startsWith(${JSON.stringify(text)})`);

  /** 这一屏没有漏掉的中文。候选框里、试打的句子和换回中文的按钮，本来就该是中文。藏着没显示的也一起查。 */
  const clean = async (where: string) => {
    const left = await s.page.read<string[]>(`[...document.querySelectorAll('title, main, main *')].filter((e) => !e.closest('[lang=zh-CN]')).flatMap((e) =>
      [...[...e.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.data), e.title, e.ariaLabel, getComputedStyle(e, '::after').content].filter((text) => /[\\p{Script=Han}，。：、；]/u.test(text ?? '')))`);
    assert.deepEqual(left, [], where);
  };

  /** 有没有伸出窗口的、叠在一起的、写字的地方放不下的。原图本来就比窗口大，打不开的那几句话本来就浮在上面，都不算。 */
  const tidy = async (where: string) => {
    const wrong = await s.page.read<string[]>(`(() => {
      const all = (names) => [...document.querySelectorAll(names)].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0);
      const wrong = [];
      for (const e of all('main *:not(.scene, .scene *)')) {
        const { left, right } = e.getBoundingClientRect();
        if (left < -1 || right > document.documentElement.clientWidth + 1) wrong.push('伸出窗口：' + (e.id || e.className || e.tagName));
      }
      const edge = document.querySelector('.column').getBoundingClientRect().right;
      for (const e of all('.column *:not(.hero, .hero *)')) if (e.getBoundingClientRect().right > edge + 1) wrong.push('伸出左边一列：' + (e.id || e.className || e.tagName));
      const words = all('main *:not(option, .trouble, .trouble *)').flatMap((e) => [...e.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).flatMap((node) => {
        const range = new Range();
        range.selectNodeContents(node);
        return [...range.getClientRects()].map((box) => ({ e, box, name: node.data }));
      }));
      const solid = all('.bar, .fit, .chip, .go, select, input').map((e) => ({ e, box: e.getBoundingClientRect(), name: e.id || e.className }));
      const meet = (a, b) => a.left + 3 < b.right && b.left + 3 < a.right && a.top + 3 < b.bottom && b.top + 3 < a.bottom;
      words.forEach((one, i) => {
        for (const other of [...words.slice(i + 1), ...solid]) if (!other.e.contains(one.e) && meet(one.box, other.box)) wrong.push('叠在一起：' + one.name + ' 和 ' + other.name);
      });
      const label = parseFloat(document.querySelector('.looks').style.getPropertyValue('--label'));
      for (const e of all('.chip .t')) if (e.getBoundingClientRect().right - e.parentElement.getBoundingClientRect().left > label) wrong.push('样子的名字太长：' + e.textContent);
      return wrong;
    })()`);
    assert.deepEqual(wrong, [], where);
  };
  const SIZES = [[1707, 904], [1366, 768], [1024, 700], [990, 800], [700, 900], [480, 800]] as const;
  const resize = async (width: number, height: number) => {
    await s.page.resize(width, height);
    await s.page.read('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))');
    if ((await s.phase()) !== 'many') await s.still();
  };
  const tidyAtEverySize = async (where: string) => {
    for (const [width, height] of SIZES) {
      await resize(width, height);
      await tidy(`${where}，窗口 ${width} x ${height}`);
    }
    await clean(`${where}，窗口最窄的时候`);
    await resize(1707, 904);
  };

  test('浏览器先要中文就说中文，先要英文就说英文，两种都不要也说英文', async () => {
    for (const [wants, gets] of [['zh-CN,zh,en', 'zh-CN'], ['zh-TW', 'zh-CN'], ['en-GB,zh-CN', 'en'], ['ja,zh-CN,en', 'zh-CN'], ['de,fr', 'en']]) {
      await s.page.prefer(wants);
      await s.open();
      assert.equal(await language(), gets, wants);
      assert.equal(await s.text('h1'), gets === 'en' ? 'IME Wallpaper' : '输入法壁纸');
      assert.equal(await s.visible('h1'), true, '字换好了要露出来');
    }
  });

  test('点一下就换，图、挑的样子、撤销都还在；再点就和原来一字不差；下次打开还记得', async () => {
    await s.page.prefer('zh-CN');
    await s.open('person.png');
    await answer(FOUND);
    await s.page.press('3');
    await s.still();
    const words = () => s.page.read<string>(`JSON.stringify([document.title, ...[...document.querySelectorAll('main, main *')].flatMap((e) => [e.textContent, e.title, e.ariaLabel, e.lang])])`);
    const [first, face] = [await words(), await s.face()];
    const click = async () => {
      await s.page.click('#language');
      await s.still();
    };
    await click();
    assert.equal(await language(), 'en');
    assert.equal(await s.text('#told'), 'Found 1 person');
    assert.equal(await s.chosen(), 'subject-dark');
    assert.deepEqual(await s.face(), face);
    await clean('半路换成英文');
    await click();
    assert.equal(await words(), first);
    await click();
    await s.page.undo();
    assert.equal(await s.chosen(), 'subject-light');

    await s.open();
    assert.equal(await language(), 'en');
    await click();
    await s.open();
    assert.equal(await language(), 'zh-CN');
    await s.page.read('localStorage.clear()');
  });

  test('一张图从放进来到导出，每一屏都没有漏掉的中文，也不挤不叠', async () => {
    await s.page.prefer('en-US,en');
    await s.open();
    await tidyAtEverySize('还没放图');
    await s.page.dropFiles([s.file('person.png')], () => clean('拖着一张图'));
    await s.shows('person.png');
    await s.still();
    await clean('正在找人');
    await answer(SCENE);
    assert.equal(await s.phase(), 'asking');
    await tidyAtEverySize('没找到人');
    await s.page.click('#nobody');
    await s.still();
    await clean('说了没有人');
    assert.equal(await s.text('#told'), 'No one found');
    await s.page.click('#see-all');
    await clean('没有人，看整张图');
    await s.circleHead();
    assert.equal(await s.text('#told'), 'Using your circle');
    await tidyAtEverySize('自己圈的');
    await s.page.click('#unmark');
    await s.still();
    await clean('去掉了圈');

    await s.open('small.png');
    await answer({ subject: { kind: 'head', heads: [FACE, OTHER.head] }, people: [person(FACE), OTHER] });
    assert.equal(await s.text('#told'), 'Found 2 people');
    await s.page.click('#see-all');
    await tidyAtEverySize('两个人一起摆');
    await s.page.click('.ring');
    await s.still();
    await tidyAtEverySize('只摆一个人');
    await s.page.press('Escape');

    await s.open('small.png');
    await answer(only({ x: 0.5, top: 0.178, eyes: 0.233, chin: 0.267, halfWidth: 0.08 }));
    assert.equal((await s.looks()).length, 6);
    await tidyAtEverySize('六种样子');
    await s.page.click('#save');
    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    await s.saved('small-ime-background.png');
    assert.equal(await s.text('#keep'), 'Move small-ime-background.png from Downloads to a folder you won’t delete. ');
    assert.equal(await s.text('#text-colour'), 'Black');
    await tidyAtEverySize('导出以后');
    await s.page.click('#again');
    await s.page.press('4');
    await s.page.click('#save');
    await s.saved('small-ime-background-white-text.png');

    await s.open('bands.png');
    await answer(SCENE);
    if ((await s.phase()) === 'asking') await s.page.click('#nobody');
    await s.still();
    assert.equal(await s.page.read(`document.querySelectorAll('.swatch').length`), 5, '最多就是五种底色');
    await tidyAtEverySize('五种底色');

    await s.open('dark.png');
    await answer(only({ x: 0.5, top: 0.256, eyes: 0.352, chin: 0.411, halfWidth: 0.14 }));
    await s.page.click('.try [value=sentence]');
    await s.still();
    assert.equal(await s.text('.say.bad span'), 'Word 7 is on top of the picture and hard to read. Try another color, or drag the picture right a little.');
    await tidyAtEverySize('字压在图上');
  });

  test('打不开的图，用英文说清楚', async () => {
    await s.open('person.png');
    await answer(FOUND);
    for (const [name, says] of [['notes.txt', 'is not a picture'], ['empty.png', 'is empty'], ['broken.gif', 'is damaged'], ['drawing.svg', 'Browsers can’t read this format'], ['phone.heic', 'HEIC'], ['clear.png', 'is fully transparent'], ['folder', 'That is a folder']]) {
      await s.page.dropFiles([s.file(name)]);
      await s.page.until(`document.querySelector('.trouble').textContent.includes(${JSON.stringify(says)})`);
      await clean(name);
    }
    await tidyAtEverySize('打不开的图');
    await s.page.read(`document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: new DataTransfer(), bubbles: true }))`);
    assert.match(await s.text('.trouble'), /^No picture on the clipboard/);
    await s.page.read(`document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: new DataTransfer(), bubbles: true, cancelable: true }))`);
    assert.match(await s.text('.trouble'), /^No picture came through/);
    await clean('没有图');
  });

  test('一次放很多张，一直到导出，也没有漏掉的中文', async () => {
    await s.page.dropFiles([s.file('person.png'), s.file('sky.png')], () => clean('拖着两张图'));
    await s.openAll('person.png', 'small.png', 'sky.png', 'broken.gif');
    await said('Working');
    await clean('正在摆');
    for (let i = 0; i < 3; i++) {
      await s.page.until(`window.finding.answers.length > ${i}`);
      const [width] = await s.page.read<number[]>(`window.finding.sizes[${i}]`);
      await s.page.read(`window.finding.answers[${i}](${JSON.stringify(width === 600 ? FOUND : SCENE)})`);
    }
    await said('3 ready. Click one to edit it. 1 left out.');
    await tidyAtEverySize('都摆好了');
    await s.page.click('.tile .open[title="person.png"]');
    await s.shows('person.png');
    await s.still();
    assert.equal(await s.text('#to-wall'), 'Back to all 4');
    await tidyAtEverySize('改其中一张');
    await s.page.click('#to-wall');
    await said('3 ready.');

    await s.page.click('#save-all');
    await clean('正在导出');
    await s.page.until(`document.querySelector('main').dataset.exported === 'true'`, 30_000);
    await s.saved('ime-backgrounds-3.zip');
    assert.equal(await s.text('#keep'), 'Extract ime-backgrounds-3.zip from Downloads into a folder you won’t delete. ');
    await tidyAtEverySize('一起导出以后');
    await s.page.click('#again');
    for (const name of ['person.png', 'small.png', 'sky.png', 'broken.gif']) await s.page.read(`document.querySelector('[aria-label="Remove ${name}"]').click()`);
    await said('No pictures left.');
  });
});
