// 界面里不碰页面的部分：有哪几种样子、拖动怎么换算、话怎么说。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/core/analyse.ts';
import { makeRecipe } from '../src/core/recipe.ts';
import { bodyAround, wholeBody, type Head } from '../src/core/subject.ts';
import { keyOf, looksFor, nameOf, othersThan, ringOf, shapesFor, subjectFor, usualShape, type Circled, type Recognised } from '../src/ui/looks.ts';
import { moveBy, spanOf, STILL, zoomTo, type Nudge } from '../src/ui/nudge.ts';
import { lengthsOf, SAMPLES, wordsOf } from '../src/ui/samples.ts';
import { nameFor, withoutRepeats } from '../src/ui/save.ts';
import { sayClarity, unclearWords } from '../src/ui/say.ts';
import { checkedSettings } from '../src/ui/settings.ts';
import { ALL_CLEAR, FOLDER, GONE, NO_FILE, NOTHING_COPIED, ODD, TOO_LARGE, TOO_MANY, troubleWith } from '../src/ui/trouble.ts';
import { sky, withPerson } from './pictures.ts';

const mark = (radius: number, y = 0.2, more: Partial<Circled> = {}): Circled => ({ circle: { x: 0.5, y, radius }, face: true, tilt: 0, ...more });
const hasChinese = (text: string) => /\p{Script=Han}/u.test(text);
const about = (actual: number, expected: number, by = 1e-6) => assert.ok(Math.abs(actual - expected) <= by, `${actual} 应该是 ${expected}`);

test('每种摆法都有浅底和深底，浅的一排在前面', () => {
  assert.deepEqual(looksFor(undefined).map(keyOf), ['subject-light', 'whole-light', 'subject-dark', 'whole-dark']);
  assert.deepEqual(looksFor(mark(0.05)).map(keyOf), ['subject-light', 'body-light', 'whole-light', 'subject-dark', 'body-dark', 'whole-dark']);
});

test('头小、下面露得出身子才有"露全身"；圈的不是脸、头太大、头歪得厉害都没有', () => {
  assert.deepEqual(shapesFor(mark(0.05)), ['subject', 'body', 'whole']);
  for (const without of [undefined, mark(0.05, 0.2, { face: false }), mark(0.12), mark(0.05, 0.9), mark(0.05, 0.2, { tilt: 45 })]) assert.deepEqual(shapesFor(without), ['subject', 'whole']);
});

test('没圈的时候当风景，圈了脸按脸摆，圈的不是脸就把圆心摆在正中间', () => {
  const focus = { x: 0.3, y: 0.6 };
  assert.deepEqual(subjectFor('subject', undefined, 1, focus), { kind: 'scene', focus });
  const face = subjectFor('subject', mark(0.1), 0.5, focus);
  assert.ok(face.kind === 'head');
  about(face.heads[0].halfWidth, 0.2);
  assert.equal(subjectFor('subject', mark(0.1, 0.2, { face: false }), 0.5, focus).kind, 'marked');
  assert.equal(subjectFor('body', mark(0.05), 0.5, focus).kind, 'marked');
  assert.equal(subjectFor('whole', mark(0.1), 0.5, focus).kind, 'whole');
});

const headAt = (x: number, top = 0.1, high = 0.1): Head => ({ x, top, eyes: top + 0.6 * high, chin: top + high, halfWidth: high / 2 });
const alone = (head: Head): Recognised => ({ subject: { kind: 'head', heads: [head] }, head });
const tiny = (head: Head): Recognised => ({ subject: { kind: 'figure', circle: bodyAround(head) }, head });
const pair: Recognised = { subject: { kind: 'head', heads: [headAt(0.4), headAt(0.6)] }, head: headAt(0.4) };
const thing: Recognised = { subject: { kind: 'thing', circle: { x: 0.7, y: 0.3, radius: 0.1 } } };
const scene: Recognised = { subject: { kind: 'scene', focus: { x: 0.2, y: 0.4 } } };

test('自动认到的，直接照量出来的数摆；太小的人本来就露身子，也可以改成只看头', () => {
  const focus = { x: 0.3, y: 0.6 };
  const head = headAt(0.4);
  const by = (shape: 'subject' | 'body' | 'whole', mark: Recognised) => subjectFor(shape, mark, 0.7, focus);
  for (const as of [alone(head), pair, thing, scene]) assert.equal(by('subject', as), as.subject);
  assert.deepEqual(by('body', alone(head)), wholeBody(head));
  assert.deepEqual(by('body', tiny(head)), tiny(head).subject);
  assert.deepEqual(by('subject', tiny(head)), alone(head).subject);
  assert.equal(by('whole', thing).kind, 'whole');
});

