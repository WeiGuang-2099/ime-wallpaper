// 把图拿进来：拖、选文件、Ctrl+V。图只在这台电脑上读，不传到任何地方。
import { get } from './dom.ts';
import { FOLDER, GONE, NO_FILE, NOTHING_COPIED, troubleWith, type Trouble } from './trouble.ts';

export interface Incoming {
  picture(file: File, name: string): void;
  trouble(trouble: Trouble): void;
  /** 有东西正拖在页面上方。 */
  hover(on: boolean): void;
}

export function listenForPictures({ picture, trouble, hover }: Incoming): void {
  const input = get<HTMLInputElement>('#file-input');
  for (const button of ['#choose', '#change']) get(button).addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const [file] = input.files ?? [];
    if (file) picture(file, file.name);
    input.value = ''; // 下次选同一个文件也算数
  });

  addEventListener('dragstart', (e) => e.preventDefault()); // 页面里的字和链接不用拖
  let away = 0;
  addEventListener('dragover', (e) => {
    e.preventDefault(); // 不然浏览器会自己打开这张图，把页面换掉
    hover(true);
    // 停在上面不动，浏览器也会一直报。不报了，就是拖走了，或者按 Esc 不拖了
    clearTimeout(away);
    away = window.setTimeout(hover, 600, false);
  });
  addEventListener('drop', (e) => {
    e.preventDefault();
    clearTimeout(away);
    hover(false);
    const items = [...(e.dataTransfer?.items ?? [])];
    const files = [...(e.dataTransfer?.files ?? [])];
    const file = files.find(({ type }) => type.startsWith('image/')) ?? files[0]; // 一次只做一张
    if (items.some((item) => item.kind === 'file' && item.webkitGetAsEntry()?.isDirectory)) trouble(FOLDER);
    else if (file) picture(file, file.name);
    else trouble(NO_FILE);
  });
  addEventListener('paste', (e) => {
    const [file] = e.clipboardData?.files ?? [];
    // 从网页或截图工具里复制来的，名字都是 image.png，不如说清是粘贴的
    if (file) picture(file, file.name === 'image.png' ? '粘贴的图片' : file.name);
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
