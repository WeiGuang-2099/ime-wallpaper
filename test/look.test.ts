// 正式代码做出来的图，要和用户已经认可的那一版一样。没有本机数据就跳过，见 look-data.ts。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookData, type Case, type LookData } from './look-data.ts';
import type { Difference } from './look-worker.ts';
import { shareOut } from './parallel.ts';

const data = lookData();

test('和认可过的成品逐个像素比', { skip: data ? false : '没有设 IME_LOOK_DIR，或者里面没有 index.json' }, async (t) => {
  const { cases } = data as LookData;
  const found = await shareOut<Case, Difference>(new URL('./look-worker.ts', import.meta.url), cases, data);
  const most = (key: 'largest' | 'share' | 'contrast', accepted: boolean) => Math.max(...found.filter((_, i) => (cases[i].accepted !== '') === accepted).map((d) => d[key]));
  const accepted = found.filter((_, i) => cases[i].accepted !== '');
  assert.ok(accepted.length >= 41);
  t.diagnostic(`认可过的 ${accepted.length} 张：最多差 ${most('largest', true)} 级，其中 ${accepted.filter((d) => d.share === 0).length} 张完全一样，不一样的数最多占 ${(most('share', true) * 100).toFixed(2)}%`);
  t.diagnostic(`另外加的 ${found.length - accepted.length} 张：最多差 ${most('largest', false)} 级，不一样的数最多占 ${(most('share', false) * 100).toFixed(2)}%`);

  for (const [i, { largest, share, moved, contrast, sameBase }] of found.entries()) {
    await t.test(cases[i].id, () => {
      assert.ok(moved < 0.001, `位置差了 ${moved}`);
      assert.ok(sameBase, '底色或文字颜色不一样');
      // 原型用单精度的数，这里用双精度，正好卡在两级中间的数会往不同方向取整，所以允许差 1 级，肉眼看不出来。
      // 差 2 级就说明有一步算得不一样。整片纯色正好卡在中间时，差的数会多一些，所以放宽到 5%。
      assert.ok(largest <= 1, `最多差了 ${largest} 级`);
      assert.ok(share <= 0.05, `有 ${(share * 100).toFixed(2)}% 的数不一样`);
      assert.ok(contrast < 0.01, `对比度差了 ${(contrast * 100).toFixed(2)}%`);
    });
  }
});
