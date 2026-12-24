// 原图在页面上摆哪儿：平时靠右铺满，弯弯地淡进底色，和做出来的候选框一个样。这里只算位置，不碰页面。
import { clamp } from '../core/numbers.ts';

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Place extends Size {
  readonly left: number;
  readonly top: number;
  /** 整块地方的 CSS mask-image，四周就是这样淡出去的。 */
  readonly mask: string;
}

/** 图里最该看见的一点，占宽和高的几分之几。 */
export interface Focus {
  readonly x: number;
  readonly y: number;
}

/** 摆成这么高时占多宽、放哪儿。 */
const sized = ({ width, height }: Size, high: number, left: (wide: number) => number, top: number, mask = 'none'): Place => {
  const wide = (high * width) / height;
  return { left: left(wide), top, width: wide, height: high, mask };
};

/** 整张摆在中间，好圈人。room 不算下面放候选框和按钮的地方。 */
export function whole(picture: Size, room: Size): Place {
  const [above, below, beside] = [32, 36, 40];
  const high = Math.max(Math.min(((room.width - 2 * beside) * picture.height) / picture.width, room.height - above - below, picture.height * 2), 1);
  return sized(picture, high, (wide) => (room.width - wide) / 2, above + (room.height - above - below - high) / 2);
}

/** 靠右铺满。left 是字占到哪儿，图从那儿开始淡进来。 */
export function beside(picture: Size, room: Size, left: number, at: Focus): Place {
  const { width: W, height: H } = room;
  // 竖图至少占三分之一宽，小图也不放得太大
  const high = Math.min(Math.max(H, (0.37 * W * picture.height) / picture.width), 1.7 * picture.height);
  const wide = (high * picture.width) / picture.height;
  const x = wide <= W - left ? W - wide : clamp(left + (W - left) * 0.54 - at.x * wide, W - wide, left);
  const y = high > H ? clamp(H * 0.42 - at.y * high, H - high, 0) : (H - high) / 2;

  // 左边是一段很大的椭圆弧，中间最靠左，往上往下都往右弯
  const from = Math.max(x, left - 40);
  const centre = W + 260;
  const reach = centre - from;
  const bend = Math.min((W - left) * 0.17, reach * 0.5);
  const tall = H / 2 / Math.sqrt(1 - (1 - bend / reach) ** 2);
  const soft = clamp(wide * 0.42, 150, 360) / reach;
  const stops = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => `rgb(0 0 0/${(1 - t * t * (3 - 2 * t)).toFixed(3)}) ${((1 - soft + soft * t) * 100).toFixed(2)}%`);
  const masks = [`radial-gradient(ellipse ${reach}px ${tall}px at ${centre}px ${H / 2}px, ${stops.join()})`];
  // 图盖不满的那几边也淡出去
  if (high < H - 1) masks.push(`linear-gradient(transparent ${y}px, #000 ${y + high * 0.16}px, #000 ${y + high * 0.84}px, transparent ${y + high}px)`);
  if (x + wide < W - 1) masks.push(`linear-gradient(90deg, #000 ${x + wide * 0.8}px, transparent ${x + wide}px)`);
  return { left: x, top: y, width: wide, height: high, mask: masks.join() };
}

/** 窗口窄：铺在最上面，往下淡。 */
export function above(picture: Size, room: Size, at: Focus): Place {
  const { width: W, height: H } = room;
  const high = Math.max(H, (W * picture.height) / picture.width);
  return sized(picture, high, (wide) => clamp(W / 2 - at.x * wide, W - wide, 0), clamp(H * 0.42 - at.y * high, H - high, 0), 'linear-gradient(#000 50%, transparent)');
}
