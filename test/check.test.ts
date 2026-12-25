import assert from 'node:assert/strict';
import { test } from 'node:test';
import { brightnessOf, checkList, checkTyping, WORD_LIMIT } from '../src/core/check.ts';
import { layoutWindow } from '../src/core/windowModel.ts';
import { noise, picture } from './pictures.ts';

const settings = { tier: 'medium', fontSize: 16, perPage: 7 } as const;
const lengths = [2, 2, 1, 1, 1, 1, 1];

test('白底黑字全看得清，白底白字全看不清', () => {
  const light = brightnessOf(picture(1200, 160, () => [255, 255, 255]));
  const black = checkList(light, lengths, settings, false);
  assert.ok([...black.words, ...black.buttons].every((v) => Math.abs(v - 21) < 1e-6));
  assert.equal(black.words.length, 7);
  assert.equal(black.buttons.length, 3);
  assert.ok([...checkList(light, lengths, settings, true).words].every((v) => Math.abs(v - 1) < 1e-6));
});

test('哪个词后面黑了一块，就说是哪个词；按钮也一样', () => {
  const window = layoutWindow(lengths, settings);
  const pixel = 1200 / window.areaWidth;
  const starts = window.itemWidths.map((_, i) => window.itemsStart - 1 + 12 + window.textStart + window.itemWidths.slice(0, i).reduce((sum, w) => sum + w + 4, 0));
  for (const i of [0, 2, 6]) {
    const [from, to] = [starts[i] ?? 0, (starts[i] ?? 0) + 16];
    const { words, buttons } = checkList(brightnessOf(picture(1200, 160, (x) => (x > from * pixel && x < to * pixel ? [40, 40, 40] : [250, 250, 250]))), lengths, settings, false);
    assert.deepEqual(words.flatMap((v, k) => (v < WORD_LIMIT ? [k] : [])), [i]);
    assert.ok(buttons.every((v) => v > 15));
  }
  const emoji = (window.areaWidth + 1 - 12 - 44) * pixel;
  const { words, buttons } = checkList(brightnessOf(picture(1200, 160, (x) => (Math.abs(x - emoji) < 20 ? [30, 30, 30] : [250, 250, 250]))), lengths, settings, false);
  assert.ok(words.every((v) => v > 15));
  assert.deepEqual(buttons.map((v) => v < 3), [false, true, false]);
});

test('一两个黑点不算看不清', () => {
  const light = brightnessOf(picture(1200, 160, (x, y) => (noise(x, y) < 0.03 ? [0, 0, 0] : [250, 250, 250])));
  assert.ok(checkList(light, lengths, settings, false).words.every((v) => v > 15));
});

test('拿常见的候选挨个试：整条都亮就全看得清，右边一半是黑的就有一部分看不清', () => {
  const bright = checkTyping(brightnessOf(picture(1200, 160, () => [255, 255, 255])), settings, false);
  assert.deepEqual([bright.words.unclear, bright.buttons.unclear, bright.lastWords.unclear], [0, 0, 0]);
  const half = checkTyping(brightnessOf(picture(1200, 160, (x) => (x > 700 ? [20, 20, 20] : [255, 255, 255]))), settings, false);
  assert.ok(half.words.unclear > 0.2 && half.words.unclear < 0.6, String(half.words.unclear));
  assert.equal(half.buttons.unclear, 1);
  assert.equal(half.lastWords.unclear, 1);
  assert.ok(half.words.worst < 2);
});
