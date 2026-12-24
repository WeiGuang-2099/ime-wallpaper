import { defineConfig, type Plugin } from 'vite';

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

export default defineConfig({
  base: './',
  build: { modulePreload: false },
  plugins: [oneFile('输入法壁纸.html')],
});
