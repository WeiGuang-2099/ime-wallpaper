import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse } from '../src/core/analyse.ts';
import { adjust, makeRecipe, type Recipe, type Tone } from '../src/core/recipe.ts';
import { createRenderer, type Draw } from '../src/core/render.ts';
import type { Raster } from '../src/core/resample.ts';
import type { Subject } from '../src/core/subject.ts';
import { gapPosition } from '../src/core/windowModel.ts';
import { noise, picture, sky, withPerson } from './pictures.ts';

const settings = { tier: 'medium', fontSize: 16, perPage: 7 } as const;

function prepare(p: Raster, subject: Subject, tone?: Tone): { recipe: Recipe; draw: Draw } {
  const analysis = analyse(p);
  return { recipe: makeRecipe(p, analysis, subject, settings, tone), draw: createRenderer(p, analysis.cutout) };
}

// 头发和衣服画成浅色的：深色的挨着字，那里会补一点淡，颜色就不是原来的了
const portrait = withPerson(sky(540, 960, [120, 170, 235], [235, 205, 215]), { x: 270, y: 300, radius: 80, hair: [228, 196, 150], coat: [226, 214, 234] });
const portraitSubject: Subject = { kind: 'head', heads: [portrait.head] };
const pixel = ({ data, width }: Raster, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
/** 画布上离正中 down 这么远的一行里，x 这一点的颜色。 */
const at = (o: Raster, scale: number, x: number, down = 0) => pixel(o, Math.round(x * scale), Math.round(o.height / 2 + down * scale));

test('整张画出来是 3000 x 2183 按比例缩小，没有透明的地方', () => {
  const { recipe, draw } = prepare(portrait.picture, portraitSubject);
  const o = draw(recipe, 0.1);
  assert.deepEqual([o.width, o.height], [300, 218]);
  assert.ok(o.data.every((v, i) => i % 4 !== 3 || v === 255));
});

test('预览的一条，和导出整张图的正中间，一个像素都不差', () => {
  const pale = withPerson(picture(300, 400, () => [0, 0, 0, 0]), { x: 150, y: 150, radius: 60, hair: [252, 250, 251], coat: [250, 250, 252], skin: [255, 236, 226] });
  const cases: [Raster, Subject, Tone?, number?][] = [
    [portrait.picture, portraitSubject],
    [portrait.picture, portraitSubject, 'dark'],
    [portrait.picture, portraitSubject, 'light', 15],
    [pale.picture, { kind: 'head', heads: [pale.head] }], // 带阴影的
  ];
  for (const [p, subject, tone, rotation] of cases) {
    const { recipe, draw } = prepare(p, subject, tone);
    const turned = rotation ? adjust(recipe, { rotation }) : recipe;
    const whole = draw(turned, 0.2);
    const strip = draw(turned, 0.2, { strip: 420 });
    assert.ok(strip.height >= 84 && strip.height < 100, String(strip.height));
    const skip = ((whole.height - strip.height) / 2) * whole.width * 4;
    assert.deepEqual(strip.data, whole.data.slice(skip, skip + strip.data.length));
  }
});

test('同一张图画过别的配方以后，再画还是一样', () => {
  const { recipe, draw } = prepare(portrait.picture, portraitSubject);
  const first = draw(recipe, 0.2, { strip: 300 });
  draw(adjust(recipe, { zoom: 1.4, right: 80 }), 0.15);
  draw(recipe, 0.1, { quick: true });
  assert.deepEqual(draw(recipe, 0.2, { strip: 300 }), first);
});

test('左边全是底色，脸在空位里，颜色和原图一样', () => {
  const { recipe, draw } = prepare(portrait.picture, portraitSubject);
  const o = draw(recipe, 0.3, { strip: 300 });
  for (let y = 0; y < o.height; y++) assert.deepEqual(pixel(o, 100, y), [...recipe.base]);
  const cheek = at(o, 0.3, gapPosition(settings) * 3000, 30);
  [242, 205, 186].forEach((v, i) => assert.ok(Math.abs((cheek[i] ?? 0) - v) <= 3, `脸上是 ${cheek}`));
});

test('原图没有细节的地方，成品里也没有硬边和接缝', () => {
  // 竖图的右边会落在画布里面，最容易露出一条边
  for (const [top, bottom] of [[[120, 170, 235], [235, 205, 215]], [[60, 70, 110], [120, 90, 100]]] as const) {
    for (const subject of [{ kind: 'scene', focus: { x: 0.5, y: 0.5 } }, portraitSubject] as Subject[]) {
      for (const tone of ['light', 'dark'] as const) {
        const { recipe, draw } = prepare(sky(540, 960, top, bottom), subject, tone);
        const o = draw(recipe, 0.3);
        let worst = 0;
        for (let y = 1; y < o.height; y++) {
          for (let i = 4; i < o.width * 4; i++) {
            const here = o.data[y * o.width * 4 + i] ?? 0;
            worst = Math.max(worst, Math.abs(here - (o.data[y * o.width * 4 + i - 4] ?? 0)), Math.abs(here - (o.data[(y - 1) * o.width * 4 + i] ?? 0)));
          }
        }
        assert.ok(worst <= 6, `${subject.kind}、${tone}：相邻两点最多差 ${worst}`);
      }
    }
  }
});

test('透明图：主体的颜色原样保留，外面是底色；人物偏白时外面有一圈淡阴影', () => {
  const shape = (colour: number[]) => picture(400, 600, (x, y) => (Math.hypot(x - 200, y - 200) < 90 ? colour : [0, 0, 0, 0]));
  const subject: Subject = { kind: 'head', heads: [{ x: 0.5, top: 110 / 600, eyes: 0.35, chin: 290 / 600, halfWidth: 0.225 }] };
  const plain = prepare(shape([240, 170, 120]), subject);
  const o = plain.draw(plain.recipe, 0.3, { strip: 300 });
  const face = gapPosition(settings) * 3000;
  assert.deepEqual(at(o, 0.3, face), [240, 170, 120]);
  assert.deepEqual(at(o, 0.3, face - 250), [255, 255, 255]);

  const pale = prepare(shape([252, 251, 253]), subject);
  const s = pale.draw(pale.recipe, 0.3, { strip: 300 });
  const beside = at(s, 0.3, face - 140); // 圆的半径是 120
  assert.ok((beside[0] ?? 255) < pale.recipe.base[0] - 4, `圈外是 ${beside}，底色是 ${pale.recipe.base}`);
});

test('拖动时的快速画法，和正式的看上去一样', () => {
  const busy = picture(1600, 1000, (x, y) => [120 + 60 * Math.sin(x / 9), 150 + 50 * Math.cos(y / 11), 170 + 40 * noise(x >> 3, y >> 3)]);
  const { recipe, draw } = prepare(busy, { kind: 'marked', circle: { x: 0.5, y: 0.5, radius: 0.4 } });
  const fine = draw(recipe, 0.3, { strip: 300 });
  const quick = draw(recipe, 0.3, { strip: 300, quick: true });
  let sum = 0;
  fine.data.forEach((v, i) => (sum += Math.abs(v - (quick.data[i] ?? 0))));
  assert.ok(sum / fine.data.length < 2, `平均差 ${sum / fine.data.length}`);
});

test('网页读出来的图（ImageData）和普通对象，画出来一样', () => {
  // ImageData 的宽高写在类上，用 { ...图 } 抄不出来
  class PageImage implements Raster {
    readonly #from: Raster;
    constructor(from: Raster) {
      this.#from = from;
    }
    get width() {
      return this.#from.width;
    }
    get height() {
      return this.#from.height;
    }
    get data() {
      return this.#from.data;
    }
  }
  const person = { x: 150, y: 150, radius: 60, hair: [90, 60, 50], coat: [200, 90, 90] } as const;
  const pictures = {
    融进底色的: portrait,
    透明的: withPerson(picture(300, 400, () => [0, 0, 0, 0]), person),
    纯色背景的: withPerson(picture(300, 400, () => [246, 247, 249]), person),
  };
  for (const [name, { picture: plain, head }] of Object.entries(pictures)) {
    const subject: Subject = { kind: 'head', heads: [head] };
    const [one, two] = [plain, new PageImage(plain)].map((p) => prepare(p, subject));
    assert.deepEqual(two.recipe, one.recipe, name);
    for (const options of [{ strip: 300 }, { strip: 300, quick: true }]) {
      assert.ok(Buffer.from(two.draw(two.recipe, 0.2, options).data).equals(Buffer.from(one.draw(one.recipe, 0.2, options).data)), `${name}画出来不一样`);
    }
  }
});

test('往右拖，图就往右走同样远', () => {
  const { recipe, draw } = prepare(portrait.picture, portraitSubject);
  const face = gapPosition(settings) * 3000;
  const moved = draw(adjust(recipe, { right: 100 }), 0.3, { strip: 300 });
  const cheek = at(moved, 0.3, face + 100, 30);
  [242, 205, 186].forEach((v, i) => assert.ok(Math.abs((cheek[i] ?? 0) - v) <= 3, `脸上是 ${cheek}`));
});

test('特别小、特别扁、特别长的图也能出图，圈在图外面也不会出错', () => {
  const sizes: [number, number][] = [[1, 1], [2, 3], [9, 9], [1, 400], [400, 1], [2000, 12], [12, 2000]];
  const subjects: Subject[] = [
    { kind: 'scene' },
    { kind: 'whole', circle: { x: 0.5, y: 0.5, radius: 0.5 } },
    { kind: 'marked', circle: { x: 1.2, y: -0.3, radius: 0.1 } },
    { kind: 'head', heads: [{ x: 0.5, top: -0.4, eyes: 0.4, chin: 1.3, halfWidth: 0.6 }] },
  ];
  const fills = [() => [90, 140, 200], (x: number, y: number) => ((x + y) % 2 ? [250, 250, 250] : [0, 0, 0, 0]), () => [252, 252, 252]];
  for (const [width, height] of sizes) {
    for (const fill of fills) {
      if (width * height === 1 && fill === fills[1]) continue; // 只有一个像素又是透明的，本来就该说没有东西
      for (const subject of subjects) {
        const { recipe, draw } = prepare(picture(width, height, fill), subject);
        for (const now of [recipe, adjust(recipe, { zoom: 0.2, right: 2500, rotation: 40 }), adjust(recipe, { zoom: 5, right: -2500, down: 1500 })]) {
          const o = draw(now, 0.1);
          assert.equal(o.data.length, 300 * 218 * 4);
          assert.ok(Number.isFinite(now.placement.scale) && now.placement.scale > 0);
          assert.ok(o.data.some((v, i) => i % 4 !== 3 && v > 0), `${width} x ${height}，${subject.kind}：整张是黑的`);
        }
      }
    }
  }
});
