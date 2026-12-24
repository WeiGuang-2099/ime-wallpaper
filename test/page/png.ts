// 读写 PNG，够测试用就行：8 位的 RGBA，不隔行。
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import type { Raster } from '../../src/core/resample.ts';

const START = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');

export function encodePng({ width, height, data }: Raster): Buffer {
  const lines = Buffer.alloc((width * 4 + 1) * height); // 每行开头的 0 是"没有滤镜"
  for (let y = 0; y < height; y++) lines.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  const chunk = (name: string, body: Buffer) => {
    const named = Buffer.concat([Buffer.from(name), body]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(body.length);
    sum.writeUInt32BE(crc32(named));
    return Buffer.concat([size, named, sum]);
  };
  return Buffer.concat([START, chunk('IHDR', head), chunk('IDAT', deflateSync(lines)), chunk('IEND', Buffer.alloc(0))]);
}

export function decodePng(file: Buffer): Raster {
  if (!file.subarray(0, 8).equals(START) || file[24] !== 8 || file[25] !== 6 || file[28] !== 0) throw new Error('不是 8 位的 RGBA');
  const [width, height] = [file.readUInt32BE(16), file.readUInt32BE(20)];
  const bodies: Buffer[] = [];
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') bodies.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  }
  const lines = inflateSync(Buffer.concat(bodies));
  const row = width * 4;
  const data = new Uint8ClampedArray(row * height);
  for (let y = 0; y < height; y++) {
    const filter = lines[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const left = i < 4 ? 0 : data[y * row + i - 4];
      const up = y ? data[(y - 1) * row + i] : 0;
      const corner = y && i >= 4 ? data[(y - 1) * row + i - 4] : 0;
      const guess = [0, left, up, (left + up) >> 1, nearest(left, up, corner)][filter];
      data[y * row + i] = (lines[y * (row + 1) + 1 + i] + guess) & 255;
    }
  }
  return { width, height, data };
}

/** PNG 的第四种滤镜：左、上、左上里，离"左 + 上 - 左上"最近的一个。 */
function nearest(left: number, up: number, corner: number): number {
  const [a, b, c] = [Math.abs(up - corner), Math.abs(left - corner), Math.abs(left + up - 2 * corner)];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}
