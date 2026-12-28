// Farah on the desktop: the puppet with the screens as her room. Positions are in pixels at 100% scaling.

const calm = { matches: false };
let out = true, covered = false, painted = '', tossed = false;
let screens = [{ all: [0, 0, 1920, 1080], work: [0, 0, 1920, 1040] }]; // left, top, right, bottom, with and without the taskbar
let page = null; // [x, y, k]: where the page of the linked browser starts, and how big its pixels are here
const TOSS_SPEED = 1000; // a throw this hard over the browser goes in, as hard as the one that takes her out

const onScreen = () => out && !covered;
const describe = () => {}, drawBody = () => {}, hitWall = () => {};
let spot = [0, 0]; // where she was last put down or landed
function keepPlace(pos) { spot = [...pos]; }
const caretPoint = () => [target.x, target.y];
function paint() {
  const groups = compose();
  // A dot for a reply that waits
  if (notices) groups.push({ m: [1, 0, 0, 1, 0, 0], o: 1, paths: [{ d: FACE.tools.disc(190, 175, 62, 62), fill: '#FAF9F5' }, { d: FACE.tools.disc(190, 175, 46, 46), fill: '#C46686' }] });
  painted = groups.map(({ m, o, paths }) => ['g ' + [...m, o].join(' '), ...paths.map((p) => `p ${p.fill}${p.edge ? ' ' + p.edge : ''}\t${p.d}`)].join('\n')).join('\n');
}

// ---------- What she says here: the window measures the words and draws the balloon ----------
let speech = { line: '', until: 0 }, saidAt = 0, balloonKey = '', forPage = '';
const mayTalk = () => onScreen() && allows('bubbles');
const spokeAt = () => saidAt, noteSpoke = (at) => { saidAt = at; };
function say(line, ms = SPEAK_MS) { lastLine = line; speech = { line, until: clock + ms }; }
const UPDATE_LINES = { found: (v) => `Achei a ${v}. Troco de roupa e já volto.`, latest: (v) => `Já tô na última, a ${v}. Ansiedade tua.`, failed: () => 'O GitHub não me atendeu. Tenta de novo daqui a pouco.' };
function tellUpdate(kind, version) { if (onScreen()) say(UPDATE_LINES[kind](version)); } // asked for, so it speaks even with the balloons off
function hush() { speech.until = 0; }
const words = () => (clock < speech.until && onScreen() ? speech.line : '');
// Where a balloon with a box of w by h goes, then its drawing if that changed
function balloon(w, h) {
  const middle = body.pos.map((v) => v + SIZE / 2), { left, top, tail, below } = balloonSpot(w, h, (screenAt(...middle) || screens[0]).work);
  const key = [w, h, tail, below, anim.take].join(), same = key === balloonKey;
  balloonKey = key;
  return `${left} ${top}\n` + (same ? '' : ['g', 1 / BALLOON.K, 0, 0, 1 / BALLOON.K, 0, 0, 1].join(' ') + '\n' + BALLOON.draw(w, h, tail, below, anim.take).map((p) => `p ${p.fill}\t${p.d}`).join('\n'));
}

