// 后台线程：打开一张图，照改成的样子摆一版，或者画出能导出的那张。一次放很多张时，页面就不会卡。
import type { Found } from '../core/find.ts';
import type { WindowSettings } from '../core/windowModel.ts';
import { finished, lookOf, recognise, type Edits } from './edits.ts';
import { isStill } from './nudge.ts';
import { decode } from './openFile.ts';
import { toPng } from './save.ts';
import { openSession, whyNot } from './session.ts';
import { layOut, makeSheet, type Laid } from './sheet.ts';
import { ODD, TOO_LARGE, type Trouble } from './trouble.ts';
import { crc32 } from './zip.ts';

export interface Order {
  readonly file: File;
  readonly name: string;
  readonly edits: Edits;
  readonly settings: WindowSettings;
  /** 要能导出的那张，不是墙上的小样。 */
  readonly full: boolean;
}

export interface Made {
  /** 做不出来的原因。 */
  readonly trouble?: Trouble;
  /** 认完以后的样子。 */
  readonly edits?: Edits;
  readonly laid?: Laid;
  readonly png?: { readonly file: Blob; readonly crc: number; readonly whiteText: boolean };
}

let hear: (found: Found | undefined) => void;

addEventListener('message', async ({ data }: MessageEvent<{ order: Order } | { found: Found | undefined }>) => {
  if ('found' in data) return hear(data.found);
  const { order } = data;
  let made: Made;
  try {
    made = await make(order);
  } catch (error) {
    console.warn(error);
    made = { trouble: ODD(order.name) };
  }
  postMessage({ made }, { transfer: made.laid ? [made.laid.strip.data.buffer as ArrayBuffer] : [] });
});

async function make({ file, name, edits: from, settings, full }: Order): Promise<Made> {
  const source = await decode(file, name);
  if ('title' in source) return { trouble: source };
  try {
    const session = openSession(source);
    session.turnTo(from);
    let edits = from;
    if (from.looking) {
      const found = new Promise<Found | undefined>((resolve) => (hear = resolve));
      postMessage({ picture: session.picture }); // 模型在另一个线程里，请页面转过去
      edits = recognise(from, await found, session);
    }
    const look = lookOf(edits, session, settings);
    if (edits.ring) session.sharpen(edits.ring, look.shape);
    const recipe = finished(edits, session, settings, look);
    if (!full) return { edits, laid: layOut(makeSheet(session, recipe), !isStill(edits.nudges[look.shape])) };
    const png = await toPng(session.draw(recipe, 1));
    if (!png) return { trouble: TOO_LARGE(name) };
    return { png: { file: png, crc: crc32(new Uint8Array(await png.arrayBuffer())), whiteText: recipe.whiteText } };
  } catch (error) {
    return { trouble: whyNot(error, name) };
  } finally {
    source.close();
  }
}