test('自动认到的有哪几种摆法，自动选哪一种', () => {
  const small = headAt(0.5, 0.1, 0.1);
  assert.ok(shapesFor(alone(small)).includes('body'));
  assert.ok(shapesFor(tiny(headAt(0.5, 0.9, 0.03))).includes('body'), '太小的人一定能露身子');
  for (const without of [alone(headAt(0.5, 0.1, 0.3)), alone(headAt(0.5, 0.8, 0.1)), pair, thing, scene]) assert.deepEqual(shapesFor(without), ['subject', 'whole']);
  assert.equal(usualShape(tiny(small)), 'body');
  for (const as of [alone(small), pair, thing, scene, mark(0.05), undefined]) assert.equal(usualShape(as), 'subject');
});

test('认到的画在原图上：头和东西有圈，风景没有；摆整个图案时，东西也不圈', () => {
  const ring = ringOf(alone(headAt(0.4)), false);
  assert.ok(ring);
  assert.deepEqual([ring.circle.x, ring.tilt], [0.4, 0]);
  about(ring.circle.y, 0.15);
  about(ring.circle.radius, 0.05);
  assert.deepEqual(ringOf(thing, false), { circle: { x: 0.7, y: 0.3, radius: 0.1 }, tilt: 0 });
  assert.equal(ringOf(thing, true), undefined);
  assert.equal(ringOf(scene, false), undefined);
  assert.ok(ringOf(tiny(headAt(0.4)), true));
});

test('没圈住的人画虚线圈，圈挪到谁头上，谁的虚线圈就没了', () => {
  const people = [0.2, 0.5, 0.8].map((x) => ({ head: headAt(x), alone: alone(headAt(x)).subject }));
  const which = (x: number | undefined) => othersThan(x === undefined ? undefined : { circle: { x, y: 0.15, radius: 0.05 }, tilt: 0 }, people, 1).map((other) => other.which);
  assert.deepEqual(which(0.2), [1, 2]);
  assert.deepEqual(which(0.51), [0, 2]);
  assert.deepEqual(which(0.65), [0, 1, 2]);
  assert.deepEqual(which(undefined), [0, 1, 2]);
});

test('选项上写的字，说的是摆进去的是什么', () => {
  const names = (as: Parameters<typeof nameOf>[1], cutout = false, language = 0) => shapesFor(as).map((shape) => nameOf(shape, as, cutout)[language]);
  assert.deepEqual(names(alone(headAt(0.5))), ['头像', '全身', '整张']);
  assert.deepEqual(names(alone(headAt(0.5)), false, 1), ['Head', 'Body', 'Whole']);
  assert.deepEqual(names(mark(0.12)), ['头像', '整张']);
  for (const as of [thing, mark(0.12, 0.2, { face: false })]) assert.deepEqual(names(as), ['圈住的', '整张']);
  for (const as of [scene, undefined]) assert.deepEqual(names(as), ['局部', '整张']);
  for (const as of [thing, scene, undefined]) assert.deepEqual(names(as, true), ['图案', '整张'], '没有底的图，摆的是整个图案');
});

const { picture, head } = withPerson(sky(500, 900, [90, 150, 230], [230, 220, 210]), { x: 250, y: 300, radius: 80 });
const recipe = makeRecipe(picture, analyse(picture), { kind: 'head', heads: [head] }, { tier: 'medium', fontSize: 16, perPage: 7 });
const middle = (nudge: Nudge) => (spanOf(recipe, nudge).left + spanOf(recipe, nudge).right) / 2;
const width = (nudge: Nudge) => spanOf(recipe, nudge).right - spanOf(recipe, nudge).left;

test('放大缩小时，主体的中间留在原地，再大再小也有个限度', () => {
  for (const zoom of [0.5, 1.3, 2.5]) {
    const bigger = zoomTo(recipe, { ...STILL, right: 40 }, zoom);
    about(middle(bigger), middle({ ...STILL, right: 40 }));
    about(width(bigger), width(STILL) * zoom);
  }
  assert.equal(zoomTo(recipe, STILL, 99).zoom, 4);
  assert.equal(zoomTo(recipe, STILL, 0).zoom, 0.4);
});

test('往旁边拖多少就挪多少，但主体挪不出画布，图也不会从候选框里跑掉', () => {
  about(middle(moveBy(recipe, STILL, -300, 0, picture.height)), middle(STILL) - 300);
  about(middle(moveBy(recipe, STILL, -9999, 0, picture.height)), 200);
  about(middle(moveBy(recipe, STILL, 9999, 0, picture.height)), 2950);
  const { scale, toY, fromY } = recipe.placement;
  for (const down of [-9999, 9999]) {
    const top = toY - fromY * scale + moveBy(recipe, STILL, 0, down, picture.height).down;
    assert.ok(top < 2183 / 2 && top + picture.height * scale > 2183 / 2, `图在 ${top} 到 ${top + picture.height * scale}`);
  }
});

