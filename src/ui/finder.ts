// 在图里找头。模型要算几秒，在页面里算会卡住，所以交给后台线程。
import type { Found } from '../core/find.ts';
import type { Raster } from '../core/resample.ts';
import FinderWorker from './finder.worker.ts?worker&inline';

export interface Finder {
  /** 认正在改的这一张，排在最前面。认不了（浏览器太旧、内存不够）就是空的。又叫一次的话，上一次就停下，不再有回音。 */
  find(picture: Raster): Promise<Found | undefined>;
  stop(): void;
  /** 一次放很多张时，一张张排队认。 */
  queue(picture: Raster): Promise<Found | undefined>;
}

interface Job {
  readonly picture: Raster;
  readonly done: (found: Found | undefined) => void;
}

/** 一个后台线程，和它手上的活。 */
interface Helper {
  readonly worker: Worker;
  job: Job | undefined;
}

/** 闲下来过这么久，就把用过的线程关掉，占的几百兆内存才会还回去。一张接一张的时候不关，准备模型就要好几秒。 */
const IDLE = 3000;

/** most 是最多几张一起认。没有模型文件时，打包会换成 noFinder.ts，页面就请用户自己圈。 */
export function openFinder(most: number): Finder | undefined {
  // 模型写在网页的最后面，等整个网页读完才有
  const parts = new Promise<void>((resolve) => {
    if (document.readyState === 'complete') resolve();
    else addEventListener('load', () => resolve(), { once: true });
  }).then(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('script[data-part]')].map((e) => [e.dataset['part'], e.textContent])));

  let helpers: Helper[] = [];
  const line: Job[] = [];
  let urgent: Job | undefined;
  let resting = 0;

  const prepare = (): Helper => {
    const worker = new FinderWorker();
    const helper: Helper = { worker, job: undefined };
    void parts.then((ready) => setTimeout(() => worker.postMessage({ parts: ready }))); // 十几兆，等页面先把手上的画完再送
    const answer = (found?: Found) => {
      const { job } = helper;
      helper.job = undefined;
      job?.done(found);
      work();
    };
    worker.addEventListener('message', ({ data: { found, trouble } }) => {
      if (trouble) console.warn(`认不了头：${trouble}`);
      answer(found);
    });
    worker.addEventListener('error', () => {
      close(helper);
      answer();
    });
    helpers.push(helper);
    return helper;
  };
  const close = (helper: Helper) => {
    helper.worker.terminate();
    helpers = helpers.filter((other) => other !== helper);
  };

  const work = () => {
    clearTimeout(resting);
    while (line.length) {
      const helper = helpers.find(({ job }) => !job) ?? (helpers.length < most ? prepare() : undefined);
      if (!helper) return;
      helper.job = line.shift()!;
      const { width, height, data } = helper.job.picture;
      const copy = data.slice();
      helper.worker.postMessage({ picture: { width, height, data: copy } }, [copy.buffer]); // 马上送出去，页面接着画第一版
    }
    if (helpers.some(({ job }) => job)) return;
    resting = window.setTimeout(() => {
      helpers.forEach(close);
      prepare(); // 换一个新的准备着，下一张来了马上能认
    }, IDLE);
  };

  const stop = () => {
    const helper = helpers.find(({ job }) => job && job === urgent);
    const waiting = line.findIndex((job) => job === urgent);
    if (waiting >= 0) line.splice(waiting, 1);
    urgent = undefined;
    if (!helper) return;
    close(helper);
    if (!helpers.length) prepare();
    work();
  };
  prepare();

  return {
    stop,
    find(picture) {
      stop();
      return new Promise((resolve) => {
        const job: Job = { picture, done: resolve };
        urgent = job;
        line.unshift(job);
        work();
      });
    },
    queue: (picture) =>
      new Promise((done) => {
        line.push({ picture, done });
        work();
      }),
  };
}
