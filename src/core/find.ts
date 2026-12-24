// 图里该露什么：一个头、两个头、大半个身子、孤零零的东西、一行大字，都不是就当风景。
// 规则和里面的数都是对着一百多张图试出来的，用户认可过的成品就是这么来的，不要随手改。
import { standsOut } from './body.ts';
import { anyFace, eyesIn, type FaceFinders } from './faces.ts';
import { CLOSE_LOOK, gather, heightOf, lookForHeads, middleOf, USUAL_LOOKS, widthOf, type Box, type HeadModel, type Sighting } from './heads.ts';
import { lonely } from './lonely.ts';
import { clamp } from './numbers.ts';
import { resize, type Raster } from './resample.ts';
import { bodyAround, flip, mirrored, WHOLE_PICTURE, type Head, type Subject } from './subject.ts';
import { onWhite } from './tidy.ts';

export interface Finders extends FaceFinders {
  readonly heads: HeadModel;
}

/** 一块字的范围，占图的几分之几。要靠系统的文字识别，网页用不了，以后的电脑版才有。 */
export interface Writing {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface Person {
  readonly head: Head;
  /** 只露这一个人时怎么摆：头够大就摆头，太小就露出大半个身子。 */
  readonly alone: Subject;
}

export interface Found {
  readonly subject: Subject;
  /** 认到的人，主角在最前面。两个人一起摆的，另一个排第二。 */
  readonly people: readonly Person[];
}

/** 图左右翻转以后，不用重新认，换一边就行。 */
export const mirrorFound = ({ subject, people }: Found): Found => ({ subject: mirrored(subject), people: people.map(({ head, alone }) => ({ head: flip(head), alone: mirrored(alone) })) });

/** 最长边超过这么多像素，算大图。 */
const LARGE = 2200;
/** 头高不到短边的这么多，摆头会糊，就露出身子。 */
const TINY = 0.05;
/** 最多记这么多人，再多就请用户自己圈。 */
const MOST_PEOPLE = 6;
/** 两个识脸的都找不到眼睛时，就当眼睛在头的这么高。 */
const EYES = 0.64;

export async function findSubject(given: Raster, finders: Finders, writing: readonly Writing[] = []): Promise<Found> {
  const picture = onWhite(given); // 模型不认识透明
  const { width: W, height: H } = picture;
  /** 头高占图短边的几成。 */
  const shareOf = (b: Box) => (heightOf(b) * H) / Math.min(W, H);
  const nobody = (subject: Subject): Found => ({ subject, people: [] });

  // 粗看的几遍要缩得很小，大图先对半缩一次，快得多
  const rough = Math.max(W, H) > LARGE ? resize(picture, W >> 1, H >> 1, 'box') : picture;
  const boxes: Box[] = [];
  for (const look of USUAL_LOOKS) boxes.push(...(await lookForHeads(look.size > 640 ? picture : rough, look, finders.heads)));
  let seen = gather(boxes);
  let sure = seen.filter(isSure);
  if (!sure.some((b) => b.score >= 0.75) || !sure.some((b) => shareOf(b) >= 0.12)) {
    boxes.push(...(await lookForHeads(picture, CLOSE_LOOK, finders.heads)));
    seen = gather(boxes);
    sure = seen.filter(isSure);
  }

  const large = writing.filter((t) => t.right - t.left >= 0.2).sort((a, b) => b.right - b.left - (a.right - a.left));
  const text = large[0] && writtenLine(large[0], W / H);

  if (sure.length > 0) {
    const top = Math.max(...sure.map((b) => b.score));
    const heads = sure.filter((b) => b.score >= 0.8 * top).sort((a, b) => worth(b) - worth(a));
    const [first] = heads;
    const second = heads.slice(1).find((b) => fitsWith(first, b, picture));
    if (text && shareOf(first) < 0.1) return nobody(text);

    const people: Person[] = [];
    const both: Head[] = [];
    for (const b of [first, ...(second ? [second] : []), ...heads.slice(1).filter((h) => h !== second)].slice(0, MOST_PEOPLE)) {
      const share = shareOf(b);
      // 太小的头只露身子，用不着眼睛，除非要两个一起摆
      const eyes = share < TINY && !second ? undefined : await eyesIn(picture, b, finders);
      const small = share < TINY || (share < 0.1 && !eyes && !(await anyFace(picture, b, finders)));
      const head = measured(b, eyes, W / H);
      people.push(small ? figure(b) : { head, alone: { kind: 'head', heads: [head] } });
      both.push(head);
    }
    return { subject: second ? { kind: 'head', heads: [both[0], both[1]] } : people[0].alone, people };
  }

  if (text) return nobody(text);
  if (writing.length - large.length >= 2) return nobody(WHOLE_PICTURE);

  // 没有拿得准的头。拿不准的，下面连着身子才算人；特别突出的圆脑袋，比如头盔、机器人，也算
  for (const b of seen.toSorted((a, c) => c.total - a.total)) {
    if (b.total < 0.35) break;
    const [head, chest, legs] = standsOut(picture, middleOf(b) * W, ((b.top + b.bottom) / 2) * H, heightOf(b) * H);
    let person: Person | undefined;
    if (chest >= 0.9 && ((head >= 0.8 && legs >= 0.25) || (head >= 0.5 && legs >= 0.5))) person = figure(b);
    else if (head >= 2.5 && heightOf(b) > 0.06) person = { head: trimmed(b), alone: { kind: 'head', heads: [trimmed(b)] } };
    if (person) return { subject: person.alone, people: [person] };
  }

  const { x, y, radius, inside, around } = lonely(rough);
  const calm = around < 18 && inside / (around + 1) > 2.9;
  return nobody(calm ? { kind: 'thing', circle: { x, y, radius: clamp(radius * 1.2, 0.07, 0.16) } } : { kind: 'scene', focus: { x, y } });
}

/** 拿得准的头。大的、几遍都看到的，要求低一点。 */
function isSure({ score, times, ...box }: Sighting): boolean {
  const high = box.bottom - box.top;
  return score >= 0.5 || (score >= 0.42 && high > 0.2) || (score >= 0.35 && times >= 2 && high > 0.3);
}

/** 谁当主角：又大、又准、又靠中间的。完整的头排在被图边切掉的前面。 */
function worth(b: Box): number {
  const cut = b.left < 0.006 || b.top < 0.006 || b.right > 0.994 || b.bottom > 0.994;
  return heightOf(b) * b.score ** 2 * (1 - 0.35 * Math.abs(middleOf(b) - 0.5)) * (cut ? 0.7 : 1);
}

/** 第二个头大小差不多、挨得近，一起放进去又不会让主角小太多，才两个一起放。 */
function fitsWith(first: Box, b: Box, { width: W, height: H }: Raster): boolean {
  const high = heightOf(first) * H;
  const ratio = heightOf(b) / heightOf(first);
  const gap = (Math.abs(middleOf(first) - middleOf(b)) * W) / high;
  const both = 560 / ((Math.max(first.right, b.right) - Math.min(first.left, b.left)) * W);
  return ratio > 0.7 && ratio < 1.45 && gap < 1.9 && both >= 0.85 * Math.min(240 / high, 3.7);
}

/** 由头的框和眼睛的位置，量出要用的五个数。头被图边切掉的，补上看不见的那一截。 */
function measured(b: Box, eyes: { x: number; y: number } | undefined, aspect: number): Head {
  const high = heightOf(b);
  const cutTop = b.top < 0.012;
  const cutBottom = b.bottom > 0.988;
  let full = high;
  if (cutTop || cutBottom) {
    if (!eyes) full = Math.max(high, widthOf(b) * aspect * 0.98);
    else full = clamp(cutTop ? ((1 - eyes.y) * high) / 0.36 : (eyes.y * high) / 0.62, high, 1.7 * high);
  }
  const head = trimmed(b, cutTop && !cutBottom ? b.bottom - full : b.top, full);
  // 脸偏在一边的，往脸那边靠一半
  return eyes ? { ...head, x: head.x + 0.5 * (b.left + eyes.x * widthOf(b) - head.x), eyes: b.top + eyes.y * high } : head;
}

/** 框比头大一点：顶上多出头发尖，下面多出一点脖子。 */
const trimmed = (b: Box, top = b.top, high = heightOf(b)): Head => ({ x: middleOf(b), top: top + 0.1 * high, eyes: top + EYES * high, chin: top + 0.97 * high, halfWidth: widthOf(b) / 2 });

/** 很小的头不细量，框多大就算多大。 */
function figure(b: Box): Person {
  const head = { ...trimmed(b), top: b.top, chin: b.bottom };
  return { head, alone: { kind: 'figure', circle: bodyAround(head) } };
}

const writtenLine = ({ left, top, right, bottom }: Writing, aspect: number): Subject => ({ kind: 'text', circle: { x: (left + right) / 2, y: (top + bottom) / 2, radius: ((right - left) * aspect) / 2 } });
