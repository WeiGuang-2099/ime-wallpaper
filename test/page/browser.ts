// 用电脑上已经装好的 Edge 或 Chrome 打开网页，真的点、拖、按键。
// 浏览器藏在后台，用自己的临时资料夹，碰不到平时用的那个。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { env } = process;
const onWindows = [env['ProgramFiles(x86)'], env['ProgramFiles'], env['LOCALAPPDATA']].flatMap((folder) =>
  folder ? [`${folder}/Microsoft/Edge/Application/msedge.exe`, `${folder}/Google/Chrome/Application/chrome.exe`] : [],
);

/** 没找到浏览器就是 undefined。也可以用环境变量 IME_BROWSER 指定一个。 */
export const browserPath = [
  env['IME_BROWSER'],
  ...onWindows,
  '/usr/bin/google-chrome',
  '/usr/bin/microsoft-edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((path) => path && existsSync(path));

export type Point = readonly [x: number, y: number];
type Reply = { id?: number; method?: string; result?: any; error?: { message: string }; params?: any; sessionId?: string };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const KEYS: Record<string, number> = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46 };

export class Page {
  /** 网页和后台线程自己报的错，还有被网页开头的规则拦下的东西。 */
  readonly errors: string[] = [];
  /** 关网页、换网页以前，它拦着问了几次。都当用户说要走。 */
  asked = 0;
  readonly #waiting = new Map<number, (reply: Reply) => void>();
  readonly #threads = new Set<string>();
  readonly #socket: WebSocket;
  readonly #close: () => Promise<void>;
  #last = 0;
  #chooserOpened?: (chooser: { mode: string; backendNodeId: number }) => void;

  private constructor(socket: WebSocket, close: () => Promise<void>) {
    this.#socket = socket;
    this.#close = close;
    socket.onmessage = ({ data }) => {
      const reply = JSON.parse(String(data)) as Reply;
      if (reply.id !== undefined) this.#waiting.get(reply.id)?.(reply);
      else if (reply.method === 'Runtime.exceptionThrown') this.errors.push(reply.params.exceptionDetails.exception?.description ?? reply.params.exceptionDetails.text);
      else if (reply.method === 'Log.entryAdded' && reply.params.entry.level === 'error' && ['security', 'worker'].includes(reply.params.entry.source)) this.errors.push(reply.params.entry.text);
      else if (reply.method === 'Target.attachedToTarget') this.send('Debugger.enable', {}, reply.params.sessionId).catch(() => {}); // 可能刚开就关了
      else if (reply.method === 'Debugger.scriptParsed' && reply.params.url.startsWith('blob:')) this.#threads.add(reply.sessionId!);
      else if (reply.method === 'Target.detachedFromTarget') this.#threads.delete(reply.params.sessionId);
      else if (reply.method === 'Page.fileChooserOpened') this.#chooserOpened?.(reply.params);
      else if (reply.method === 'Page.javascriptDialogOpening') {
        this.asked++;
        void this.send('Page.handleJavaScriptDialog', { accept: true });
      }
    };
  }

