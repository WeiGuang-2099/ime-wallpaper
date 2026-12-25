// 网页不许联网：在网页里和后台线程里都往外发发看，确认是网页开头的规则拦下的。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { noBrowser, Screen } from './screen.ts';

const FETCH = 'fetch(url).catch(() => {})';
/** 网页里往外发的几种办法，和该由规则里的哪一项拦下。 */
const WAYS = {
  'connect-src': FETCH,
  'img-src': 'new Image().src = url',
  'script-src-elem': `document.head.append(Object.assign(document.createElement('script'), { src: url }))`,
  'style-src-elem': `document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: url }))`,
  'form-action': `Object.assign(document.body.appendChild(document.createElement('form')), { action: url }).submit()`, // 发得出去的话会换掉网页，放最后
};

describe('不许联网', { skip: noBrowser }, () => {
  /** 开在这台电脑上的一个小网站，记着收到过什么。 */
  const got: string[] = [];
  const site = createServer(({ url }, reply) => {
    got.push(url!);
    reply.writeHead(200, { 'Access-Control-Allow-Origin': '*' }).end();
  });
  let address: string;
  before(async () => {
    await once(site.listen(0, '127.0.0.1'), 'listening');
    address = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
  });
  after(() => {
    site.close();
    site.closeAllConnections();
  });

  // 找头的线程一打开网页就有。摆图的放两张图就有两个，没人回答找到了谁，它们就一直等着
  for (const [finds, whose, many] of [['models', '找头', 1], ['pretend', '摆图', 2]] as const) {
    describe(`网页里和${whose}的后台线程里`, () => {
      let s: Screen;
      before(async () => {
        s = await Screen.start(finds);
      });
      after(() => s?.close(address));

      /** 发一次。被规则拦下的，浏览器会说是哪一项。 */
      const send = (how: string, thread?: string) =>
        Promise.race([
          s.page.read<string>(`new Promise((done) => {
            addEventListener('securitypolicyviolation', ({ effectiveDirective }) => done(effectiveDirective), { once: true });
            ((url) => { ${how}; })(${JSON.stringify(address)});
          })`, thread),
          once(site, 'request').then(() => '收到了'),
          sleep(5000, '没拦下，也没收到', { ref: false }),
        ]);

      /** 打开这个网页，在后台线程里和网页里都发一遍。 */
      const sendAll = async (file: string) => {
        got.length = 0;
        await s.page.open(pathToFileURL(s.file(file)).href);
        if (finds === 'pretend') await s.page.dropFiles([s.file('人.png'), s.file('人.png')]);
        const said: { threads: string[]; page: string[] } = { threads: [], page: [] };
        for (const thread of await s.page.threads(many)) said.threads.push(await send(FETCH, thread));
        for (const how of Object.values(WAYS)) said.page.push(await send(how));
        return said;
      };

      test('发不出去，都是规则拦下的', async () => {
        assert.deepEqual(await sendAll('page/输入法壁纸.html'), { threads: Array(many).fill('connect-src'), page: Object.keys(WAYS) });
        assert.deepEqual(got, []);
      });

      test('去掉那条规则，就都发得出去', async () => {
        const html = await readFile(s.file('page/输入法壁纸.html'), 'utf8');
        await s.put('没有规则.html', html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));
        assert.deepEqual(await sendAll('没有规则.html'), { threads: Array(many).fill('收到了'), page: Object.keys(WAYS).map(() => '收到了') });
      });
    });
  }
});
