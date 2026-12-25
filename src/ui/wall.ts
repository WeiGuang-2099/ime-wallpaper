// 一次放很多张：都摆好排成一面，点哪张改哪张，最后一起导出。
import type { Found } from '../core/find.ts';
import type { Raster } from '../core/resample.ts';
import type { WindowSettings } from '../core/windowModel.ts';
import { createCandidateWindow, type CandidateWindow } from './candidateWindow.ts';
import { get, make, putPixels, rgb } from './dom.ts';
import { t } from './language.ts';
import { LANES, openMaker, type Maker } from './maker.ts';
import { latest, type Picture } from './picture.ts';
import { wordsOf } from './samples.ts';
import { download, nameFor, withoutRepeats } from './save.ts';
import { zip, type Packed } from './zip.ts';

/** 再多，电脑和眼睛都吃不消。 */
export const MOST = 100;

export interface Wall {
  /** 所有的图，照摆出来的次序。 */
  readonly pictures: readonly Picture[];
  /** 有改过还没导出的。 */
  readonly unsaved: boolean;
  /** 照名字排好，接在后面。 */
  add(list: readonly Picture[]): void;
  /** 照这套设置摆出来。settings 换了的、还没摆的，都在后台接着摆。 */
  show(settings: WindowSettings): void;
  /** 去改这一张了，先不管它。 */
  hide(picture: Picture): void;
  /** 改完回来，停在这一张上。 */
  focus(picture: Picture): void;
  /** 点了一张，正在打开。 */
  opening(): void;
  /** 把刚去掉的放回来。 */
  putBack(): void;
}

export interface WallHooks {
  find(picture: Raster): Promise<Found | undefined>;
  open(picture: Picture): void;
  /** 都存进一个压缩包了，叫这个名字。 */
  exported(name: string): void;
}

interface Tile {
  readonly element: HTMLElement;
  readonly frame: CandidateWindow;
  readonly button: HTMLButtonElement;
  readonly note: HTMLElement;
  /** 去掉这一张。 */
  readonly off: HTMLButtonElement;
}