  static async start(url: string, width = 1707, height = 904): Promise<Page> {
    if (!browserPath) throw new Error('没找到浏览器');
    const profile = await mkdtemp(join(tmpdir(), 'ime-page-'));
    const child = spawn(browserPath, ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    const gone = new Promise<void>((resolve) => child.once('exit', () => resolve()));
    const close = async () => {
      child.kill();
      await gone;
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    };
    try {
      const address = await new Promise<string>((resolve, reject) => {
        let said = '';
        child.stderr.on('data', (part) => {
          said += part;
          const found = /DevTools listening on ws:\/\/([^/\s]+)/.exec(said);
          if (found) resolve(found[1]);
        });
        void gone.then(() => reject(new Error(`浏览器没起来：${said}`)));
      });
      const tabs = (await (await fetch(`http://${address}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
      const socket = new WebSocket(tabs.find((tab) => tab.type === 'page')!.webSocketDebuggerUrl);
      await new Promise((resolve) => (socket.onopen = resolve));
      const page = new Page(socket, close);
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Log.enable');
      await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); // 图不用滑过去，直接到位
      await page.resize(width, height);
      await page.open(url);
      return page;
    } catch (error) {
      await close();
      throw error;
    }
  }

  async close(): Promise<void> {
    this.#socket.close();
    await this.#close();
  }

  /** thread 是哪个后台线程，不写就是网页。 */
  async send(method: string, params: object = {}, thread?: string): Promise<any> {
    const id = ++this.#last;
    const { result, error } = await new Promise<Reply>((resolve) => {
      this.#waiting.set(id, resolve);
      this.#socket.send(JSON.stringify({ id, method, params, sessionId: thread }));
    });
    this.#waiting.delete(id);
    if (error) throw new Error(`${method}: ${error.message}`);
    return result;
  }

  async open(url: string): Promise<void> {
    await this.send('Page.navigate', { url });
    await this.until(`document.readyState === 'complete'`);
  }

  /** 浏览器想要哪几种语言，先要的在前，像 'en-US,en'。下次打开网页起算数。 */
  async prefer(languages: string): Promise<void> {
    await this.send('Emulation.setUserAgentOverride', { userAgent: await this.read('navigator.userAgent'), acceptLanguage: languages });
  }

  resize(width: number, height: number, deviceScaleFactor = 1): Promise<void> {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
  }

  /** 网页开着的后台线程，等到有 many 个。代码加载好了的才算，早一步在里面算东西，浏览器会崩。 */
  async threads(many: number): Promise<string[]> {
    await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    for (let i = 0; i < 500 && this.#threads.size < many; i++) await sleep(20);
    return [...this.#threads];
  }

  /** 在网页里算一个式子，可以带 await。写了 thread 就在那个后台线程里算。 */
  async read<T = any>(expression: string, thread?: string): Promise<T> {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression: `(async () => (${expression}))()`, returnByValue: true, awaitPromise: true }, thread);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  /** 等到这个式子成立。 */
  async until(expression: string, patience = 10_000): Promise<void> {
    const end = Date.now() + patience;
    while (!(await this.read<boolean>(expression).catch(() => false))) {
      if (Date.now() > end) throw new Error(`等了 ${patience / 1000} 秒也没等到：${expression}`);
      await sleep(20);
    }
  }

  /** 元素正中间在屏幕的哪儿。 */
  async middle(selector: string): Promise<Point> {
    return this.read(`(() => {
      const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
      if (!box.width) throw new Error('看不见 ' + ${JSON.stringify(selector)});
      return [box.left + box.width / 2, box.top + box.height / 2];
    })()`);
  }

  async #mouse(type: string, [x, y]: Point, more: object = {}): Promise<void> {
    await this.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
  }

  async click(where: string | Point): Promise<void> {
    const at = typeof where === 'string' ? await this.middle(where) : where;
    await this.#mouse('mouseMoved', at, { button: 'none', buttons: 0 });
    await this.#mouse('mousePressed', at);
    await this.#mouse('mouseReleased', at);
  }

  /** 按住拖，慢慢地走。held 在松手以前做。 */
  async drag(from: string | Point, right: number, down: number, held?: () => Promise<unknown>): Promise<void> {
    const [x, y] = typeof from === 'string' ? await this.middle(from) : from;
    await this.#mouse('mouseMoved', [x, y], { button: 'none', buttons: 0 });
    await this.#mouse('mousePressed', [x, y]);
    for (let i = 1; i <= 8; i++) await this.#mouse('mouseMoved', [x + (right * i) / 8, y + (down * i) / 8]);
    await held?.();
    await this.#mouse('mouseReleased', [x + right, y + down]);
  }

  /** 滚轮往上是负的。 */
  async wheel(where: string, amount: number): Promise<void> {
    await this.#mouse('mouseWheel', await this.middle(where), { deltaX: 0, deltaY: amount, button: 'none', buttons: 0 });
  }

  async press(key: string, times = 1): Promise<void> {
    const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
    for (let i = 0; i < times; i++) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, windowsVirtualKeyCode: code, ...(key.length === 1 ? { text: key } : key === 'Enter' ? { text: '\r' } : {}) });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code });
    }
  }

  async undo(): Promise<void> {
    for (const type of ['keyDown', 'keyUp']) await this.send('Input.dispatchKeyEvent', { type, key: 'z', windowsVirtualKeyCode: 90, modifiers: 2 });
  }

  /** 点一个按钮，在打开的窗口里选这几个文件。返回的是那个窗口能不能一次选很多个。 */
  async choose(button: string, files: readonly string[]): Promise<boolean> {
    await this.send('Page.setInterceptFileChooserDialog', { enabled: true });
    const opened = new Promise<{ mode: string; backendNodeId: number }>((resolve) => (this.#chooserOpened = resolve));
    await this.click(button);
    const { mode, backendNodeId } = await opened;
    await this.send('DOM.setFileInputFiles', { files, backendNodeId });
    return mode === 'selectMultiple';
  }

  /** 把硬盘上的文件拖进来，和从资源管理器里拖一样。held 在松手以前做。 */
  async dropFiles(files: readonly string[], held?: () => Promise<unknown>): Promise<void> {
    const where = { x: 300, y: 200, data: { items: [], files, dragOperationsMask: 1 } };
    for (const type of ['dragEnter', 'dragOver']) await this.send('Input.dispatchDragEvent', { type, ...where });
    await held?.();
    await this.send('Input.dispatchDragEvent', { type: 'drop', ...where });
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  }
}
