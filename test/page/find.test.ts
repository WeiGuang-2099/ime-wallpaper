// 自动认头，在真的浏览器里走一遍。多数用假的回答，好指定认到什么；最后用真的模型跑一次。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { after, before, describe, test } from 'node:test';
import { analyse } from '../../src/core/analyse.ts';
import type { Found, Person } from '../../src/core/find.ts';
import { makeRecipe } from '../../src/core/recipe.ts';
import { createRenderer } from '../../src/core/render.ts';
import { bodyAround, type Head } from '../../src/core/subject.ts';
import { picture, sky, withPerson } from '../pictures.ts';
import { decodePng } from './png.ts';
import { HEAD, near, noBrowser, PERSON, Screen } from './screen.ts';

/** 头在"人.png"的哪儿。眼睛和宽都和圈一个圈算出来的不一样，这样才看得出是照哪个摆的。 */
const FACE: Head = { x: 0.4, top: 0.24, eyes: 0.36, chin: 0.42, halfWidth: 0.13 };
const person = (head: Head): Person => ({ head, alone: { kind: 'head', heads: [head] } });
const only = (head: Head): Found => ({ subject: { kind: 'head', heads: [head] }, people: [person(head)] });

describe('自动认头', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start('pretend');
  });
  after(() => s?.close());

  /** 认完了。which 是第几次问的，不写就是最近一次。 */
  const answer = async (found?: Found, which = -1) => {
    await s.page.read(`window.finding.answers.at(${which})(${JSON.stringify(found)})`);
    await s.still();
  };
  const asked = () => s.page.read<number>('window.finding.answers.length');
  const others = () => s.page.read<number[]>(`[...document.querySelectorAll('.other')].map(({ style }) => (parseFloat(style.left) + parseFloat(style.width) / 2) / 100)`);

  test('先摆一版，说正在找，这时候导不出来；认到了就换，圈也画好', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'finding');
    assert.deepEqual(await s.page.read('window.finding.size'), [600, 1000, 600 * 1000 * 4]);
    assert.equal(await s.text('#told'), '正在找图里的人，要几秒钟。');
    assert.match(await s.text('.say'), /^先摆了一版，等找到人再换成最后的样子。/);
    assert.equal(await s.visible('#finding'), true);
    for (const hidden of ['.ring', '.tools', '.handles', '#nobody']) assert.equal(await s.visible(hidden), false, hidden);
    assert.equal(await s.page.read(`document.querySelector('#save').disabled`), true);

    await answer(only(FACE));
    assert.equal(await s.phase(), 'ready');
    assert.equal(await s.text('#told'), '认到 1 个人。不对的话，在头的中间按住往外拉，重新圈。');
    assert.match(await s.text('.say'), /^字和按钮都看得清/);
    assert.equal(await s.visible('#finding'), false);
    const ring = await s.ring();
    near(ring.x, 0.4, 1e-4);
    near(ring.y, 0.33, 1e-4);
    near(ring.radius, 0.09, 1e-4);
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
    assert.equal(await s.page.read(`document.querySelector('#save').disabled`), false);
  });

  test('照认出来的五个数摆；动一下圈，就改按圈来', async () => {
    await s.open('人.png');
    await answer(only(FACE));
    await s.page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: s.folder });
    await s.page.click('#save');
    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    const file = s.file(await s.text('#file'));
    while (!existsSync(file)) await new Promise((resolve) => setTimeout(resolve, 20));
    const saved = decodePng(await readFile(file));
    const analysis = analyse(PERSON);
    const recipe = makeRecipe(PERSON, analysis, only(FACE).subject, { tier: 'medium', fontSize: 16, perPage: 7 });
    const expected = createRenderer(PERSON, analysis.cutout)(recipe, 1).data;
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - saved.data[i]));
    assert.ok(worst <= 1, `最多差 ${worst}`);

    await s.page.drag('.ring', 6, 0);
    assert.equal(await s.phase(), 'ready');
    assert.match(await s.text('#told'), /^按你圈的摆好了/);
    near((await s.ring()).x, 0.4 + 6 / ((await s.photo()).height * 0.6), 0.003);
  });

  test('用户先圈了，就照用户的，认完也不盖掉', async () => {
    await s.open('人.png');
    await s.circleHead();
    assert.equal(await s.phase(), 'ready');
    assert.equal(await s.page.read('window.finding.stops'), 1);
    const mine = await s.ring();
    await answer(only({ ...FACE, x: 0.8 }));
    assert.deepEqual(await s.ring(), mine);
    assert.match(await s.text('#told'), /^按你圈的摆好了/);
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
  });

  test('还有别的人，就在他头上画虚线圈，点一下就换，再点又换回来', async () => {
    const [W, H] = [1200, 700];
    const one = withPerson(sky(W, H, [70, 130, 220], [150, 190, 235]), { x: 300, y: 260, radius: 80 });
    const two = withPerson(one.picture, { x: 900, y: 300, radius: 70 });
    await s.put('两个人.png', two.picture);
    await s.open('两个人.png');
    await answer({ ...only(one.head), people: [person(one.head), person(two.head)] });
    assert.match(await s.text('#told'), /^认到 2 个人。点另一个人的头，就换成那一个/);
    assert.deepEqual((await others()).map((x) => Math.round(x * W)), [900]);
    const first = await s.face();

    await s.page.click('.other');
    await s.still();
    near((await s.ring()).x, two.head.x, 1e-4);
    assert.deepEqual((await others()).map((x) => Math.round(x * W)), [300]);
    near((await s.face()).x, first.x, 0.01, '换上来的脸也在老地方');

    await s.page.read(`document.querySelector('.other').focus()`);
    await s.page.press('Enter');
    await s.still();
    near((await s.ring()).x, one.head.x, 1e-4);

    // 从虚线圈那里往外拉，还是重新圈
    await s.circleHead({ x: two.head.x, y: 300 / H, radius: 70 / H });
    assert.match(await s.text('#told'), /^按你圈的摆好了/);
    assert.deepEqual((await others()).map((x) => Math.round(x * W)), [300]);
  });

  test('两个人一起摆的，点谁的头就只摆谁，还能换回一起摆', async () => {
    const [W, H] = [900, 700];
    const one = withPerson(sky(W, H, [70, 130, 220], [150, 190, 235]), { x: 350, y: 260, radius: 80 });
    const two = withPerson(one.picture, { x: 560, y: 270, radius: 76 });
    await s.put('一对.png', two.picture);
    await s.open('一对.png');
    await answer({ subject: { kind: 'head', heads: [one.head, two.head] }, people: [person(one.head), person(two.head)] });
    assert.match(await s.text('#told'), /^认到 2 个人，两个一起摆进去了/);
    assert.equal((await others()).length, 1);
    assert.equal(await s.visible('#both'), false);
    const both = await s.face();
    await s.page.click('.ring');
    await s.still();
    const alone = await s.face();
    assert.ok(alone.x > both.x + 0.01 || alone.count !== both.count, '摆法变了');
    assert.match(await s.text('#told'), /^认到 2 个人。点另一个人的头/);
    await s.page.click('#both');
    await s.still();
    assert.deepEqual(await s.face(), both);
  });

  test('人很小，自动露全身，也能换成只看头', async () => {
    await s.open('人.png');
    const head = { ...FACE, top: 0.3, eyes: 0.33, chin: 0.345, halfWidth: 0.03 };
    const figure = { kind: 'figure', circle: bodyAround(head) } as const;
    await answer({ subject: figure, people: [{ head, alone: figure }] });
    assert.equal(await s.chosen(), 'body');
    assert.equal(await s.page.read(`document.querySelector('.look.on small').textContent`), '自动选的');
    await s.page.press('1');
    assert.equal(await s.chosen(), 'light');
    await s.page.press('3');
    await s.page.drag('.ring', 3, 0);
    assert.equal(await s.chosen(), 'body', '挪一挪圈，摆法不跟着变');
  });

  test('没找到人：竖图问一句，横图直接当风景；孤零零的东西圈出来，不当脸', async () => {
    const scene: Found = { subject: { kind: 'scene', focus: { x: 0.3, y: 0.4 } }, people: [] };
    await s.open('人.png');
    await answer(scene);
    assert.equal(await s.phase(), 'asking');
    assert.match(await s.text('#told'), /^没找到人。图里有人物吗？有的话/);
    assert.match(await s.text('.say'), /^还没确认：先当风景摆了一版。/);
    assert.equal(await s.visible('.ring'), false);
    await s.page.click('#nobody');
    assert.match(await s.text('#told'), /^没认到人，当风景摆好了/);
    await s.circleHead();
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), true, '说了没有人物，再圈就不当脸');

    await s.put('横图.png', sky(900, 500, [70, 130, 220], [150, 190, 235]));
    await s.open('横图.png');
    await answer(scene);
    assert.equal(await s.phase(), 'ready');
    await s.open('横图.png');
    await answer({ subject: { kind: 'thing', circle: { x: 0.6, y: 0.5, radius: 0.1 } }, people: [] });
    near((await s.ring()).x, 0.6, 1e-4);
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), true);
    assert.match(await s.text('#told'), /^没认到人，突出的是圈住的这一块/);
    await s.circleHead({ x: 0.3, y: 0.4, radius: 0.1 });
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), false, '漏认了人，再圈的多半是脸');
  });

  test('认不了的时候，和没有自动认头一样，请用户圈', async () => {
    await s.open('人.png');
    await answer(undefined);
    assert.equal(await s.phase(), 'asking');
    assert.match(await s.text('#told'), /^图里有人物吗？/);
    await s.circleHead();
    assert.equal(await s.phase(), 'ready');
  });

  test('转 90 度要重新认；左右翻转不用，圈跟着头走', async () => {
    await s.open('人.png');
    await answer({ ...only(FACE), people: [person(FACE), person({ ...FACE, x: 0.8 })] });
    await s.page.click('#flip');
    await s.still();
    assert.equal(await asked(), 1);
    near((await s.ring()).x, 0.6, 1e-4);
    near((await others())[0], 0.2, 1e-4);
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
    assert.match(await s.text('#told'), /^认到 2 个人/);
    await s.page.click('#turn');
    assert.equal(await s.phase(), 'finding');
    assert.equal(await asked(), 2);
    assert.deepEqual(await s.page.read('window.finding.size'), [1000, 600, 600 * 1000 * 4]);
    assert.equal((await others()).length, 0);
    await answer(only({ x: 0.67, top: 0.45, eyes: 0.6, chin: 0.75, halfWidth: 0.09 }));
    assert.equal(await s.phase(), 'ready');
  });

  test('认到一半又放一张进来，上一张的回答不算；放进来的打不开，上一张接着认', async () => {
    await s.put('别的.png', withPerson(sky(500, 800, [200, 190, 180], [220, 200, 210]), { x: 250, y: 300, radius: 80 }).picture);
    await s.put('全透明.png', picture(50, 50, () => [0, 0, 0, 0]));
    await s.open('人.png', '别的.png');
    assert.equal(await asked(), 2);
    await answer(only(FACE), 0);
    assert.equal(await s.phase(), 'finding');

    await s.page.dropFiles([s.file('全透明.png')]);
    await s.page.until(`document.querySelector('.trouble').textContent.includes('是全透明的')`);
    assert.equal(await s.phase(), 'finding');
    assert.equal(await s.text('#name'), '别的.png');
    await answer(only({ x: 0.5, top: 0.275, eyes: 0.4, chin: 0.475, halfWidth: 0.16 }));
    assert.equal(await s.phase(), 'ready');
    assert.match(await s.text('.trouble'), /是全透明的/, '话还没看完，不能冲掉');
    near((await s.ring()).x, 0.5, 1e-4);
  });
});

