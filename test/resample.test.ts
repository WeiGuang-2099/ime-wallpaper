// 缩放和取样要和 Pillow 一个数都不差：用户认可的图是用 Pillow 做的。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crop, enlarge, resize, warp, type Affine, type Filter } from '../src/core/resample.ts';
import { picture } from './pictures.ts';

const small = picture(7, 5, (x, y) => [0, 1, 2, 3].map((c) => (x * 37 + y * 59 + c * 83 + x * y * 11) % 256));
const hex = (bytes: Iterable<number>) => Buffer.from(Uint8Array.from(bytes)).toString('hex');

/** 上面这张 7 x 5 的图，用 Pillow 12.2 缩放出来的样子。 */
const RESIZED: Record<string, string> = {
  'box 3x2':
      '537c79779290718b996c6992b5489bae878482806e819467',
  'box 9x6':
      '0053a6f92578cb1e2578cb1e4a9df0436fc2156894e73a8db90c5fb2b90c5fb2de3184d73b8ee1346bbe11646bbe11649bee4194cb1e71c4' +
      'fb4ea1f42b7ed1242b7ed1245bae015476c91c6fb10457aab10457aaec3f92e5277acd2062b5085b9df043969df04396d82b7ed176c91c6f' +
      'b10457aab10457aaec3f92e5277acd2062b5085b9df043969df04396d82b7ed1b10457aaf74a9df0f74a9df03d90e33683d6297cc91c6fc2' +
      '0f62b5080f62b50855a8fb4eec3f92e53d90e3363d90e3368ee13487df3285d83083d62981d4277a81d4277ad22578cb',
  'bilinear 3x2':
      '628681789086708991766c8aa260869b87817c8078808671',
  'bilinear 9x6':
      '0053a6f9196cbf673588db2e52a5bf4b6fc215688cdf3285a96d4fa2c5186bbede3184d72c7fd2654b9e70596dc0536691b9698ab4475aad' +
      'd76a7dd0906aa1895e7184577c8f22755db06e5681714b7aac6952a5b57c7cae6b54a764967e5d8f85a9667e80a16d79a4624a9d8f773588' +
      'b93e5fb2bb3d90b4906faa894da089467f7f46787599566e77988870a15fb29ac01366b9c64497bf937cb28c62a79d5b9aad4093a150789a' +
      '615e8e5a4481aa3d7487da6dec3f92e57775c87061b4955aa0ba4699df3285d85771c4505db075569c9a4295d22578cb',
  'bicubic 3x2':
      '5a868375948a6e8a9373698ca95e849f85827e7e77818770',
  'bicubic 9x6':
      '004fa1ff1467c0633285f11a4fa4d1486cc8126588f72981aa6a4aa3ce036dc7e52e8bde287aea5b45a4695069dc3e5f91cc628ac23c56bb' +
      'f25e86ed8c61bd8545708e3e719e156a5bc86c467d6e3c72bd5f3bb7cc7a78c56647b95f927d558d84c25f7d81b26a7aac573ea58b811f84' +
      'c62e55bfd01e9dc99164bf8a3bad8e347b812e7475a2416e799f8d72aa55c2a3c20065bbd83c99d19183c58a48b2a8419eb83297b73d7ab0' +
      '584896512c81b6256b95ea64f73d90f06a72d8634cc59745a9c730a2e22c88db466eda3f4ec77047a6a32f9fdb1877d4',
  'lanczos 3x2':
      '58848375958c6e899372688eae5f82a183827f7d7681856e',
  'lanczos 9x6':
      '004f9dff1364b86b3682ff074e9fd04f68cb126185ff1e7da86d48a1d3006dcce8308fe12670f262439c735364f23a5386cd6881c6424cbf' +
      'f85b80f78c57d4853b6a8b3473a4196c5fdc6f3972753960d06119cdda7b74d26933cb62886f5e8484e05b7d82bb647bb04f2ca984840e84' +
      'cb2848c7e800b6e08163d57a29c18b2275891a6d7aa128737b9d9d74ae50d4a7c1006dbadc3b97d58495d37d42be9c3ba8b22ea1c5387ebf' +
      '5138a14a2589b51e6c97e765fc418bf56d69df6637d89530bcc322b5e2298cdb4561e63e3ce26c35b59e25aede0f79d7',
};

for (const [name, expected] of Object.entries(RESIZED)) {
  test(`缩放和 Pillow 一样：${name}`, () => {
    const [filter = '', size = ''] = name.split(' ');
    const [width = 0, height = 0] = size.split('x').map(Number);
    assert.equal(hex(resize(small, width, height, filter as Filter).data), expected);
  });
}

test('垫在灰底上缩放，和先贴到灰底上再缩放一样', () => {
  const on = { width: 21, height: 19, left: 6, top: 9, grey: 114 };
  const pasted = picture(on.width, on.height, (x, y) => {
    const at = ((y - on.top) * small.width + x - on.left) * 4;
    return x >= on.left && x < on.left + small.width && y >= on.top && y < on.top + small.height ? [...small.data.subarray(at, at + 3)] : [114, 114, 114];
  });
  const solid = { ...small, data: small.data.map((v, i) => (i % 4 === 3 ? 255 : v)) };
  for (const filter of ['bilinear', 'lanczos'] as const) {
    for (const [w, h] of [[9, 8], [30, 27], [21, 19]] as const) assert.equal(hex(resize(solid, w, h, filter, on).data), hex(resize(pasted, w, h, filter).data), `${filter} ${w}x${h}`);
  }
});

