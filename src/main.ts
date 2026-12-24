// 界面：把用户的动作记成"怎么摆"，再画出来。算的活都在 core 里。
import { AllClear } from './core/analyse.ts';
import { CANVAS_WIDTH } from './core/canvas.ts';
import { brightnessOf, checkList, CHECK_SCALE, checkTyping, type Brightness } from './core/check.ts';
import { mirrorFound, type Found } from './core/find.ts';
import { adjust, type Recipe, type Tone } from './core/recipe.ts';
import type { Raster } from './core/resample.ts';
import { layoutWindow, stripHeight, type Tier, type WindowSettings } from './core/windowModel.ts';
import { createCandidateWindow, type CandidateWindow } from './ui/candidateWindow.ts';
import { breathe, get, make, putPixels } from './ui/dom.ts';
import { openFinder, type Finder } from './ui/finder.ts';
import { createGhost } from './ui/ghost.ts';
import { createHandles, type Subject } from './ui/handles.ts';
import { LOOK_NAME, looksFor, noteFor, othersThan, ringOf, SHAPE_OF, usualLook, type LookId, type Mark, type Recognised, type Ring, type Shape } from './ui/looks.ts';
import { isStill, STILL, type Nudge } from './ui/nudge.ts';
import { decode, listenForPictures } from './ui/openFile.ts';
import { createPhoto } from './ui/photo.ts';
import { lengthsOf, SAMPLES, wordsOf, type SampleId } from './ui/samples.ts';
import { nameFor, savePng } from './ui/save.ts';
import { sayClarity, unclearWords } from './ui/say.ts';
import { openSession, type Session } from './ui/session.ts';
import { readSettings, saveSettings } from './ui/settings.ts';
import { ALL_CLEAR, TOO_LARGE, type Trouble } from './ui/trouble.ts';

/* ---------- 记着什么 ---------- */

/** finding 是图放进来了，正在认头。asking 是没认到，还不知道里面有没有人。 */
type Phase = 'empty' | 'finding' | 'asking' | 'ready' | 'exported';

let session: Session | undefined;
let phase: Phase = 'empty';
let fileName = '';
/** 正在打开的文件叫什么。 */
let opening = '';
let trouble: Trouble | undefined;
let settings: WindowSettings = readSettings();
let sample: SampleId = 'hello';
/** 自动认到了什么。没有模型、认不了、还没认完，都是空的。 */
let found: Found | undefined;
/** 照认到的哪一个摆：全照自动的，还是只摆第几个人。用户一动圈就清掉，改按圈来。 */
let using: 'all' | number | undefined;
/** 原图上的圈，自动画的或者用户画的，和圈的是不是脸。 */
let ring: Ring | undefined;
let face = true;
/** 用户说过图里没有人物。再圈就是别的东西了。 */
let nobody = false;
/** 用户点过的样子和底色。没点过就用自动选的。 */
let picked: LookId | undefined;
let tones: Partial<Record<LookId, Tone>> = {};
let nudges: Record<Shape, Nudge> = { subject: STILL, body: STILL, whole: STILL };
/** 拖的时候停在这一种上，免得自动选的底色来回变，页面跟着跳。 */
let holding: LookId | undefined;
/** 手停下来以后要做的事，是个定时器。 */
let pausing = 0;

function recognised(): Recognised | undefined {
  if (!found || using === undefined) return undefined;
  const { head, alone } = found.people[using === 'all' ? 0 : using] ?? {};
  return head ? { subject: using === 'all' ? found.subject : alone, head } : { subject: found.subject };
}

const mark = (): Mark | undefined => recognised() ?? (ring && { ...ring, face });
const recipesOf = (look: LookId) => session!.recipes(SHAPE_OF[look], mark(), settings);
const best = () => recipesOf('light').best;
const looks = () => (session ? looksFor(mark()) : (['light'] as const));

const usual = () => usualLook(mark(), best());

function chosen(): LookId {
  if (!session) return 'light';
  return holding ?? (picked && looks().includes(picked) ? picked : usual());
}

const toneOf = (look: LookId): Tone => tones[look] ?? (look === 'light' || look === 'dark' ? look : recipesOf(look).best);

