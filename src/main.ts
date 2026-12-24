// 界面：把用户的动作记成"改成了什么样"，再画出来。算的活都在 core 里，一次放很多张的事在 wall.ts 里。
import { CANVAS_WIDTH } from './core/canvas.ts';
import { brightnessOf, checkList } from './core/check.ts';
import type { Recipe } from './core/recipe.ts';
import type { Raster } from './core/resample.ts';
import { layoutWindow, stripHeight, type Tier, type WindowSettings } from './core/windowModel.ts';
import { createCandidateWindow } from './ui/candidateWindow.ts';
import cat from './ui/cat.svg?inline';
import { createChips } from './ui/chips.ts';
import { breathe, get, make, putPixels, rgb } from './ui/dom.ts';
import { automatic, circled, finished, isPair, lookOf, markOf, mirrored, recognise, START, turned, use, type Edits } from './ui/edits.ts';
import { openFinder, type Finder } from './ui/finder.ts';
import { keyOf, looksFor, nameOf, othersThan, type Look } from './ui/looks.ts';
import { LANES } from './ui/maker.ts';
import { isStill, STILL } from './ui/nudge.ts';
import { decode, listenForPictures } from './ui/openFile.ts';
import { createPhoto } from './ui/photo.ts';
import { latest, type Picture } from './ui/picture.ts';
import { lengthsOf, SAMPLES, type SampleId } from './ui/samples.ts';
import { download, nameFor, toPng } from './ui/save.ts';
import { sayClarity, unclearWords, type Clarity } from './ui/say.ts';
import { above, beside, whole, type Focus } from './ui/scene.ts';
import { openSession, whyNot, type Session } from './ui/session.ts';
import { readSettings, saveSettings } from './ui/settings.ts';
import { judge, layOut, makeSheet, measure, type Sheet } from './ui/sheet.ts';
import { TOO_LARGE, TOO_MANY, type Trouble } from './ui/trouble.ts';
import { createTune, swatchesFor } from './ui/tune.ts';
import { createWall, MOST } from './ui/wall.ts';

/* ---------- 记着什么 ---------- */

/** finding 是正在认头，先当风景摆着。asking 是没认到，还不知道里面有没有人。many 是一次放了很多张，都摆在一面上。 */
type Phase = 'empty' | 'finding' | 'asking' | 'ready' | 'exported' | 'many';

/** 正在改哪一张，改成什么样了。没有 current 就是还没放图，铺着一张自己画的猫。 */
let current: Picture | undefined;
let session: Session | undefined;
let edits: Edits = START;
let onWall = false;
/** 正在看整张原图。 */
let full = false;
/** 刚导出的文件叫什么。 */
let exported: string | undefined;
/** 正在打开一张图。 */
let opening = false;
let trouble: Trouble | undefined;
let settings: WindowSettings = readSettings();
let sample: SampleId = 'hello';
/** 拖的时候停在这一种上，免得自动选的底色来回变，页面跟着跳。 */
let holding: Look | undefined;
/** 手停下来以后要做的事，是个定时器。 */
let pausing = 0;

const phase = (): Phase => (onWall ? 'many' : !current ? 'empty' : exported ? 'exported' : edits.looking ? 'finding' : edits.asking ? 'asking' : 'ready');

const chosen = (): Look => holding ?? lookOf(edits, session!, settings);
const recipeOf = (look: Look): Recipe => finished(edits, session!, settings, look);
const looks = () => looksFor(markOf(edits));

/** 还没放图时，候选框里打的就是要做的事。 */
const INVITE = { previous: '挑一张喜欢的图，', before: '', pinyin: "tuo'jin'lai", words: ['拖进来', '拖进', '拖', '脱', '托', '妥', '驼', '椭', '拓'] };
const CAT: Edits = { ...START, looking: false, using: 'all', found: { subject: { kind: 'marked', circle: { x: 0.572, y: 0.6, radius: 0.215 } }, people: [] } };
const line = () => (current ? SAMPLES[sample] : INVITE);
const words = (): readonly string[] => line().words.slice(0, settings.perPage);

