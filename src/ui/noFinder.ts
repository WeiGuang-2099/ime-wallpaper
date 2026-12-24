// 打包时没有模型文件，就用这个代替 finder.ts：不会自己认头，请用户圈。
import type { Finder } from './finder.ts';

export const openFinder = (_most: number): Finder | undefined => undefined;