/** 自动摆好的，头歪了的已经转正，还没算上用户拖动的。 */
function automatic(look: LookId): Recipe {
  const recipe = recipesOf(look)[toneOf(look)];
  return ring?.tilt && SHAPE_OF[look] === 'subject' ? adjust(recipe, { rotation: ring.tilt }) : recipe;
}

const finished = (look: LookId): Recipe => adjust(automatic(look), nudges[SHAPE_OF[look]]);
const touched = (look: LookId) => !isStill(nudges[SHAPE_OF[look]]) || tones[look] !== undefined;

/* ---------- 页面上的东西 ---------- */

const main = get('main');
const looksBox = get('.looks');
const told = get('#told');

const IDS: readonly LookId[] = ['light', 'dark', 'body', 'whole'];
const rows = Object.fromEntries(
  IDS.map((id) => {
    const element = make(`<div class="look"><div class="head"><label class="pick"><input type="radio" name="look" value="${id}"><span class="key"></span><span>${LOOK_NAME[id]}</span></label><small></small></div><div class="box"></div></div>`);
    const frame = createCandidateWindow();
    const box = get('.box', element);
    box.append(frame.element);
    looksBox.append(element);
    const radio = get<HTMLInputElement>('input', element);
    radio.addEventListener('change', () => pick(id));
    // 点这一行的哪里都算挑了它，挑中以后再点就是拖图了
    element.addEventListener('click', (e) => {
      if (id !== chosen() && !(e.target as Element).closest('label')) pick(id);
    });
    return [id, { element, frame, box, radio, head: get('.head', element), key: get('.key', element), note: get('small', element) }];
  }),
) as unknown as Record<LookId, { element: HTMLElement; frame: CandidateWindow; box: HTMLElement; radio: HTMLInputElement; head: HTMLElement; key: HTMLElement; note: HTMLElement }>;

// 只有挑中的那一行才有的东西，换一行就整个搬过去
const typing = make('<div class="typing"><p></p><p><span></span><u></u><i></i></p></div>');
const ghost = createGhost();
const gap = make('<div class="gap"></div>');
const handleBox = make(`<div class="handles">
  <fieldset class="base" aria-label="底色"><span>底色</span>${(['light', 'dark', 'white'] as const).map((tone, i) => `<label><input type="radio" name="tone" value="${tone}"><i></i>${'浅深白'[i]}</label>`).join('')}</fieldset>
  <span class="fade-name">淡入</span><div class="wedge"></div>
  <div class="grip fade-from" tabindex="0" role="slider" aria-label="淡入从哪里开始" aria-valuemin="0" aria-valuemax="100"></div>
  <div class="span"></div><div class="grip end-left"></div>
  <div class="grip middle" tabindex="0" role="slider" aria-label="位置，方向键上下左右挪" aria-valuemin="-3000" aria-valuemax="3000"></div>
  <div class="grip end-right" tabindex="0" role="slider" aria-label="大小" aria-valuemin="40" aria-valuemax="400"></div>
  <span class="size-name">大小、位置</span></div>`);
const say = make('<p class="say"><span role="status"></span><button type="button" class="plain">恢复自动</button><small></small></p>');
const [sayText, undo, sayShrink] = [...say.children] as HTMLElement[];

const others: Record<'sentence' | 'three' | 'one', CandidateWindow> = { sentence: createCandidateWindow(), three: createCandidateWindow(), one: createCandidateWindow() };
get('#long .cell').append(others.sentence.element);
get('#short .cell').append(others.three.element, others.one.element);

/* ---------- 成品 ---------- */

/** 画好的一种样子。strip 够高，候选再少也盖得住，所以换个词不用重画。 */
interface Sheet {
  readonly picture: Raster;
  readonly recipe: string;
  readonly whiteText: boolean;
  readonly strip: HTMLCanvasElement;
  readonly light: Brightness;
}
const sheets = new Map<LookId, Sheet>();

function makeSheet(look: LookId): void {
  const { picture, draw } = session!;
  const recipe = finished(look);
  const text = JSON.stringify([recipe, settings]);
  const old = sheets.get(look);
  if (old?.picture === picture && old.recipe === text) return;
  const made = draw(recipe, CHECK_SCALE, { strip: stripHeight(layoutWindow([1], settings.tier, settings.fontSize)) });
  sheets.set(look, { picture, recipe: text, whiteText: recipe.whiteText, strip: putPixels(made), light: brightnessOf(made) });
}

