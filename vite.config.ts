import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** 自动认头要用的文件。 */
const PARTS = {
  runtime: at('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm'),
  heads: at('models/head.onnx'),
  faces: at('models/yunet.onnx'),
  cascade: at('models/lbpcascade_animeface.xml'),
};

/** 这些都是别人的东西，他们的声明和 AGPL 全文要跟着网页一起走。 */
const NOTICES = [at('THIRD-PARTY-NOTICES.txt'), at('LICENSE')];

/** 把模型和跑模型的程序压缩后写在网页最后面。从硬盘上打开的网页读不了旁边的文件，只能这样带着。 */
function withModels(): Plugin {
  const written = (file: string) => gzipSync(readFileSync(file), { level: 9 }).toString('base64');
  let tags: HtmlTagDescriptor[] | undefined; // 压一遍要一两秒，开发时每刷新一次都压就太慢了
  return {
    name: 'with-models',
    transformIndexHtml: {
      order: 'post',
      handler: () =>
        (tags ??= [
          { tag: 'script', attrs: { type: 'text/plain', id: 'notices' }, children: NOTICES.map((file) => readFileSync(file, 'utf8')).join('\n\n'), injectTo: 'body' },
          ...Object.entries(PARTS).map(([name, file]): HtmlTagDescriptor => ({ tag: 'script', attrs: { type: 'text/plain', 'data-part': name }, children: written(file), injectTo: 'body' })),
        ]),
    },
  };
}

/** 跑模型的程序已经写在网页里了，不要再多打包一份。 */
function withoutRuntimeFile(): Plugin {
  const link = 'new URL("ort-wasm-simd-threaded.wasm",import.meta.url).href';
  return {
    name: 'without-runtime-file',
    enforce: 'pre',
    transform: (code, id) => (id.includes('onnxruntime-web') && code.includes(link) ? code.replaceAll(link, '""') : undefined),
  };
}

/**
 * 让浏览器自己禁止网页联网：只许用网页里带着的东西。以后不小心引入了会联网的库，也发不出去。
 * 跳去别的网页和 WebRTC 它管不到。
 * 代码和样式都写在网页里，跑模型的程序是 wasm，图标和猫是 data: 的图，后台线程是 blob: 的。
 */
const RULE = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; worker-src blob:; form-action 'none'; base-uri 'none'";

/** 打包成一个 HTML，双击就能用。从硬盘上打开的网页读不了旁边的 JS 文件，所以全写进网页里。 */
function oneFile(name: string): Plugin {
  return {
    name: 'one-file',
    enforce: 'post',
    apply: 'build',
    generateBundle(_, bundle) {
      const page = bundle['index.html'];
      if (page?.type !== 'asset') throw new Error('没有打包出 index.html');
      let html = String(page.source);
      const put = (tag: RegExp, text: string) => {
        if (!tag.test(html)) throw new Error(`网页里没有 ${tag}`);
        html = html.replace(tag, () => text);
      };
      // 开发时不写，不然改了代码网页不会自己刷新，那要用 WebSocket
      put(/<meta charset="utf-8" \/>/, `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${RULE}" />`);
      for (const [file, part] of Object.entries(bundle)) {
        if (part === page) continue;
        const at = `"\\./${file.replaceAll('.', '\\.')}"[^>]*>`;
        // 代码里要是有 </script，网页会以为到头了
        if (part.type === 'chunk') put(new RegExp(`<script[^>]*src=${at}</script>`), `<script type="module">${part.code.replaceAll('</script', '<\\/script')}</script>`);
        else if (file.endsWith('.css')) put(new RegExp(`<link[^>]*href=${at}`), `<style>${String(part.source)}</style>`);
        else throw new Error(`${file} 还没有写进网页`);
        delete bundle[file];
      }
      delete bundle['index.html'];
      this.emitFile({ type: 'asset', fileName: name, source: html });
    },
  };
}

/** mode 写成 by-hand，就是有模型也不带，和没有模型时一样。 */
export default defineConfig(({ mode }) => {
  const missing = Object.values(PARTS).filter((file) => !existsSync(file));
  const finds = mode !== 'by-hand' && missing.length === 0;
  return {
    base: './',
    build: { modulePreload: false },
    resolve: { alias: finds ? [] : [{ find: /^.*\/finder\.ts$/, replacement: at('src/ui/noFinder.ts') }] },
    // 从硬盘上打开的网页开不了模块式的后台线程，要打包成老式的
    worker: { format: 'iife', plugins: () => [withoutRuntimeFile()] },
    plugins: [withoutRuntimeFile(), oneFile('输入法壁纸.html'), ...(finds ? [withModels()] : [])],
  };
});