describe('真的模型', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start('models');
  });
  after(() => s?.close());

  test('从硬盘上打开就能认，认的时候页面不卡', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'finding');
    // 认的时候，两次重画之间最多隔多久。模型要是跑在页面里，一卡就是两三秒
    const longest = await s.page.read<number>(`new Promise((done) => {
      let [last, most] = [performance.now(), 0];
      const watch = (now) => {
        [last, most] = [now, Math.max(most, now - last)];
        document.querySelector('main').dataset.phase === 'finding' ? requestAnimationFrame(watch) : done(most);
      };
      requestAnimationFrame(watch);
    })`);
    assert.ok(longest < 700, `最久隔了 ${longest} 毫秒`);
    await s.still();
    assert.match(await s.text('#told'), /^认到 1 个人/);
    const { x, y, radius } = await s.ring();
    near(x, HEAD.x, 0.4 * HEAD.radius);
    near(y, HEAD.y, 0.4 * HEAD.radius);
    near(radius, HEAD.radius, 0.4 * HEAD.radius);
  });

  test('别人的声明和 AGPL 全文跟着网页走', async () => {
    const notices = await s.page.read<string>(`document.querySelector('#notices').textContent`);
    for (const part of ['anime_head_detection', 'Copyright (c) 2020 Shiqi Yu', 'Copyright (C) 2011 by nagadomi', 'Copyright (c) Microsoft Corporation', 'GNU AFFERO GENERAL PUBLIC LICENSE']) {
      assert.ok(notices.includes(part), part);
    }
  });
});
