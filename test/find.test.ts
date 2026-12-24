// 图里该露什么。认头的模型是假的，规则是真的。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { standsOut } from '../src/core/body.ts';
import type { FaceModel } from '../src/core/faces.ts';
import { findSubject, mirrorFound, type Found } from '../src/core/find.ts';
import type { HeadModel } from '../src/core/heads.ts';
import { lonely } from '../src/core/lonely.ts';
import { bodyAround, type Head } from '../src/core/subject.ts';
import { mirror } from '../src/core/tidy.ts';
import { blank, finders, headsBySkin, nothing, rows, type Known } from './finders.ts';
import { noise, picture, sky, withPerson } from './pictures.ts';

const about = (actual: number, expected: number, by: number, what = '') => assert.ok(Math.abs(actual - expected) <= by, `${what} ${actual} 应该是 ${expected}`);
const calm = (w: number, h: number) => sky(w, h, [70, 130, 220], [150, 190, 235]);
const SKIN = [242, 205, 186] as const;
const TAN = [215, 150, 110] as const;
const PINK = [250, 170, 190] as const;

/** 和画的时候的头比，差不超过头高的 by。 */
function sameHead(found: Head, drawn: Head, by = 0.03): void {
  const high = drawn.chin - drawn.top;
  for (const key of ['top', 'eyes', 'chin'] as const) about(found[key], drawn[key], by * high, key);
  about(found.x, drawn.x, by * drawn.halfWidth * 2, 'x');
  about(found.halfWidth, drawn.halfWidth, by * drawn.halfWidth * 2, 'halfWidth');
}

/** 识脸的把握不大，说不出眼睛在哪儿，但算有张脸。 */
const aFace: FaceModel = async () => {
  const out = blank();
  out['cls_8'][900] = out['obj_8'][900] = 0.25;
  return out;
};

/** 数一数模型看了几遍。 */
function counted(model: HeadModel): { model: HeadModel; looks: () => number } {
  let looks = 0;
  return { model: (...input) => (looks++, model(...input)), looks: () => looks };
}

test('一个大头：就摆这个头，五个数都量得准；看准了就不用最慢的那一遍', async () => {
  const { picture: made, head } = withPerson(calm(900, 1400), { x: 320, y: 500, radius: 130 });
  const { model, looks } = counted(headsBySkin({ skin: SKIN, score: 0.9 }));
  const { subject, people } = await findSubject(made, finders(model));
  assert.ok(subject.kind === 'head' && subject.heads.length === 1);
  sameHead(subject.heads[0], head);
  assert.deepEqual(people, [{ head: subject.heads[0], alone: subject }]);
  assert.equal(looks(), 4);
});

test('比 2600 像素还大的图也一样准', async () => {
  const { picture: made, head } = withPerson(calm(2600, 1500), { x: 1700, y: 600, radius: 200 });
  const { subject } = await findSubject(made, finders(headsBySkin({ skin: SKIN, score: 0.9 })));
  assert.ok(subject.kind === 'head');
  sameHead(subject.heads[0], head);
});

test('挨着的两个人一样大，就一起摆，主角在前；离得远的只记下来，可以换', async () => {
  const one = withPerson(calm(1600, 900), { x: 420, y: 400, radius: 100 });
  const two = withPerson(one.picture, { x: 680, y: 420, radius: 95, skin: TAN });
  const three = withPerson(two.picture, { x: 1450, y: 400, radius: 90, skin: PINK });
  const known: Known[] = [{ skin: SKIN, score: 0.85 }, { skin: TAN, score: 0.9 }, { skin: PINK, score: 0.88 }];
  const { subject, people } = await findSubject(three.picture, finders(headsBySkin(...known)));
  assert.ok(subject.kind === 'head' && subject.heads.length === 2);
  sameHead(subject.heads[0], two.head);
  sameHead(subject.heads[1], one.head);
  assert.equal(people.length, 3);
  for (const [i, { head }] of [two, one, three].entries()) sameHead(people[i].head, head);
  assert.deepEqual(people[0].alone, { kind: 'head', heads: [people[0].head] });
});

