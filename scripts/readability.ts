// 本机的图配上各种输入法设置（四个高度、四种字号、每页 3 到 9 个），每种都重新做一张，查平时打字看不看得清。
// 标准：字的对比度低于 4.5 的不超过 0.5%，按钮低于 3 的不超过 2%。
//   IME_LOOK_DIR=数据文件夹 node scripts/readability.ts [图的编号开头] [auto|light|dark] [按画布的几分之几画]
import type { Tally, Verdict } from '../src/core/check.ts';
import type { Tone } from '../src/core/recipe.ts';
import { lookData } from '../test/look-data.ts';
import { shareOut } from '../test/parallel.ts';
import { ALL_SETTINGS, type Job } from '../test/readability-worker.ts';

const data = lookData();
if (!data) throw new Error('先把 IME_LOOK_DIR 设成有 index.json 的文件夹');
const [prefix = 'u', tone = 'auto', scale = '0.4'] = process.argv.slice(2);
const jobs = Object.keys(data.pictures).filter((id) => id.startsWith(prefix)).map((picture): Job => ({ picture, tone: tone as Tone, scale: Number(scale) }));

const start = performance.now();
const found = await shareOut<Job, Verdict[]>(new URL('../test/readability-worker.ts', import.meta.url), jobs, data, 14);
const all = found.flatMap((list, i) => list.map((verdict, k) => ({ picture: jobs[i].picture, settings: ALL_SETTINGS[k], verdict })));
console.log(`${jobs.length} 张图 x ${ALL_SETTINGS.length} 种设置，用了 ${((performance.now() - start) / 1000).toFixed(0)} 秒`);

const percent = (v: number) => `${(v * 100).toFixed(2)}%`;
const summary = (list: typeof all, key: keyof Verdict) => {
  const tallies: Tally[] = list.map((r) => r.verdict[key]);
  return `${percent(tallies.reduce((sum, t) => sum + t.unclear, 0) / tallies.length)}，最差 ${Math.min(...tallies.map((t) => t.worst)).toFixed(1)}`;
};
const print = (title: string, list: typeof all) => console.log(`${title.padEnd(10)}看不清的：字 ${summary(list, 'words')}；按钮 ${summary(list, 'buttons')}；整句的最后一个词 ${summary(list, 'lastWords')}`);
print('全部', all);
for (const tier of ['small', 'medium', 'large', 'xlarge']) print(tier, all.filter((r) => r.settings.tier === tier));
for (const n of [3, 4, 5, 6, 7, 8, 9]) print(`每页 ${n} 个`, all.filter((r) => r.settings.perPage === n));
for (const size of [14, 16, 18, 20]) print(`${size} 号字`, all.filter((r) => r.settings.fontSize === size));
for (const key of ['words', 'buttons'] as const) {
  const bad = all.filter((r) => r.verdict[key].unclear > 0).sort((a, b) => b.verdict[key].unclear - a.verdict[key].unclear);
  console.log(`${key === 'words' ? '有字' : '有按钮'}看不清的 ${bad.length} 种：`, bad.slice(0, 12).map((r) => `${r.picture} ${r.settings.tier}/${r.settings.fontSize}/${r.settings.perPage} ${percent(r.verdict[key].unclear)} 最差 ${r.verdict[key].worst.toFixed(1)}`).join('；') || '没有');
}
