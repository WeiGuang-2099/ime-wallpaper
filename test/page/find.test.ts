// 自动认头，在真的浏览器里走一遍。用假的回答，好指定认到什么。真的模型在 models.test.ts 里跑。
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { analyse } from '../../src/core/analyse.ts';
import type { Found, Person } from '../../src/core/find.ts';
import { makeRecipe } from '../../src/core/recipe.ts';
import { createRenderer } from '../../src/core/render.ts';
import { bodyAround, type Head } from '../../src/core/subject.ts';
import { picture, sky, withPerson } from '../pictures.ts';
import { decodePng } from './png.ts';
import { near, noBrowser, PERSON, Screen } from './screen.ts';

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
  const size = () => s.page.read('window.finding.sizes.at(-1)');
  /** 主界面上只写几个字，看整张图时才细说。 */
  const told = async () => [await s.text('#told'), await s.text('#tell')];
  const open = () => s.page.click('#see-all');
  const others = () => s.page.read<number[]>(`[...document.querySelectorAll('.other')].map(({ style }) => (parseFloat(style.left) + parseFloat(style.width) / 2) / 100)`);

  test('先摆一版，说正在找，这时候导不出来；认到了就换，圈也画好', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'finding');
    assert.deepEqual(await size(), [600, 1000, 600 * 1000 * 4]);
    assert.equal(await s.text('#told'), '正在找图里的人');
    assert.equal(await s.text('.say span'), '先摆了一版，找到人再换。');
    for (const hidden of ['.ring', '.tune', '#save', '#undo']) assert.equal(await s.visible(hidden), false, hidden);

    await answer(only(FACE));
    assert.equal(await s.phase(), 'ready');
    assert.deepEqual(await told(), ['认到 1 个人', '不对的话，在头的中间按住往外拉，重新圈。']);
    assert.match(await s.text('.say span'), /^字和按钮都看得清/);
    for (const shown of ['.ring', '.tune', '#save']) assert.equal(await s.visible(shown), true, shown);
    assert.equal(await s.visible('#undo'), false, '认完才算第一步');
    const ring = await s.ring();
    near(ring.x, 0.4, 1e-4);
    near(ring.y, 0.33, 1e-4);
    near(ring.radius, 0.09, 1e-4);
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
  });

  test('正在找的时候挑了样子，找完还是它；撤销不会退回还在找的时候', async () => {
    await s.open('人.png');
    await s.page.press('4');
    await answer(only(FACE));
    assert.equal(await s.chosen(), 'whole-dark');
    assert.equal(await s.visible('#undo'), false);
    await s.page.press('1');
    await s.page.undo();
    await s.page.undo();
    assert.deepEqual([await s.phase(), await s.chosen()], ['ready', 'whole-dark']);
  });

  test('照认出来的五个数摆；动一下圈，就改按圈来', async () => {
    await s.open('人.png');
    await answer(only(FACE));
    await s.page.click('#save');
    const saved = decodePng(await s.saved('人-候选框背景.png'));
    const analysis = analyse(PERSON);
    const recipe = makeRecipe(PERSON, analysis, only(FACE).subject, { tier: 'medium', fontSize: 16, perPage: 7 });
    const expected = createRenderer(PERSON, analysis.cutout)(recipe, 1).data;
    let worst = 0;
    for (let i = 0; i < expected.length; i++) worst = Math.max(worst, Math.abs(expected[i] - saved.data[i]));
    assert.ok(worst <= 1, `最多差 ${worst}`);

    await s.page.until(`document.querySelector('main').dataset.phase === 'exported'`);
    await s.page.drag('.ring', 6, 0);
    assert.equal(await s.phase(), 'ready');
    assert.equal(await s.text('#told'), '按你圈的摆');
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
    assert.equal(await s.text('#told'), '按你圈的摆');
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
  });

  test('还有别的人，就在他头上画虚线圈，点一下就换，再点又换回来', async () => {
    const [W, H] = [1200, 700];
    const one = withPerson(sky(W, H, [70, 130, 220], [150, 190, 235]), { x: 300, y: 260, radius: 80 });
    const two = withPerson(one.picture, { x: 900, y: 300, radius: 70 });
    await s.put('两个人.png', two.picture);
    await s.open('两个人.png');
    await answer({ ...only(one.head), people: [person(one.head), person(two.head)] });
    assert.deepEqual(await told(), ['认到 2 个人', '点另一个人的头，就换成那一个。']);
    assert.deepEqual((await others()).map((x) => Math.round(x * W)), [900]);
    await open();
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
    assert.equal(await s.text('#told'), '按你圈的摆');
    assert.deepEqual((await others()).map((x) => Math.round(x * W)), [300]);
    for (const x of [one.head.x, two.head.x, one.head.x]) {
      await s.page.undo();
      near((await s.ring()).x, x, 1e-4, '一步步撤销');
    }
  });

  test('两个人一起摆的，点谁的头就只摆谁，还能换回一起摆', async () => {
    const [W, H] = [900, 700];
    const one = withPerson(sky(W, H, [70, 130, 220], [150, 190, 235]), { x: 350, y: 260, radius: 80 });
    const two = withPerson(one.picture, { x: 560, y: 270, radius: 76 });
    await s.put('一对.png', two.picture);
    await s.open('一对.png');
    await answer({ subject: { kind: 'head', heads: [one.head, two.head] }, people: [person(one.head), person(two.head)] });
    assert.deepEqual(await told(), ['认到 2 个人', '两个人一起摆进去了。点谁的头，就只摆谁。']);
    assert.equal((await others()).length, 1);
    await open();
    assert.equal(await s.visible('#both'), false);
    const both = await s.face();
    await s.page.click('.ring');
    await s.still();
    const alone = await s.face();
    assert.ok(alone.x > both.x + 0.01 || alone.count !== both.count, '摆法变了');
    assert.match(await s.text('#tell'), /^点另一个人的头/);
    await s.page.click('#both');
    await s.still();
    assert.deepEqual(await s.face(), both);
  });

  test('人很小，自动露全身，也能换成只看头', async () => {
    await s.open('人.png');
    const head = { ...FACE, top: 0.3, eyes: 0.33, chin: 0.345, halfWidth: 0.03 };
    const figure = { kind: 'figure', circle: bodyAround(head) } as const;
    await answer({ subject: figure, people: [{ head, alone: figure }] });
    assert.deepEqual(await s.looks(), ['subject', 'body', 'whole'].flatMap((shape) => [`${shape}-light`, `${shape}-dark`]).sort((a, b) => Number(a.endsWith('dark')) - Number(b.endsWith('dark'))));
    assert.equal(await s.chosen(), 'body-light');
    await s.page.press('1');
    assert.equal(await s.chosen(), 'subject-light');
    await s.page.press('2');
    await s.page.drag('.ring', 3, 0);
    assert.equal(await s.chosen(), 'body-light', '挪一挪圈，摆法不跟着变');
  });

  test('没找到人：竖图问一句，横图直接当风景；孤零零的东西圈出来，不当脸', async () => {
    const scene: Found = { subject: { kind: 'scene', focus: { x: 0.3, y: 0.4 } }, people: [] };
    await s.open('人.png');
    await answer(scene);
    assert.equal(await s.phase(), 'asking');
    assert.match(await s.text('#tell'), /^没找到人。图里有人物的话/);
    assert.equal(await s.visible('.ring'), false);
    await s.page.click('#nobody');
    assert.equal(await s.text('#told'), '没认到人');
    await open();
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
    await open();
    await s.circleHead({ x: 0.3, y: 0.4, radius: 0.1 });
    assert.equal(await s.page.read(`document.querySelector('#not-face').checked`), false, '漏认了人，再圈的多半是脸');
  });

  test('认不了的时候，和没有自动认头一样，请用户圈', async () => {
    await s.open('人.png');
    await answer(undefined);
    assert.equal(await s.phase(), 'asking');
    assert.match(await s.text('#tell'), /^图里有人物的话/);
    await s.circleHead();
    assert.equal(await s.phase(), 'ready');
  });

  test('转 90 度要重新认；左右翻转不用，圈跟着头走；认到一半撤销，就回到没转的时候', async () => {
    await s.open('人.png');
    await answer({ ...only(FACE), people: [person(FACE), person({ ...FACE, x: 0.8 })] });
    const first = await s.ring();
    await open();
    await s.page.click('#flip');
    await s.still();
    assert.equal(await asked(), 1);
    near((await s.ring()).x, 0.6, 1e-4);
    near((await others())[0], 0.2, 1e-4);
    near((await s.face()).x, 0.795, 0.015, '脸的中间');
    assert.equal(await s.text('#told'), '认到 2 个人');
    await s.page.click('#turn');
    assert.equal(await s.phase(), 'finding');
    assert.equal(await asked(), 2);
    assert.deepEqual(await size(), [1000, 600, 600 * 1000 * 4]);
    assert.equal((await others()).length, 0);
    await s.page.undo();
    assert.equal(await s.phase(), 'ready');
    near((await s.ring()).x, 0.6, 1e-4);
    await answer(only({ ...FACE, x: 0.1 }));
    near((await s.ring()).x, 0.6, 1e-4, '撤销以后才认完的不算');

    await s.page.click('#turn');
    await answer(only({ x: 0.67, top: 0.45, eyes: 0.6, chin: 0.75, halfWidth: 0.09 }));
    assert.equal(await s.phase(), 'ready');
    near((await s.ring()).x, 0.67, 1e-4);
    await s.page.undo();
    await s.page.undo();
    await s.still();
    assert.deepEqual(await s.ring(), first);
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
    assert.match(await s.page.read(`document.title`), /^别的\.png/);
    await answer(only({ x: 0.5, top: 0.275, eyes: 0.4, chin: 0.475, halfWidth: 0.16 }));
    assert.equal(await s.phase(), 'ready');
    assert.match(await s.text('.trouble'), /是全透明的/, '话还没看完，不能冲掉');
    near((await s.ring()).x, 0.5, 1e-4);
  });
});
