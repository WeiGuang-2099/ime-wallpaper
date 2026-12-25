// 打包好的网页，加上测试里常用的动作。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';
import type { Raster } from '../../src/core/resample.ts';
import type { Circle } from '../../src/core/subject.ts';
import { sky, withPerson } from '../pictures.ts';
import { browserPath, Page, type Point } from './browser.ts';
import { encodePng } from './png.ts';

export const noBrowser = !browserPath && '没找到浏览器';

/** 网页怎么认头：不会认，只能自己圈；听测试指挥；用真的模型。 */
export type Finds = 'by-hand' | 'pretend' | 'models';

/** 蓝天前面站着一个人，和头在图的哪儿。图里只有脸偏红。 */
export const PERSON = withPerson(sky(600, 1000, [70, 130, 220], [150, 190, 235]), { x: 240, y: 330, radius: 90 }).picture;
export const HEAD: Circle = { x: 0.4, y: 0.33, radius: 0.09 };

export const near = (actual: number, expected: number, by: number, what = '') => assert.ok(Math.abs(actual - expected) <= by, `${what} ${actual} 应该在 ${expected} 上下 ${by} 以内`);

export class Screen {
  readonly page: Page;
  readonly folder: string;
  readonly #url: string;

  private constructor(page: Page, folder: string, url: string) {
    this.page = page;
    this.folder = folder;
    this.#url = url;
  }

  static async start(finds: Finds = 'by-hand'): Promise<Screen> {
    const folder = await mkdtemp(join(tmpdir(), 'ime-pictures-'));
    const pretend = { find: /^.*\/finder\.ts$/, replacement: fileURLToPath(new URL('./pretendFinder.ts', import.meta.url)) };
    await build({ logLevel: 'error', build: { outDir: join(folder, 'page') }, mode: finds === 'models' ? 'production' : 'by-hand', resolve: { alias: finds === 'pretend' ? [pretend] : [] } });
    const url = pathToFileURL(join(folder, 'page', '输入法壁纸.html')).href;
    const screen = new Screen(await Page.start(url), folder, url);
    await screen.page.prefer('zh-CN'); // 不管这台电脑是什么语言，都先按中文测。英文的在 english.test.ts 里
    await screen.page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
    await screen.put('人.png', PERSON);
    return screen;
  }

  /** 关掉浏览器，删掉临时文件，再看网页有没有自己报过错。提到 expected 的是测试故意惹的，不算。 */
  async close(expected?: string): Promise<void> {
    await this.page.close();
    await rm(this.folder, { recursive: true, force: true });
    assert.deepEqual(this.page.errors.filter((error) => !expected || !error.includes(expected)), [], '网页自己报了错');
  }

  file(name: string): string {
    return join(this.folder, name);
  }

  put(name: string, content: Raster | string): Promise<void> {
    return writeFile(this.file(name), typeof content === 'string' ? content : encodePng(content));
  }

  /** 重新打开网页，再一张一张地拖图进来。 */
  async open(...names: string[]): Promise<void> {
    await this.page.open(this.#url);
    for (const name of names) {
      await this.page.dropFiles([this.file(name)]);
      await this.shows(name);
    }
    await this.still();
  }

  /** 重新打开网页，一次拖很多张进来，不等它们摆好。 */
  async openAll(...names: string[]): Promise<void> {
    await this.page.open(this.#url);
    await this.page.dropFiles(names.map((name) => this.file(name)));
    await this.page.until(`document.querySelector('main').dataset.phase === 'many'`);
  }

  /** 等到正在改的是这一张。 */
  shows(name: string): Promise<void> {
    return this.page.until(`document.title.startsWith(${JSON.stringify(name)})`);
  }

  /** 等都画好。 */
  still(): Promise<void> {
    return this.page.until(`document.querySelector('.looks').ariaBusy === 'false'`);
  }

  /** 网页存下来的文件。 */
  async saved(name: string): Promise<Buffer> {
    const at = this.file(name);
    while (!existsSync(at)) await new Promise((resolve) => setTimeout(resolve, 20));
    return readFile(at);
  }

  phase(): Promise<string> {
    return this.page.read(`document.querySelector('main').dataset.phase`);
  }

  text(selector: string): Promise<string> {
    return this.page.read(`document.querySelector(${JSON.stringify(selector)}).textContent`);
  }

  visible(selector: string): Promise<boolean> {
    return this.page.read(`document.querySelector(${JSON.stringify(selector)}).checkVisibility({ visibilityProperty: true })`);
  }

  /** 有哪几种样子能挑。 */
  looks(): Promise<string[]> {
    return this.page.read(`[...document.querySelectorAll('.chip')].map((chip) => chip.dataset.look)`);
  }

  /** 挑中的是哪一种样子。 */
  chosen(): Promise<string> {
    return this.page.read(`document.querySelector('.chip[aria-checked=true]').dataset.look`);
  }

  /** 把滑条拉到这个数。 */
  async slide(id: string, to: number): Promise<void> {
    await this.page.read(`((slider) => { slider.value = '${to}'; for (const type of ['input', 'change']) slider.dispatchEvent(new Event(type, { bubbles: true })); })(document.querySelector('${id}'))`);
    await this.still();
  }

  /** 原图上的一点在屏幕的哪儿，和原图显示得多高。 */
  async photo(x = 0, y = 0): Promise<{ point: Point; height: number }> {
    const [left, top, width, height] = await this.page.read<number[]>(`(({ left, top, width, height }) => [left, top, width, height])(document.querySelector('.photo').getBoundingClientRect())`);
    return { point: [left + x * width, top + y * height], height };
  }

  async circleHead({ x, y, radius } = HEAD): Promise<void> {
    const { point, height } = await this.photo(x, y);
    await this.page.drag(point, radius * height, 0);
    await this.still();
  }

  /** 圆圈在原图的哪儿。 */
  async ring(): Promise<Circle & { tilt: number }> {
    const [left, top, width, height, tilt] = await this.page.read<number[]>(`(({ left, top, width, height, transform }) => [left, top, width, height, transform.slice(7)].map(parseFloat))(document.querySelector('.ring').style)`);
    return { x: (left + width / 2) / 100, y: (top + height / 2) / 100, radius: height / 200, tilt };
  }

  /** 画布上脸的中间在宽度的几分之几，有多少个像素。不写就是正在改的候选框。 */
  face(canvas = '.hero .pic canvas'): Promise<{ x: number; count: number }> {
    return this.page.read(`((canvas) => {
      const { data, width } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] > data[i + 2] + 14) { sum += (i / 4) % width; count++; }
      return { x: sum / count / width, count };
    })(document.querySelector(${JSON.stringify(canvas)}))`);
  }
}
