// 一张图改成了什么样：认到了、圈了、转了、换了底色以后，记下来的对不对。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/core/analyse.ts';
import type { Found } from '../src/core/find.ts';
import { makeRecipes } from '../src/core/recipe.ts';
import type { Raster } from '../src/core/resample.ts';
import type { Head } from '../src/core/subject.ts';
import { mirror, turnRight } from '../src/core/tidy.ts';
import { automatic, circled, finished, isPair, lookOf, markOf, mirrored, recognise, START, turned, use, type Edits } from '../src/ui/edits.ts';
import { subjectFor, type Look, type Ring } from '../src/ui/looks.ts';
import type { Session } from '../src/ui/session.ts';
import { picture, sky, withPerson } from './pictures.ts';

const headAt = (x: number, high = 0.1): Head => ({ x, top: 0.2, eyes: 0.2 + 0.6 * high, chin: 0.2 + high, halfWidth: high / 2 });
const person = (head: Head) => ({ head, alone: { kind: 'head', heads: [head] } as const });
const one: Found = { subject: { kind: 'head', heads: [headAt(0.4)] }, people: [person(headAt(0.4))] };
const two: Found = { subject: { kind: 'head', heads: [headAt(0.3), headAt(0.5)] }, people: [person(headAt(0.3)), person(headAt(0.5))] };
const scene: Found = { subject: { kind: 'scene', focus: { x: 0.5, y: 0.5 } }, people: [] };
const thing: Found = { subject: { kind: 'thing', circle: { x: 0.7, y: 0.3, radius: 0.1 } }, people: [] };

const upright = { picture: picture(60, 100, () => [90, 120, 200]), cutout: false };
const wide = { picture: picture(100, 60, () => [90, 120, 200]), cutout: false };
const LOOK: Look = { shape: 'subject', dark: false };
const ringAt = (x: number, y = 0.3): Ring => ({ circle: { x, y, radius: 0.05 }, tilt: 0 });

test('认完了：有人就圈出来；竖图没找到人要问一句，横图不用；认不了也问', () => {
  const found = recognise(START, one, upright);
  assert.deepEqual([found.looking, found.asking, found.using, found.face], [false, false, 'all', true]);
  assert.equal(found.ring?.circle.x, 0.4);
  assert.equal(recognise(START, scene, upright).asking, true);
  assert.equal(recognise(START, scene, wide).asking, false);
  assert.deepEqual([recognise(START, undefined, wide).asking, recognise(START, undefined, wide).looking], [true, false]);
  const lonely = recognise(START, thing, wide);
  assert.deepEqual([lonely.ring?.circle, lonely.face], [{ x: 0.7, y: 0.3, radius: 0.1 }, false]);
  assert.equal(recognise(START, thing, { ...wide, cutout: true }).ring, undefined);
});

test('两个人一起摆，也能只摆其中一个', () => {
  const both = recognise(START, two, wide);
  assert.ok(isPair(both));
  assert.deepEqual(markOf(both), { subject: two.subject, head: headAt(0.3) });
  const second = use(both, 1, false);
  assert.deepEqual(markOf(second), { subject: two.people[1].alone, head: headAt(0.5) });
  assert.equal(second.ring?.circle.x, 0.5);
});

test('用户动了圈，就照圈来；重新圈的，以前拖过的不作数，整张放进去的还作数', () => {
  const nudges = { subject: { zoom: 2, right: 5, down: 0 }, body: { zoom: 1, right: 9, down: 0 }, whole: { zoom: 1, right: 7, down: 0 } };
  const start: Edits = { ...recognise(START, one, upright), nudges, picked: { shape: 'whole', dark: true } };
  const moved = circled(start, ringAt(0.41), false, LOOK);
  assert.deepEqual([moved.using, moved.nudges, moved.picked], [undefined, nudges, { shape: 'whole', dark: true }]);
  assert.deepEqual(markOf(moved), { ...ringAt(0.41), face: true });
  const fresh = circled(start, ringAt(0.8), true, LOOK);
  assert.deepEqual(fresh.nudges, { subject: { zoom: 1, right: 0, down: 0 }, body: { zoom: 1, right: 0, down: 0 }, whole: nudges.whole });
  assert.deepEqual(fresh.picked, { shape: 'subject', dark: true }, '圈了就是要看它，深浅不变');
  const removed = circled(moved, undefined, true, LOOK);
  assert.equal(markOf(removed), undefined);
});

test('还没问清楚就圈了，不用再问；说过没有人物，圈的就不是脸', () => {
  const asking = recognise(START, scene, upright);
  const drawn = circled(asking, ringAt(0.3), true, LOOK);
  assert.deepEqual([drawn.asking, drawn.face], [false, true]);
  assert.equal(circled(drawn, undefined, true, LOOK).asking, false);
  assert.equal(circled({ ...asking, asking: false, nobody: true }, ringAt(0.3), true, LOOK).face, false);
});

