// 后台线程：把模型准备好，等一张图，认完交回去。一个线程只认一张，认完就关掉，占的几百兆内存才会还回去。
import * as ort from 'onnxruntime-web/wasm';
import { readCascade } from '../core/cascade.ts';
import { findSubject, type Finders } from '../core/find.ts';
import type { Raster } from '../core/resample.ts';

/** 写在网页里的几个文件，压缩过，再写成文字。 */
export type Parts = Readonly<Record<'runtime' | 'heads' | 'faces' | 'cascade', string>>;

let start: (parts: Parts) => void;
/** 图可能比模型先送到，那就等着。 */
const finders = new Promise<Parts>((resolve) => (start = resolve)).then(prepare);

addEventListener('message', async ({ data }: MessageEvent<{ parts: Parts } | { picture: Raster }>) => {
  try {
    if ('parts' in data) {
      start(data.parts);
      await finders;
    } else postMessage({ found: await findSubject(data.picture, await finders) });
  } catch (error) {
    postMessage({ trouble: String(error) });
  }
});

async function prepare(parts: Parts): Promise<Finders> {
  const [runtime, heads, faces, cascade] = await Promise.all([parts.runtime, parts.heads, parts.faces, parts.cascade].map(unpack));
  ort.env.wasm.numThreads = 1; // 从硬盘上打开的网页用不了多线程
  ort.env.wasm.wasmBinary = runtime;
  const headSession = await ort.InferenceSession.create(heads);
  const faceSession = await ort.InferenceSession.create(faces);
  return {
    cascade: readCascade(new TextDecoder().decode(cascade)),
    async heads(planes, width, height) {
      const { output0 } = await headSession.run({ images: new ort.Tensor('float32', planes, [1, 3, height, width]) });
      return output0.data as Float32Array;
    },
    async faces(planes) {
      const out = await faceSession.run({ input: new ort.Tensor('float32', planes, [1, 3, 640, 640]) });
      return Object.fromEntries(Object.entries(out).map(([name, { data }]) => [name, data as Float32Array]));
    },
  };
}

function unpack(text: string): Promise<ArrayBuffer> {
  const letters = atob(text);
  const bytes = new Uint8Array(letters.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = letters.charCodeAt(i);
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
