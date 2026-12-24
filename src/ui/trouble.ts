// 图片打不开时怎么说：是什么问题，怎么办。
export interface Trouble {
  readonly title: string;
  readonly lines: readonly string[];
}

const GOOD = 'JPG、PNG、WebP、AVIF、GIF、BMP 都行。';
const text = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

/** 不看文件名，看文件开头是什么。 */
function kindOf(bytes: Uint8Array): 'heic' | 'unreadable' | 'picture' | 'other' {
  if (text(bytes, 4, 8) === 'ftyp') {
    // 苹果手机的照片。AVIF 也是这种外壳，但浏览器认得
    const brands = text(bytes, 8, 40);
    if (/avi[fs]/.test(brands)) return 'picture';
    return /hei[cxms]|hev[cxms]|mif1|msf1/.test(brands) ? 'heic' : 'other';
  }
  const start = text(bytes, 0, 4);
  // PSD、TIFF 和相机的原片、SVG
  if (start === '8BPS' || start === 'II*\0' || start === 'MM\0*' || start === 'II+\0' || /^\s*<(\?xml|svg)/i.test(text(bytes, 0, 16))) return 'unreadable';
  const known = start === '\x89PNG' || start === 'GIF8' || (start === 'RIFF' && text(bytes, 8, 12) === 'WEBP') || start.startsWith('BM') || start.startsWith('\xff\xd8');
  return known ? 'picture' : 'other';
}

/** 浏览器说打不开的文件。bytes 是文件开头的几十个字节。 */
export function troubleWith(name: string, size: number, bytes: Uint8Array): Trouble {
  if (size === 0) return { title: `${name} 是空的`, lines: ['文件里什么都没有，多半是没下载完。重新存一次再拖进来。'] };
  switch (kindOf(bytes)) {
    case 'heic':
      return { title: `${name} 打不开`, lines: ['这是手机存照片用的 HEIC 格式，浏览器读不了。换成 JPG 或 PNG 就行。', '省事的办法：在手机上打开这张照片，截个图，把截图发过来。'] };
    case 'unreadable':
      return { title: `${name} 打不开`, lines: ['浏览器读不了这种格式。先用看图或画图软件另存成 JPG 或 PNG。'] };
    case 'picture':
      return { title: `${name} 打不开`, lines: ['文件坏了，没下载完，或者图实在太大。重新存一次，或者换一张。'] };
    default:
      return { title: `${name} 不是图片`, lines: [GOOD] };
  }
}

export const FOLDER: Trouble = { title: '这是一个文件夹', lines: ['网页读不了整个文件夹。打开它，按 Ctrl+A 全选，再一起拖进来。'] };
export const TOO_MANY = (most: number, left: number): Trouble => ({ title: `一次最多放 ${most} 张`, lines: [`多出来的 ${left} 张没放进来。先导出这一批，再放下一批。`] });
export const NO_FILE: Trouble = { title: '没有拿到图片', lines: ['网页上的图不能直接拖。在图上点右键，选“复制图像”，再回到这里按 Ctrl+V。'] };
export const NOTHING_COPIED: Trouble = { title: '剪贴板里没有图片', lines: ['先在图上点右键，选“复制图像”，再回到这里按 Ctrl+V。'] };
export const GONE = (name: string): Trouble => ({ title: `读不到 ${name}`, lines: ['它可能被挪走了，或者正被别的程序占着。'] });
export const ALL_CLEAR = (name: string): Trouble => ({ title: `${name} 是全透明的`, lines: ['里面没有东西可以放。换一张图。'] });
export const ODD = (name: string): Trouble => ({ title: `${name} 没做出来`, lines: ['出了点意外。重新放一次，还不行就换一张。'] });
export const TOO_LARGE = (name: string): Trouble => ({ title: `${name} 太大了`, lines: ['内存不够，放不下。先用看图或画图软件把它缩小，最长边 6000 像素就足够了。'] });
