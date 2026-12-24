// 一张图改成了什么样，照它该怎么画。这里只有数据，不碰页面：留一份就能撤销，交给后台线程就能照着画。
import type { RGB } from '../core/colour.ts';
import { mirrorFound, type Found } from '../core/find.ts';
import { adjust, type Recipe } from '../core/recipe.ts';
import type { WindowSettings } from '../core/windowModel.ts';
import { ringOf, shapesFor, usualShape, type Look, type Mark, type Recognised, type Ring, type Shape } from './looks.ts';
import { STILL, type Nudge } from './nudge.ts';
import type { Session, Way } from './session.ts';

export interface Edits extends Way {
  /** 还没认过：刚放进来，或者刚转过。先当风景摆着。 */
  readonly looking: boolean;
  /** 没认到人，也还没问清楚图里有没有。 */
  readonly asking: boolean;
  /** 自动认到了什么。没有模型、认不了，就是空的。 */
  readonly found: Found | undefined;
  /** 照认到的哪一个摆：全照自动的，还是只摆第几个人。用户一动圈就空了，改按圈来。 */
  readonly using: 'all' | number | undefined;
  /** 原图上的圈，自动画的或者用户画的，和圈的是不是脸。 */
  readonly ring: Ring | undefined;
  readonly face: boolean;
  /** 用户说过图里没有人物。再圈就是别的东西了。 */
  readonly nobody: boolean;
  /** 用户点过的样子。没点过就用自动选的。 */
  readonly picked: Look | undefined;
  /** 用户换过的底色，浅的深的各记一个。没换过就用取自图的。 */
  readonly bases: { readonly light?: RGB | 'white' | undefined; readonly dark?: RGB | undefined };
  readonly nudges: Readonly<Record<Shape, Nudge>>;
}

const UNTOUCHED: Edits['nudges'] = { subject: STILL, body: STILL, whole: STILL };
/** 换了一个主体，原来拖过的就不作数了。整张放进去的和主体没关系，留着。 */
const forgotten = (nudges: Edits['nudges']): Edits['nudges'] => ({ ...UNTOUCHED, whole: nudges.whole });

/** 刚放进来，还什么都不知道。 */
export const START: Edits = { flipped: false, turns: 0, looking: true, asking: false, found: undefined, using: undefined, ring: undefined, face: true, nobody: false, picked: undefined, bases: {}, nudges: UNTOUCHED };

function recognised({ found, using }: Edits): Recognised | undefined {
  if (!found || using === undefined) return undefined;
  const { head, alone } = found.people[using === 'all' ? 0 : using] ?? {};
  return head ? { subject: using === 'all' ? found.subject : alone, head } : { subject: found.subject };
}

/** 现在照什么摆：自动认到的，或者用户圈的。都没有就是风景。 */
export const markOf = (edits: Edits): Mark | undefined => recognised(edits) ?? (edits.ring && { ...edits.ring, face: edits.face });

/** 两个人一起摆的。 */
export const isPair = ({ found }: Edits): boolean => found?.subject.kind === 'head' && found.subject.heads.length > 1;

/** 现在是哪一种样子。 */
export function lookOf(edits: Edits, session: Session, settings: WindowSettings): Look {
  const { picked } = edits;
  const mark = markOf(edits);
  if (picked && shapesFor(mark).includes(picked.shape)) return picked;
  const shape = usualShape(mark);
  return { shape, dark: session.recipes(shape, mark, settings).best === 'dark' };
}

/** 自动摆好的：底色换过了，头歪了的也转正了，就差用户拖动的。 */
export function automatic(edits: Edits, session: Session, settings: WindowSettings, { shape, dark }: Look): Recipe {
  const { ring, bases } = edits;
  const recipes = session.recipes(shape, markOf(edits), settings);
  const own = dark ? bases.dark : bases.light;
  const plain = dark ? recipes.dark : own === 'white' ? recipes.white : recipes.light;
  const recipe = own && own !== 'white' ? { ...plain, base: own } : plain;
  return ring?.tilt && shape === 'subject' ? adjust(recipe, { rotation: ring.tilt }) : recipe;
}

export const finished = (edits: Edits, session: Session, settings: WindowSettings, look: Look): Recipe => adjust(automatic(edits, session, settings, look), edits.nudges[look.shape]);

/** 照认到的第几个人摆，或者全照自动的。圈也跟着画上去。cutout 是没有底的图。 */
export function use(edits: Edits, using: 'all' | number, cutout: boolean): Edits {
  const next: Edits = { ...edits, using, asking: false, nudges: forgotten(edits.nudges) };
  const now = recognised(next);
  const ring = now && ringOf(now, cutout);
  return { ...next, ring, face: now?.head !== undefined || !ring };
}

/** 认完了，照认到的摆。竖图多半有人，没认到就要问一句；横图和方图多半是风景，直接用。 */
export function recognise(edits: Edits, found: Found | undefined, { picture, cutout }: Pick<Session, 'picture' | 'cutout'>): Edits {
  if (!found) return { ...edits, looking: false, asking: true };
  const asking = found.people.length === 0 && picture.width <= 0.9 * picture.height;
  return { ...use({ ...edits, found, looking: false }, 'all', cutout), asking };
}

/** 用户动了圈，或者去掉了。fresh 是重新圈的，不是在原来的圈上改。look 是动以前的样子。 */
export function circled(edits: Edits, ring: Ring | undefined, fresh: boolean, look: Look): Edits {
  const next: Edits = { ...edits, ring, using: undefined, looking: false, asking: edits.asking && !ring };
  if (!fresh) return edits.using !== undefined && look.shape === 'body' ? { ...next, picked: look } : next; // 只是挪了挪，摆法不跟着变
  const { picked, using, face, nobody } = edits;
  return {
    ...next,
    face: using === undefined ? face : !nobody,
    nudges: forgotten(edits.nudges),
    picked: picked && { shape: 'subject', dark: picked.dark },
  };
}

/** 往右转 90 度。认到的人都躺下了，要重新认；用户自己圈的跟着转。picture 是转以前的图。 */
export function turned(edits: Edits, picture: { readonly width: number; readonly height: number }): Edits {
  const { ring, using, nobody, turns } = edits;
  const next: Edits = { ...edits, turns: (turns + 1) % 4, found: undefined, using: undefined, nudges: UNTOUCHED };
  if (!ring || using !== undefined) return { ...next, ring: undefined, face: !nobody, looking: !nobody, asking: false };
  const { x, y, radius } = ring.circle;
  return { ...next, ring: { circle: { x: 1 - y, y: x, radius: (radius * picture.height) / picture.width }, tilt: ring.tilt } };
}

/** 左右翻过来。不用重新认，人和圈都换到另一边。 */
export function mirrored(edits: Edits): Edits {
  const { flipped, turns, found, ring } = edits;
  return {
    ...edits,
    flipped: !flipped,
    turns: (4 - turns) % 4,
    found: found && mirrorFound(found),
    ring: ring && { circle: { ...ring.circle, x: 1 - ring.circle.x }, tilt: -ring.tilt },
  };
}
