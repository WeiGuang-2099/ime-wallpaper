import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

/** 把活分给几个线程，结果按原来的次序交回来。file 是线程里跑的文件，它拿到 { jobs, shared }，交回同样多个结果。 */
export async function shareOut<Job, Result>(file: URL, jobs: readonly Job[], shared: unknown, most = 8): Promise<Result[]> {
  const threads = Math.max(1, Math.min(most, jobs.length, availableParallelism() - 2));
  const parts = await Promise.all(
    Array.from({ length: threads }, (_, i) => {
      const worker = new Worker(file, { workerData: { jobs: jobs.filter((_, k) => k % threads === i), shared } });
      return new Promise<Result[]>((resolve, reject) => {
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', () => reject(new Error(`${file.pathname} 没有交回结果就结束了`)));
      });
    }),
  );
  return jobs.map((_, k) => parts[k % threads][Math.floor(k / threads)]);
}