test('看不清时说清楚是第几个词，该怎么办；整句的最后一个词只提醒', () => {
  const clear = { words: [15, 12, 9], buttons: [8, 8, 8] };
  const tally = (unclear: number) => ({ unclear, worst: 1 });
  const typing = (words: number, buttons: number, last: number) => ({ words: tally(words), buttons: tally(buttons), lastWords: tally(last) });
  assert.deepEqual(sayClarity({ shown: clear, typing: typing(0, 0, 0) }, false), { text: ['字和按钮都看得清。', 'Words and buttons are easy to read.'], bad: false });
  const sentence = sayClarity({ shown: clear, typing: typing(0, 0, 0.3) }, false);
  assert.equal(sentence.bad, false);
  assert.equal(sentence.text[0], '字和按钮都看得清。打整句时，最后一个词可能看不清。');
  const mixed = { words: [15, 3, 4], buttons: [8, 8, 8] };
  assert.deepEqual(unclearWords(mixed), [1, 2]);
  assert.match(sayClarity({ shown: mixed }, true).text[0], /^第 2、3 个词压在图上，看不清。把图往右拖/);
  assert.equal(sayClarity({ shown: clear, typing: typing(0.1, 0, 0) }, false).bad, true);
  assert.match(sayClarity({ shown: { words: [15], buttons: [8, 2, 8] } }, false).text[0], /按钮看不清/);
});

test('同样的话用英文说，一个和几个分得清，句子之间有空格', () => {
  const says = (words: number[]) => sayClarity({ shown: { words, buttons: [8, 8, 8] } }, true).text[1];
  assert.match(says([15, 3, 9]), /^Word 2 is on top of the picture and hard to read\. Drag the picture right/);
  assert.match(says([15, 3, 4]), /^Words 2 and 3 are on top/);
  assert.match(says([3, 3, 4]), /^Words 1, 2, and 3 are on top/);
});

test('打不开的文件按内容认，不看后缀', () => {
  const says = (bytes: string, size = 100) => {
    const { title, lines } = troubleWith('a.jpg', size, Uint8Array.from(bytes, (c) => c.charCodeAt(0)));
    for (const [zh, en] of [title, ...lines]) assert.ok(hasChinese(zh) && en && !hasChinese(en), en);
    return [title, ...lines].map(([zh]) => zh).join('');
  };
  assert.match(says('', 0), /是空的/);
  assert.match(says('\0\0\0\x18ftypheic\0\0\0\0mif1heic'), /HEIC/);
  assert.match(says('\0\0\0\x1cftypmif1\0\0\0\0mif1avif'), /坏了/); // AVIF 的外壳和 HEIC 一样
  assert.match(says('\0\0\0\x18ftypisom\0\0\0\0isomiso2'), /不是图片/); // 视频
  for (const start of ['8BPS', 'II*\0', 'MM\0*', '<svg xmlns=', '<?xml version']) assert.match(says(start), /另存成 JPG/);
  for (const start of ['\x89PNG', '\xff\xd8\xff', 'GIF89a', 'RIFF\0\0\0\0WEBP', 'BM']) assert.match(says(start), /坏了/);
  for (const start of ['%PDF-1.7', 'RIFF\0\0\0\0WAVE', 'hello']) assert.match(says(start), /不是图片/);
});

test('别的毛病也都有中文和英文两种说法', () => {
  for (const { title, lines } of [FOLDER, TOO_MANY(100, 3), NO_FILE, NOTHING_COPIED, GONE('a.jpg'), ALL_CLEAR('a.jpg'), ODD('a.jpg'), TOO_LARGE('a.jpg')])
    for (const [zh, en] of [title, ...lines]) assert.ok(hasChinese(zh) && en && !hasChinese(en), en);
});

test('存过的设置一项一项核对，不对的用平常的', () => {
  const usual = { tier: 'medium', fontSize: 16, perPage: 7 };
  for (const broken of [null, 'x', [], {}, { tier: '巨大', fontSize: '16', perPage: 99 }]) assert.deepEqual(checkedSettings(broken), usual);
  assert.deepEqual(checkedSettings({ tier: 'large', fontSize: 20, perPage: 5, more: 1 }), { tier: 'large', fontSize: 20, perPage: 5 });
});

test('试打的句子：拼音前面正好九个字，候选够九个，"你好"就是平时最常见的样子', () => {
  for (const { before, previous } of Object.values(SAMPLES)) assert.ok([...before].length === 9 && previous.length > 9, before);
  assert.deepEqual(lengthsOf(wordsOf('hello', 7)), [2, 2, 1, 1, 1, 1, 1]);
  assert.equal(wordsOf('sentence', 9).length, 9);
  assert.equal(wordsOf('hello', 3).length, 3);
});

test('导出的名字跟着原图走，不留 Windows 不让用的符号；配白字的写出来，重名的加上号码', () => {
  assert.equal(nameFor('海边.的 人.jpg', false), '海边.的 人-候选框背景.png');
  assert.equal(nameFor('a:b?.png', true), 'a b -候选框背景-白字.png');
  assert.deepEqual(withoutRepeats(['a.png', 'b.png', 'A.png', 'a.png', 'a (2).png']), ['a.png', 'b.png', 'A (2).png', 'a (3).png', 'a (2) (2).png']);
});
