// 找眼睛：头的位置知道了，再在头的范围里找脸。两个办法都试，都找不到就没有。
import { cascadeFaces, type Cascade } from './cascade.ts';
import { heightOf, widthOf, withoutRepeats, type Box } from './heads.ts';
import { roundEven } from './numbers.ts';
import { crop, resize, type Raster } from './resample.ts';

/** 识脸的模型。planes 是蓝、绿、红三层，0 到 255，每层固定 640 x 640。返回的每一组数按名字取。 */
export type FaceModel = (planes: Float32Array) => Promise<Readonly<Record<string, Float32Array>>>;

export interface FaceFinders {
  readonly faces: FaceModel;
  readonly cascade: Cascade;
}

const FIELD = 640;

/** 一张脸。eyeX、eyeY 是两只眼睛的正中间。 */
interface Face extends Box {
  readonly eyeX: number;
  readonly eyeY: number;
}

/** 把图缩到最长边 size 像素再找脸，把握小于 least 的不要。 */
async function facesIn(picture: Raster, size: number, least: number, model: FaceModel): Promise<Face[]> {
  const k = size / Math.max(picture.width, picture.height);
  const w = Math.max(1, roundEven(picture.width * k));
  const h = Math.max(1, roundEven(picture.height * k));
  const { data } = resize(picture, w, h, 'lanczos');
  const planes = new Float32Array(3 * FIELD * FIELD);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) for (let c = 0; c < 3; c++) planes[(c * FIELD + y) * FIELD + x] = data[i + 2 - c];
  }

  const out = await model(planes);
  const seen: Face[] = [];
  for (const step of [8, 16, 32]) {
    const [sure, there, box, points] = ['cls', 'obj', 'bbox', 'kps'].map((name) => out[`${name}_${step}`]);
    const across = FIELD / step;
    for (let i = 0; i < across * across; i++) {
      const score = Math.sqrt(Math.min(Math.max(sure[i], 0), 1) * Math.min(Math.max(there[i], 0), 1));
      if (score < least) continue;
      const col = i % across;
      const row = Math.floor(i / across);
      const [cx, cy] = [(col + box[i * 4]) * step, (row + box[i * 4 + 1]) * step];
      const [bw, bh] = [Math.exp(box[i * 4 + 2]) * step, Math.exp(box[i * 4 + 3]) * step];
      const eye = (at: number, from: number) => ((points[i * 10 + at] + points[i * 10 + at + 2]) / 2 + from) * step;
      seen.push({ left: (cx - bw / 2) / w, top: (cy - bh / 2) / h, right: (cx + bw / 2) / w, bottom: (cy + bh / 2) / h, score, eyeX: eye(0, col) / w, eyeY: eye(1, row) / h });
    }
  }
  return withoutRepeats(seen, 0.3);
}

/** 剪出一个头，四周各多留 margin 个头宽、头高。 */
function cutHead(picture: Raster, head: Box, margin: number): Raster {
  const { width: W, height: H } = picture;
  const [w, h] = [widthOf(head) * W, heightOf(head) * H];
  return crop(picture, roundEven(head.left * W - w * margin), roundEven(head.top * H - h * margin), roundEven(head.right * W + w * margin), roundEven(head.bottom * H + h * margin));
}

const HIGH = 160;
const byCascade = (head: Raster, cascade: Cascade) => cascadeFaces(resize(head, Math.max(24, roundEven((HIGH * head.width) / head.height)), HIGH, 'bicubic'), cascade).filter((f) => f.times >= 2);

/** 眼睛在头的框里的哪儿：从左数、从上数几分之几。找不到脸就没有。 */
export async function eyesIn(picture: Raster, head: Box, { faces, cascade }: FaceFinders): Promise<{ x: number; y: number } | undefined> {
  const margin = 0.25;
  const cut = cutHead(picture, head, margin);
  // 剪出来的图上的几分之几，换成头的框里的几分之几
  const across = cut.width / (widthOf(head) * picture.width);
  const down = cut.height / (heightOf(head) * picture.height);
  let best: { x: number; y: number; score: number } | undefined;
  for (const size of [110, 170, 260]) {
    for (const face of await facesIn(cut, size, 0.35, faces)) {
      const [x, y] = [face.eyeX * across - margin, face.eyeY * down - margin];
      if (y <= 0.25 || y >= 0.9 || x <= 0.1 || x >= 0.9 || widthOf(face) * across <= 0.25) continue;
      if (!best || face.score > best.score) best = { x, y, score: face.score };
    }
  }
  if (best) return { x: best.x, y: best.y };
  const [face] = byCascade(cut, cascade);
  if (!face) return undefined;
  const y = (face.top + 0.407 * (face.bottom - face.top)) * down - margin;
  return y > 0.25 && y < 0.9 ? { x: ((face.left + face.right) / 2) * across - margin, y } : undefined;
}

/** 头里有没有一点像脸的东西。剪两种大小，免得碰巧剪得不好。 */
export async function anyFace(picture: Raster, head: Box, { faces, cascade }: FaceFinders): Promise<boolean> {
  for (const margin of [0.25, 0.4]) {
    const cut = cutHead(picture, head, margin);
    for (const size of [110, 140, 170, 260]) if ((await facesIn(cut, size, 0.2, faces)).length > 0) return true;
    if (byCascade(cut, cascade).length > 0) return true;
  }
  return false;
}