// ---------- Useful things: replies that wait, music, dinner ----------
const CALL_EVERY = 9000, CALLS = 2; // then only the dot stays
const LEAPS = [0, 360, 720]; // when each skip of a call starts
const LONG_SIT = 3 * 60 * 60 * 1000, BREAK_MS = 10 * 60 * 1000, NAG_EVERY = 12 * 60 * 60 * 1000;
let notices = 0, calls = 0, callAt = 0, leaps = 0, called = false;
let satAt = Date.now(), naggedAt = -Infinity, track = '';
function setNotices(n) {
  if (n > notices && allows('skips')) { calls = CALLS; callAt = clock + 800; } // after the face of the new mood
  notices = n;
  paint();
}
// A light skip that leans a little to one side. The spring brings her back to her place.
function leap(side) {
  body.speed = [side * 60, -270];
  body.spin += side * 70;
  body.squash[1] = 0.03;
  body.pos[1] -= 1; // off her place, or she would count as settled
  wake();
}
function setMusic(title, artist) {
  music = title != null;
  const now = JSON.stringify([title, artist]);
  if (music && allows('music') && now !== track) {
    const short = (text) => (text.length > 40 ? text.slice(0, 38).trimEnd() + '...' : text);
    maySay('music', { title: short(title), artist: short(artist) });
  }
  track = now;
}
function beUseful(idleMs) {
  const now = Date.now(), hour = new Date().getHours();
  if (idleMs > BREAK_MS) satAt = now;
  if (calls && lastMood === 'concerned') calls = 0; // the dot is enough on a bad day
  if (calls && clock > callAt && onScreen() && body.mode === 'rest' && !turn.away) {
    startIdle('call', 'call');
    leaps = 0;
    if (calls-- === CALLS && mayTalk() && !(tagged && mood === 'neutral')) say(lineFor('ready'), 8000);
    callAt = clock + CALL_EVERY;
  }
  if (idle?.id === 'call' && !grab && body.mode === 'rest' && idle.ms >= LEAPS[leaps]) leap(leaps++ % 2 ? 1 : -1);
  if (allows('dinner') && now - satAt > LONG_SIT && (hour >= 22 || hour < 5) && now - naggedAt > NAG_EVERY && !covered && lastMood !== 'concerned') {
    naggedAt = now;
    if (out) { if (mayTalk()) say(lineFor('dinner'), 8000); }
    else forPage = lineFor('dinner');
  }
}
const holds = ([l, t, r, b], x, y) => x >= l && x < r && y >= t && y < b;
const screenAt = (x, y) => screens.find((s) => holds(s.all, x, y));
// The screen she is on, stretched over any neighbour that touches it at her height or column
function bounds() {
  const x = body.pos[0] + SIZE / 2, y = body.pos[1] + SIZE / 2;
  const far = ({ all: [l, t, r, b] }) => Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b));
  const here = screenAt(x, y) || screens.reduce((a, b) => far(b) < far(a) ? b : a);
  const [l, t, r, b] = here.all, inX = within(x, [l, r - 1]), inY = within(y, [t, b - 1]);
  const side = (i, px, py) => (screenAt(px, py) || here).work[i];
  return [[side(0, l - 1, inY), side(2, r, inY) - SIZE], [side(1, inX, t - 1), side(3, inX, b) - SIZE]];
}

// Umm al-Qura dates as yyyymmdd, since QuickJS has no Intl: the first days of Ramadan, Eid al-Fitr and Eid al-Adha up to 2045
const RAMADAN = [20270208, 20280128, 20290116, 20300105, 20301226, 20311216, 20321204, 20331123, 20341112, 20351101, 20361021, 20371010, 20380930, 20390919, 20400908, 20410828, 20420817, 20430806, 20440726, 20450716];
const FITR = [20270309, 20280226, 20290214, 20300204, 20310124, 20320114, 20330103, 20331223, 20341212, 20351201, 20361119, 20371109, 20381029, 20391019, 20401007, 20410927, 20420916, 20430905, 20440824, 20450814];
const ADHA = [20270516, 20280505, 20290424, 20300413, 20310402, 20320322, 20330312, 20340301, 20350219, 20360208, 20370127, 20380116, 20390105, 20391226, 20401215, 20411204, 20421123, 20431112, 20441101, 20451021];
function hijri(day) {
  const days = (n) => Math.round((day - new Date(Math.floor(n / 10000), Math.floor(n / 100) % 100 - 1, n % 100, 12)) / 864e5);
  for (const [first, list, length] of [[901, RAMADAN, 30], [1001, FITR, 3], [1210, ADHA, 4]]) {
    for (const start of list) {
      const n = days(start);
      if (n >= 0 && n < length && !(first === 901 && FITR.some((end) => days(end) >= 0 && days(end) < 3))) return first + n;
    }
  }
  return 0;
}

