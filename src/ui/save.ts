// 存成 PNG，放进浏览器的下载文件夹。
import type { Raster } from '../core/resample.ts';
import { putPixels } from './dom.ts';

/** 照原图的名字起名，Windows 不让用的符号换成空格。 */
export const nameFor = (picture: string) => `${picture.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, ' ')}-候选框背景.png`;

/** 内存不够、存不了就返回 false。 */
export async function savePng(picture: Raster, name: string): Promise<boolean> {
  const file = await new Promise<Blob | null>((resolve) => putPixels(picture).toBlob(resolve, 'image/png'));
  if (!file) return false;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