const measure = ({ light, whiteText }: Sheet, id: SampleId) => checkList(light, lengthsOf(wordsOf(id, settings.perPage)), settings, whiteText);

/** 把画好的放进候选框，看不清的词画上波浪线。 */
function showSheet(look: LookId): void {
  const sheet = sheets.get(look);
  if (!sheet) return;
  const put = (frame: CandidateWindow, id: SampleId) => {
    frame.paint(sheet.strip);
    frame.underline(unclearWords(measure(sheet, id)));
  };
  put(rows[look].frame, sample);
  if (look !== chosen()) return;
  put(others.sentence, 'sentence');
  put(others.three, 'three');
  put(others.one, 'one');
}

let round = 0;
/** 把变了的样子重新画一遍，挑中的先画。又有新的变化就停下，让新的来。 */
async function repaint(): Promise<void> {
  const mine = ++round;
  if (!session) return speak();
  looksBox.ariaBusy = 'true';
  const first = chosen();
  for (const look of [first, ...looks().filter((l) => l !== first)]) {
    makeSheet(look);
    showSheet(look);
    if (look === first) speak();
    await breathe();
    if (mine !== round) return;
  }
  looksBox.ariaBusy = 'false';
}

/** 候选框下面那句话。 */
function speak(): void {
  const look = chosen();
  const sheet = sheets.get(look);
  let line = { text: session ? '' : '图里的人会缩小，放到虚线圈这里，四周淡进底色。', bad: false };
  if (sheet) line = sayClarity({ shown: measure(sheet, sample), typing: checkTyping(sheet.light, settings, sheet.whiteText) }, !isStill(nudges[SHAPE_OF[look]]));
  if (phase === 'finding') line = { text: '先摆了一版，等找到人再换成最后的样子。', bad: false };
  if (phase === 'asking') line.text = (found ? '还没确认：' : '') + (session?.cutout ? '先按整个图案摆了一版。' : ring ? '先突出圈住的这一块。' : '先当风景摆了一版。') + line.text;
  setLine(line);
}

function setLine({ text, bad }: { text: string; bad: boolean }): void {
  if (sayText.textContent !== text) sayText.textContent = text;
  say.classList.toggle('bad', bad);
}

/* ---------- 把记着的显示出来 ---------- */

/** 改完一样东西，就全部更新一遍。 */
function update(): void {
  clearTimeout(pausing);
  main.classList.remove('dragging');
  holding = undefined;
  trouble = undefined; // 接着做别的了，刚才那张打不开的就不提了
  render();
  void repaint();
}

function render(): void {
  main.dataset.phase = phase;
  const now = chosen();
  const list: readonly LookId[] = looks();
  for (const id of IDS) {
    const { element, frame, head, key, note, radio } = rows[id];
    const at = list.indexOf(id);
    element.hidden = at < 0 || (phase === 'exported' && id !== now);
    element.classList.toggle('on', id === now);
    radio.checked = id === now;
    head.hidden = !session;
    key.textContent = String(at + 1);
    if (element.hidden) continue;
    const recipe = session && finished(id);
    note.textContent = session ? noteFor(id, usual()) : '';
    frame.show(wordsOf(sample, settings.perPage), settings, recipe?.whiteText, recipe && `rgb(${recipe.base.join()})`);
  }
  if (session) {
    const { whiteText, base } = finished(now);
    for (const [id, frame] of Object.entries(others)) frame.show(wordsOf(id as SampleId, settings.perPage), settings, whiteText, `rgb(${base.join()})`);
  }
  moveIn(now);

  const { previous, before, pinyin } = SAMPLES[sample];
  const [first, second] = [...typing.children] as HTMLElement[];
  first.textContent = previous;
  second.children[0].textContent = before;
  second.children[1].textContent = pinyin;
  for (const button of document.querySelectorAll<HTMLButtonElement>('.words button')) button.setAttribute('aria-pressed', String(button.value === sample));

  gap.hidden = session !== undefined;
  handleBox.hidden = !canDrag();
  undo.hidden = !canDrag() || !touched(now);
  if (session) {
    const recipes = recipesOf(now);
    for (const input of handleBox.querySelectorAll<HTMLInputElement>('.base input')) {
      const tone = input.value as Tone;
      input.checked = tone === toneOf(now);
      (input.nextElementSibling as HTMLElement).style.background = `rgb(${recipes[tone].base.join()})`;
    }
  }
  const working = session !== undefined && phase !== 'exported';
  get('.others').hidden = !working;
  get('#long').hidden = sample === 'sentence';
  get('.about').hidden = session !== undefined;
  get('.done').hidden = phase !== 'exported';
  get('#text-colour').textContent = session && finished(now).whiteText ? '白色' : '黑色';

  renderPane();
  fit();
}

