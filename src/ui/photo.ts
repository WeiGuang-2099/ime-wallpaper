// 右边的原图。在图上按住往外拉就圈出一个圆；圆能拖，拖圈边改大小，拖上面的小圆点转正。
// 认到的别的人画虚线圈，点一下就换。
import { clamp } from '../core/numbers.ts';
import type { Raster } from '../core/resample.ts';
import type { Circle } from '../core/subject.ts';
import { get, make, onDrag, pen, putPixels, type Changes } from './dom.ts';
import type { Ring } from './looks.ts';

export interface RingChange {
  readonly ring: Ring | undefined;
  /** 重新圈的，不是在原来的圈上改。 */
  readonly fresh: boolean;
}

export interface PhotoChanges extends Changes<RingChange> {
  /** 点了一下。which 是第几个虚线圈，点的是正在用的圈就没有。 */
  tapped(which: number | undefined): void;
}

export interface Photo {
  /** 换图、转向以后，显示新的样子。 */
  show(picture: Raster): void;
  /** 画上圈。others 是别的人在哪儿，画成虚线。 */
  ring(to: Ring | undefined, others: readonly Circle[]): void;
}

/** 圈至少这么大，CSS 像素。再小就是手抖点了一下。 */
const LEAST = 7;

/** frame 是放图的那块地方，图照它的大小缩放。 */
export function createPhoto(frame: HTMLElement, { change, settled, tapped }: PhotoChanges): Photo {
  const element = get('.photo', frame);
  const canvas = get<HTMLCanvasElement>('canvas', element);
  const circle = get('.ring', element);
  let ring: Ring | undefined;
  let others: HTMLElement[] = [];
  let aspect = 1;

  const put = (on: HTMLElement, { x, y, radius }: Circle, tilt = 0) => {
    const share = (v: number) => `${v * 100}%`;
    on.style.cssText = `left:${share(x - radius / aspect)};top:${share(y - radius)};width:${share((2 * radius) / aspect)};height:${share(2 * radius)};transform:rotate(${tilt}deg)`;
  };
  const draw = () => {
    circle.hidden = !ring;
    element.tabIndex = ring ? -1 : 0;
    if (ring) put(circle, ring.circle, ring.tilt);
  };
  const choose = (which: number) => {
    tapped(which);
    circle.focus({ preventScroll: true });
  };
  const set = (to: Ring, fresh: boolean, held: boolean) => {
    const { x, y, radius } = to.circle;
    ring = { ...to, circle: { x: clamp(x, 0, 1), y: clamp(y, 0, 1), radius: clamp(radius, 0.004, 1) } };
    draw();
    change({ ring, fresh }, held);
  };

  /** 鼠标离圈的中间多远，CSS 像素。 */
  const fromCentre = (e: PointerEvent, { circle }: Ring) => {
    const box = element.getBoundingClientRect();
    return { box, x: e.clientX - box.left - circle.x * box.width, y: e.clientY - box.top - circle.y * box.height };
  };
  const onEdge = (e: PointerEvent, on: Ring) => {
    const { box, x, y } = fromCentre(e, on);
    const radius = on.circle.radius * box.height;
    return Math.hypot(x, y) > radius - Math.min(8, radius * 0.3);
  };

  onDrag(element, (down) => {
    const box = element.getBoundingClientRect();
    const [x, y] = [(down.clientX - box.left) / box.width, (down.clientY - box.top) / box.height];
    let drawn = false;
    return {
      move(right, below) {
        const far = Math.hypot(right, below);
        if (far < LEAST && !drawn) return;
        drawn = true;
        set({ circle: { x, y, radius: Math.max(far, LEAST) / box.height }, tilt: 0 }, true, true);
      },
      end() {
        const which = others.indexOf(down.target as HTMLElement);
        if (!drawn) return which >= 0 ? choose(which) : undefined;
        circle.focus({ preventScroll: true }); // 接着就能用方向键微调
        settled();
      },
    };
  });

  onDrag(circle, (down) => {
    const start = ring;
    if (!start) return undefined;
    const from = start.circle;
    const { box, x, y } = fromCentre(down, start);
    const turning = down.target !== circle;
    const resizing = !turning && onEdge(down, start);
    const angle = (right: number, below: number) => (Math.atan2(x + right, -(y + below)) * 180) / Math.PI;
    return {
      move(right, below) {
        let next = start;
        if (turning) {
          const tilt = angle(right, below);
          next = { ...start, tilt: Math.abs(tilt) < 3 ? 0 : tilt }; // 差不多正了就算正
        } else if (resizing) {
          const grown = Math.hypot(x + right, y + below) - Math.hypot(x, y);
          next = { ...start, circle: { ...from, radius: Math.max(from.radius + grown / box.height, LEAST / box.height) } };
        } else next = { ...start, circle: { ...from, x: from.x + right / box.width, y: from.y + below / box.height } };
        set(next, false, true);
      },
      end: (moved) => (moved ? settled() : tapped(undefined)),
    };
  });
  circle.addEventListener('pointermove', (e) => {
    if (ring && !e.buttons && e.target === circle) circle.style.cursor = onEdge(e, ring) ? 'nwse-resize' : 'move';
  });

  // 不用鼠标也能圈：回车放一个圈，方向键挪，加减号改大小，方括号转
  element.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || others.includes(e.target as HTMLElement)) return;
    if (!ring) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      set({ circle: { x: 0.5, y: 0.35, radius: 0.12 }, tilt: 0 }, true, false);
      circle.focus();
      return;
    }
    const { circle: { x, y, radius }, tilt } = ring;
    const step = e.shiftKey ? 0.05 : 0.01;
    const move = (right: number, down: number) => ({ circle: { x: x + (right * step) / aspect, y: y + down * step, radius }, tilt });
    const size = (times: number) => ({ circle: { x, y, radius: radius * times }, tilt });
    const turn = (degrees: number) => ({ circle: { x, y, radius }, tilt: tilt + degrees });
    const next = {
      ArrowLeft: () => move(-1, 0),
      ArrowRight: () => move(1, 0),
      ArrowUp: () => move(0, -1),
      ArrowDown: () => move(0, 1),
      '+': () => size(1.05),
      '=': () => size(1.05),
      '-': () => size(1 / 1.05),
      '[': () => turn(-5),
      ']': () => turn(5),
    }[e.key];
    if (next) {
      e.preventDefault();
      set(next(), false, false);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      ring = undefined;
      draw();
      change({ ring, fresh: true }, false);
      element.focus();
    }
  });

  return {
    show(picture) {
      aspect = picture.width / picture.height;
      const k = Math.min(1, 1600 / Math.max(picture.width, picture.height));
      canvas.width = Math.max(1, Math.round(picture.width * k));
      canvas.height = Math.max(1, Math.round(picture.height * k));
      pen(canvas).drawImage(putPixels(picture), 0, 0, canvas.width, canvas.height);
      frame.style.setProperty('--aspect', String(aspect));
    },
    ring(to, people) {
      ring = to;
      for (const other of others) other.remove();
      others = people.map((where, i) => {
        const other = make('<button type="button" class="other" aria-label="换成这个人"></button>');
        put(other, where);
        other.addEventListener('click', (e) => {
          if (e.detail === 0) choose(i); // 用键盘按的。鼠标点的，上面已经管了
        });
        return other;
      });
      circle.before(...others);
      draw();
    },
  };
}