/* ---------- 候选框和几个小块 ---------- */

const main = get('main');
const page = document.documentElement;
const looksBox = get('.looks');
const hero = createCandidateWindow();
hero.element.tabIndex = 0;
hero.element.role = 'group';
hero.element.ariaLabel = '候选框。方向键挪图，加号减号改大小';
get('.hero').append(hero.element);
const chips = createChips(looksBox, (picked) => done({ ...edits, picked }));

/** 画好的几种样子，和是照哪张图、哪份配方画的。没变的不用重画。 */
const painted = new Map<string, { readonly picture: Raster; readonly how: string; readonly sheet: Sheet; readonly strip: HTMLCanvasElement }>();

function paintedAs(look: Look) {
  const known = painted.get(keyOf(look));
  return known?.picture === session!.picture && known.how === JSON.stringify(recipeOf(look)) ? known : undefined;
}

const quick = document.createElement('canvas');
/** 先画一版糙的，几十毫秒就好。 */
function draft(recipe: Recipe): Raster {
  const scale = Math.min(Math.round(hero.area.width * devicePixelRatio) / CANVAS_WIDTH, 0.45);
  const strip = stripHeight(layoutWindow(lengthsOf(words()), settings.tier, settings.fontSize));
  const made = session!.draw(recipe, scale, { strip, quick: true });
  hero.paint(putPixels(made, quick));
  return made;
}

let round = 0;
/** 重新画一遍：候选框先糙后细，再画几个小块。又有新的变化就停下，让新的来。 */
async function repaint(): Promise<void> {
  const mine = ++round;
  if (!session) return;
  looksBox.ariaBusy = 'true';
  const now = chosen();
  if (!paintedAs(now)) {
    draft(recipeOf(now));
    await breathe();
    if (mine !== round) return;
    const recipe = recipeOf(now);
    const sheet = makeSheet(session, recipe);
    painted.set(keyOf(now), { picture: session.picture, how: JSON.stringify(recipe), sheet, strip: putPixels(sheet.strip) });
  }
  showSheet();
  speak();
  for (const look of current ? looks() : []) {
    await breathe();
    if (mine !== round) return;
    chips.paint(look, recipeOf(look), session);
  }
  looksBox.ariaBusy = 'false';
}

/** 把画好的放进候选框，看不清的词画上波浪线。 */
function showSheet(): void {
  const made = paintedAs(chosen());
  if (!made) return;
  hero.paint(made.strip);
  if (current) hero.underline(unclearWords(measure(made.sheet, words())));
}

/** 候选框下面那句话。 */
function speak(): void {
  const look = chosen();
  const made = paintedAs(look);
  if (phase() === 'finding') setLine({ text: '先摆了一版，找到人再换。', bad: false });
  else if (made) setLine(judge(made.sheet, words(), !isStill(edits.nudges[look.shape])));
}

const say = get('.say');
function setLine({ text, bad }: Clarity): void {
  const said = get('span', say);
  if (said.textContent !== text) said.textContent = text;
  say.classList.toggle('bad', bad);
}

/* ---------- 改一步，退一步 ---------- */

/** 改完一步：记一笔，好撤销。还在认的时候不另记，不然撤销会退回没认完的样子。 */
function done(next: Edits = edits): void {
  if (!current) return;
  const { past } = current;
  if (JSON.stringify(next) !== JSON.stringify(latest(current))) current.past = [...(latest(current).looking ? past.slice(0, -1) : past), next];
  goTo(latest(current));
}

function undo(): void {
  if (!current) return;
  if (edits === latest(current)) {
    if (current.past.length < 2) return;
    if (edits.looking) finder?.stop(); // 转过以后还没认完的，不用认了
    searches++;
    current.past = current.past.slice(0, -1);
  } // 不然就是刚动过，还没记下来，不要它就行了
  goTo(latest(current));
}

