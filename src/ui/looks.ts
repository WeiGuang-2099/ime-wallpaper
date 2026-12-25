// 一张图能挑哪几种样子。样子是"怎么摆、配什么底"，圈住的是"谁"，两件事分开。
import type { Person } from '../core/find.ts';
import { circledFace, WHOLE_PICTURE, wholeBody, type Circle, type Head, type Subject } from '../core/subject.ts';
import type { Both } from './language.ts';

/** 三种摆法：看头（没有人就看最显眼的地方），露全身，整张放进去。 */
export type Shape = 'subject' | 'body' | 'whole';

/** 一种样子。浅底配黑字，深底配白字，摆得一样，拖动过的位置也共用。 */
export interface Look {
  readonly shape: Shape;
  readonly dark: boolean;
}

export const keyOf = ({ shape, dark }: Look) => `${shape}-${dark ? 'dark' : 'light'}`;

/** 原图上的圈。 */
export interface Ring {
  readonly circle: Circle;
  /** 头往右歪了多少度，做出来会把它转正。 */
  readonly tilt: number;
}

/** 用户圈的。 */
export interface Circled extends Ring {
  /** 圈的是脸，就按眼睛的高低来摆；不是脸，就把圆心摆在正中间。 */
  readonly face: boolean;
}

/** 自动认出来的。量得比圈细，直接照量的数摆，不按圈来。 */
export interface Recognised {
  readonly subject: Subject;
  /** 认到人的话，头在哪儿。两个人一起摆时是主角的。 */
  readonly head?: Head;
}

export type Mark = Circled | Recognised;

/** aspect 是图的宽除以高。focus 是没圈的时候图里最显眼的地方。 */
export function subjectFor(shape: Shape, mark: Mark | undefined, aspect: number, focus: { x: number; y: number }): Subject {
  if (shape === 'whole') return WHOLE_PICTURE;
  if (!mark) return { kind: 'scene', focus };
  if ('subject' in mark) {
    const { subject, head } = mark;
    if (!head || (subject.kind === 'figure') === (shape === 'body')) return subject;
    return shape === 'body' ? wholeBody(head) : { kind: 'head', heads: [head] };
  }
  if (!mark.face) return { kind: 'marked', circle: mark.circle };
  const face = circledFace(mark.circle, aspect);
  return shape === 'body' && face.kind === 'head' ? wholeBody(face.heads[0]) : face;
}

/** 头够小、下面露得出身子，才有"露全身"。头再大一点，露全身和整张放进去就差不多了，不用再多一种。 */
function hasBody(mark: Mark): boolean {
  const roomFor = (high: number, chin: number) => high <= 0.11 && 1 - chin >= 2.5 * high;
  if (!('subject' in mark)) return mark.face && Math.abs(mark.tilt) < 30 && roomFor(2 * mark.circle.radius, mark.circle.y + mark.circle.radius);
  const { subject, head } = mark;
  if (!head || (subject.kind === 'head' && subject.heads.length > 1)) return false;
  return subject.kind === 'figure' || roomFor(head.chin - head.top, head.chin);
}

export const shapesFor = (mark: Mark | undefined): readonly Shape[] => (mark && hasBody(mark) ? ['subject', 'body', 'whole'] : ['subject', 'whole']);

/** 所有能挑的，浅底的一排在前，深底的一排在后。 */
export const looksFor = (mark: Mark | undefined): readonly Look[] => [false, true].flatMap((dark) => shapesFor(mark).map((shape) => ({ shape, dark })));

/** 用户没挑的时候怎么摆。人太小，摆头会糊，就露全身。 */
export const usualShape = (mark: Mark | undefined): Shape => (mark && 'subject' in mark && mark.subject.kind === 'figure' ? 'body' : 'subject');

/** 选项上写什么。cutout 是没有底的图，摆的是整个图案。 */
export function nameOf(shape: Shape, mark: Mark | undefined, cutout: boolean): Both {
  if (shape === 'whole') return ['整张', 'Whole'];
  if (shape === 'body') return ['全身', 'Body'];
  if (mark && ('subject' in mark ? mark.head : mark.face)) return ['头像', 'Head'];
  const circled: Both = ['圈住的', 'Circled'];
  if (mark && !('subject' in mark)) return circled;
  if (cutout) return ['图案', 'Subject'];
  return mark?.subject.kind === 'thing' ? circled : ['局部', 'Detail'];
}

const aroundHead = ({ x, top, chin }: Head): Circle => ({ x, y: (top + chin) / 2, radius: (chin - top) / 2 });

/** 认出来的东西，在原图上圈在哪儿。风景没有圈；透明图和纯色底的图没有人时，摆的是整个图案，也没有圈。 */
export function ringOf({ subject, head }: Recognised, cutout: boolean): Ring | undefined {
  if (head) return { circle: aroundHead(head), tilt: 0 };
  return subject.kind === 'thing' && !cutout ? { circle: subject.circle, tilt: 0 } : undefined;
}

/** 认到了、但没有圈住的人，画虚线圈，点一下就换过去。which 是第几个人。 */
export function othersThan(ring: Ring | undefined, people: readonly Person[], aspect: number): { which: number; circle: Circle }[] {
  const apart = (a: Circle, b: Circle) => Math.hypot((a.x - b.x) * aspect, a.y - b.y) > 0.6 * Math.max(a.radius, b.radius);
  return people.map(({ head }, which) => ({ which, circle: aroundHead(head) })).filter(({ circle }) => !ring || apart(circle, ring.circle));
}