/** 把打字的那段话、手柄这些搬到挑中的那一行。搬动会丢掉焦点，要还回去。 */
function moveIn(look: LookId): void {
  const { element, box } = rows[look];
  if (typing.parentElement === element) return;
  const focused = document.activeElement;
  element.prepend(typing);
  box.prepend(ghost.element);
  box.append(gap);
  element.append(handleBox, say);
  if (focused instanceof HTMLElement && element.contains(focused)) focused.focus({ preventScroll: true });
}

function renderPane(): void {
  const alert = get('.trouble');
  alert.replaceChildren(...(trouble ? [Object.assign(document.createElement('b'), { textContent: trouble.title }), ...trouble.lines.map((line) => Object.assign(document.createElement('p'), { textContent: line }))] : []));
  get('header').hidden = !session;
  get('.photo').hidden = !session;
  get('.drop').hidden = session !== undefined;
  get('footer').hidden = !session;
  get('.tools').hidden = !session || phase === 'finding';
  get('#finding').hidden = phase !== 'finding';
  get<HTMLButtonElement>('#save').disabled = phase === 'finding';
  get('#name').textContent = fileName;
  get('#nobody').hidden = phase !== 'asking';
  get('#both').hidden = !isPair() || using === 'all';
  get('#unmark').hidden = !ring;
  const notFace = get<HTMLInputElement>('#not-face');
  notFace.checked = !face;
  (notFace.parentElement as HTMLElement).hidden = !ring;
  if (phase === 'asking' && (!ring || using !== undefined)) told.innerHTML = `<b>${found ? '没找到人。' : ''}图里有人物吗？</b><br>有的话，在头的中间按住往外拉，圈住整个头。`;
  else told.textContent = tell();
}

/** 原图下面那句话。 */
function tell(): string {
  if (opening) return `正在打开 ${opening}`;
  if (!session) return '图只在这台电脑上处理，不上传。';
  if (phase === 'finding') return '正在找图里的人，要几秒钟。';
  if (!found || using === undefined) return ring ? '按你圈的摆好了。圆圈可以拖，拖圈边改大小，拖小圆点转正。' : '想突出哪里，就在那里的中间按住往外拉，圈住它。';
  const people = found.people.length;
  if (people === 0) return `没认到人，${ring ? '突出的是圈住的这一块' : session.cutout ? '整个图案都摆进去了' : '当风景摆好了'}。想突出别的地方，就在那里的中间按住往外拉，圈住它。`;
  if (people === 1) return '认到 1 个人。不对的话，在头的中间按住往外拉，重新圈。';
  if (isPair() && using === 'all') return `认到 ${people} 个人，两个一起摆进去了。点谁的头，就只摆谁。`;
  return `认到 ${people} 个人。点另一个人的头，就换成那一个。`;
}

/** 屏幕放不下就把候选框缩小，再把画好的图和手柄对上去。 */
function fit(): void {
  for (const id of IDS) if (!rows[id].element.hidden) rows[id].frame.fit(rows[id].box.clientWidth);
  others.sentence.fit(get('#long .cell').clientWidth);
  others.three.fit(get('#short .cell').clientWidth);
  others.one.fit(get('#short .cell').clientWidth);
  const { frame } = rows[chosen()];
  sayShrink.textContent = frame.shrink < 0.995 ? `这里放不下，按 ${Math.round(frame.shrink * 100)}% 显示。` : '';
  const { width, height } = frame.area;
  gap.style.cssText = `left:${width * 0.786 - height * 0.27}px;top:${height * 0.19}px;width:${height * 0.62}px;height:${height * 0.62}px`;
  if (session) for (const look of looks()) showSheet(look);
  place(false);
}