function goTo(next: Edits): void {
  clearTimeout(pausing);
  main.classList.remove('dragging');
  [edits, holding, exported] = [next, undefined, undefined];
  trouble = undefined; // 接着做别的了，刚才那张打不开的就不提了
  const turnedAway = session!.turnTo(next);
  // 圈住的东西太小，就换成更清楚的图
  if ((next.ring && session!.sharpen(next.ring, chosen().shape)) || turnedAway) showPicture();
  else showRings();
  update();
}

/* ---------- 把记着的显示出来 ---------- */

function update(): void {
  render();
  void repaint();
}

const [ime, steps] = [get('.ime'), get('.steps')];
/** 搬到 where 后面。已经在那儿就不动，动一下焦点就丢了。 */
const moveAfter = (what: HTMLElement, where: HTMLElement) => what.previousElementSibling !== where && where.after(what);

function render(): void {
  const now = phase();
  main.dataset['phase'] = now;
  main.dataset['full'] = String(full);
  main.dataset['exported'] = String(exported !== undefined);
  document.title = current ? `${current.name} - 输入法壁纸` : '输入法壁纸';
  moveAfter(ime, onWall ? get('.wall header') : get('.tune'));
  moveAfter(steps, onWall ? ime : get('footer'));
  renderTrouble();
  renderSteps();
  renderColours();
  if (onWall) return wall.show(settings);
  if (!session) return; // 猫还没画好

  const { previous, before, pinyin } = line();
  const [first, second] = [...get('.typed').children];
  first.textContent = previous + before;
  second.firstElementChild!.textContent = pinyin;
  for (const button of document.querySelectorAll<HTMLButtonElement>('.try button')) button.setAttribute('aria-pressed', String(button.value === sample));
  const look = chosen();
  const { base, whiteText } = recipeOf(look);
  hero.show(words(), settings, whiteText, rgb(base));
  hero.element.inert = !canChange();
  if (current) chips.show(looks().map((one) => ({ look: one, name: nameOf(one.shape, markOf(edits), session!.cutout), base: recipeOf(one).base })), look);
  renderTune();
  renderPicture();
  fit();
}

/** 整页的颜色都从图里取：底就是候选框的底色，字是配对的另一种底色。 */
function renderColours(): void {
  const { style, dataset } = page;
  if (onWall || !session) {
    for (const name of ['--base', '--ink']) style.removeProperty(name);
    dataset['tone'] = 'light';
    return;
  }
  const look = chosen();
  const pair = session.recipes(look.shape, markOf(edits), settings);
  style.setProperty('--base', rgb(recipeOf(look).base));
  style.setProperty('--ink', rgb(look.dark ? pair.light.base : pair.dark.base));
  dataset['tone'] = look.dark ? 'dark' : 'light';
}

function renderTune(): void {
  const { shape, dark } = chosen();
  const on = subject();
  if (on) tune.show(on, recipeOf({ shape, dark }).fade, session!.cutout);
  tune.swatches(swatchesFor(session!.recipes(shape, markOf(edits), settings), session!.hues, dark), dark ? edits.bases.dark : edits.bases.light);
  get('#still').hidden = !canChange() || isStill(edits.nudges[shape]);
  get('#undo').hidden = !current || current.past.length < 2;
}

function renderPicture(): void {
  const { looking, asking, using, ring, face } = edits;
  const shelf = current !== undefined && wall.pictures.includes(current);
  get('#or').textContent = opening ? '正在打开' : '也可以拖进来，或者按 Ctrl+V 粘贴。一次放很多张也行。';
  get('#told').textContent = told();
  get('#tell').textContent = tell();
  for (const id of ['#change', '#many']) get(id).hidden = shelf;
  get('#to-wall').hidden = !shelf;
  get('#to-wall').textContent = `回到那 ${wall.pictures.length} 张`;
  photoBox.inert = !current;
  get('#nobody').hidden = !asking;
  get('#seen').hidden = asking;
  get('#both').hidden = !isPair(edits) || using === 'all';
  for (const id of ['#turn', '#flip']) get(id).hidden = looking;
  get('#unmark').hidden = !ring;
  const notFace = get<HTMLInputElement>('#not-face');
  notFace.checked = !face;
  (notFace.parentElement as HTMLElement).hidden = !ring;
}

