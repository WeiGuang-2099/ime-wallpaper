// 版式有没有被改动。为什么要有它、怎么更新，见 golden.ts。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureAll, readGolden } from './golden.ts';

/** 两串颜色最多差几级。不同版本的 Node 算出来的小数最后一位可能不同，取整后会差 1。 */
function apart(a: string, b: string): number {
  const read = (text: string) => text.split(' ').flatMap((c) => [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const [one, two] = [read(a), read(b)];
  assert.equal(one.length, two.length);
  return Math.max(...one.map((v, i) => Math.abs(v - two[i])));
}

test('用代码画的图做出来的成品，和存下来的一样', async (t) => {
  const golden = readGolden();
  const now = measureAll();
  assert.deepEqual(Object.keys(now), Object.keys(golden));
  for (const [name, want] of Object.entries(golden)) {
    await t.test(name, () => {
      const got = now[name];
      const near = (a: number[], b: number[], share: number) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= Math.abs(b[i]) * share + 1e-9);
      assert.ok(near(got.placement, want.placement, 1e-6), `位置变了：${got.placement.join(' ')}，原来是 ${want.placement.join(' ')}`);
      assert.deepEqual([got.base, got.whiteText], [want.base, want.whiteText], '底色变了');
      const blocks = apart(got.blocks.join(' '), want.blocks.join(' '));
      assert.ok(blocks <= 1, `有的地方颜色差了 ${blocks} 级`);
      const middle = apart(got.middle, want.middle);
      assert.ok(middle <= 2, `正中间一行有的点差了 ${middle} 级`);
      assert.ok(near(got.clear, want.clear, 0.02), `看不看得清的结果变了：${got.clear.join(' ')}，原来是 ${want.clear.join(' ')}`);
    });
  }
});
