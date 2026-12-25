// 用户的输入法设置，记在浏览器里，下次打开不用再选。
import type { Tier, WindowSettings } from '../core/windowModel.ts';

const KEY = 'ime-wallpaper.settings';
const USUAL: WindowSettings = { tier: 'medium', fontSize: 16, perPage: 7 };
const TIERS: readonly Tier[] = ['small', 'medium', 'large', 'xlarge'];

/** 存的东西可能是旧版本留下的，或者被改过，一项一项地核对。 */
export function checkedSettings(saved: unknown): WindowSettings {
  if (typeof saved !== 'object' || saved === null) return USUAL;
  const { tier, fontSize, perPage } = saved as Record<string, unknown>;
  return {
    tier: TIERS.find((t) => t === tier) ?? USUAL.tier,
    fontSize: [14, 16, 18, 20].find((v) => v === fontSize) ?? USUAL.fontSize,
    perPage: [3, 4, 5, 6, 7, 8, 9].find((v) => v === perPage) ?? USUAL.perPage,
  };
}

export function readSettings(): WindowSettings {
  try {
    return checkedSettings(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return USUAL; // 浏览器不让存，或者存坏了
  }
}

/** 系统的"文本大小"不记，每次打开都重新看。 */
export function saveSettings({ tier, fontSize, perPage }: WindowSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ tier, fontSize, perPage }));
  } catch {
    // 存不了就算了，下次再选一遍
  }
}