test('两个人离得太远，或者放在一起太宽，就只摆主角', async () => {
  const closely = (score: number) => (longest: number) => (longest >= 1280 ? score : 0); // 缩得太小，假模型量不准
  const together = async (small: number, large: number, apart: number) => {
    const one = withPerson(calm(1600, 900), { x: 600, y: 400, radius: small });
    const two = withPerson(one.picture, { x: 600 + apart, y: 400, radius: large, skin: TAN });
    const { subject, people } = await findSubject(two.picture, finders(headsBySkin({ skin: SKIN, score: closely(0.95) }, { skin: TAN, score: closely(0.77) })));
    assert.equal(people.length, 2);
    return subject.kind === 'head' && subject.heads.length === 2;
  };
  assert.equal(await together(70, 95, 200), true);
  assert.equal(await together(70, 95, 290), false, '放在一起，主角要缩小太多');
  assert.equal(await together(22, 22, 90), true);
  assert.equal(await together(22, 22, 112), false, '隔了两个头多');
});

test('人再多，也只记六个', async () => {
  const crowd: HeadModel = async (_, width) => (width === 1280 ? rows([...Array(9).keys()].map((i) => [70 + i * 140, 300, 90, 110, 0.9])) : new Float32Array(0));
  const { people } = await findSubject(calm(1280, 640), finders(crowd));
  assert.equal(people.length, 6);
});

test('头太小就露出大半个身子，而且要细看一遍', async () => {
  const { picture: made, head } = withPerson(calm(1200, 900), { x: 700, y: 400, radius: 16 });
  const { model, looks } = counted(headsBySkin({ skin: SKIN, score: (longest) => (longest >= 1280 ? 0.8 : 0) }));
  const { subject, people } = await findSubject(made, finders(model, { faces: aFace }));
  assert.equal(looks(), 5);
  assert.ok(subject.kind === 'figure');
  about(people[0].head.x, head.x, 0.003);
  about((people[0].head.top + people[0].head.chin) / 2, (head.top + head.chin) / 2, 0.006);
  assert.deepEqual(subject.circle, bodyAround(people[0].head));
  assert.deepEqual(people[0].alone, subject);
});

test('不大不小的头，看得出脸就摆头，看不出就露身子', async () => {
  const { picture: made } = withPerson(calm(1600, 900), { x: 700, y: 300, radius: 33 });
  const model = headsBySkin({ skin: SKIN, score: 0.9 });
  assert.equal((await findSubject(made, finders(model))).subject.kind, 'figure');
  assert.equal((await findSubject(made, finders(model, { faces: aFace }))).subject.kind, 'head');
});

test('头被图的上边切掉的，补上看不见的那一截', async () => {
  // 露出来的部分宽 0.5、高 0.35；头差不多一样宽一样高，所以还有一截在外面
  const model: HeadModel = async (_, width, height) => (width === 640 && height === 640 ? rows([[320, 112, 320, 224, 0.9]]) : new Float32Array(0));
  const cut = { ...finders(model) };
  let calls = 0;
  const once: HeadModel = (...input) => (++calls === 3 ? model(...input) : nothing(...input)); // 只让不留边的那一遍看到
  const { subject } = await findSubject(calm(800, 800), { ...cut, heads: once });
  assert.ok(subject.kind === 'head');
  const [{ top, chin }] = subject.heads;
  about(top, -0.091, 0.002);
  about(chin, 0.335, 0.002);
});

test('没看准的：下面连着身子才算人；特别突出的圆脑袋也算；别的不算', async () => {
  const unsure = headsBySkin({ skin: SKIN, score: 0.2 });
  const [W, H] = [900, 1200];
  const person = withPerson(calm(W, H), { x: 450, y: 300, radius: 24 });
  const figure = await findSubject(person.picture, finders(unsure));
  assert.equal(figure.subject.kind, 'figure');
  assert.equal(figure.people.length, 1);
  const once = (score: number) => headsBySkin({ skin: SKIN, score: (longest) => (longest === 1280 ? score : 0) });
  assert.equal((await findSubject(person.picture, finders(once(0.4)))).subject.kind, 'figure');
  assert.deepEqual((await findSubject(person.picture, finders(once(0.3)))).people, [], '几遍的把握加起来也不够');
  // 头和胸都突出，腿的颜色和背景差不多，也算
  const pale = withPerson(calm(W, H), { x: 450, y: 300, radius: 24, coat: [110, 150, 220] }).picture;
  const legless = { ...person.picture, data: person.picture.data.slice() };
  legless.data.set(pale.data.subarray(438 * W * 4), 438 * W * 4);
  assert.equal((await findSubject(legless, finders(unsure))).subject.kind, 'figure');

  const plain = [120, 170, 90] as const;
  const field = picture(W, H, () => plain);
  const helmet = withPerson(field, { x: 450, y: 500, radius: 60, coat: plain });
  assert.equal((await findSubject(helmet.picture, finders(unsure))).subject.kind, 'head');
  const dot = withPerson(field, { x: 450, y: 500, radius: 20, coat: plain });
  assert.deepEqual((await findSubject(dot.picture, finders(unsure))).people, []);
});