/** 图旁边的一小句：认到了什么。 */
function told(): string {
  if (opening) return '正在打开';
  if (edits.looking) return '正在找图里的人';
  if (edits.using === undefined) return edits.ring ? '按你圈的摆' : '';
  const people = edits.found?.people.length ?? 0;
  return people ? `认到 ${people} 个人` : '没认到人';
}

/** 看整张图的时候，告诉用户还能做什么。 */
function tell(): string {
  const { looking, asking, using, ring, found } = edits;
  if (opening) return '正在打开';
  if (looking) return '正在找图里的人，要几秒钟。';
  if (asking) return `${found ? '没找到人。' : ''}图里有人物的话，在头的中间按住往外拉，圈住整个头。`;
  if (using === undefined) return ring ? '圆圈可以拖。拖圈边改大小，拖小圆点转正。' : '想突出哪里，就在那里的中间按住往外拉，圈住它。';
  const people = found?.people.length ?? 0;
  if (!people) return '想突出别的地方，就在那里的中间按住往外拉，圈住它。';
  if (people === 1) return '不对的话，在头的中间按住往外拉，重新圈。';
  return isPair(edits) && using === 'all' ? '两个人一起摆进去了。点谁的头，就只摆谁。' : '点另一个人的头，就换成那一个。';
}

const textIn = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });

const troubleBox = get('.trouble');
/** 还没放图时写在按钮上面，别的时候在右下角。 */
function renderTrouble(): void {
  const home = phase() === 'empty' ? get('.start') : main;
  if (troubleBox.parentElement !== home) home.prepend(troubleBox);
  troubleBox.replaceChildren(...(trouble ? [textIn('b', trouble.title), ...trouble.lines.map((one) => textIn('p', one))] : []));
}

function renderSteps(): void {
  if (!exported) return;
  const file = textIn('b', exported);
  get('#keep').replaceChildren(...(onWall ? ['把“下载”里的 ', file, ' 解压到一个不会删的文件夹。'] : ['把 ', file, ' 从“下载”挪到一个不会删的文件夹。']));
  get('#which').textContent = onWall ? '解压出来的随便哪张' : '刚才那张图';
  get('#text-colour').textContent = onWall ? '名字带“白字”的选白色，别的选黑色' : chosen().dark ? '白色' : '黑色';
  get('#again').textContent = onWall ? '好了' : '接着改';
}

/** 屏幕放不下就把候选框缩小，图也跟着窗口重新摆。 */
function fit(): void {
  if (onWall || !session) return;
  hero.fit(main.getBoundingClientRect().right - get('.hero').getBoundingClientRect().left - 24);
  get('small', say).textContent = hero.shrink < 0.995 ? `这里放不下，按 ${Math.round(hero.shrink * 100)}% 显示。` : '';
  showSheet();
  placePhoto();
}

/* ---------- 原图 ---------- */

const [frame, photoBox] = [get('.frame'), get('.photo')];
const narrow = matchMedia('(max-width: 1000px)');
/** 换了一张图就直接摆过去；还是这张图就滑过去，看得出是同一张。 */
let slides = false;

function placePhoto(): void {
  const { picture } = session!;
  const { clientWidth: width, clientHeight: height } = frame;
  const box = (name: string) => get(name).getBoundingClientRect();
  let place;
  if (full) place = whole(picture, { width, height: Math.min(box('.stage').top, box('.tools').top) });
  else if (narrow.matches) place = above(picture, { width, height }, focus());
  else place = beside(picture, { width, height }, Math.min(box('.column').right, width * 0.62), focus());
  photoBox.classList.toggle('slides', slides);
  slides = true;
  for (const side of ['left', 'top', 'width', 'height'] as const) photoBox.style[side] = `${place[side]}px`;
  frame.style.maskImage = place.mask;
}

/** 图里最该看见的一点。 */
function focus(): Focus {
  const subject = edits.found?.subject;
  const found = subject && ('circle' in subject ? subject.circle : 'focus' in subject ? subject.focus : undefined);
  return edits.ring?.circle ?? found ?? { x: 0.5, y: 0.4 };
}

