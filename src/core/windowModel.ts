// 候选框有多大、每个字和按钮在哪儿。单位都是"窗口像素"，也就是系统缩放 100% 时的像素。
// 高度"小"、字号 14 用真实截图核对过，宽度差不到 0.4%。其余的是按公式推算的，还没有核对。
import { CANVAS_WIDTH } from './canvas.ts';
import { percentile } from './numbers.ts';
import { typicalLists } from './wordLists.ts';

/** 系统里的"候选窗口高度"：小、中、大、特大。 */
export type Tier = 'small' | 'medium' | 'large' | 'xlarge';

/** 用户自己的输入法设置。每页几个一定要填对，差一个，词就会压到图上。 */
export interface WindowSettings {
  readonly tier: Tier;
  readonly fontSize: number;
  readonly perPage: number;
}

export interface WindowLayout {
  /** 高度档带来的边距。 */
  readonly margin: number;
  readonly itemWidths: readonly number[];
  readonly itemHeight: number;
  readonly width: number;
  readonly height: number;
  /** 铺图的地方：外框四边各少 1 像素。 */
  readonly areaWidth: number;
  readonly areaHeight: number;
}

const MARGIN: Record<Tier, number> = { small: 0, medium: 12, large: 24, xlarge: 36 };

/** 最左边的候选离外框左边多远（不算边距），两个候选之间隔多远，候选里的字从哪儿开始。 */
export const ITEMS_START = 5;
export const ITEM_GAP = 4;
export const TEXT_START = 24;

/** 右边几个按钮：中心离外框右边多远（不算边距），半宽多少。 */
export const BUTTONS = {
  previous: { fromRight: 97.3, half: 4 },
  next: { fromRight: 73.3, half: 4 },
  emoji: { fromRight: 44, half: 8 },
  expand: { fromRight: 15.7, half: 6 },
} as const;

/** lengths 是每个候选几个字。 */
export function layoutWindow(lengths: readonly number[], tier: Tier, fontSize: number): WindowLayout {
  const margin = MARGIN[tier];
  const itemHeight = Math.max(24, 1.27 * fontSize + 8);
  const itemWidths = lengths.map((n) => Math.max(62, fontSize * n + 31.3));
  const width = 117.3 + itemWidths.reduce((sum, w) => sum + w + ITEM_GAP, 0) + 2 * margin;
  const height = itemHeight + 10 + 2 * margin;
  return { margin, itemWidths, itemHeight, width, height, areaWidth: width - 2, areaHeight: height - 2 };
}

/** 平时打字最常见的样子：前两个候选两个字，后面都是一个字。 */
export function usualLayout({ tier, fontSize, perPage }: WindowSettings): WindowLayout {
  return layoutWindow(Array.from({ length: perPage }, (_, i) => (i < 2 ? 2 : 1)), tier, fontSize);
}

/** 候选框露出画布正中间多高的一条，画布像素。候选框总比画布扁，所以左右总是全露出来。 */
export function stripHeight(layout: WindowLayout): number {
  return (layout.areaHeight / layout.areaWidth) * CANVAS_WIDTH;
}

/** 脸放在哪儿：最后一个字和"上一页"箭头之间。按平时最窄的候选框算，占宽度的几分之几。 */
export function gapPosition({ tier, fontSize, perPage }: WindowSettings): number {
  const { areaWidth: a, margin } = layoutWindow(Array.from({ length: perPage }, (_, i) => (i === 0 ? 2 : 1)), tier, fontSize);
  return (a + 1 - margin - 101.1) / a - 80 / CANVAS_WIDTH;
}

/** 平时打字时最后一个字的右边，占宽度的几分之几。 */
export function wordsEnd(settings: WindowSettings): number {
  const { areaWidth: a, margin } = usualLayout(settings);
  return (a - 112 - margin - 66 + TEXT_START + settings.fontSize + 2) / a;
}

/** 常见的候选里，九成的最后一个字不会超过 wordsEnd 右边这么远（窗口像素）。文字后面的补淡要补到那里。 */
export function wordsReach(settings: WindowSettings): number {
  const { tier, fontSize, perPage } = settings;
  const ends = typicalLists(perPage).map((lengths) => {
    const { itemWidths, margin, areaWidth } = layoutWindow(lengths, tier, fontSize);
    const last = itemWidths.length - 1;
    const before = itemWidths.slice(0, last).reduce((sum, w) => sum + w + ITEM_GAP, 0);
    return (ITEMS_START - 1 + margin + before + TEXT_START + fontSize * lengths[last]) / areaWidth;
  });
  return Math.max(4, (percentile(Float64Array.from(ends), 90) - wordsEnd(settings)) * usualLayout(settings).areaWidth);
}
