// 把几个文件装进一个 ZIP。PNG 本来就压过，这里只装不压。
export interface Packed {
  readonly name: string;
  readonly file: Blob;
  /** 内容的校验码，见 crc32。 */
  readonly crc: number;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

export function crc32(bytes: Uint8Array): number {
  let crc = -1;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return ~crc >>> 0;
}

/** 几个数排成一段，低位在前。每一对是数和它占几个字节。 */
function numbers(...values: readonly (readonly [value: number, size: 2 | 4])[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(values.reduce((sum, [, size]) => sum + size, 0));
  let at = 0;
  for (const [value, size] of values) for (let i = 0; i < size; i++) bytes[at++] = value >>> (8 * i);
  return bytes;
}

export function zip(files: readonly Packed[], now = new Date()): Blob {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts: BlobPart[] = [];
  const list: BlobPart[] = [];
  let at = 0;
  let listSize = 0;
  for (const { name, file, crc } of files) {
    const written = new TextEncoder().encode(name);
    // 要 2.0 版才解得开，名字是 UTF-8（0x800），没有压缩（0），时间，校验码，压缩后和原来的大小，名字多长，没有别的
    const about = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [crc, 4], [file.size, 4], [file.size, 4], [written.length, 2], [0, 2]] as const;
    parts.push(numbers([0x04034b50, 4], ...about), written, file);
    // 总目录里每个文件再写一遍，后面多几个用不上的 0，和它从哪儿开始
    list.push(numbers([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), written);
    at += 30 + written.length + file.size;
    listSize += 46 + written.length;
  }
  const end = numbers([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [listSize, 4], [at, 4], [0, 2]);
  return new Blob([...parts, ...list, end], { type: 'application/zip' });
}