const photo = createPhoto(photoBox, {
  change({ ring, fresh }, held) {
    if (!current) return;
    if (edits.looking) finder?.stop(); // 用户自己圈了，就不用找了
    searches++;
    const now = chosen();
    edits = circled(edits, ring, fresh, now);
    exported = undefined;
    showRings();
    holding ??= fresh ? { shape: 'subject', dark: now.dark } : now;
    live(held);
  },
  settled: () => done(),
  tapped(which) {
    const person = which === undefined ? (isPair(edits) && edits.using === 'all' ? 0 : undefined) : others()[which]?.which;
    if (person !== undefined) done(use({ ...edits, picked: edits.picked?.shape === 'subject' ? edits.picked : undefined }, person, session!.cutout));
  },
});

/** 认到了、但没有圈住的人。 */
const others = () => (current && edits.found ? othersThan(edits.ring, edits.found.people, session!.picture.width / session!.picture.height) : []);
const showRings = () => photo.ring(edits.ring, others().map(({ circle }) => circle));

/** 换了一张图，或者图转了、翻了、变清楚了。 */
function showPicture(): void {
  slides = false;
  photo.show(session!.picture);
  showRings();
}

let glowing = 0;
/** 刚认到的时候把圈亮出来，过一会儿收起来，免得挡着图。鼠标移上去又出来。 */
function flashRings(): void {
  clearTimeout(glowing);
  main.classList.add('rings');
  glowing = window.setTimeout(() => main.classList.remove('rings'), 2600);
}

/* ---------- 拖动 ---------- */

/** 正在认的时候不让拖：一会儿就要换掉，拖了也白拖。 */
const canChange = () => phase() === 'ready' || phase() === 'asking';

function subject() {
  if (!session || !canChange()) return undefined;
  const look = chosen();
  return { recipe: automatic(edits, session, settings, look), nudge: edits.nudges[look.shape], pictureHeight: session.picture.height, width: hero.area.width };
}

const tune = createTune(get('.tune'), hero.element, subject, {
  change(nudge, held) {
    edits = { ...edits, nudges: { ...edits.nudges, [chosen().shape]: nudge } };
    main.classList.add('dragging');
    live(held);
  },
  settled: () => done(),
}, (base) => done({ ...edits, bases: { ...edits.bases, [chosen().dark ? 'dark' : 'light']: base } }));

let frameAsked = 0;
/** 跟着手画，画得糙一点；停下来不动，再画细。 */
function live(held: boolean): void {
  holding ??= chosen();
  round++; // 正在细画的先停下
  looksBox.ariaBusy = 'true';
  frameAsked ||= requestAnimationFrame(() => {
    frameAsked = 0;
    if (session && holding) follow(recipeOf(holding));
  });
  clearTimeout(pausing);
  pausing = window.setTimeout(() => (held ? void repaint() : done()), held ? 160 : 300);
}

function follow(recipe: Recipe): void {
  if (main.dataset['phase'] !== phase()) render(); // 认到一半自己圈了，或者导出以后又接着改
  const made = draft(recipe);
  const shown = checkList(brightnessOf(made), lengthsOf(words()), settings, recipe.whiteText);
  hero.underline(unclearWords(shown));
  setLine(sayClarity({ shown }, true));
  renderTune();
}

/* ---------- 放图、找头 ---------- */

const finder = openFinder(LANES);
/** 第几次认。图换了、用户自己圈了，还没认完的就不作数了。 */
let searches = 0;

/** 认现在这张图里的人，认到了再换上。looking 是已经送去认了。 */
async function search(looking = finder?.find(session!.picture)): Promise<void> {
  const mine = ++searches;
  const found = await looking;
  if (mine !== searches || !current) return;
  const next = recognise(edits, found, session!);
  current.past = [...current.past.slice(0, -1), next]; // 认完才算第一步，撤销不会退回还没认的时候
  if (next.asking) full = true; // 整张摆出来，好圈
  const still = trouble;
  goTo(next);
  if (still) fail(still); // 刚又放进来一张打不开的，那几句话还没看完
  flashRings();
}

