// 用真的模型认头，在真的浏览器里走一遍。没装 Edge 或 Chrome 的电脑上跳过。
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { sky, withPerson } from '../pictures.ts';
import { HEAD, near, noBrowser, Screen } from './screen.ts';

describe('真的模型', { skip: noBrowser }, () => {
  let s: Screen;
  before(async () => {
    s = await Screen.start('models');
  });
  after(() => s?.close());

  test('从硬盘上打开就能认，认的时候页面不卡', async () => {
    await s.open('人.png');
    assert.equal(await s.phase(), 'finding');
    // 认的时候，两次重画之间最多隔多久。模型要是跑在页面里，一卡就是两三秒
    const longest = await s.page.read<number>(`new Promise((done) => {
      let [last, most] = [performance.now(), 0];
      const watch = (now) => {
        [last, most] = [now, Math.max(most, now - last)];
        document.querySelector('main').dataset.phase === 'finding' ? requestAnimationFrame(watch) : done(most);
      };
      requestAnimationFrame(watch);
    })`);
    assert.ok(longest < 700, `最久隔了 ${longest} 毫秒`);
    await s.still();
    assert.equal(await s.text('#told'), '认到 1 个人');
    const { x, y, radius } = await s.ring();
    near(x, HEAD.x, 0.4 * HEAD.radius);
    near(y, HEAD.y, 0.4 * HEAD.radius);
    near(radius, HEAD.radius, 0.4 * HEAD.radius);
  });

  test('一次放很多张，也都认得到', async () => {
    await s.put('又一个.png', withPerson(sky(700, 900, [90, 150, 200], [150, 190, 235]), { x: 350, y: 300, radius: 90 }).picture);
    await s.openAll('人.png', '又一个.png', '人.png');
    await s.page.until(`document.querySelector('#said').textContent.startsWith('3 张都摆好了')`, 90_000);
    for (const name of ['人.png', '又一个.png']) near((await s.face(`.open[title="${name}"] .pic canvas`)).x, 0.795, 0.02, name);
  });

  test('别人的声明和 AGPL 全文跟着网页走', async () => {
    const notices = await s.page.read<string>(`document.querySelector('#notices').textContent`);
    for (const part of ['anime_head_detection', 'Copyright (c) 2020 Shiqi Yu', 'Copyright (C) 2011 by nagadomi', 'Copyright (c) Microsoft Corporation', 'GNU AFFERO GENERAL PUBLIC LICENSE']) {
      assert.ok(notices.includes(part), part);
    }
  });
});
