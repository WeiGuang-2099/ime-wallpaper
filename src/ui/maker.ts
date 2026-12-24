// 把摆图、画成品的活交给后台线程，一次一张。
import type { Found } from '../core/find.ts';
import type { Raster } from '../core/resample.ts';
import MakerWorker from './maker.worker.ts?worker&inline';
import type { Made, Order } from './maker.worker.ts';
import { ODD } from './trouble.ts';

/** 几张图一起找头。每张要占六七百兆内存，电脑不够强就一张一张来。 */
export const LANES = navigator.hardwareConcurrency >= 8 && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 8 ? 2 : 1;

export interface Maker {
  /** 上一张做完了才能交下一张。 */
  make(order: Order): Promise<Made>;
  close(): void;
}

/** find 帮它在图里找头。 */
export function openMaker(find: (picture: Raster) => Promise<Found | undefined>): Maker {
  let worker = new MakerWorker();
  return {
    make: (order) =>
      new Promise((resolve) => {
        worker.onmessage = async ({ data }: MessageEvent<{ made: Made } | { picture: Raster }>) => {
          if ('made' in data) resolve(data.made);
          else worker.postMessage({ found: await find(data.picture) });
        };
        worker.onerror = () => {
          // 这个线程坏了，下一张换个新的
          worker.terminate();
          worker = new MakerWorker();
          resolve({ trouble: ODD(order.name) });
        };
        worker.postMessage({ order });
      }),
    close: () => worker.terminate(),
  };
}