let openings = 0;
/** 打开一张来改。以前改过的，接着上次的样子。 */
async function open(next: Picture): Promise<void> {
  const mine = ++openings;
  [opening, trouble] = [true, undefined];
  renderTrouble();
  if (onWall) wall.opening();
  else renderPicture();
  await breathe();
  const source = await decode(next.file, next.name);
  if (mine !== openings) {
    // 又放了一张进来，这张不要了
    if ('close' in source) source.close();
    return;
  }
  opening = false;
  if ('title' in source) return fail(source, next);
  const from = latest(next);
  let made: Session;
  let looking: ReturnType<Finder['find']> | undefined;
  try {
    made = openSession(source, (picture) => {
      if (from === START) looking = finder?.find(picture); // 像素一读出来就送去认，不用等颜色这些都量好
    });
  } catch (error) {
    source.close();
    if (looking && current && edits.looking) void search(); // 刚才那张的也跟着停了，重新认
    return fail(whyNot(error, next.name), next);
  }
  made.turnTo(from);
  leave();
  [session, current, edits, onWall, full] = [made, next, from, false, from.asking];
  wall.hide(next);
  scrollTo(0, 0);
  showPicture();
  update();
  if (from.looking) void search(looking);
}

/** 正在改的这一张先放下，改成什么样都记在 past 里了。 */
function leave(): void {
  clearTimeout(pausing);
  round++;
  searches++;
  session?.close();
  painted.clear();
  [session, current, holding, exported] = [undefined, undefined, undefined, undefined];
}

/** picture 是哪一张打不开。 */
function fail(what: Trouble, picture?: Picture): void {
  trouble = what;
  if (picture && wall.pictures.includes(picture)) picture.trouble = what;
  if (onWall) return render();
  renderPicture();
  renderTrouble();
}

/** 还没放图：铺一张自己画的猫，先看看做出来是什么样。 */
async function start(): Promise<void> {
  const image = new Image();
  image.src = cat;
  await image.decode();
  const source = await createImageBitmap(image);
  if (current || onWall) return source.close();
  [session, edits] = [openSession(source), CAT];
  showPicture();
  update();
}

/* ---------- 一次放很多张 ---------- */

const wall = createWall(get('.wall'), {
  find: async (picture) => finder?.queue(picture),
  open: (picture) => void open(picture),
  exported(name) {
    exported = name;
    render();
    focusOn(steps);
    scrollTo(0, 0);
  },
});

function showWall(): void {
  const from = current;
  if (from && session) {
    if (edits.looking) finder?.stop(); // 没认完的，到墙上接着认
    const look = chosen();
    const made = paintedAs(look);
    if (made && !edits.looking) from.laid = { ...layOut(made.sheet, !isStill(edits.nudges[look.shape])), edits, settings };
  }
  leave();
  openings++; // 正在打开的图不要了
  [onWall, full, opening, trouble] = [true, false, false, undefined];
  render();
  if (from) wall.focus(from);
}

/** 放进来几张图。adding 是原来的留着，再加几张。 */
function take(list: readonly Picture[], adding: boolean): void {
  const alone = !onWall && wall.pictures.length === 0;
  if (alone && !adding && list.length === 1) return void open(list[0]);
  if (alone && current) wall.add([current]);
  const added = list.slice(0, MOST - wall.pictures.length);
  wall.add(added);
  if (!alone && !onWall && list.length === 1 && added.length) return void open(added[0]); // 正在改其中一张，又放进来一张，就看这张新的
  showWall();
  if (added.length < list.length) fail(TOO_MANY(MOST, list.length - added.length));
}

listenForPictures({
  pictures: take,
  trouble: fail,
  hover(count) {
    main.classList.toggle('dropping', count > 0);
    if (count) main.dataset['drop'] = count > 1 ? `松手就放这 ${count} 张` : onWall || wall.pictures.length ? '松手就加上这张' : '松手就用这张';
  },
});
addEventListener('beforeunload', (e) => {
  if (wall.unsaved) e.preventDefault(); // 改了半天还没导出，关之前问一句
});

