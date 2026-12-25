import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUTTONS, centreOf, gapPosition, layoutWindow, stripHeight, usualLayout, wordsEnd, wordsReach, type Tier } from '../src/core/windowModel.ts';
import { sentenceLists, typicalLists } from '../src/core/wordLists.ts';

const near = (got: number, wanted: number, within: number, what: string) => assert.ok(Math.abs(got - wanted) <= within, `${what}：得到 ${got}，应该是 ${wanted}`);

/** 真截图：打出来的每个候选几个字，外框多宽、多高。 */
const LARGER_TEXT = { tier: 'medium', fontSize: 16, textScale: 1.1 } as const;
const MEASURED = [
  { what: '微软介绍里的图：小、14 号字', settings: { tier: 'small', fontSize: 14 }, lengths: [4, 2, 3, 2, 1, 1, 1], width: 615.67, height: 36 },
  { what: '中、16 号字、文本大小 110%，每个都是两个字', settings: LARGER_TEXT, lengths: [2, 2, 2, 2, 2, 2, 2], width: 649.33, height: 62.67 },
  { what: '同上，六个两个字，一个一个字', settings: LARGER_TEXT, lengths: [2, 2, 2, 2, 2, 2, 1], width: 643.33, height: 62.67 },
  { what: '同上，三个两个字，四个一个字', settings: LARGER_TEXT, lengths: [2, 2, 2, 1, 1, 1, 1], width: 625.33, height: 62.67 },
] as const;

for (const { what, settings, lengths, width, height } of MEASURED) {
  test(`候选框和真截图一样大：${what}`, () => {
    const window = layoutWindow(lengths, settings);
    near(window.width, width, width * 0.005, '宽');
    near(window.height, height, 1, '高');
  });
}

test('编号、字和右边的图标，和真截图在同一个地方', () => {
  const window = layoutWindow([2, 2, 2, 2, 2, 2, 2], LARGER_TEXT);
  const first = window.itemsStart + window.margin;
  near(first, 16, 0.1, '第一个候选');
  near(first + window.numberStart, 27.33, 0.5, '第一个编号');
  near(first + window.textStart, 41.33, 0.5, '第一个字');
  near(window.itemWidths[0], 68, 0.5, '两个字的候选');
  for (const [name, fromRight] of [['previous', 101.1], ['next', 76.2], ['emoji', 45.7], ['expand', 14.8]] as const) {
    near(window.width - 12 - centreOf(BUTTONS[name], window), fromRight, 1, name);
  }
});

test('每个候选至少 62 宽，字多了按字数加宽，候选之间隔 4', () => {
  const window = layoutWindow([1, 6], { tier: 'medium', fontSize: 16 });
  assert.equal(window.itemWidths[0], 62);
  near(window.itemWidths[1] ?? 0, 6 * 16 + 32.9, 0.1, '六个字的候选');
  near(window.width, 117.3 + 62 + 4 + 128.9 + 4 + 24, 0.1, '外框');
  assert.deepEqual([window.areaWidth, window.areaHeight], [window.width - 2, window.height - 2]);
});

test('系统的"文本大小"越大，候选框越宽，高度不变；摆图也跟着给字多留地方', () => {
  const sizes = [1, 1.1, 1.5, 2.25].map((textScale) => ({ tier: 'medium', fontSize: 16, perPage: 7, textScale }) as const);
  const windows = sizes.map((settings) => layoutWindow([2, 2, 1, 1, 1, 1, 1], settings));
  const grows = (values: readonly number[]) => values.every((value, i) => i === 0 || value > (values[i - 1] ?? 0));
  assert.ok(grows(windows.map(({ width }) => width)));
  assert.ok(windows.every(({ height }) => height === windows[0]?.height));
  assert.ok(grows(sizes.map((settings) => gapPosition(settings) * usualLayout(settings).areaWidth)));
  assert.deepEqual(usualLayout({ tier: 'medium', fontSize: 16, perPage: 7 }), usualLayout({ tier: 'medium', fontSize: 16, perPage: 7, textScale: 1 }));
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
  const heights = [9, 7, 5, 3, 1].map((n) => stripHeight(layoutWindow(Array(n).fill(1), { tier: 'xlarge', fontSize: 20 })));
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