test('转来转去、翻来翻去，记下来的方向都和一步步真的转出来的一样，圈也跟着同一个地方', () => {
  // 一张不对称的小图，圈住的那一格是红的
  const base = picture(30, 50, (x, y) => (x === 6 && y === 10 ? [255, 0, 0] : [x * 8, y * 5, 90]));
  const start = circled(START, { circle: { x: 6.5 / 30, y: 10.5 / 50, radius: 0.1 }, tilt: 0 }, true, LOOK);
  const steps = { 转: [turned, turnRight], 翻: [mirrored, mirror] } as const;
  const orders = ['转', '翻', '转转', '转翻', '翻转', '翻翻', '转翻转', '翻转翻', '转转翻', '转转转转', '翻转转转翻'];
  for (const order of orders) {
    let [edits, now]: [Edits, Raster] = [start, base];
    for (const step of order as Iterable<keyof typeof steps>) {
      const [note, really] = steps[step];
      [edits, now] = [note(edits, now), really(now)];
    }
    let made = edits.flipped ? mirror(base) : base;
    for (let i = 0; i < edits.turns; i++) made = turnRight(made);
    assert.deepEqual(made, now, order);
    const { x, y } = edits.ring!.circle;
    const at = 4 * (Math.floor(y * now.height) * now.width + Math.floor(x * now.width));
    assert.deepEqual([...now.data.subarray(at, at + 3)], [255, 0, 0], order);
  }
});

test('转了以后，自动认到的要重新认，用户圈的不用；说过没有人物的也不用', () => {
  const found = recognise(START, one, upright);
  assert.deepEqual([turned(found, upright.picture).looking, turned(found, upright.picture).ring], [true, undefined]);
  assert.equal(turned(circled(found, ringAt(0.2), true, LOOK), upright.picture).looking, false);
  assert.equal(turned({ ...recognise(START, scene, upright), nobody: true }, upright.picture).looking, false);
  const flipped = mirrored(found);
  assert.deepEqual([flipped.looking, flipped.ring?.circle.x, flipped.found?.people[0].head.x], [false, 0.6, 0.6]);
});

const made = { ...withPerson(sky(500, 900, [90, 150, 230], [230, 220, 210]), { x: 250, y: 300, radius: 80 }), cutout: false };
const analysis = analyse(made.picture);
const session = {
  recipes: (shape, mark, settings) => makeRecipes(made.picture, analysis, subjectFor(shape, mark, 500 / 900, { x: 0.5, y: 0.5 }), settings),
} as Pick<Session, 'recipes'> as Session;
const SETTINGS = { tier: 'medium', fontSize: 16, perPage: 7 } as const;

test('底色浅的深的各记各的，换了底色，摆的地方不变；拖动算在最后', () => {
  const found = recognise(START, { subject: { kind: 'head', heads: [made.head] }, people: [person(made.head)] }, made);
  const [light, dark]: Look[] = [LOOK, { shape: 'subject', dark: true }];
  const recipes = session.recipes('subject', markOf(found), SETTINGS);
  assert.deepEqual(automatic(found, session, SETTINGS, light), recipes.light);
  assert.deepEqual(automatic(found, session, SETTINGS, dark), recipes.dark);
  const blue = { ...found, bases: { light: [220, 235, 255], dark: [10, 20, 40] } } as const;
  assert.deepEqual(automatic(blue, session, SETTINGS, light), { ...recipes.light, base: [220, 235, 255] });
  assert.deepEqual(automatic(blue, session, SETTINGS, dark), { ...recipes.dark, base: [10, 20, 40] });
  assert.deepEqual(automatic({ ...found, bases: { light: 'white' } }, session, SETTINGS, light), recipes.white);
  const pulled = { ...found, nudges: { ...found.nudges, subject: { zoom: 1, right: 60, down: 0 } } };
  for (const look of [light, dark]) assert.equal(finished(pulled, session, SETTINGS, look).placement.toX, automatic(found, session, SETTINGS, look).placement.toX + 60);
});

test('用户挑过的样子一直用着；换了主体没有那种摆法了，才用自动选的', () => {
  const small = recognise(START, one, made);
  const body: Edits = { ...small, picked: { shape: 'body', dark: true } };
  assert.deepEqual(lookOf(body, session, SETTINGS), { shape: 'body', dark: true });
  const big = headAt(0.5, 0.4);
  const other = recognise({ ...START, picked: body.picked }, { subject: { kind: 'head', heads: [big] }, people: [person(big)] }, made);
  assert.equal(lookOf(other, session, SETTINGS).shape, 'subject');
});
