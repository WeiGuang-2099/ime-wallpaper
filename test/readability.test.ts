import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HARD_PICTURES } from './pictures.ts';
import { shareOut } from './parallel.ts';
import { TIERS, type Finding, type Job } from './readability-worker.ts';

const TONES = ['light', 'dark'] as const;

test('最难的几张图，不管输入法怎么设，平时打字看不清的字不到 0.5%，按钮不到 2%', async (t) => {
  const jobs = HARD_PICTURES.flatMap((picture) => TONES.flatMap((tone) => TIERS.map((tier): Job => ({ picture, tone, tier }))));
  const all = (await shareOut<Job, Finding[]>(new URL('./readability-worker.ts', import.meta.url), jobs, undefined)).flat();
  for (const picture of HARD_PICTURES) {
    for (const tone of TONES) {
      await t.test(`${picture}，${tone === 'light' ? '浅色底' : '深色底'}`, () => {
        const found = all.filter((f) => f.picture === picture && f.tone === tone);
        const share = (key: 'words' | 'buttons') => found.reduce((sum, f) => sum + f.verdict[key].unclear, 0) / found.length;
        assert.equal(found.length, 112); // 四个高度、四种字号、每页 3 到 9 个
        assert.ok(share('words') <= 0.005, `${(share('words') * 100).toFixed(2)}% 的字看不清`);
        assert.ok(share('buttons') <= 0.02, `${(share('buttons') * 100).toFixed(2)}% 的按钮看不清`);
      });
    }
  }
});
