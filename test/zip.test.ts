// 几张图装进一个压缩包。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32 as known } from 'node:zlib';
import { crc32, zip } from '../src/ui/zip.ts';

test('校验码和别人算的一样', () => {
  for (const text of ['', '123456789', '候选框背景'.repeat(500)]) assert.equal(crc32(Buffer.from(text)), known(text));
});

test('照格式写：每个文件一段，后面的总目录指得到每一段', async () => {
  const contents = ['第一张', '', '第三张'.repeat(99)];
  const files = contents.map((text, i) => ({ name: `图 ${i}.png`, file: new Blob([text]), crc: crc32(Buffer.from(text)) }));
  const bytes = Buffer.from(await zip(files, new Date(2026, 11, 25, 13, 45, 58)).arrayBuffer());

  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  assert.deepEqual([bytes.readUInt16LE(end + 8), bytes.readUInt16LE(end + 10)], [3, 3]);
  let at = bytes.readUInt32LE(end + 16);
  assert.equal(at + bytes.readUInt32LE(end + 12), end, '总目录的大小和位置对得上');
  for (const [i, text] of contents.entries()) {
    assert.equal(bytes.readUInt32LE(at), 0x02014b50);
    const nameSize = bytes.readUInt16LE(at + 28);
    const own = bytes.readUInt32LE(at + 42);
    assert.equal(bytes.readUInt32LE(own), 0x04034b50);
    assert.deepEqual(bytes.subarray(own + 4, own + 30), bytes.subarray(at + 6, at + 32), '两处写的一样');
    assert.equal(bytes.subarray(at + 46, at + 46 + nameSize).toString(), files[i].name);
    assert.equal(bytes.subarray(own + 30, own + 30 + nameSize).toString(), files[i].name);
    assert.equal(bytes.readUInt16LE(at + 8) & 0x800, 0x800, '名字是 UTF-8 的，中文才不会乱');
    const size = Buffer.byteLength(text);
    assert.deepEqual([bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 24)], [size, size]);
    assert.equal(bytes.subarray(own + 30 + nameSize, own + 30 + nameSize + size).toString(), text);
    const [time, date] = [bytes.readUInt16LE(at + 12), bytes.readUInt16LE(at + 14)];
    assert.deepEqual([(date >> 9) + 1980, (date >> 5) & 15, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2], [2026, 12, 25, 13, 45, 58]);
    at += 46 + nameSize;
  }
});
