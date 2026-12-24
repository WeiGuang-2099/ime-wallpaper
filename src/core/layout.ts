// 摆放：主体放大多少，放在画布的哪儿。这里的数都是画布像素（画布 3000 x 2183），用户看过、认可过，不要随手改。
import type { Cutout } from './analyse.ts';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './canvas.ts';
import { clamp } from './numbers.ts';
import type { Circle, Head, Subject } from './subject.ts';
import { gapPosition, stripHeight, usualLayout, type WindowSettings } from './windowModel.ts';

export interface Placement {
  /** face 是有明确主体的，后面的补淡会避开它；object 是抠出来的整个东西；scene 是风景。 */
  readonly kind: 'face' | 'object' | 'scene';
  /** 图里 1 个像素在画布上多大。 */
  readonly scale: number;
  /** 图里的这一点（像素）…… */
  readonly fromX: number;
  readonly fromY: number;
  /** ……落在画布的这一点。 */
  readonly toX: number;
  readonly toY: number;
  /** 逆时针转多少度，绕着上面那一点转。 */
  readonly rotation: number;
  /** 主体的左边和右边。 */
  readonly left: number;
  readonly right: number;
  /** 最左边那张脸的中间。按钮后面的补淡从它右边开始。 */
  readonly faceX: number;
  /** 图刚好盖满候选框：边上只淡出一点点，免得把脸也淡掉。 */
  readonly tight: boolean;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

const MIDDLE = CANVAS_HEIGHT / 2;
/** 人物最多放大几倍，风景最多放大几倍。 */
const MAX_SCALE = 3.7;
const MAX_SCENE_SCALE = 6;

const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;

/** 让图的上下边都落在露出来的那一条外面，多出 spare。图不够高时上下一样。 */
function coverStrip(wish: number, above: number, below: number, strip: number, spare: number): number {
  const low = MIDDLE + strip / 2 + spare - below;
  const high = MIDDLE - strip / 2 - spare + above;
  return low <= high ? clamp(wish, low, high) : (low + high) / 2;
}

export function place(picture: Size, subject: Subject, focus: { x: number; y: number }, settings: WindowSettings, cutout?: Cutout): Placement {
  const gap = gapPosition(settings) * CANVAS_WIDTH;
  const strip = stripHeight(usualLayout(settings));
  switch (subject.kind) {
    case 'head':
      return placeHeads(picture, subject.heads, gap, strip, cutout !== undefined);
    // 用户圈了、或者说了要整张，就照做。其他的，透明图和纯色底的图主体范围是现成的，用它更准。
    case 'marked':
    case 'whole':
      return placeCircle(picture, subject.kind, subject.circle, gap, strip);
    case 'scene':
      return cutout ? placeCutout(picture, cutout, gap) : placeScene(picture, focus, gap);
    default:
      return cutout ? placeCutout(picture, cutout, gap) : placeCircle(picture, subject.kind, subject.circle, gap, strip);
  }
}

function placeHeads({ width: W, height: H }: Size, shares: readonly Head[], gap: number, strip: number, cut: boolean): Placement {
  const heads = shares.map((h) => ({ x: h.x * W, eyes: h.eyes * H, height: (h.chin - h.top) * H, half: h.halfWidth * W })).sort((a, b) => a.x - b.x);
  const first = heads[0];
  const last = heads[heads.length - 1];
  const height = mean(heads.map((h) => h.height));

  let scale = Math.min(Math.max(240 / height, Math.min(340 / height, 460 / W)), MAX_SCALE);
  let tight = false;
  let rotation = 0;
  if (heads.length === 2) {
    scale = Math.min(scale, 560 / (last.x + last.half - first.x + first.half));
    const slope = (Math.atan2(last.eyes - first.eyes, last.x - first.x) * 180) / Math.PI;
    if (cut && Math.abs(slope) > 4 && Math.abs(slope) < 22) rotation = slope;
  }
  if (!cut) {
    // 右边离画布右边不远，就放大一点让它够到
    const room = CANVAS_WIDTH - gap;
    const rest = W - first.x;
    const reaching = room / Math.max(rest, 1);
    if (scale < reaching) {
      const larger = Math.min(reaching * 1.004, scale * 1.5, 350 / height);
      if (larger * rest > 0.55 * room) scale = Math.max(scale, larger);
    }
    // 大特写要从上到下盖满候选框，不然像一张糊掉的小贴纸
    if (H * scale < strip + 60) {
      const larger = Math.min((strip + 60) / H, Math.max(scale, 430 / height));
      tight = larger > scale;
      scale = Math.max(scale, larger);
    }
  }
  const apart = (last.x - first.x) * scale;
  const left = gap - first.half * scale;
  const fromY = mean(heads.map((h) => h.eyes));
  const eyeLine = MIDDLE - 25;
  return {
    kind: 'face',
    scale,
    // 转正的时候绕着两张脸的正中间转
    fromX: rotation ? mean(heads.map((h) => h.x)) : first.x,
    fromY,
    toX: rotation ? gap + apart / 2 : gap,
    toY: cut ? eyeLine : coverStrip(eyeLine, fromY * scale, (H - fromY) * scale, strip, 30),
    rotation,
    left,
    right: left + (first.half + last.half) * scale + apart,
    faceX: gap,
    tight,
  };
}

const sceneScale = ({ width: W, height: H }: Size) => Math.min(Math.max((W >= H ? 1350 : 1050) / W, 640 / H), MAX_SCENE_SCALE);

function placeCircle(picture: Size, kind: 'figure' | 'thing' | 'text' | 'marked' | 'whole', circle: Circle, gap: number, strip: number): Placement {
  const { width: W, height: H } = picture;
  const x = circle.x * W;
  const y = circle.y * H;
  const across = 2 * circle.radius * H;
  let scale: number;
  let half: number;
  if (kind === 'whole') {
    scale = (strip + 16) / H;
    half = Math.min((W * scale) / 2, 260);
  } else if (kind === 'text') {
    scale = Math.max(Math.min(560 / across, (0.86 * strip) / (0.25 * across)), (strip + 60) / H);
    half = Math.min((across * scale) / 2, 280);
  } else {
    scale = Math.min(((kind === 'thing' ? 0.8 : 0.94) * strip) / across, MAX_SCALE);
    if (kind === 'thing') scale = clamp(scale, sceneScale(picture), 2.2 * sceneScale(picture));
    const reaching = ((CANVAS_WIDTH - gap) / Math.max(W - x, 1)) * 1.004;
    if (scale < reaching && reaching <= scale * 1.7) scale = reaching;
    scale = Math.max(scale, (strip + 60) / H);
    half = (across * scale) / 2;
  }
  const toY = coverStrip(MIDDLE, y * scale, (H - y) * scale, strip, kind === 'whole' ? 8 : 30);
  return { kind: 'face', scale, fromX: x, fromY: y, toX: gap, toY, rotation: 0, left: gap - half, right: gap + half, faceX: gap, tight: kind === 'whole' };
}

/** 透明图或纯色底，又没有脸。 */
function placeCutout({ width: W }: Size, { box: [x0, y0, x1, y1], density, core }: Cutout, gap: number): Placement {
  const w = x1 - x0;
  const h = y1 - y0;
  const wide = w > h * 0.9;
  const loose = 1 - clamp((density - 0.25) / 0.3, 0, 1); // 花枝这种空隙多的可以比候选框大，车和标志这种实心的要完整
  const scale = Math.min(wide ? Math.min((330 * (1 + 0.45 * loose)) / h, 900 / w) : Math.min(620 / h, 520 / w), MAX_SCALE);
  const long = w * scale;
  const at = { kind: 'object', scale, toY: MIDDLE, rotation: 0, faceX: gap, tight: false } as const;
  if (wide && loose > 0.4) {
    // 空隙多的从最后一个字后面开始摆
    let left = gap - 230;
    if (x1 < W - 2) left = Math.min(left, CANVAS_WIDTH - 40 - long);
    else if (long > 900) left = Math.max(left, CANVAS_WIDTH - long - 200);
    return { ...at, fromX: x0, fromY: core[1], toX: left, left, right: left + long };
  }
  const middle = long < 600 ? Math.min(CANVAS_WIDTH * 0.76 + long / 2, CANVAS_WIDTH - long / 2 - 60) : CANVAS_WIDTH - long / 2 - 20;
  return { ...at, fromX: (x0 + x1) / 2, fromY: wide ? (y0 + y1) / 2 : y0 + h * 0.3, toX: middle, left: middle - long / 2, right: middle + long / 2 };
}

function placeScene(picture: Size, focus: { x: number; y: number }, gap: number): Placement {
  const { width: W, height: H } = picture;
  const scale = sceneScale(picture);
  const reaching = CANVAS_WIDTH - (1 - focus.x) * W * scale; // 再往左，图的右边就够不到画布右边了
  const edge = Math.min((H * scale) / 2, 330) / (H * scale);
  return {
    kind: 'scene',
    scale,
    fromX: focus.x * W,
    fromY: clamp(focus.y, edge, 1 - edge) * H,
    toX: Math.min(Math.max(gap, reaching), Math.max(CANVAS_WIDTH * 0.62 + focus.x * W * scale, reaching)),
    toY: MIDDLE,
    rotation: 0,
    left: CANVAS_WIDTH * 0.8,
    right: CANVAS_WIDTH * 0.9,
    faceX: gap,
    tight: false,
  };
}
