// 打包时代替 src/ui/finder.ts：什么时候认完、认到什么，都听测试的。
import type { Found } from '../../src/core/find.ts';
import type { Finder } from '../../src/ui/finder.ts';

/** 测试从 window.finding 里看认过几次、停过几次，用 answers 回答。 */
export interface Finding {
  readonly answers: ((found?: Found) => void)[];
  /** 最近一次拿到的图多大。 */
  size: number[];
  stops: number;
}

export function openFinder(): Finder {
  const finding: Finding = { answers: [], size: [], stops: 0 };
  Object.assign(window, { finding });
  return {
    find: ({ width, height, data }) =>
      new Promise((resolve) => {
        finding.size = [width, height, data.length];
        finding.answers.push(resolve);
      }),
    stop: () => void finding.stops++,
  };
}
