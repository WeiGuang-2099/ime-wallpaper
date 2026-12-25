// 能挑的样子，一种一小块：就是那种样子的候选框的右边一截，左边写着名字。
import { CANVAS_WIDTH } from '../core/canvas.ts';
import type { RGB } from '../core/colour.ts';
import type { Recipe } from '../core/recipe.ts';
import type { Raster } from '../core/resample.ts';
import { gapPosition, layoutWindow } from '../core/windowModel.ts';
import { get, make, pen, putPixels, rgb } from './dom.ts';
import { inEnglish, t } from './language.ts';
import { keyOf, type Look } from './looks.ts';
import { lengthsOf, wordsOf } from './samples.ts';
import type { Session } from './session.ts';

export interface Choice {
  readonly look: Look;
  readonly name: string;
  readonly base: RGB;
}

export interface Chips {
  /** 浅底的一排，深底的一排。now 是挑中的那一种。 */
  show(choices: readonly Choice[], now: Look): void;
  /** 照配方画上小图。没变的不重画。 */
  paint(look: Look, recipe: Recipe, from: Pick<Session, 'picture' | 'draw'>): void;
}

/** 左边写字的地方有多宽。英文的词长一点。 */
const label = () => (inEnglish() ? 98 : 74);

export function createChips(box: HTMLElement, pick: (look: Look) => void): Chips {
  const chips = new Map<string, { readonly element: HTMLElement; drawn?: { picture: Raster; how: string } }>();
  let list: readonly Choice[] = [];

  const chipFor = ({ look }: { look: Look }) => {
    const key = keyOf(look);
    let chip = chips.get(key);
    if (!chip) {
      chip = { element: make(`<button type="button" class="chip" role="radio" data-look="${key}"><canvas></canvas><span class="n"></span><span class="t"></span></button>`) };
      chip.element.addEventListener('click', () => pick(look));
      chips.set(key, chip);
    }
    return chip;
  };

  // 一组单选，Tab 只停在挑中的那个上，方向键换
  box.addEventListener('keydown', (e) => {
    const columns = list.length / 2;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key];
    const next = step && list[list.findIndex((choice) => chipFor(choice).element === e.target) + step];
    if (!next) return;
    e.preventDefault();
    pick(next.look);
    chipFor(next).element.focus();
  });

  return {
    show(choices, now) {
      const same = choices.length === list.length && choices.every((choice, i) => keyOf(choice.look) === keyOf(list[i].look));
      list = choices;
      if (!same) box.replaceChildren(...choices.map((choice) => chipFor(choice).element));
      box.style.setProperty('--columns', String(choices.length / 2));
      box.style.setProperty('--label', `${label()}px`);
      choices.forEach((choice, i) => {
        const { element } = chipFor(choice);
        const { look, name, base } = choice;
        const on = keyOf(look) === keyOf(now);
        get('.n', element).textContent = String(i + 1);
        get('.t', element).textContent = name;
        element.setAttribute('aria-checked', String(on));
        element.setAttribute('aria-label', name + (look.dark ? t('，深底白字', ', white text on dark') : t('，浅底黑字', ', black text on light')));
        element.tabIndex = on ? 0 : -1;
        element.classList.toggle('dark', look.dark);
        element.style.setProperty('--own', rgb(base));
      });
    },
    paint(look, recipe, { picture, draw }) {
      const chip = chipFor({ look });
      const { clientWidth: width, clientHeight: height } = chip.element;
      if (!width) return; // 现在看不见
      const how = JSON.stringify([recipe, width, height, devicePixelRatio, label()]);
      if (chip.drawn?.picture === picture && chip.drawn.how === how) return;
      chip.drawn = { picture, how };

      const { perPage, tier, fontSize } = recipe.settings;
      const { areaWidth, areaHeight } = layoutWindow(lengthsOf(wordsOf('hello', perPage)), tier, fontSize);
      const shrink = Math.min(1, height / areaHeight); // 候选框比小块高，就缩小了放
      const pixel = devicePixelRatio;
      const strip = draw(recipe, Math.min((areaWidth * shrink * pixel) / CANVAS_WIDTH, 0.5), { strip: (height / shrink / areaWidth) * CANVAS_WIDTH, quick: true });
      const unit = strip.width / (areaWidth * shrink); // strip 的多少像素是屏幕上的 1 个
      const middle = (label() + width) / 2 + 4; // 主体摆在写字的地方右边正中间
      const left = Math.min(gapPosition(recipe.settings) * strip.width - middle * unit, strip.width - width * unit);
      const canvas = get<HTMLCanvasElement>('canvas', chip.element);
      canvas.width = Math.round(width * pixel);
      canvas.height = Math.round(height * pixel);
      pen(canvas).drawImage(putPixels(strip), left, (strip.height - height * unit) / 2, width * unit, height * unit, 0, 0, canvas.width, canvas.height);
    },
  };
}
