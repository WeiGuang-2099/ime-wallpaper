import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gapPosition, layoutWindow, stripHeight, usualLayout, wordsEnd, wordsReach, type Tier } from '../src/core/windowModel.ts';
import { sentenceLists, typicalLists } from '../src/core/wordLists.ts';

const near = (got: number, wanted: number, within: number, what: string) => assert.ok(Math.abs(got - wanted) <= within, `${what}：得到 ${got}，应该是 ${wanted}`);

test('高度"小"、字号 14 的候选框，和真实截图量的一样高', () => {
  assert.equal(Math.round(layoutWindow([2, 1, 1], 'small', 14).height), 36);
});

test('每个候选至少 62 宽，字多了按字数加宽，候选之间隔 4', () => {
  const window = layoutWindow([1, 6], 'medium', 16);
  assert.equal(window.itemWidths[0], 62);
  near(window.itemWidths[1] ?? 0, 6 * 16 + 31.3, 1e-9, '六个字的候选');
  near(window.width, 117.3 + 62 + 4 + 127.3 + 4 + 24, 1e-9, '外框');
  assert.deepEqual([window.areaWidth, window.areaHeight], [window.width - 2, window.height - 2]);
});

/** 高度、字号、每页几个，然后是原型算出来的：外框宽、高，脸的位置，最后一个字的右边，补淡要多补多远。 */
const FROM_PROTOTYPE: [Tier, number, number, number, number, number, number, number][] = [
  ['small', 14, 7, 579.3, 35.78, 0.79994, 0.76096, 4.548],
  ['medium', 16, 7, 605.9, 62.32, 0.78731, 0.75493, 6.79],
  ['large', 18, 5, 505.9, 88.86, 0.72444, 0.68645, 12.185],
  ['xlarge', 20, 3, 405.9, 115.4, 0.62843, 0.58406, 14.248],
  ['medium', 16, 9, 737.9, 62.32, 0.82073, 0.79889, 5.669],
  ['small', 20, 4, 399.9, 43.4, 0.71574, 0.66826, 25.138],
  ['large', 14, 8, 693.3, 83.78, 0.79382, 0.76566, 4.465],
];

for (const [tier, fontSize, perPage, width, height, gap, end, reach] of FROM_PROTOTYPE) {
  test(`候选框的尺寸和原型一样：${tier}、${fontSize} 号字、每页 ${perPage} 个`, () => {
    const settings = { tier, fontSize, perPage };
    near(usualLayout(settings).width, width, 0.006, '宽');
    near(usualLayout(settings).height, height, 0.006, '高');
    near(gapPosition(settings), gap, 1e-5, '脸的位置');
    near(wordsEnd(settings), end, 1e-5, '最后一个字的右边');
    near(wordsReach(settings), reach, 1e-3, '多补多远');
  });
}

test('脸的位置和设计方案的表一样', () => {
  const table: [number, number[]][] = [[3, [65, 64, 63, 62]], [5, [75, 73, 72, 71]], [7, [80, 79, 78, 76]], [9, [83, 82, 81, 80]]];
  const tiers: Tier[] = ['small', 'medium', 'large', 'xlarge'];
  for (const [perPage, percents] of table) {
    tiers.forEach((tier, i) => near(gapPosition({ tier, fontSize: 14, perPage }) * 100, percents[i] ?? 0, 1, `每页 ${perPage} 个，${tier}`));
  }
});

test('候选越少，候选框露出的图越高，最多也不会超出画布', () => {
  const heights = [9, 7, 5, 3, 1].map((n) => stripHeight(layoutWindow(Array(n).fill(1), 'xlarge', 20)));
  assert.deepEqual(heights, [...heights].sort((a, b) => a - b));
  assert.ok((heights.at(-1) ?? Infinity) < 2183);
});

test('词列：每页几个就有几个候选，没有备着的个数从长的截短', () => {
  for (const n of [3, 4, 5, 6, 7, 8, 9]) {
    for (const lists of [typicalLists(n), sentenceLists(n)]) {
      assert.ok(lists.length >= 20);
      assert.ok(lists.every((list) => list.length === n && list.every((c) => c >= 1 && c <= 14)), `每页 ${n} 个`);
    }
  }
});
