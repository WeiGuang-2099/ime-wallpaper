// 页面说中文还是英文。一句话的两种说法总写在一起，改一种就看得见另一种，也漏不掉。
// 一打开说哪种，index.html 开头的几行已经定好，写在 html 的 lang 上了。
import { get } from './dom.ts';

/** index.html 开头也用这个名字。 */
const KEY = 'ime-wallpaper.language';

/** 同一句话，先中文后英文。存着的、后台线程送来的都带着两种，要显示了才用 t 挑，所以随时能换。 */
export type Both = readonly [zh: string, en: string];

let english = false;
export const inEnglish = () => english;
/** 现在该说的那一种。 */
export const t = (zh: string, en: string): string => (english ? en : zh);

/** 网页里本来就写在这个元素上的字。英文在它的 data-en 里，中文换掉以前存进了 data-zh。 */
export const written = ({ dataset }: HTMLElement): string => t(dataset['zh']!, dataset['en']!);

/** 网页里写死的字都换成这种话。读屏软件念的，英文在 data-en-label 里。 */
export function useLanguage(toEnglish: boolean): void {
  english = toEnglish;
  const page = document.documentElement;
  page.lang = t('zh-CN', 'en');
  for (const element of document.querySelectorAll<HTMLElement>('[data-en]')) {
    element.dataset['zh'] ??= element.textContent;
    element.textContent = written(element);
  }
  for (const element of document.querySelectorAll<HTMLElement>('[data-en-label]')) {
    const { dataset } = element;
    dataset['zhLabel'] ??= element.ariaLabel!;
    element.ariaLabel = t(dataset['zhLabel']!, dataset['enLabel']!);
  }
  get('#language').lang = t('en', 'zh-CN'); // 这个按钮上写的是另一种
  page.classList.remove('wait'); // 字都换好了，可以露面了
}

/** 换成另一种，下次打开还是它。 */
export function switchLanguage(): void {
  useLanguage(!english);
  try {
    localStorage.setItem(KEY, document.documentElement.lang);
  } catch {
    // 存不了就算了，下次再换一遍
  }
}