test('没有人：干净的底上孤零零一样东西就突出它，满是细节的就当风景', async () => {
  const [x, y] = [380, 210];
  const lone = picture(600, 400, (px, py) => (Math.hypot(px - x, py - y) < 13 ? [40, 30, 30] : [200, 215, 230]));
  const { subject: thing, people } = await findSubject(lone, finders(nothing));
  assert.ok(thing.kind === 'thing');
  about(thing.circle.x, x / 600, 0.02);
  about(thing.circle.y, y / 400, 0.03);
  assert.ok(thing.circle.radius >= 0.07 && thing.circle.radius <= 0.16);
  assert.deepEqual(people, []);

  const busy = picture(600, 400, (px, py) => [0, 1, 2].map((c) => 255 * noise((px >> 3) + c * 9, py >> 3)));
  const { subject: scene } = await findSubject(busy, finders(nothing));
  assert.ok(scene.kind === 'scene' && scene.focus && scene.focus.x > 0 && scene.focus.x < 1);
});

test('身子突不突出，左右两边都要比：有一边和它颜色一样，就不算', () => {
  const coat = [200, 60, 60] as const;
  const look = { x: 450, y: 300, radius: 24, coat };
  const [head, chest, legs] = standsOut(withPerson(calm(900, 1200), look).picture, 450, 300, 55);
  assert.ok(Math.min(head, chest, legs) > 2, `${head} ${chest} ${legs}`);
  const beside = withPerson(picture(900, 1200, (x) => (x < 450 ? coat : [150, 190, 235])), look).picture;
  assert.deepEqual(standsOut(beside, 450, 300, 55).slice(1), [0, 0]);
});

test('孤零零的东西越大，圈也越大', () => {
  const radius = (r: number) => lonely(picture(600, 400, (x, y) => (Math.hypot(x - 380, y - 210) < r ? [40, 30, 30] : [200, 215, 230]))).radius;
  const [small, middle, large] = [6, 13, 34].map(radius);
  assert.ok(small < middle && middle < large);
  about(large, 34 / 400, 0.02);
});

test('透明的地方当成白的，不当成黑的', async () => {
  let corner: number | undefined;
  await findSubject(picture(640, 640, (x) => (x < 320 ? [0, 0, 0, 0] : [90, 90, 90])), finders(async (planes, width) => (width === 640 && (corner = planes[0]), new Float32Array(0))));
  assert.equal(corner, 1);
});

test('有字的图：一行大字突出字，零碎的字整张放进去；人够大还是先摆人', async () => {
  const line = { left: 0.2, top: 0.42, right: 0.8, bottom: 0.5 };
  const bit = (left: number) => ({ left, top: 0.1, right: left + 0.08, bottom: 0.13 });
  const back = calm(900, 600);
  const kind = async (writing: Parameters<typeof findSubject>[2], made = back, model = nothing) => (await findSubject(made, finders(model), writing)).subject.kind;
  assert.equal(await kind([line]), 'text');
  assert.equal(await kind([bit(0.1), bit(0.5), bit(0.8)]), 'whole');
  assert.equal(await kind([bit(0.1)]), 'scene');
  const model = headsBySkin({ skin: SKIN, score: 0.9 });
  assert.equal(await kind([line], withPerson(back, { x: 450, y: 200, radius: 80 }).picture, model), 'head');
  assert.equal(await kind([line], withPerson(back, { x: 450, y: 200, radius: 20 }).picture, model), 'text');
});

test('图左右翻过来，认到的跟着换边，和重新认一遍一样', async () => {
  const one = withPerson(calm(1600, 900), { x: 420, y: 400, radius: 100 });
  const two = withPerson(one.picture, { x: 680, y: 420, radius: 95, skin: TAN });
  const model = headsBySkin({ skin: SKIN, score: 0.9 }, { skin: TAN, score: 0.85 });
  const found = await findSubject(two.picture, finders(model));
  const again = await findSubject(mirror(two.picture), finders(model));
  const heads = ({ subject, people }: Found) => [...people.map(({ head }) => head), ...(subject.kind === 'head' ? subject.heads : [])];
  assert.deepEqual([found, again, mirrorFound(found)].map((f) => heads(f).length), [4, 4, 4]);
  for (const [i, head] of heads(mirrorFound(found)).entries()) sameHead(heads(again)[i], head, 0.02);
  const back = mirrorFound(mirrorFound(found));
  for (const [i, head] of heads(back).entries()) sameHead(head, heads(found)[i], 1e-9);
});
