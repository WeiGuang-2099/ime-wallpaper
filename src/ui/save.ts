// 存成文件，放进浏览器的下载文件夹。
import type { Raster } from '../core/resample.ts';
import { t } from './language.ts';

/** 照原图的名字起名，Windows 不让用的符号换成空格。配白字的写在名字里，过后再用也知道字要选哪种颜色。 */
export const nameFor = (picture: string, whiteText: boolean) => `${picture.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, ' ')}${t('-候选框背景', '-ime-background')}${whiteText ? t('-白字', '-white-text') : ''}.png`;

/** 重名的后面加上 (2)、(3)。 */
export function withoutRepeats(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.map((name) => {
    let own = name;
    for (let n = 2; seen.has(own.toLowerCase()); n++) own = name.replace(/(\.[^.]*)?$/, ` (${n})$1`); // Windows 不分大小写
    seen.add(own.toLowerCase());
    return own;
  });
}

/** 内存不够、存不了就没有。 */
export async function toPng({ data, width, height }: Raster): Promise<Blob | undefined> {
  try {
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } catch {
    return undefined;
  }
}

export function download(file: Blob, name: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