// ---------- What the browser and the Claude app say ----------
const SILENT_MS = 150 * 1000; // a browser tab speaks at least every minute, so after this it is gone
const TOLD_MS = 30 * 60 * 1000; // the Claude app only speaks when the mood changes
let voice = null; // { tab, at, news }: who she is listening to
const told = new Map(); // tab -> the last thing it said about its reply
const alive = () => !!voice && Date.now() - voice.at < (voice.tab === 'claude' ? TOLD_MS : SILENT_MS);
function hear(text) {
  const news = JSON.parse(text), key = JSON.stringify([news.mood, news.tagged, news.since]), before = told.get(news.tab);
  told.set(news.tab, key);
  if (told.size > 50) told.delete(told.keys().next().value);
  // A tab takes over when its reply changes, or when you are looking at it as it speaks for the first time
  const changed = before === undefined ? !!news.view || news.tab === 'claude' : before !== key;
  if (news.tab !== voice?.tab && alive() && !changed) return;
  const began = news.since && news.since !== voice?.news.since;
  voice = { tab: news.tab, at: Date.now(), news };
  if (began || news.tab === 'claude') turnAway(false); // a new message is the apology
  if (news.react) reaction = { id: news.react[0], until: news.react[1] };
  if (news.caret && page) {
    const left = news.caret[2] - Date.now();
    if (left > 0) {
      typedAt = clock;
      Object.assign(target, { field: null, x: page[0] + news.caret[0] * page[2], y: page[1] + news.caret[1] * page[2], moved: true, until: clock + left });
    }
  }
  update();
}
// The settings that the panel in the browser sent
function setSettings(text) {
  settings = JSON.parse(text);
  if (!allows('skips')) calls = 0;
  if (!allows('bubbles')) hush();
  update();
  paint();
}
function update() {
  const news = alive() ? voice.news : {};
  mood = news.mood || 'neutral';
  tagged = !!news.tagged;
  lastMood = news.lastMood || mood;
  working = !!news.since;
  streamStart = news.since || 0;
  setLook(news.wear === undefined ? pickFor(new Date(), null) : news.wear);
}

// ---------- One step, called by the window ----------
const mouse = [NaN, NaN];
let tickAt = 0, updateAt = 0;
function step(now, mx, my, idleMs) {
  clock = now;
  const run = frame;
  frame = null;
  if (run) run(now);
  if (mx !== mouse[0] || my !== mouse[1]) {
    if (!Number.isNaN(mouse[0])) glance(mx, my);
    [mouse[0], mouse[1]] = [mx, my];
  }
  const slept = Date.now() - active > IDLE_MS;
  active = Date.now() - idleMs;
  beUseful(idleMs);
  if (now - updateAt > 1000 || (slept && idleMs < 1000)) { updateAt = now; update(); }
  if (now - tickAt > 30) { tickAt = now; tick(); }
  if (body.mode !== 'thrown') tossed = false;
  const { tilt, sx, sy } = bent();
  return [onScreen() ? 1 : 0, body.frame ? 1 : 0, tossed ? 1 : 0, body.pos[0], body.pos[1], tilt, sx, sy, body.speed[0], body.speed[1]];
}
function release(clicked) {
  if (clicked && notices && grab && body.mode !== 'held') {
    called = true; // the click answers the notice, and is not a poke
    grab = null;
    calls = 0;
    if (idle) stopIdle();
    return;
  }
  letGo(clicked);
  tossed = body.mode === 'thrown' && Math.hypot(...body.speed) > TOSS_SPEED;
}
// She flies in from the browser
function arrive(x, y, vx, vy) {
  if (idle) stopIdle();
  tossed = false; // only your own hand sends her back
  Object.assign(body, { mode: 'thrown', pos: [x, y], speed: [vx, vy], goal: [x + 1, y], squash: [0, 0], whirl: 0 });
  out = true;
  wake();
  paint();
}
function setOut(value) {
  out = value;
  grab = null;
  tossed = false;
  body.mode = 'rest';
  if (out) { stay(spot); body.pos = [...body.goal]; settle(); paint(); }
}
// She comes along from the page at x, y to her spot
function hop(x, y) {
  setOut(true);
  body.pos = [x, y];
  stay(spot);
}
// Whoever takes her out speaks next
function forget() { voice = null; }
function setScreens(list) { screens = list; if (body.mode === 'rest') stay(); }
// Back inside the nearest screen
function stay(from = body.pos) { body.goal = from.map((v, i) => Math.round(within(v, bounds()[i]))); wake(); }
function startAt(x, y) { body.goal = [x, y]; settle(); stay(); settle(); spot = [...body.pos]; update(); paint(); }
