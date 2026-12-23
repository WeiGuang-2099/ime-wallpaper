// 测试用的图，全部用代码画，仓库里不放任何图片。
import type { Raster } from '../src/core/resample.ts';
import type { Head, Subject } from '../src/core/subject.ts';

type Colour = readonly [r: number, g: number, b: number];

/** 每个像素问一次颜色。第四个数是透明度，不写就是不透明。 */
export function picture(width: number, height: number, at: (x: number, y: number) => readonly number[]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...at(x, y), 255].slice(0, 4), (y * width + x) * 4);
  return { width, height, data };
}

const between = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 从上到下慢慢变的一片颜色，没有任何细节。 */
export const sky = (width: number, height: number, top: Colour, bottom: Colour) => picture(width, height, (_, y) => between(top, bottom, y / height));

export interface Look {
  /** 头的中间和半径，像素。 */
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly hair?: Colour;
  readonly skin?: Colour;
  readonly coat?: Colour;
}

/** 在一张图上画一个简单的人：头发、脸、两只眼睛、身子。 */
export function withPerson(back: Raster, { x, y, radius: r, hair = [60, 45, 50], skin = [242, 205, 186], coat = [70, 110, 180] }: Look): { picture: Raster; head: Head } {
  const data = new Uint8ClampedArray(back.data);
  const paint = (px: number, py: number, colour: Colour) => data.set([...colour, 255], (py * back.width + px) * 4);
  for (let py = 0; py < back.height; py++) {
    for (let px = 0; px < back.width; px++) {
      const dx = (px - x) / r;
      const dy = (py - y) / r;
      if (dy > 0.8 && Math.abs(dx) < 0.5 + 0.35 * dy) paint(px, py, coat);
      if (dx * dx + dy * dy <= 1) paint(px, py, hair);
      if ((dx / 0.72) ** 2 + ((dy - 0.24) / 0.76) ** 2 <= 1) paint(px, py, skin);
      if ((Math.abs(dx) - 0.3) ** 2 + (dy - 0.24) ** 2 <= 0.004) paint(px, py, [30, 30, 60]);
    }
  }
  return {
    picture: { ...back, data },
    head: { x: x / back.width, top: (y - r) / back.height, eyes: (y + 0.24 * r) / back.height, chin: (y + r) / back.height, halfWidth: r / back.width },
  };
}

/** 固定的假随机数，每次跑都一样。 */
export function noise(x: number, y: number): number {
  const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** 几张最难看清字的图。 */
const HARD: Record<string, () => { picture: Raster; head: Head }> = {
  很花: () => withPerson(picture(900, 600, (x, y) => (((x >> 5) + (y >> 5)) % 2 ? [250, 250, 90] : [20, 30, 120])), { x: 450, y: 220, radius: 70 }),
  很暗: () => withPerson(sky(500, 900, [26, 30, 52], [60, 40, 50]), { x: 250, y: 300, radius: 70, coat: [30, 34, 60] }),
  头发黑: () => withPerson(sky(500, 900, [235, 225, 230], [250, 240, 235]), { x: 250, y: 300, radius: 90, hair: [14, 12, 18] }),
  又暗又花: () => withPerson(picture(900, 600, (x, y) => [150 * noise(x >> 4, y >> 4), 60, 90 * noise(y >> 4, x >> 4)]), { x: 400, y: 260, radius: 60 }),
};
export const HARD_PICTURES = Object.keys(HARD);

export function hardPicture(name: string): { picture: Raster; subject: Subject } {
  const { picture: made, head } = HARD[name]();
  return { picture: made, subject: { kind: 'head', heads: [head] } };
}
