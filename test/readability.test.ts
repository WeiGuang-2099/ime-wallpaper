import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Verdict } from '../src/core/check.ts';
import { HARD_PICTURES } from './pictures.ts';
import { shareOut } from './parallel.ts';
import type { Job } from './readability-worker.ts';

test('最难的几张图，不管输入法怎么设，平时打字看不清的字不到 0.5%，按钮不到 2%', async (t) => {
  const jobs = HARD_PICTURES.flatMap((picture) => (['light', 'dark'] as const).map((tone): Job => ({ picture, tone, scale: 0.2 })));
  const found = await shareOut<Job, Verdict[]>(new URL('./readability-worker.ts', import.meta.url), jobs, undefined);
  for (const [i, { picture, tone }] of jobs.entries()) {
    await t.test(`${picture}，${tone === 'light' ? '浅色底' : '深色底'}`, () => {
      const share = (key: 'words' | 'buttons') => found[i].reduce((sum, v) => sum + v[key].unclear, 0) / found[i].length;
      assert.equal(found[i].length, 112);
      assert.ok(share('words') <= 0.005, `${(share('words') * 100).toFixed(2)}% 的字看不清`);
      assert.ok(share('buttons') <= 0.02, `${(share('buttons') * 100).toFixed(2)}% 的按钮看不清`);
    });
  }
});
