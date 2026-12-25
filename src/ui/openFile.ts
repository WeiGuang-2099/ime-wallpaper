// 把图拿进来：拖、选文件、Ctrl+V，一张几张都行。图只在这台电脑上读，不传到任何地方。
import { get } from './dom.ts';
import { t } from './language.ts';
import { pictureOf, type Picture } from './picture.ts';
import { FOLDER, GONE, NO_FILE, NOTHING_COPIED, troubleWith, type Trouble } from './trouble.ts';

export interface Incoming {
  /** adding 是原来的留着，再加几张。 */
  pictures(list: readonly Picture[], adding: boolean): void;
  trouble(trouble: Trouble): void;
  /** 正拖在页面上方的有几个文件。拖走了、放下了就是 0。 */
  hover(count: number): void;
}

/** 几个文件里只要图片。一张图片也没有，就拿第一个，好说清它为什么不行。认不出是什么的也拿，多半是手机照片。 */
const onlyPictures = (files: readonly File[]) => {
  const pictures = files.filter(({ type }) => !type || type.startsWith('image/'));
  return pictures.length ? pictures : files.slice(0, 1);
};

/** 拖过来的里面有哪些文件。从网页上拖的图还带着网址和文字，不算。 */
const filesIn = ({ dataTransfer }: DragEvent) => [...(dataTransfer?.items ?? [])].filter(({ kind }) => kind === 'file');

export function listenForPictures({ pictures, trouble, hover }: Incoming): void {
  const input = get<HTMLInputElement>('#file-input');
  let adding = false;
  const choose = (button: string, several: boolean, more: boolean) =>
    get(button).addEventListener('click', () => {
      [input.multiple, adding] = [several, more];
      input.click();
    });
  choose('#choose', true, false);
  choose('#change', false, false);
  choose('#many', true, true);
  choose('#add', true, true);
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.value = ''; // 下次选同一个文件也算数
    if (files.length) pictures(files.map((file) => pictureOf(file)), adding);
  });

  addEventListener('dragstart', (e) => e.preventDefault()); // 页面里的字和链接不用拖
  let away = 0;
  addEventListener('dragover', (e) => {
    e.preventDefault(); // 不然浏览器会自己打开这张图，把页面换掉
    hover(Math.max(1, filesIn(e).length));
    // 停在上面不动，浏览器也会一直报。不报了，就是拖走了，或者按 Esc 不拖了
    clearTimeout(away);
    away = window.setTimeout(hover, 600, 0);
  });
  addEventListener('drop', (e) => {
    e.preventDefault();
    clearTimeout(away);
    hover(0);
    const items = filesIn(e);
    const files = items.filter((item) => !item.webkitGetAsEntry()?.isDirectory);
    const list = onlyPictures(files.flatMap((item) => item.getAsFile() ?? []));
    if (list.length) pictures(list.map((file) => pictureOf(file)), false);
    if (files.length < items.length) trouble(FOLDER);
    else if (!list.length) trouble(NO_FILE);
  });
  addEventListener('paste', (e) => {
    const list = onlyPictures([...(e.clipboardData?.files ?? [])]);
    // 从网页或截图工具里复制来的，名字都是 image.png，不如说清是粘贴的
    if (list.length) pictures(list.map((file) => pictureOf(file, file.name === 'image.png' ? t('粘贴的图片', 'Pasted picture') : file.name)), false);
    else trouble(NOTHING_COPIED);
  });
}

/** 交给浏览器解码，动图取第一帧，手机照片会按记录的方向摆正。打不开就返回原因。 */
export async function decode(file: File, name: string): Promise<ImageBitmap | Trouble> {
  try {
    return await createImageBitmap(file);
  } catch {
    try {
      return troubleWith(name, file.size, new Uint8Array(await file.slice(0, 40).arrayBuffer()));
    } catch {
      return GONE(name);
    }
  }
}
