// 原图在页面上摆哪儿。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { above, beside, whole } from '../src/ui/scene.ts';

const ROOMS = [[1707, 904], [1366, 625], [2560, 1300], [1100, 700]].map(([width, height]) => ({ width, height }));
const PICTURES = [[1600, 900], [900, 1600], [1000, 1000], [3840, 1200], [600, 3000], [120, 90]].map(([width, height]) => ({ width, height }));
const FOCUS = [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.4 }, { x: 0.95, y: 0.9 }];
const each = (check: (picture: (typeof PICTURES)[0], room: (typeof ROOMS)[0], at: (typeof FOCUS)[0]) => void) => {
  for (const picture of PICTURES) for (const room of ROOMS) for (const at of FOCUS) check(picture, room, at);
};

test('不管哪种图、多大的窗口，都不变形，都贴着右边；最该看的地方露在外面', () => {
  each((picture, room, at) => {
    const words = Math.min(850, room.width * 0.62);
    const place = beside(picture, room, words, at);
    const what = JSON.stringify([picture, room, at, place.left, place.top]);
    assert.ok(Math.abs(place.width / place.height - picture.width / picture.height) < 1e-6, what);
    assert.ok(place.left + place.width >= room.width - 1e-6, `右边空着 ${what}`);
    if (place.height >= room.height) assert.ok(place.top <= 1e-6 && place.top + place.height >= room.height - 1e-6, `上下空着 ${what}`);
    const [x, y] = [place.left + at.x * place.width, place.top + at.y * place.height];
    assert.ok(x >= words - 1 && x <= room.width && y >= 0 && y <= room.height, `看不见 ${what}`);
  });
});

test('看整张图：全在里面，摆在正中间，小图也不放得太大', () => {
  each((picture, room) => {
    const { left, top, width, height, mask } = whole(picture, room);
    assert.ok(left >= 0 && top >= 0 && left + width <= room.width && top + height <= room.height);
    assert.ok(Math.abs(left - (room.width - width) / 2) < 1e-6);
    assert.ok(height <= picture.height * 2 + 1e-6);
    assert.equal(mask, 'none');
  });
});

test('窗口窄：上面一块全铺满', () => {
  each((picture, _, at) => {
    const room = { width: 700, height: 390 };
    const { left, top, width, height } = above(picture, room, at);
    assert.ok(left <= 1e-6 && top <= 1e-6 && left + width >= room.width - 1e-6 && top + height >= room.height - 1e-6);
  });
});