/* ---------- 用户的动作 ---------- */

for (const [id, key] of [['#tier', 'tier'], ['#font-size', 'fontSize'], ['#per-page', 'perPage']] as const) {
  const select = get<HTMLSelectElement>(id);
  select.value = String(settings[key]);
  select.addEventListener('change', () => {
    settings = key === 'tier' ? { ...settings, tier: select.value as Tier } : { ...settings, [key]: Number(select.value) };
    saveSettings(settings);
    exported = undefined; // 墙上的都要重新摆，刚才导出的不作数了
    update();
  });
}

for (const [id, { name }] of Object.entries(SAMPLES)) {
  const button = make(`<button type="button" value="${id}">${name}</button>`);
  button.addEventListener('click', () => {
    sample = id as SampleId;
    update();
  });
  get('.try').append(button);
}

const on = (id: string, action: () => void) => get(id).addEventListener('click', action);

/** 按钮按完自己就没了，键盘的焦点得有个去处。 */
const focusOn = (what: HTMLElement) => what.focus({ preventScroll: true });
on('#undo', () => {
  undo();
  if (get('#undo').hidden) focusOn(hero.element);
});
on('#still', () => {
  done({ ...edits, nudges: { ...edits.nudges, [chosen().shape]: STILL } });
  focusOn(hero.element);
});
on('#nobody', () => {
  full = false;
  done({ ...edits, asking: false, face: false, nobody: true });
  focusOn(get('#see-all'));
});
on('#both', () => done(use(edits, 'all', session!.cutout)));
on('#turn', () => {
  done(turned(edits, session!.picture));
  if (edits.looking) void search(); // 转正了，再认一遍
});
on('#flip', () => done(mirrored(edits)));
on('#not-face', () => done({ ...edits, face: !edits.face, using: undefined })); // 认错了，改按圈来
on('#unmark', () => done(circled(edits, undefined, true, chosen())));

function see(all: boolean): void {
  full = all;
  update();
  focusOn(get(!all ? '#see-all' : edits.asking ? '#nobody' : '#seen'));
}
on('#see-all', () => see(true));
on('#seen', () => see(false));
on('#to-wall', showWall);

on('#save', async () => {
  if (!current || !session) return;
  const [from, look] = [current, chosen()];
  const button = get<HTMLButtonElement>('#save');
  main.inert = true; // 存好以前不能改，不然存下来的和看到的对不上
  button.textContent = '正在导出';
  await breathe();
  const file = await toPng(session.draw(recipeOf(look), 1));
  main.inert = false;
  button.textContent = '导出图片';
  if (current !== from) return; // 这会儿又放了一张进来
  if (!file) return fail(TOO_LARGE(from.name));
  const name = nameFor(from.name, look.dark);
  download(file, name);
  from.saved = edits;
  exported = name;
  update();
  focusOn(steps);
  steps.scrollIntoView({ block: 'nearest' });
});
on('#again', () => {
  exported = undefined;
  update();
  focusOn(get(onWall ? '#save-all' : '#save'));
});

addEventListener('keydown', (e) => {
  if (main.inert || e.altKey || e.metaKey) return;
  if (e.ctrlKey) {
    if (e.key.toLowerCase() !== 'z' || e.shiftKey) return;
    e.preventDefault();
    return onWall ? wall.putBack() : undo();
  }
  if (!current || (e.target as Element).matches('select')) return;
  if (e.key === 'Escape') {
    if (full) see(false);
    else if (wall.pictures.includes(current)) showWall();
    return;
  }
  const picked = phase() !== 'exported' && /^[1-6]$/.test(e.key) ? looks()[Number(e.key) - 1] : undefined;
  if (picked) done({ ...edits, picked });
});

let size = '';
new ResizeObserver(() => {
  const now = `${frame.clientWidth} ${frame.clientHeight}`;
  if (onWall || now === size) return;
  size = now;
  slides = false;
  fit();
  void repaint();
}).observe(frame);
update();
void start();