export function createWall(box: HTMLElement, { find, open, exported }: WallHooks): Wall {
  const [said, saveAll, stop, back, add] = ['#said', '#save-all', '#stop', '#put-back', '#add'].map((id) => get<HTMLButtonElement>(id, box));
  const [header, grid] = [get('header', box), get('.tiles', box)];
  const tiles = new Map<Picture, Tile>();
  const removed: { readonly picture: Picture; readonly at: number }[] = [];
  let pictures: Picture[] = [];
  let settings: WindowSettings;
  /** 正在改的那一张，和正在后台摆的几张。 */
  let away: Picture | undefined;
  const busy = new Set<Picture>();
  /** 正在导出，存好了几张。 */
  let saving: { done: number; readonly all: number } | undefined;

  const good = () => pictures.filter(({ trouble }) => !trouble);
  /** 小样是照现在的样子和设置摆的。 */
  const isFresh = ({ laid, past }: Picture) => laid?.settings === settings && laid.edits === past[past.length - 1];
  const waiting = () => good().filter((picture) => picture !== away && !isFresh(picture));

  /* ---------- 在后台摆 ---------- */

  /** 开几个后台线程，没活了就关。 */
  let lanes = 0;
  function work(): void {
    while (lanes <= LANES && waiting().some((picture) => !busy.has(picture))) {
      lanes++; // 找头的时候这边闲着，多开一个，一张接一张
      const maker = openMaker(find);
      void lay(maker).finally(() => {
        maker.close();
        lanes--;
      });
    }
    say();
  }

  async function lay(maker: Maker): Promise<void> {
    for (;;) {
      const picture = waiting().find((next) => !busy.has(next));
      if (!picture) return;
      busy.add(picture);
      const [edits, using] = [latest(picture), settings];
      const made = await maker.make({ file: picture.file, name: picture.name, edits, settings: using, full: false });
      busy.delete(picture);
      if (latest(picture) !== edits) continue; // 这会儿又改过了，重新摆
      if (made.trouble) picture.trouble = made.trouble;
      else {
        const now = edits.looking ? made.edits! : edits;
        picture.past = [...picture.past.slice(0, -1), now];
        picture.laid = { ...made.laid!, edits: now, settings: using };
      }
      paint(picture);
      say();
    }
  }

  /* ---------- 显示 ---------- */

  function tileOf(picture: Picture): Tile {
    let tile = tiles.get(picture);
    if (!tile) {
      const element = make('<div class="tile"><button type="button" class="open"></button><p><span></span><button type="button" class="link"></button></p></div>');
      const [button, off] = element.querySelectorAll('button');
      const frame = createCandidateWindow();
      button.append(frame.element);
      button.title = picture.name;
      button.addEventListener('click', () => open(picture));
      off.addEventListener('click', () => remove(picture));
      tile = { element, frame, button, note: get('span', element), off };
      tiles.set(picture, tile);
    }
    return tile;
  }

  function paint(picture: Picture): void {
    const { element, frame, button, note, off } = tileOf(picture);
    if (!element.clientWidth) return; // 墙没有显示出来，等显示的时候再画
    const { laid, trouble, name } = picture;
    button.ariaLabel = t(`改 ${name}`, `Edit ${name}`);
    off.ariaLabel = t(`去掉 ${name}`, `Remove ${name}`);
    off.textContent = t('去掉', 'Remove');
    element.classList.toggle('failed', trouble !== undefined);
    element.classList.toggle('waiting', !laid && !trouble);
    button.hidden = trouble !== undefined;
    button.disabled = !laid;
    if (trouble) {
      note.textContent = t(...trouble.title) + t('。', '. ') + t(...trouble.lines[0]);
      return;
    }
    frame.show(wordsOf('hello', settings.perPage), settings, laid?.whiteText, laid && rgb(laid.base));
    frame.fit(element.clientWidth);
    frame.paint(laid && putPixels(laid.strip));
    frame.underline(laid?.unclear ?? []);
    const bad = laid?.clarity.bad ?? false;
    note.textContent = bad ? t(...laid!.clarity.text) : latest(picture).asking ? t('没找到人，先当风景摆的。', 'No one found, so it is treated as scenery for now.') : '';
    note.classList.toggle('bad', bad);
  }

  function say(): void {
    const [all, left] = [good(), waiting().length];
    const lost = pictures.length - all.length;
    const doubtful = all.filter(({ laid }) => laid?.clarity.bad).length;
    let text = pictures.length ? t(`${all.length} 张都摆好了，点哪张改哪张。`, `${all.length} ready. Click one to edit it.`) : t('图都去掉了。', 'No pictures left.');
    if (left) text = t(`正在摆，${all.length - left} / ${all.length}`, `Working, ${all.length - left} / ${all.length}`);
    else if (saving) text = t(`正在导出，${saving.done} / ${saving.all}`, `Exporting, ${saving.done} / ${saving.all}`);
    else text += (doubtful ? t(`有 ${doubtful} 张要看一眼。`, ` ${doubtful} to check.`) : '') + (lost ? t(`有 ${lost} 张没放进来。`, ` ${lost} left out.`) : '');
    if (said.textContent !== text) said.textContent = text;
    said.classList.toggle('busy', left > 0 || saving !== undefined);
    const locked = saving !== undefined; // 存好以前不能改，不然存下来的和看到的对不上
    saveAll.hidden = add.hidden = locked;
    saveAll.disabled = left > 0 || all.length === 0;
    stop.hidden = !locked;
    back.hidden = locked || removed.length === 0;
    for (const part of box.children) if (part !== header) (part as HTMLElement).inert = locked;
  }

  function remove(picture: Picture): void {
    const at = pictures.indexOf(picture);
    removed.push({ picture, at });
    pictures = pictures.filter((other) => other !== picture);
    tileOf(picture).element.remove();
    tileOf(pictures[Math.min(at, pictures.length - 1)] ?? picture).button.focus({ preventScroll: true });
    say();
  }

  function putBack(): void {
    const last = removed.pop();
    if (!last || saving) return;
    pictures.splice(last.at, 0, last.picture);
    show(settings);
    tileOf(last.picture).button.focus();
  }

  function show(to: WindowSettings): void {
    settings = to;
    away = undefined;
    grid.replaceChildren(...pictures.map((picture) => tileOf(picture).element));
    pictures.forEach(paint);
    work();
  }

  let wide = 0;
  new ResizeObserver(() => {
    if (!grid.clientWidth || grid.clientWidth === wide) return; // 没有显示，或者只是变高了
    wide = grid.clientWidth;
    pictures.forEach(paint);
  }).observe(grid);

  /* ---------- 一起导出 ---------- */

  /** 停下就换一个，正在存的看到不是自己就不接着存了。 */
  let turn = 0;
  async function exportAll(): Promise<void> {
    const mine = ++turn;
    const list = good();
    const made: (Packed & { readonly picture: Picture })[] = [];
    const count = { done: 0, all: list.length };
    saving = count;
    say();
    stop.focus({ preventScroll: true }); // 两个按钮轮着出现，键盘的焦点跟过去
    const left = [...list];
    await Promise.all(
      Array.from({ length: Math.min(LANES + 1, list.length) }, async () => {
        const maker = openMaker(find);
        for (let picture = left.shift(); picture && mine === turn; picture = left.shift()) {
          const { png } = await maker.make({ file: picture.file, name: picture.name, edits: latest(picture), settings, full: true });
          if (png) made.push({ picture, name: nameFor(picture.name, png.whiteText), file: png.file, crc: png.crc });
          count.done++;
          if (mine === turn) say();
        }
        maker.close();
      }),
    );
    if (mine !== turn) return;
    saving = undefined;
    made.sort((a, b) => list.indexOf(a.picture) - list.indexOf(b.picture));
    const names = withoutRepeats(made.map(({ name }) => name));
    const name = t(`候选框背景 ${made.length} 张.zip`, `ime-backgrounds-${made.length}.zip`);
    if (made.length) download(zip(made.map((one, i) => ({ ...one, name: names[i] }))), name);
    for (const { picture } of made) picture.saved = latest(picture);
    say();
    const missing = list.length - made.length;
    if (missing) said.textContent = t(`导出了 ${made.length} 张，有 ${missing} 张没存下来，再点一次试试。`, `Exported ${made.length}. ${missing} could not be saved. Try again.`);
    else exported(name);
  }
  saveAll.addEventListener('click', () => void exportAll());
  stop.addEventListener('click', () => {
    turn++;
    saving = undefined;
    say();
    saveAll.focus({ preventScroll: true });
  });
  back.addEventListener('click', putBack);

  return {
    get pictures() {
      return pictures;
    },
    get unsaved() {
      return pictures.some((picture) => picture.past.length > 1 && picture.saved !== latest(picture));
    },
    add(list) {
      pictures.push(...list.toSorted((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true })));
    },
    show,
    hide: (picture) => (away = picture),
    focus: (picture) => tileOf(picture).button.focus(),
    opening: () => (said.textContent = t('正在打开', 'Opening')),
    putBack,
  };
}
