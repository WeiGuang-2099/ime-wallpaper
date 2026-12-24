import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { problemsInCommit, problemsInPath, problemsInText } from '../scripts/check-public.ts';

// 反例都拼出来写，免得这个文件自己也过不了检查
const email = ['someone', 'example.com'].join('@');
const localPath = ['D:', 'somewhere', 'a.png'].join('\\');
const homePath = ['', 'Users', 'someone', 'a.png'].join('/');
const phone = ['138', '0013', '8000'].join('');

test('图片、模型和本机文档不能进仓库', () => {
  for (const path of ['testpic/1.jpg', 'docs/plan.md', 'models/head.onnx', 'src/a.png', 'test/raw/01.rgba', 'dist/index.html']) {
    assert.equal(problemsInPath(path).length > 0, true, path);
  }
  for (const path of ['README.md', 'src/core/canvas.ts', 'index.html', 'package-lock.json', 'src/icon.svg']) {
    assert.deepEqual(problemsInPath(path), [], path);
  }
});

test('README 里的例图按内容放行，换了内容或者换了地方都要重新看', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
  const pictures = [...read('README.md').toString('utf8').matchAll(/<img src="([^"]+)"/g)].map(([, path = '']) => path);
  assert.equal(pictures.length > 0, true);
  for (const path of pictures) {
    const data = read(path);
    const id = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex'); // 和 git hash-object 算出来的一样
    assert.deepEqual(problemsInPath(path, id), [], path);
    assert.equal(problemsInPath(path, id.split('').reverse().join('')).length, 1, `${path} 换了内容`);
    assert.equal(problemsInPath(`src/${path}`, id).length, 1, `${path} 换了地方`);
    assert.equal(problemsInPath(path).length, 1, `${path} 不知道内容`);
  }
});

test('文字里的邮箱、本机路径、手机号和本机名字都要拦下', () => {
  for (const text of [email, `见 ${localPath}`, localPath.replaceAll('\\', '/'), homePath, `电话 ${phone}`, '找 Zhang San 问']) {
    assert.equal(problemsInText('a.md', text, ['zhang san']).length > 0, true, text);
  }
});

test('平常的文字和网址不误报', () => {
  const fine = [
    'https://github.com/WeiGuang-2099/ime-wallpaper',
    '1+WeiGuang-2099@users.noreply.github.com',
    'ms-settings:personalization-textinput',
    'npm install onnxruntime-web@1.31.1',
    'C:\\Windows\\Fonts',
    '画布是 3000 x 2183，文件 0.8 到 3 MB',
  ];
  for (const text of fine) assert.deepEqual(problemsInText('a.md', text, ['zhang san']), [], text);
});

test('提交的作者、邮箱和说明都要合规', () => {
  const good = { hash: 'abcdef123', names: ['WeiGuang-2099', 'WeiGuang-2099'], emails: ['1+WeiGuang-2099@users.noreply.github.com'], message: '搭好项目骨架' };
  assert.deepEqual(problemsInCommit(good), []);
  assert.equal(problemsInCommit({ ...good, names: ['Someone', 'WeiGuang-2099'] }).length, 1);
  assert.equal(problemsInCommit({ ...good, emails: [email] }).length, 1);
  assert.equal(problemsInCommit({ ...good, message: '改了\n\nCo-Authored-By: x' }).length, 1);
});
