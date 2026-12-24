// 打包时代替 src/ui/finder.ts：什么时候认完、认到什么，都听测试的。
import type { Found } from '../../src/core/find.ts';
import type { Finder } from '../../src/ui/finder.ts';

/** 测试从 window.finding 里看认过几次、停过几次，用 answers 回答。 */
export interface Finding {
  readonly answers: ((found?: Found) => void)[];
  /** 每一次拿到的图多大。 */
  readonly sizes: number[][];
  /** 第几次是排队的，一次放很多张时才有。 */
  readonly queued: number[];
  stops: number;
}

export function openFinder(): Finder {
  const finding: Finding = { answers: [], sizes: [], queued: [], stops: 0 };
  Object.assign(window, { finding });
  const find: Finder['find'] = ({ width, height, data }) =>
    new Promise((resolve) => {
      finding.sizes.push([width, height, data.length]);
      finding.answers.push(resolve);
    });
  return {
    find,
    queue(picture) {
      finding.queued.push(finding.answers.length);
      return find(picture);
    },
    stop: () => void finding.stops++,
  };
}
