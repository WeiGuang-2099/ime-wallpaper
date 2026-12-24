// 本机的图配上各种输入法设置（四个高度、四种字号、每页 3 到 9 个），每种都重新做一张，查平时打字看不看得清。
// 标准：字的对比度低于 4.5 的不超过 0.5%，按钮低于 3 的不超过 2%。
//   IME_LOOK_DIR=数据文件夹 node scripts/readability.ts [图的编号开头] [auto|light|dark]
import type { Tally, Verdict } from '../src/core/check.ts';
import type { Tone } from '../src/core/recipe.ts';
import { lookData } from '../test/look-data.ts';
import { shareOut } from '../test/parallel.ts';
import { FONT_SIZES, PER_PAGE, TIERS, type Finding, type Job } from '../test/readability-worker.ts';

const data = lookData();
if (!data) throw new Error('先把 IME_LOOK_DIR 设成有 index.json 的文件夹');
const [prefix = 'u', tone = 'auto'] = process.argv.slice(2);
const pictures = Object.keys(data.pictures).filter((id) => id.startsWith(prefix));
const jobs = pictures.flatMap((picture) => TIERS.map((tier): Job => ({ picture, tone: tone as Tone | 'auto', tier })));

const start = performance.now();
const all = (await shareOut<Job, Finding[]>(new URL('../test/readability-worker.ts', import.meta.url), jobs, data, 14)).flat();
console.log(`${pictures.length} 张图，一共 ${all.length} 种情况，用了 ${((performance.now() - start) / 1000).toFixed(0)} 秒`);

const percent = (v: number) => `${(v * 100).toFixed(2)}%`;
const summary = (list: Finding[], key: keyof Verdict) => {
  const tallies: Tally[] = list.map((f) => f.verdict[key]);
  return `${percent(tallies.reduce((sum, t) => sum + t.unclear, 0) / tallies.length)}，最差 ${Math.min(...tallies.map((t) => t.worst)).toFixed(1)}`;
};
const print = (title: string, list: Finding[]) =>
  console.log(`${title.padEnd(10)}看不清的：字 ${summary(list, 'words')}；按钮 ${summary(list, 'buttons')}；整句的最后一个词 ${summary(list, 'lastWords')}`);
print('全部', all);
for (const tier of TIERS) print(tier, all.filter((f) => f.settings.tier === tier));
for (const n of PER_PAGE) print(`每页 ${n} 个`, all.filter((f) => f.settings.perPage === n));
for (const size of FONT_SIZES) print(`${size} 号字`, all.filter((f) => f.settings.fontSize === size));
for (const key of ['words', 'buttons'] as const) {
  const bad = all.filter((f) => f.verdict[key].unclear > 0).sort((a, b) => b.verdict[key].unclear - a.verdict[key].unclear);
  const some = bad.slice(0, 12).map(({ picture, settings: s, verdict }) => `${picture} ${s.tier}/${s.fontSize}/${s.perPage} ${percent(verdict[key].unclear)} 最差 ${verdict[key].worst.toFixed(1)}`);
  console.log(`${key === 'words' ? '有字' : '有按钮'}看不清的 ${bad.length} 种：`, some.join('；') || '没有');
}
