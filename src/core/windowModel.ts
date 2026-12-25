// 候选框有多大、每个字和按钮在哪儿。单位都是"窗口像素"，也就是系统缩放 100% 时的像素。
// 和真截图核对过两种：高度"小"、字号 14；高度"中"、字号 16、系统"文本大小"110%。宽度差不到 0.5%，高度差不到 1 像素。
// 别的高度和字号按同样的公式推算，还没有核对。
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
  /** 系统"文本大小"（设置 > 辅助功能）放大到几倍，不写就是 1。候选框里的字和图标跟着变大，框也就变宽。 */
  readonly textScale?: number;
}

/** 和一个候选框多大有关的设置。有几个候选另外说。 */
type Sizes = Omit<WindowSettings, 'perPage'>;

export interface WindowLayout {
  /** 高度档带来的边距。 */
  readonly margin: number;
  /** 字实际多大。编号也这么大。 */
  readonly textSize: number;
  /** 最左边的候选离外框左边多远（不算边距），候选里的编号、字从哪儿开始。 */
  readonly itemsStart: number;
  readonly numberStart: number;
  readonly textStart: number;
  readonly itemWidths: readonly number[];
  readonly itemHeight: number;
  /** 右边每个图标变大了多少。 */
  readonly iconGrowth: number;
  readonly width: number;
  readonly height: number;
  /** 铺图的地方：外框四边各少 1 像素。 */
  readonly areaWidth: number;
  readonly areaHeight: number;
}

const MARGIN: Record<Tier, number> = { small: 0, medium: 12, large: 24, xlarge: 36 };

/** 两个候选之间隔多远。 */
export const ITEM_GAP = 4;

/** 编号的一个数字有几个字宽。 */
const DIGIT = 0.586;

/** 候选从哪儿开始排，里面的编号、字从哪儿开始，字的右边空多少。 */
type Spacing = (textSize: number, fontSize: number) => Pick<WindowLayout, 'itemsStart' | 'numberStart' | 'textStart'> & { readonly after: number };

/** 真的候选框。字的左边是编号，编号和字一样大。 */
const REAL: Spacing = (textSize) => ({ itemsStart: 4, numberStart: 11.3, textStart: 15.3 + DIGIT * textSize, after: 8.2 });

/** 摆图时用的，是没有真截图时推算的。每个词窄不到 4 像素，字号越大差得越多。认可过的成品都是照它摆的，改了每张都会挪一点，所以留着。 */
const PLANNED: Spacing = (textSize, fontSize) => ({ itemsStart: 5, numberStart: 12, textStart: 24 + DIGIT * (textSize - fontSize), after: 7.3 });

/** 系统"文本大小"放大以后，这么大的字实际多大。小字放得多，大字放得少，公式在微软公开的 WinUI 源码里（TextFormatting.cpp）。 */
const enlarged = (size: number, textScale: number) => size + Math.max(18 - Math.E * Math.log(size), 0) * (textScale - 1);

/** 右边的图标也是字，16 号。 */
const ICON = 16;

/** 一个图标：中心离外框右边多远（不算边距），半宽多少。图标变大时它往左挪，moves 是挪几个图标变大的份。 */
export interface Button {
  readonly fromRight: number;
  readonly half: number;
  readonly moves: number;
}

export const BUTTONS = {
  previous: { fromRight: 97.3, half: 4, moves: 3.5 },
  next: { fromRight: 73.3, half: 4, moves: 2.5 },
  emoji: { fromRight: 44, half: 8, moves: 1.5 },
  expand: { fromRight: 15.7, half: 6, moves: 0 },
} as const satisfies Record<string, Button>;

/** 图标的中心离外框左边多远。 */
export const centreOf = ({ fromRight, moves }: Pick<Button, 'fromRight' | 'moves'>, { width, margin, iconGrowth }: WindowLayout): number => width - margin - fromRight - moves * iconGrowth;

function layOut(lengths: readonly number[], { tier, fontSize, textScale = 1 }: Sizes, spacing: Spacing): WindowLayout {
  const margin = MARGIN[tier];
  const textSize = enlarged(fontSize, textScale);
  const iconGrowth = enlarged(ICON, textScale) - ICON;
  const { after, ...starts } = spacing(textSize, fontSize);
  const itemHeight = Math.max(24, 1.27 * fontSize + 8); // 量过，不跟着"文本大小"变
  const itemWidths = lengths.map((n) => Math.max(62, starts.textStart + textSize * n + after));
  const width = 117.3 + 4 * iconGrowth + itemWidths.reduce((sum, w) => sum + w + ITEM_GAP, 0) + 2 * margin;
  const height = itemHeight + 10 + 2 * margin;
  return { margin, textSize, ...starts, itemWidths, itemHeight, iconGrowth, width, height, areaWidth: width - 2, areaHeight: height - 2 };
}

/** 打出这几个候选时，真的候选框是什么样。lengths 是每个候选几个字。 */
export const layoutWindow = (lengths: readonly number[], settings: Sizes): WindowLayout => layOut(lengths, settings, REAL);

/** 候选框露出画布正中间多高的一条，画布像素。候选框总比画布扁，所以左右总是全露出来。 */
export function stripHeight(layout: WindowLayout): number {
  return (layout.areaHeight / layout.areaWidth) * CANVAS_WIDTH;
}

/* ---------- 下面几个是摆图用的 ---------- */

/** 摆图时当成的候选框，和真的差几像素，原因见 PLANNED。 */
export const plannedWindow = (lengths: readonly number[], settings: Sizes): WindowLayout => layOut(lengths, settings, PLANNED);

/** 前几个候选两个字，后面都是一个字。 */
const withPairs = (pairs: number, settings: WindowSettings) => plannedWindow(Array.from({ length: settings.perPage }, (_, i) => (i < pairs ? 2 : 1)), settings);

/** 平时打字最常见的样子。 */
export const usualLayout = (settings: WindowSettings): WindowLayout => withPairs(2, settings);

/** 脸放在哪儿：最后一个字和"上一页"箭头之间。按平时最窄的候选框算，占宽度的几分之几。 */
export function gapPosition(settings: WindowSettings): number {
  const { areaWidth: a, margin, iconGrowth } = withPairs(1, settings);
  return (a + 1 - margin - 101.1 - BUTTONS.previous.moves * iconGrowth) / a - 80 / CANVAS_WIDTH;
}

/** 平时打字时最后一个字的右边，占宽度的几分之几。 */
export function wordsEnd(settings: WindowSettings): number {
  const { areaWidth: a, margin, textSize, textStart, iconGrowth } = usualLayout(settings);
  return (a - 112 - 4 * iconGrowth - margin - 66 + textStart + textSize + 2) / a;
}

/** 常见的候选里，九成的最后一个字不会超过 wordsEnd 右边这么远（窗口像素）。文字后面的补淡要补到那里。 */
export function wordsReach(settings: WindowSettings): number {
  const ends = typicalLists(settings.perPage).map((lengths) => {
    const { itemsStart, textStart, textSize, itemWidths, margin, areaWidth } = plannedWindow(lengths, settings);
    const last = itemWidths.length - 1;
    const before = itemWidths.slice(0, last).reduce((sum, w) => sum + w + ITEM_GAP, 0);
    return (itemsStart - 1 + margin + before + textStart + textSize * lengths[last]) / areaWidth;
  });
  return Math.max(4, (percentile(Float64Array.from(ends), 90) - wordsEnd(settings)) * usualLayout(settings).areaWidth);
}
