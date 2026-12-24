// 存样：几张用代码画的图，做成成品，把摆放、底色、颜色、看不看得清记成数字，放在 golden.json。
// 没有本机比对数据的电脑上，就靠它发现版式被改动。
// 有意改版式时：先和认可过的成品重新比对（见 look-data.ts），没问题再更新：node test/golden.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { analyse } from '../src/core/analyse.ts';
import { brightnessOf, checkTyping } from '../src/core/check.ts';
import { adjust, makeRecipe, type Adjustment, type Tone } from '../src/core/recipe.ts';
import { createRenderer } from '../src/core/render.ts';
import type { Raster } from '../src/core/resample.ts';
import { WHOLE_PICTURE, type Subject } from '../src/core/subject.ts';
import type { WindowSettings } from '../src/core/windowModel.ts';
import { picture, sky, withPerson } from './pictures.ts';

interface Sample {
  picture: Raster;
  subject: Subject;
  settings: WindowSettings;
  tone?: Tone;
  adjustment?: Adjustment;
}

const small = { tier: 'small', fontSize: 14, perPage: 5 } as const;
const medium = { tier: 'medium', fontSize: 16, perPage: 7 } as const;
const large = { tier: 'large', fontSize: 18, perPage: 3 } as const;
const xlarge = { tier: 'xlarge', fontSize: 20, perPage: 9 } as const;

const dusk = () => withPerson(sky(540, 960, [90, 120, 190], [235, 170, 150]), { x: 260, y: 300, radius: 80, hair: [40, 28, 34], coat: [60, 40, 90] });
const inside = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

function head(made: ReturnType<typeof withPerson>): Pick<Sample, 'picture' | 'subject'> {
  return { picture: made.picture, subject: { kind: 'head', heads: [made.head] } };
}

function twoHeads(): Pick<Sample, 'picture' | 'subject'> {
  const one = withPerson(sky(1000, 700, [250, 214, 190], [180, 200, 235]), { x: 400, y: 260, radius: 70 });
  const two = withPerson(one.picture, { x: 580, y: 290, radius: 66, hair: [200, 160, 90], coat: [180, 60, 70] });
  return { picture: two.picture, subject: { kind: 'head', heads: [one.head, two.head] } };
}

const SAMPLES: Record<string, () => Sample> = {
  '人物，浅色底': () => ({ ...head(dusk()), settings: medium }),
  '人物，深色底': () => ({ ...head(dusk()), settings: xlarge, tone: 'dark' }),
  '人物，转了 15 度，放大了一点': () => ({ ...head(dusk()), settings: large, adjustment: { rotation: 15, zoom: 1.2, right: -60 } }),
  大特写: () => ({ ...head(withPerson(sky(1200, 1500, [220, 226, 240], [160, 170, 200]), { x: 560, y: 600, radius: 400 })), settings: medium }),
  两个人: () => ({ ...twoHeads(), settings: small }),
  '很花的背景': () => ({
    ...head(withPerson(picture(900, 600, (x, y) => (((x >> 5) + (y >> 5)) % 2 ? [250, 250, 90] : [20, 30, 120])), { x: 450, y: 220, radius: 70 })),
    settings: medium,
  }),
  '细条纹，当风景': () => ({ picture: picture(2400, 1000, (x, y) => (inside(x, y, 1500, 480, 160) ? [210, 60, 50] : x % 6 < 3 ? [70, 110, 80] : [190, 220, 170])), subject: { kind: 'scene' }, settings: medium }),
  '四边一种颜色的东西': () => ({
    picture: picture(700, 700, (x, y) => (inside(x, y, 330, 360, 170) ? [60, 90, 160] : [214, 170, 120])),
    subject: { kind: 'thing', circle: { x: 330 / 700, y: 360 / 700, radius: 180 / 700 } },
    settings: medium,
  }),
  // 东西的颜色由外往里慢慢变深：离底色多远算是底色，会影响边在哪儿
  '浅色底上抠出来的东西': () => ({
    picture: picture(600, 500, (x, y) => {
      const deep = Math.max(0, 200 - Math.hypot(x - 280, (y - 240) * 1.3)) * 0.6;
      return [240 - deep, 236 - deep * 0.8, 230 - deep * 0.3];
    }),
    subject: { kind: 'thing', circle: { x: 0.5, y: 0.5, radius: 0.4 } },
    settings: small,
  }),
  '透明图，人物偏白': () => ({
    ...head(withPerson(picture(400, 520, () => [0, 0, 0, 0]), { x: 200, y: 170, radius: 90, hair: [252, 250, 251], coat: [250, 250, 252], skin: [255, 236, 226] })),
    settings: medium,
  }),
  '整张放进去': () => ({ picture: dusk().picture, subject: WHOLE_PICTURE, settings: large }),
};

/** 记下来的数。颜色写成 16 进制，六个字一个。 */
export interface Golden {
  /** 放大倍数，落在画布的哪一点，主体的左边、右边、脸的中间。 */
  placement: number[];
  base: number[];
  whiteText: boolean;
  /** 整张画布分成 COLUMNS x ROWS 小格，每格的平均颜色，一行一个字符串。 */
  blocks: string[];
  /** 正中间一行，从左到右隔开取的点。细节糊了、有锯齿，平均颜色看不出来，这里看得出来。 */
  middle: string;
  /** 看不清的占几成、最差多少：字、按钮、整句的最后一个词。 */
  clear: number[];
}

const SCALE = 0.3;
const COLUMNS = 20;
const ROWS = 9;
const POINTS = 90;
const hex = (colour: number[]) => colour.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function measure({ picture: p, subject, settings, tone, adjustment }: Sample): Golden {
  const analysis = analyse(p);
  const recipe = adjust(makeRecipe(p, analysis, subject, settings, tone), adjustment ?? {});
  const made = createRenderer(p, analysis.cutout)(recipe, SCALE);
  const { width, height, data } = made;
  const mean = (x0: number, x1: number, y0: number, y1: number) => {
    const sum = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c] += data[(y * width + x) * 4 + c];
    return sum.map((v) => v / ((x1 - x0) * (y1 - y0)));
  };
  const edge = (i: number, n: number, size: number) => Math.round((i / n) * size);
  const { words, buttons, lastWords } = checkTyping(brightnessOf(made), settings, recipe.whiteText);
  const { scale, toX, toY, left, right, faceX } = recipe.placement;
  const row = height >> 1;
  return {
    placement: [scale, toX, toY, left, right, faceX].map((v) => Number(v.toPrecision(10))),
    base: [...recipe.base],
    whiteText: recipe.whiteText,
    blocks: Array.from({ length: ROWS }, (_, j) =>
      Array.from({ length: COLUMNS }, (_, i) => hex(mean(edge(i, COLUMNS, width), edge(i + 1, COLUMNS, width), edge(j, ROWS, height), edge(j + 1, ROWS, height)))).join(' '),
    ),
    middle: Array.from({ length: POINTS }, (_, i) => edge(i + 0.5, POINTS, width)).map((x) => hex(mean(x, x + 1, row, row + 1))).join(' '),
    clear: [words, buttons, lastWords].flatMap(({ unclear, worst }) => [unclear, worst]).map((v) => Number(v.toPrecision(6))),
  };
}

export const measureAll = (): Record<string, Golden> => Object.fromEntries(Object.entries(SAMPLES).map(([name, sample]) => [name, measure(sample())]));

const FILE = new URL('./golden.json', import.meta.url);
export const readGolden = () => JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Golden>;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(FILE, `${JSON.stringify(measureAll(), null, 1)}\n`);
  console.log('golden.json 更新了');
}
