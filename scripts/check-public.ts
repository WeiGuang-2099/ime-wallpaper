// 推送前检查。仓库是公开的，推上去就收不回来，所以每次推之前跑一遍：npm run check:public
// 查的是"这次会推上去的全部东西"：还没推的每个提交里出现过的每个文件，加上暂存区，加上提交信息和分支名。
import { execFileSync } from 'node:child_process';
import { userInfo } from 'node:os';
import { pathToFileURL } from 'node:url';

const OWNER = 'WeiGuang-2099';
const NOREPLY = '@users.noreply.github.com';
const MAX_BYTES = 400_000;

/** 不该出现在仓库里的路径。 */
const FORBIDDEN_PATHS: [RegExp, string][] = [
  [/(^|\/)testpic\//, '用户自己的图'],
  [/^docs\//, '调研、设计、计划的文档只留在本机'],
  [/\.(onnx|ort|pt|tflite|safetensors)$/i, '模型文件'],
  [/lbpcascade.*\.xml$/i, '模型文件'],
  [/\.(png|jpe?g|webp|gif|bmp|avif|heic|heif|psd|rgba?|raw|npy|npz)$/i, '图片或像素数据'],
  [/(^|\/)(node_modules|dist|tmp|screenshots)\//, '不进仓库的文件夹'],
];

/** 看过、能公开的图、模型和声明。先看过，再把 git hash-object 给的编号记在这里。内容一换，编号就对不上，要重新看。 */
export const PUBLIC_FILES: Readonly<Record<string, string>> = {
  // README 的例子：维米尔、弗里德里希和葛饰北斋的画，用它们做的候选框，还有录下来的网页
  'examples/before-after.en.webp': '95f066a1f19fbdb92d2042704ed3c8181f111ca2',
  'examples/before-after.phone.en.webp': '20d49c3fdbbe898dd4156bd6aeed1648d4e0ae96',
  'examples/before-after.phone.webp': 'dbbcf90160db78739953a740830c9d97f2193be3',
  'examples/before-after.webp': 'ec47bb0169cce1ee1db7bf92692407d08a02ee17',
  'examples/demo.en.webp': 'ff56594283756606a5d940ce1e2578aed4be8861',
  'examples/demo.webp': '8873f11ca1c9402d71044bb2e8b31f455e4a4eed',
  'examples/wanderer-from.webp': '60a9d86b4c345a63e63d3eaa7c0b961872ba8074',
  'examples/wanderer.webp': 'dd35e769e485beb64bbd8bd80695e0e594d62dfe',
  'examples/wave-from.webp': 'e913806be33449b1ce0536200fafaebb563084cc',
  'examples/wave.webp': '33cfc39065fbc97977450722ab0ff995330dd0d3',
  // 自动找头的模型，和原作者放出来的一模一样
  'models/head.onnx': '0ead6430af06969614de473bfe346ec22fc46c9d',
  'models/lbpcascade_animeface.xml': '5a973ef6a1d2a77c23adafbfbf7fbf9de00e95c6',
  'models/yunet.onnx': 'f9beb3044f3791affe1c2f0932af31927e2e4705',
  // 他们的许可证要照抄，里面有作者自己写的邮箱
  'THIRD-PARTY-NOTICES.txt': 'd300d36574904e5bd04f6a4144650e0a029b1eac',
};

const FORBIDDEN_TEXT: [RegExp, string][] = [
  [/(?<![A-Za-z])[A-Za-z]:[\\/]{1,2}(?![\\/]|Windows[\\/])[^\s"'`<>|)]+/g, '本机路径'],
  [/(?<![\w.])\/(?:Users|home)\/[\w.-]+/g, '本机路径'],
  [/(?<!\d)1[3-9]\d{9}(?!\d)/g, '像手机号'],
  [/\b(?:gh[pousr]_|github_pat_|sk-|AKIA)[A-Za-z0-9_-]{16,}/g, '像密钥'],
  [/\p{Extended_Pictographic}/gu, '图形符号'],
];
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g; // 结尾要是字母，免得把"包名@版本号"也算进来

/** id 是 git 给这份内容的编号。 */
export const isReviewed = (path: string, id: string): boolean => PUBLIC_FILES[path] === id;

export function problemsInPath(path: string): string[] {
  return FORBIDDEN_PATHS.filter(([rule]) => rule.test(path)).map(([, why]) => `${path}：${why}`);
}

export function problemsInText(where: string, text: string, privateWords: string[] = []): string[] {
  const found: string[] = [];
  for (const [rule, why] of FORBIDDEN_TEXT) {
    for (const hit of text.matchAll(rule)) found.push(`${where}：${why}（${hit[0].slice(0, 6)}...）`);
  }
  for (const hit of text.matchAll(EMAIL)) {
    if (!hit[0].endsWith(NOREPLY)) found.push(`${where}：邮箱`);
  }
  // 只说"有"，不把内容打印出来，免得又被抄进别处
  if (privateWords.some((word) => text.toLowerCase().includes(word.toLowerCase()))) found.push(`${where}：本机账户里的名字或邮箱`);
  return [...new Set(found)];
}

export function problemsInCommit(c: { hash: string; names: string[]; emails: string[]; message: string }, privateWords: string[] = []): string[] {
  const where = `提交 ${c.hash.slice(0, 7)}`;
  const found = problemsInText(where, c.message, privateWords);
  if (c.names.some((n) => n !== OWNER)) found.push(`${where}：作者不是 ${OWNER}`);
  if (c.emails.some((e) => !e.endsWith(NOREPLY))) found.push(`${where}：没有用 GitHub 的 noreply 邮箱`);
  if (/co-authored-by/i.test(c.message)) found.push(`${where}：提交说明里有 Co-Authored-By`);
  return found;
}

const git = (...args: string[]) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { maxBuffer: 1 << 28 });
const lines = (b: Buffer) => b.toString('utf8').split('\n').filter(Boolean);

function wordsOnThisComputer(): string[] {
  const read = (key: string) => {
    try {
      return git('config', '--global', key).toString('utf8').trim();
    } catch {
      return ''; // 全局没有设过，就没有要避开的
    }
  };
  const email = read('user.email');
  return [read('user.name'), email, email.split('@')[0] ?? '', userInfo().username]
    .filter((w) => w.length >= 4 && w.toLowerCase() !== OWNER.toLowerCase() && !w.endsWith(NOREPLY));
}

function main(): void {
  const words = wordsOnThisComputer();
  const hasCommit = lines(git('for-each-ref', '--format=%(refname)', 'refs/heads')).length > 0;
  const blobs = new Map<string, string>(); // 内容编号和路径 -> 路径
  for (const line of lines(git('ls-files', '--stage'))) {
    const [meta = '', path = ''] = line.split('\t');
    blobs.set(`${meta.split(' ')[1]} ${path}`, path);
  }
  const commits = hasCommit ? lines(git('rev-list', '--branches', '--not', '--remotes=origin')) : [];
  for (const hash of commits) {
    for (const line of lines(git('ls-tree', '-r', hash))) {
      const [meta = '', path = ''] = line.split('\t');
      blobs.set(`${meta.split(' ')[2]} ${path}`, path);
    }
  }

  const problems: string[] = [];
  let reviewed = 0;
  for (const [key, path] of blobs) {
    const [id = ''] = key.split(' ');
    if (isReviewed(path, id)) {
      reviewed++;
      continue;
    }
    problems.push(...problemsInPath(path));
    const data = git('cat-file', 'blob', id);
    if (data.length > MAX_BYTES) problems.push(`${path}：${Math.round(data.length / 1000)} KB，太大，先看看是什么`);
    if (data.includes(0)) problems.push(`${path}：不是文本`);
    else problems.push(...problemsInText(path, data.toString('utf8'), words));
  }
  for (const hash of commits) {
    const [an = '', ae = '', cn = '', ce = '', ...message] = git('show', '-s', '--format=%an%n%ae%n%cn%n%ce%n%B', hash).toString('utf8').split('\n');
    problems.push(...problemsInCommit({ hash, names: [an, cn], emails: [ae, ce], message: message.join('\n') }, words));
  }
  for (const branch of lines(git('for-each-ref', '--format=%(refname:short)', 'refs/heads'))) problems.push(...problemsInText(`分支名 ${branch}`, branch, words));

  if (problems.length) {
    console.error(`不能推，有 ${problems.length} 处要处理：`);
    for (const p of new Set(problems)) console.error(`  ${p}`);
    process.exitCode = 1;
  } else console.log(`可以推：查了 ${commits.length} 个还没推的提交、${blobs.size} 个文件，没有个人信息，图和模型都是看过的那 ${reviewed} 个里的。`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
