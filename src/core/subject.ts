// 主体：图里想露出来的那个东西。自动认出来的、用户圈的，都写成同一种格式。
// 位置都是占图的几分之几：左右的按宽度算，上下的和半径按高度算。

export interface Head {
  /** 头的中间。 */
  readonly x: number;
  /** 头发顶、眼睛、下巴。头伸出图外时会小于 0 或大于 1。 */
  readonly top: number;
  readonly eyes: number;
  readonly chin: number;
  readonly halfWidth: number;
}

export interface Circle {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export type Subject =
  /** 一个头，或者并排的两个头。 */
  | { readonly kind: 'head'; readonly heads: readonly [Head] | readonly [Head, Head] }
  /** figure 是露出大半个身子，thing 是孤零零的东西，text 是一行大字，marked 是用户圈的、不是脸。 */
  | { readonly kind: 'figure' | 'thing' | 'text' | 'marked'; readonly circle: Circle }
  /** 整张放进去，circle 的位置就是图的重点。 */
  | { readonly kind: 'whole'; readonly circle: Circle }
  /** 风景。没有 focus 时自己找最显眼的地方。 */
  | { readonly kind: 'scene'; readonly focus?: { readonly x: number; readonly y: number } };

export const WHOLE_PICTURE: Subject = { kind: 'whole', circle: { x: 0.5, y: 0.5, radius: 0.5 } };

/** 用户在原图上圈了一张脸：圈住头发顶到下巴，眼睛在圆心下面一点。aspect 是图的宽除以高。 */
export function circledFace({ x, y, radius }: Circle, aspect: number): Subject {
  return { kind: 'head', heads: [{ x, top: y - radius, eyes: y + 0.24 * radius, chin: y + radius, halfWidth: radius / aspect }] };
}

/** "露全身"：从头往下，露出大半个身子。 */
export function wholeBody({ x, top, chin }: Head): Subject {
  const height = chin - top;
  return { kind: 'marked', circle: { x, y: (top + chin) / 2 + 2.6 * height, radius: 3.2 * height } };
}