/* ---------- 拖动 ---------- */

/** 正在认的时候不让拖：一会儿就要换掉，拖了也白拖。 */
const canDrag = () => session !== undefined && phase !== 'finding' && phase !== 'exported';

/** 手柄和拖动现在管的是哪一张。 */
function current(): Subject | undefined {
  if (!session || !canDrag()) return undefined;
  const look = chosen();
  const { frame } = rows[look];
  return { recipe: automatic(look), nudge: nudges[SHAPE_OF[look]], pictureHeight: session.picture.height, cutout: session.cutout, pixel: frame.area.width / CANVAS_WIDTH, start: frame.shrink };
}

const handles = createHandles(handleBox, current, {
  change(nudge, held) {
    nudges = { ...nudges, [SHAPE_OF[chosen()]]: nudge };
    main.classList.add('dragging');
    live(held);
  },
  settled: settle,
});
for (const id of IDS) handles.attach(rows[id].frame.element, () => (id === chosen() ? current() : undefined));

let frameAsked = 0;
/** 跟着手画。先只画挑中的这一种，画得糙一点；停下来不动，再把别的都画好。 */
function live(held: boolean): void {
  holding ??= chosen();
  round++; // 正在细画的先停下
  looksBox.ariaBusy = 'true';
  frameAsked ||= requestAnimationFrame(() => {
    frameAsked = 0;
    drawQuickly();
  });
  clearTimeout(pausing);
  pausing = window.setTimeout(held ? repaint : settle, held ? 160 : 300);
}

/** 拖完了。 */
function settle(): void {
  if (ring && using === undefined && phase === 'asking') phase = 'ready';
  sharpen();
  update();
}

/** 圈住的东西太小，就换成更清楚的图。 */
function sharpen(): void {
  if (ring && session?.sharpen(ring, SHAPE_OF[chosen()])) showPicture();
}

const quick = document.createElement('canvas');
function drawQuickly(): void {
  if (!session || !holding) return;
  const { element, frame } = rows[holding];
  if (main.dataset.phase !== phase || !element.classList.contains('on')) render(); // 换了一种样子，或者导出以后又接着改
  const recipe = finished(holding);
  const lengths = lengthsOf(wordsOf(sample, settings.perPage));
  const scale = Math.min(Math.round(frame.area.width * devicePixelRatio) / CANVAS_WIDTH, 0.45);
  const made = session.draw(recipe, scale, { strip: stripHeight(layoutWindow(lengths, settings.tier, settings.fontSize)), quick: true });
  frame.paint(putPixels(made, quick));
  const shown = checkList(brightnessOf(made), lengths, settings, recipe.whiteText);
  frame.underline(unclearWords(shown));
  setLine(sayClarity({ shown }, true));
  undo.hidden = !touched(holding);
  place(true);
}

/** 手柄对准候选框里的位置。 */
function place(dragging: boolean): void {
  const on = current();
  if (!on) return;
  handles.place(on, dragging);
  if (dragging) ghost.draw(adjust(on.recipe, on.nudge), rows[chosen()].frame.area, on.pixel);
}

/* ---------- 用户的动作 ---------- */

function pick(look: LookId): void {
  const onRadio = document.activeElement === rows[chosen()].radio;
  picked = look;
  sharpen();
  update();
  if (onRadio) rows[look].radio.focus({ preventScroll: true });
}

