// 在图里找头。模型要算几秒，在页面里算会卡住，所以交给后台线程。
import type { Found } from '../core/find.ts';
import type { Raster } from '../core/resample.ts';
import FinderWorker from './finder.worker.ts?worker&inline';

export interface Finder {
  /** 认一张图。认不了（浏览器太旧、内存不够）就是空的。又叫一次的话，上一次就停下，不再有回音。 */
  find(picture: Raster): Promise<Found | undefined>;
  stop(): void;
}

/** 一个后台线程只认一张图。answer 是它的回音，出了错也算，那就是空的。 */
interface Helper {
  readonly worker: Worker;
  readonly answer: Promise<Found | undefined>;
}

/** 没有模型文件时，打包会换成 noFinder.ts，页面就和以前一样自己圈。 */
export function openFinder(): Finder | undefined {
  // 模型写在网页的最后面，等整个网页读完才有
  const parts = new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve();
    else addEventListener('load', () => resolve(), { once: true });
  }).then(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('script[data-part]')].map((e) => [e.dataset['part'], e.textContent])));

  /** 先开一个准备着，图一来就能认。同一时间只有一个，不然两个抢着算，都慢。 */
  const prepare = (): Helper => {
    const worker = new FinderWorker();
    void parts.then((ready) => setTimeout(() => worker.postMessage({ parts: ready }))); // 十几兆，等页面先把手上的画完再送
    const answer = new Promise<Found | undefined>((resolve) => {
      worker.addEventListener('message', ({ data: { found, trouble } }) => {
        if (trouble) console.warn(`认不了头：${trouble}`);
        resolve(found);
      });
      worker.addEventListener('error', () => resolve(undefined));
    });
    return { worker, answer };
  };
  let waiting = prepare();
  let working: Helper | undefined;
  const stop = () => {
    if (!working) return;
    working.worker.terminate();
    working = undefined;
    waiting = prepare();
  };

  return {
    stop,
    async find({ width, height, data }) {
      stop();
      const helper = (working = waiting);
      const copy = data.slice();
      helper.worker.postMessage({ picture: { width, height, data: copy } }, [copy.buffer]); // 马上送出去，页面接着画第一版
      const found = await helper.answer;
      if (working === helper) stop();
      return found;
    },
  };
}