test('不透明的图走快的那条路，颜色和慢的一样', () => {
  const colours = ({ data }: { data: ArrayLike<number> }) => hex(Array.from(data).filter((_, i) => i % 4 !== 3));
  const alpha = (v: number) => ({ ...small, data: small.data.map((old, i) => (i === 3 ? v : i % 4 === 3 ? 255 : old)) });
  for (const [w, h] of [[3, 2], [12, 9]] as const) {
    const fast = resize(alpha(255), w, h, 'lanczos');
    assert.equal(colours(fast), colours(resize(alpha(254), w, h, 'lanczos')));
    assert.ok(fast.data.every((v, i) => i % 4 !== 3 || v === 255));
  }
});

test('大小不变时原样复制，不动原来的图', () => {
  const same = resize(small, 7, 5, 'lanczos');
  assert.deepEqual(same.data, small.data);
  assert.notEqual(same.data, small.data);
});

const turn = (20 * Math.PI) / 180;
const WARPED: [string, Affine, string][] = [
  ['不歪的', [0.8, 0, 0.3, 0, 0.9, -0.6],
      '00000000000000000000000000000000000000000000000000000000000000001267b5a53392992c4db7ca4077a16170a8ad22a1b1a06aaa' +
      '90238289ae4765a751a0a0347ba80674a8ea1da2b5636eaee20a95dbcc66a4c52f9ec52851a62b4a8698227fb8005db1f81f8af16d65d766' +
      '1a9a7b1372c9006b9aed4293cc547dc5c1145cbafc4296f56271f05b46d9773fb39321acad1379a61164b50a429cef3bc7409ec05a86d953' +
      '68da6961c8854cc1a43fa89d3b89b5346dc03e66ad5879a6'],
  ['歪 20 度的', [Math.cos(turn) * 0.9, -Math.sin(turn) * 0.9, 1.1, Math.sin(turn) * 0.9, Math.cos(turn) * 0.9, -0.7],
      '00000000307eff185cb17455b2a129abc66eabbf2374c01c669d105f000000001b73a56b50dd65389bc65794c20d92bbb96f60b286f94a7f' +
      'c47778bdb644d8af4c9ba03a957d0291f46e57ed4b66dc44489b33417b6448740f85d80867a1f7606adb2761c2134fbbc919d1c239c4a032' +
      'c18f29ba7937b07261b14d5acf3762c88e2e2c87e81d7ae18899ce8179c55f72dc3187d52a76f123000000000000000000000000ca449fc3' +
      '229ce91b0000000000000000000000000000000000000000'],
];

for (const [name, matrix, expected] of WARPED) {
  test(`铺到画布上和 Pillow 一样：${name}`, () => {
    const read = warp(small, matrix, 8, false);
    const line = new Float32Array(8 * 4);
    const got = Array.from({ length: 6 }, (_, y) => {
      read(y, line);
      return Array.from(line, (v, i) => (i % 4 === 3 ? Math.round(v * 255) : v));
    });
    assert.equal(hex(got.flat()), expected);
  });
}

test('铺的时候可以跳过左边几列，也可以不管图自己的透明度', () => {
  const matrix: Affine = [0.8, 0, 0.3, 0, 0.9, 0.2];
  const all = new Float32Array(8 * 4);
  const some = new Float32Array(8 * 4);
  warp(small, matrix, 8, true)(2, all);
  warp(small, matrix, 8, true, 3)(2, some);
  assert.deepEqual([...some.subarray(12)], [...all.subarray(12)]);
  assert.ok(some.subarray(0, 12).every((v) => v === 0));
  assert.ok(all.every((v, i) => i % 4 !== 3 || v === 1));
});

test('放大浮点数和 Pillow 一样', () => {
  const data = new Float32Array(7 * 5 * 3);
  for (let i = 0; i < 7 * 5; i++) data.fill((small.data[i * 4] ?? 0) / 7, i * 3, i * 3 + 3);
  const read = enlarge(data, 7, 5, 9, 8);
  const line = new Float32Array(9 * 3);
  const got = [0, 3, 7].flatMap((y) => {
    read(y, line);
    return Array.from(line).filter((_, i) => i % 3 === 0);
  });
  const expected = [-0.8513, 2.534, 6.8651, 10.8883, 14.9114, 18.7577, 24.4558, 30.1083, 33.3057, 13.8475, 18.8495, 28.4605, 29.6372, 11.4196, 17.6004, 18.9382, 21.3249, 27.1257, 35.6234, 14.625, 10.4401, 24.6446, 32.8028, 9.3406, 11.1228, 24.3787, 31.838];
  got.forEach((v, i) => assert.ok(Math.abs(v - (expected[i] ?? NaN)) < 1e-3, `第 ${i} 个：${v}`));
});

test('剪到图外面的地方是全黑、全透明', () => {
  const part = crop(small, 5, -1, 9, 2);
  assert.deepEqual([part.width, part.height], [4, 3]);
  assert.ok(part.data.subarray(0, 16).every((v) => v === 0));
  assert.deepEqual([...part.data.subarray(16, 24)], [...small.data.subarray(5 * 4, 7 * 4)]);
  assert.ok(part.data.subarray(24, 32).every((v) => v === 0));
});