const photo = createPhoto(get('.frame'), {
  change({ ring: to, fresh }, held) {
    goOn();
    const now = chosen();
    if (phase === 'finding') {
      // 用户自己圈了，就不用找了
      finder?.stop();
      searches++;
      phase = 'ready';
    }
    if (using !== undefined) {
      if (fresh) face = !nobody;
      else if (now === 'body') picked = now; // 只是挪了挪圈，摆法不跟着变
      using = undefined;
    }
    ring = to;
    showRings();
    if (fresh) {
      // 换了一个主体，原来拖过的就不作数了
      nudges = { ...nudges, subject: STILL, body: STILL };
      if (picked === 'body' || picked === 'whole') picked = undefined;
    }
    holding ??= fresh && SHAPE_OF[now] !== 'subject' ? best() : now;
    live(held);
  },
  settled: settle,
  tapped(which) {
    const person = which === undefined ? (isPair() && using === 'all' ? 0 : undefined) : othersNow()[which]?.which;
    if (person === undefined) return;
    if (picked === 'body' || picked === 'whole') picked = undefined;
    use(person);
  },
});

/** 自动摆的是两个人一起。 */
const isPair = () => found?.subject.kind === 'head' && found.subject.heads.length > 1;

/** 认到了、但没有圈住的人。 */
const othersNow = () => (session && found ? othersThan(ring, found.people, session.picture.width / session.picture.height) : []);
const showRings = () => photo.ring(ring, othersNow().map(({ circle }) => circle));

/** 换了一张图，或者图转了、翻了、变清楚了。 */
function showPicture(): void {
  const { picture, cutout } = session!;
  photo.show(picture);
  showRings();
  ghost.use(picture, cutout);
}

/** 照自动认出来的摆，圈也跟着画上去。 */
function use(which: 'all' | number): void {
  using = which;
  const now = recognised()!;
  ring = ringOf(now, session!.cutout);
  face = now.head !== undefined || !ring;
  nudges = { ...nudges, subject: STILL, body: STILL };
  goOn();
  sharpen();
  showRings();
  update();
}

const finder = openFinder();
/** 第几次认。图换了、用户自己圈了，还没认完的就不作数了。 */
let searches = 0;

/** 认现在这张图。先当风景摆着，认到了再换。 */
async function search(looking = finder?.find(session!.picture)): Promise<void> {
  const mine = ++searches;
  const { picture } = session!;
  [phase, found, using, ring, face, nobody] = [looking ? 'finding' : 'asking', undefined, undefined, undefined, true, false];
  showPicture();
  update();
  if (!looking) return;
  const result = await looking;
  if (mine !== searches) return;
  found = result;
  // 竖图多半有人，没找到就问一句。横图和方图多半是风景，直接用
  phase = found && (found.people.length > 0 || picture.width > 0.9 * picture.height) ? 'ready' : 'asking';
  const still = trouble;
  if (found) use('all');
  else update();
  if (still) fail(still); // 刚又放进来一张打不开的，那几句话还没看完
}

let openings = 0;
async function open(file: File, name: string): Promise<void> {
  const mine = ++openings;
  opening = name;
  trouble = undefined;
  renderPane();
  await breathe();
  const source = await decode(file, name);
  if (mine !== openings) {
    // 又放了一张进来，这张不要了
    if ('close' in source) source.close();
    return;
  }
  opening = '';
  if ('title' in source) return fail(source);
  let next: Session;
  let looking: ReturnType<Finder['find']> | undefined;
  try {
    next = openSession(source, (picture) => (looking = finder?.find(picture)));
  } catch (error) {
    source.close();
    if (looking) finder?.stop();
    if (looking && phase === 'finding') void search(); // 刚才那张的也跟着停了，重新认
    if (error instanceof AllClear) return fail(ALL_CLEAR(name));
    if (error instanceof RangeError || error instanceof DOMException) return fail(TOO_LARGE(name));
    throw error;
  }
  session?.close();
  session = next;
  [fileName, picked, tones] = [name, undefined, {}];
  nudges = { subject: STILL, body: STILL, whole: STILL };
  sheets.clear();
  void search(looking);
}

function fail(what: Trouble): void {
  trouble = what;
  renderPane();
}

/** 导出以后又改了什么，就回到能改的样子。 */
function goOn(): void {
  if (phase === 'exported') phase = 'ready';
}

for (const [id, key] of [['#tier', 'tier'], ['#font-size', 'fontSize'], ['#per-page', 'perPage']] as const) {
  const select = get<HTMLSelectElement>(id);
  select.value = String(settings[key]);
  select.addEventListener('change', () => {
    settings = key === 'tier' ? { ...settings, tier: select.value as Tier } : { ...settings, [key]: Number(select.value) };
    saveSettings(settings);
    goOn();
    update();
  });
}

