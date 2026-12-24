// 一张图能挑哪几种样子。样子是"怎么摆"，用户圈的是"谁"，两件事分开。
import { circledFace, WHOLE_PICTURE, wholeBody, type Circle, type Subject } from '../core/subject.ts';

export type LookId = 'light' | 'dark' | 'body' | 'whole';

/** 三种摆法。浅色底和深色底摆得一样，拖动过的位置也共用。 */
export type Shape = 'subject' | 'body' | 'whole';

export const SHAPE_OF: Readonly<Record<LookId, Shape>> = { light: 'subject', dark: 'subject', body: 'body', whole: 'whole' };

export const LOOK_NAME: Readonly<Record<LookId, string>> = { light: '浅色底', dark: '深色底', body: '露全身', whole: '整张放进去' };

/** 用户在原图上圈的。 */
export interface Ring {
  readonly circle: Circle;
  /** 头往右歪了多少度，做出来会把它转正。 */
  readonly tilt: number;
}

export interface Mark extends Ring {
  /** 圈的是脸，就按眼睛的高低来摆；不是脸，就把圆心摆在正中间。 */
  readonly face: boolean;
}

/** aspect 是图的宽除以高。focus 是没圈的时候图里最显眼的地方。 */
export function subjectFor(shape: Shape, mark: Mark | undefined, aspect: number, focus: { x: number; y: number }): Subject {
  if (shape === 'whole') return WHOLE_PICTURE;
  if (!mark) return { kind: 'scene', focus };
  if (!mark.face) return { kind: 'marked', circle: mark.circle };
  const face = circledFace(mark.circle, aspect);
  return shape === 'body' && face.kind === 'head' ? wholeBody(face.heads[0]) : face;
}

/** 头够小、下面露得出身子，才有"露全身"。头再大一点，露全身和整张放进去就差不多了，不用再多一种。 */
function hasBody({ circle, face, tilt }: Mark): boolean {
  const head = 2 * circle.radius;
  return face && Math.abs(tilt) < 30 && head <= 0.11 && 1 - circle.y - circle.radius >= 2.5 * head;
}

export function looksFor(mark: Mark | undefined): readonly LookId[] {
  return mark && hasBody(mark) ? ['light', 'dark', 'body', 'whole'] : ['light', 'dark', 'whole'];
}

/** 名字下面的小字。best 是自动选中的底色。 */
export function noteFor(look: LookId, best: 'light' | 'dark'): string {
  const chosen = look === best ? '自动选的' : '';
  if (look === 'dark') return chosen ? `${chosen}，配白字` : '配白字';
  return look === 'whole' ? '有字的图用这个' : chosen;
}