for (const [id, { name }] of Object.entries(SAMPLES)) {
  const button = make(`<button type="button" value="${id}">${name}</button>`);
  button.addEventListener('click', () => {
    sample = id as SampleId;
    update();
  });
  get('.words').append(button);
}

handleBox.addEventListener('change', (e) => {
  const tone = (e.target as HTMLInputElement).value as Tone;
  const look = chosen();
  if (look !== 'light' && look !== 'dark') tones = { ...tones, [look]: tone };
  else {
    // 浅色底和深色底各占一行，选另一种就是换到那一行；白的算浅色底的一种
    picked = tone === 'dark' ? 'dark' : 'light';
    const { light: _, ...rest } = tones;
    tones = tone === 'white' ? { ...rest, light: 'white' } : rest;
  }
  update();
});

undo.addEventListener('click', () => {
  const look = chosen();
  const { [look]: _, ...rest } = tones;
  tones = rest;
  nudges = { ...nudges, [SHAPE_OF[look]]: STILL };
  update();
  rows[look].radio.focus({ preventScroll: true }); // 按钮自己会消失，焦点得有个去处
});

get('#nobody').addEventListener('click', () => {
  [phase, face, nobody] = ['ready', false, true];
  update();
});
get('#both').addEventListener('click', () => {
  use('all');
});
get('#turn').addEventListener('click', () => {
  if (!session) return;
  session.turn();
  nudges = { subject: STILL, body: STILL, whole: STILL };
  if (finder && (!ring || using !== undefined)) return void search(); // 转正了，再认一遍
  if (ring) {
    const { circle: { x, y, radius }, tilt } = ring;
    const { width, height } = session.picture; // 已经转过来的
    ring = { circle: { x: 1 - y, y: x, radius: (radius * width) / height }, tilt };
  }
  found = undefined; // 认到的人都躺下了
  goOn();
  showPicture();
  update();
});
get('#flip').addEventListener('click', () => {
  if (!session) return;
  session.flip();
  if (ring) ring = { circle: { ...ring.circle, x: 1 - ring.circle.x }, tilt: -ring.tilt };
  found = found && mirrorFound(found);
  goOn();
  showPicture();
  update();
});
get<HTMLInputElement>('#not-face').addEventListener('change', (e) => {
  face = !(e.target as HTMLInputElement).checked;
  using = undefined; // 认错了，改按圈来
  goOn();
  update();
});
get('#unmark').addEventListener('click', () => {
  [ring, using] = [undefined, undefined];
  nudges = { ...nudges, subject: STILL, body: STILL };
  showRings();
  goOn();
  update();
});

get('#save').addEventListener('click', async () => {
  if (!session) return;
  const button = get<HTMLButtonElement>('#save');
  main.inert = true; // 存好以前不能改，不然存下来的和看到的对不上
  button.disabled = true;
  button.textContent = '正在导出';
  await breathe();
  const from = session;
  const name = nameFor(fileName);
  const saved = await savePng(from.draw(finished(chosen()), 1), name);
  main.inert = false;
  button.textContent = '导出图片';
  renderPane(); // 按钮能不能点，要看现在在做什么
  if (session !== from) return; // 这会儿又放了一张进来
  if (!saved) return fail(TOO_LARGE(fileName));
  get('#file').textContent = name;
  phase = 'exported';
  update();
  get('.done').focus({ preventScroll: true });
  get('.done').scrollIntoView({ block: 'nearest' });
});
get('#back').addEventListener('click', () => {
  phase = 'ready';
  update();
});

addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || !session || phase === 'exported' || main.inert) return;
  const look = /^[1-4]$/.test(e.key) ? looks()[Number(e.key) - 1] : undefined;
  if (!look || (e.target as Element).matches('select')) return;
  pick(look);
});

listenForPictures({
  picture: (file, name) => void open(file, name),
  trouble: fail,
  hover: (on) => main.classList.toggle('dropping', on),
});
let room = 0;
new ResizeObserver(() => {
  if (looksBox.clientWidth === room) return; // 只是变高了
  room = looksBox.clientWidth;
  fit();
}).observe(looksBox);
update();
