// Farah on claude.ai: reads the page, places her beside the composer and draws her as SVG.

const NAME = 'Farah';

// Everything that depends on claude.ai's markup. If the site changes, fix it here.
const SEL = {
  composer: '[contenteditable="true"][aria-label*="prompt"], [contenteditable="true"][role="textbox"], [contenteditable="true"].ProseMirror',
  streaming: 'button[aria-label="Stop response"], [data-is-streaming="true"]',
  sent: '[data-testid="user-message"]',
  notReply: '[contenteditable]:not([contenteditable="false"]), textarea, pre, code, script, style, #farah-face, #farah-bubble, #farah-panel',
  homeLink: 'a[href="/new"], a[href="/"]'
};
if (SITE) SEL.composer = ':not(*)'; // nothing you write elsewhere is hers to watch

// ---------- Settings: kept by Tampermonkey, the same for every tab ----------
// Up to 0.24 there was one value for each
const OLD_SETTINGS = {
  off: [['shown', !GM_getValue('hidden', false)], ['bubbles', GM_getValue('bubbles', true)], ['follow', GM_getValue('follow', true)]].filter(([, on]) => !on).map(([id]) => id),
  birthday: GM_getValue('birthday', 0), hair: 'hijab', at: 0
};
const readSettings = () => { settings = GM_getValue('settings', OLD_SETTINGS); };
readSettings();
function keepSettings(next) {
  settings = next;
  GM_setValue('settings', settings);
  if (!allows('bubbles')) hush();
  update();
}

// ---------- Widget ----------
const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs, parent) => {
  const el = document.createElementNS(SVG, tag);
  for (const k in attrs) el.setAttribute(k, attrs[k]);
  if (parent) parent.append(el);
  return el;
};
const host = document.createElement('div');
host.id = 'farah-face';
Object.assign(host.style, {
  position: 'fixed', left: '0', top: '0', width: SIZE + 'px', height: SIZE + 'px', zIndex: SITE ? '2147483647' : '40', display: 'none',
  borderRadius: SIZE / 4 + 'px', background: '#D97757', overflow: 'hidden', cursor: 'grab', touchAction: 'none', userSelect: 'none'
});
const svg = svgEl('svg', { viewBox: '80 65 860 860', width: SIZE, height: SIZE, role: 'img' });
host.append(svg);
document.body.append(host);
// Elsewhere other scripts may already use the highest z-index, so she goes into the browser's top layer, which is above any of it
if (SITE) {
  host.popover = 'manual';
  Object.assign(host.style, { inset: 'auto', left: '0', top: '0', margin: '0', padding: '0', border: '0' });
}
let dialogBelow = null;
function stayOnTop() {
  if (!host.showPopover || document.fullscreenElement) return; // a film on the whole screen is left alone
  // A dialog that opened after her covers her until she enters again
  const dialog = [...document.querySelectorAll('dialog:modal')].pop() || null;
  if (dialog && dialog !== dialogBelow && host.matches(':popover-open')) host.hidePopover();
  dialogBelow = dialog;
  if (!host.matches(':popover-open')) host.showPopover();
}
// Some shapes are also stroked in their own color, to stand out from what is behind them
function rim(el, { fill, edge }) {
  if (edge) for (const [k, v] of [['stroke', fill], ['stroke-width', edge], ['stroke-linejoin', 'round']]) el.setAttribute(k, v);
  else el.removeAttribute('stroke');
}
function paint() {
  const groups = compose();
  while (svg.childElementCount > groups.length) svg.lastChild.remove();
  while (svg.childElementCount < groups.length) svgEl('g', {}, svg);
  groups.forEach(({ m, o, paths }, i) => {
    const g = svg.children[i];
    g.setAttribute('transform', `matrix(${m.map((v) => v.toFixed(4)).join(' ')})`);
    g.setAttribute('opacity', o);
    while (g.childElementCount > paths.length) g.lastChild.remove();
    while (g.childElementCount < paths.length) svgEl('path', {}, g);
    paths.forEach((p, k) => { g.children[k].setAttribute('d', p.d); g.children[k].setAttribute('fill', p.fill); rim(g.children[k], p); });
  });
  placeBubble();
}
function drawBody() {
  const [x, y] = body.pos, { tilt, sx, sy } = bent(), still = !body.frame;
  host.style.transform = `translate(${still ? Math.round(x) : x.toFixed(2)}px, ${still ? Math.round(y) : y.toFixed(2)}px)`
    + (still ? '' : ` rotate(${tilt.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
  placeBubble();
  placePanel();
}
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const onScreen = () => !document.hidden && host.style.display !== 'none';
const describe = () => svg.setAttribute('aria-label', `${NAME}, ${turn.away ? 'back turned' : 'mood: ' + shown.replace('_', ' ')}${worn.now ? ', wearing: ' + worn.now : ''}`);

// ---------- Speech bubble: a short line, rarely ----------
let hushTimer = 0;
const bubble = document.createElement('div'), balloon = document.createElement('div'), words = document.createElement('span');
bubble.id = 'farah-bubble';
bubble.lang = 'pt-BR';
bubble.setAttribute('aria-hidden', 'true');
Object.assign(bubble.style, { position: 'fixed', left: '0', top: '0', zIndex: '41', width: 'max-content', maxWidth: '216px', pointerEvents: 'none', opacity: '0', transition: 'opacity 0.18s' });
Object.assign(balloon.style, { position: 'relative', padding: '10px 17px 11px' });
Object.assign(words.style, { position: 'relative', display: 'block', color: '#141413', fontSize: '16px', fontWeight: '500', lineHeight: '1.25', textAlign: 'center', textWrap: 'balance' });
const paperSvg = svgEl('svg', {}, balloon), sheets = [0, 1, 2].map(() => svgEl('path', {}, paperSvg));
Object.assign(paperSvg.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', overflow: 'visible' });
balloon.append(words);
bubble.append(balloon);
document.body.append(bubble);
let speaking = false, drawn = '';
// The page's own Anthropic Serif or Sans, under whatever name the site registers it
function pageFont(kind) {
  const like = new RegExp(`anthropic[\\s_-]*${kind}`, 'i');
  const own = [...document.fonts].map((f) => f.family.replace(/["']/g, '')).find((name) => like.test(name) && !/fallback/i.test(name));
  return `${own ? `"${own}", ` : ''}"Anthropic ${kind}", ${kind === 'Serif' ? 'Georgia, "Times New Roman", serif' : '"Segoe UI", Helvetica, Arial, sans-serif'}`;
}
// Above her, or below when there is no room, and always inside the window. The tail keeps pointing at her.
function placeBubble() {
  if (!speaking) return;
  const w = bubble.offsetWidth, h = bubble.offsetHeight, { left, top, tail, below } = balloonSpot(w, h, [0, 0, innerWidth, innerHeight]);
  bubble.style.transform = `translate(${left}px, ${top}px)`;
  const key = [w, h, tail, below, anim.take].join();
  if (key === drawn) return;
  drawn = key;
  balloon.style.transformOrigin = `${tail}px ${below ? -BALLOON.TAIL : h + BALLOON.TAIL}px`;
  paperSvg.setAttribute('viewBox', `0 0 ${w * BALLOON.K} ${h * BALLOON.K}`);
  BALLOON.draw(w, h, tail, below, anim.take).forEach((p, i) => { sheets[i].setAttribute('d', p.d); sheets[i].setAttribute('fill', p.fill); });
}
// A wrapped line leaves the box as wide as it may get, so shrink it to the words
function fitWords() {
  balloon.getAnimations().forEach((a) => a.finish()); // measured at full size
  bubble.style.width = 'max-content';
  const range = document.createRange();
  range.selectNodeContents(words);
  bubble.style.width = Math.ceil(range.getBoundingClientRect().width) + 36 + 'px';
  placeBubble();
}
function hush() {
  clearTimeout(hushTimer);
  speaking = false;
  bubble.style.opacity = '0';
}
function say(line) {
  words.textContent = lastLine = line;
  words.style.fontFamily = pageFont('Serif');
  speaking = true;
  bubble.style.opacity = '1';
  fitWords();
  const font = `500 16px ${words.style.fontFamily}`;
  if (!document.fonts.check(font)) document.fonts.load(font).then(fitWords, () => {}); // the font may arrive after the words
  if (!calm.matches) balloon.animate([{ transform: 'scale(0.4) rotate(-5deg)' }, { transform: 'scale(1.06) rotate(1.5deg)', offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); // pops out of the tail
  clearTimeout(hushTimer);
  hushTimer = setTimeout(hush, SPEAK_MS);
}
// The last time she spoke is shared by every tab
const mayTalk = () => allows('bubbles') && allows('shown') && !SITE && !link.out && !document.hidden && !panel.open;
const spokeAt = () => GM_getValue('spokeAt', 0), noteSpoke = (at) => GM_setValue('spokeAt', at);

// ---------- Position: beside the composer when there is room, perched on top of it when there is not ----------
// Set by dragging, measured from the composer's top right corner. A side panel, such as a thread, has its own.
const offsets = { offset: GM_getValue('offset', null), offsetSide: GM_getValue('offsetSide', null), offsetSite: GM_getValue('offsetSite', null) };

// ---------- Eyes: the mouse and the caret. This part only reads positions. ----------
addEventListener('pointermove', (e) => {
  if (SITE || (!e.movementX && !e.movementY)) return; // a page shifting under a still mouse sends moves too
  glance(e.clientX, e.clientY);
}, { passive: true, capture: true });
addEventListener('input', (e) => {
  const field = e.target.closest?.(SEL.composer);
  if (!field) return;
  typedAt = performance.now();
  Object.assign(target, { field, moved: true, until: typedAt + READ_MS });
}, { passive: true, capture: true });

function caretPoint(field) {
  const sel = getSelection(), box = field.getBoundingClientRect();
  const r = sel.rangeCount && field.contains(sel.focusNode) ? sel.getRangeAt(0).getBoundingClientRect() : null;
  return r && r.height ? [r.right, r.top + r.height / 2] : [box.left, box.top + box.height / 2]; // an empty line has no caret box
}

const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 150 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };

// ---------- Panes: a project shows its chat and a thread side by side, each with a composer. She lives in the one you use. ----------
const pane = { input: null, x: 0 }; // the composer she belongs to, and where it was last seen
const middle = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
// One composer for each pane, left to right. Boxes above one another, as when a message is edited, share a pane.
function composers() {
  const found = [];
  for (const el of [...document.querySelectorAll(SEL.composer)].filter(visible)) {
    const r = el.getBoundingClientRect(), i = found.findIndex(({ r: q }) => r.left < q.right && q.left < r.right);
    if (i < 0) found.push({ el, r });
    else if (r.bottom > found[i].r.bottom) found[i] = { el, r };
  }
  return found.sort((p, q) => p.r.left - q.r.left).map(({ el }) => el);
}
// The biggest part of the page around a composer that holds no other pane's composer
function areaOf(input, all = composers()) {
  let area = input;
  const others = all.filter((el) => el !== input);
  while (area !== document.body && area.parentElement && !others.some((el) => area.parentElement.contains(el))) area = area.parentElement;
  return area;
}
function currentComposer(all = composers()) {
  // Lost when the site rebuilds or closes a pane: take the one nearest to where it was
  if (!all.includes(pane.input)) {
    const lost = watched.get(pane.input);
    pane.input = all.reduce((best, el) => !best || Math.abs(middle(el) - pane.x) < Math.abs(middle(best) - pane.x) ? el : best, null);
    if (lost && pane.input && !watched.has(pane.input)) watched.set(pane.input, lost);
  }
  if (pane.input) pane.x = middle(pane.input);
  return pane.input;
}
const offsetKey = () => { if (SITE) return 'offsetSite'; const all = composers(); return all.indexOf(currentComposer(all)) > 0 ? 'offsetSide' : 'offset'; };
function moveTo(input) {
  if (!input || input === pane.input) return false;
  pane.input = input;
  pane.x = middle(input);
  draft.length = 0;
  draft.loud = false;
  moodAt = performance.now();
  return true;
}
// Clicking or writing anywhere in a pane calls her there
function follow(e) {
  if (body.mode !== 'rest' || !(e.target instanceof Element) || host.contains(e.target)) return;
  const all = composers();
  if (all.length > 1 && moveTo(all.find((el) => areaOf(el, all).contains(e.target)))) update();
}
for (const type of ['pointerdown', 'focusin', 'input']) addEventListener(type, follow, { passive: true, capture: true });

function composerBox() {
  // Elsewhere there is no composer, so she sits in the corner
  if (SITE) return { box: { right: innerWidth - SIZE - 36, top: innerHeight - SIZE - 24, bottom: innerHeight - 24 }, column: null };
  const input = currentComposer();
  if (!input) return null;
  // The editable area sits inside a rounded box that also holds the buttons
  let box = input, column = null;
  for (let el = input.parentElement; el && el !== document.body; el = el.parentElement) {
    const r = el.getBoundingClientRect();
    if (r.height > innerHeight * 0.6) { column = r; break; }
    if (parseFloat(getComputedStyle(el).borderTopLeftRadius) >= 8) box = el;
  }
  return { box: box.getBoundingClientRect(), column };
}
const bounds = () => [innerWidth, innerHeight].map((size) => [4, Math.max(4, size - SIZE - 4)]); // keeps her inside the window
function place() {
  if (body.mode !== 'rest') return;
  // With the settings open she is there to point at, only faded when she is hidden or on the desktop
  const gone = !allows('shown') || link.out, found = gone && !panel.open ? null : composerBox(), appearing = host.style.display === 'none';
  host.style.display = found ? 'block' : 'none';
  host.style.opacity = gone ? '0.35' : '';
  if (!found) { placePanel(); return hush(); }
  const { box, column } = found, room = (column ? column.right : innerWidth) - box.right;
  const offset = offsets[offsetKey()];
  let x, y;
  if (offset) { x = box.right + offset.x; y = box.top + offset.y; }
  else if (room >= SIZE + 24) { x = box.right + 12; y = box.bottom - SIZE; }
  else { x = box.right - SIZE - 8; y = box.top - SIZE - 8; }
  body.goal = [x, y].map((v, i) => Math.round(within(v, bounds()[i])));
  if (appearing) settle();
  else wake();
  placePanel();
}
function keepPlace([x, y]) {
  // Dropped or thrown into another pane, she moves in there
  const all = composers(), centre = x + SIZE / 2;
  if (all.length > 1) moveTo(all.find((el) => { const r = areaOf(el, all).getBoundingClientRect(); return centre >= r.left && centre < r.right; }));
  const found = composerBox(), key = offsetKey();
  if (found) GM_setValue(key, offsets[key] = { x: x - found.box.right, y: y - found.box.top });
}

// ---------- Draft: reacts to how you write. The text is read on this page only, and nothing of it is stored or sent. ----------
const LONG_DRAFT = 600; // characters
const draft = { length: 0, loud: false, erasedAt: -Infinity };
addEventListener('keydown', (e) => {
  if (!e.target.closest?.(SEL.composer)) return;
  const cut = (e.ctrlKey || e.metaKey) && /^[xz]$/i.test(e.key);
  if (e.key === 'Backspace' || e.key === 'Delete' || cut) draft.erasedAt = performance.now();
  else if (e.key === 'Enter') draft.erasedAt = -Infinity;
}, { passive: true, capture: true });
function readDraft() {
  const field = currentComposer(), now = performance.now();
  const text = field ? field.textContent.trim() : '', before = draft.length, erased = now - draft.erasedAt < 1000;
  // Counts down one key at a time too, so the longest draft since it was last empty is what matters
  draft.length = text ? Math.max(before, text.length) : 0;
  const letters = text.slice(-24).replace(/[^\p{L}]/gu, ''), capitals = letters.replace(/[^\p{Lu}]/gu, '').length;
  const loud = letters.length >= 12 && capitals / letters.length > 0.85, fresh = now - typedAt < 1500;
  const shouted = loud && !draft.loud && fresh;
  draft.loud = loud;
  if (turn.away || lastMood === 'concerned' || !allows('typing')) return;
  if (!text && before >= 20 && erased) { react('skeptical', 2800); maySay('erased'); }
  else if (shouted) { react('startled', 2000); maySay('shouting'); }
  else if (text.length > LONG_DRAFT && fresh && reaction.until < Date.now() + 1000) react('focused', READ_MS);
}

// Sending a message is the apology. The key also covers a message sent while a reply is still coming.
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.closest?.(SEL.composer)?.textContent.trim()) turnAway(false);
}, { passive: true, capture: true });

// ---------- Pointer ----------
const holding = () => { host.style.cursor = body.mode === 'held' ? 'grabbing' : 'grab'; };
host.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  press(e.clientX, e.clientY);
  host.setPointerCapture(e.pointerId);
  e.preventDefault(); // keep the caret in the composer
  holding();
});
host.addEventListener('pointermove', (e) => {
  strokeTo(e.clientX, e.clientY);
  dragTo(e.clientX, e.clientY);
  holding();
});
for (const type of ['pointerup', 'pointercancel']) host.addEventListener(type, () => { letGo(type === 'pointerup'); holding(); });
host.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (SITE) settingsAtHome();
  else if (panel.open) closePanel();
  else openPanel();
});

// Islamic month and day, from the browser's own Umm al-Qura calendar. Local moon sighting can differ by a day.
const HIJRI = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { month: 'numeric', day: 'numeric' });
const hijri = (day) => {
  if (HIJRI.resolvedOptions().calendar !== 'islamic-umalqura') return 0;
  const parts = HIJRI.formatToParts(day), get = (type) => Number(parts.find((p) => p.type === type).value);
  return get('month') * 100 + get('day');
};

// ---------- Weather: off until a city is set. Data by Open-Meteo.com (CC BY 4.0). ----------
const SKY_MS = 30 * 60 * 1000, SKY_RETRY_MS = 10 * 60 * 1000, SKY_STALE_MS = 2 * 60 * 60 * 1000;
let city = GM_getValue('city', null); // { name, lat, lon }, rounded to about 10 km
let skyAsked = 0;

const getJson = (url) => new Promise((resolve, reject) => GM_xmlhttpRequest({
  method: 'GET', url, anonymous: true, timeout: 15000,
  onload: (r) => { try { r.status === 200 ? resolve(JSON.parse(r.responseText)) : reject(new Error('HTTP ' + r.status)); } catch (e) { reject(e); } },
  onerror: () => reject(new Error('no connection')), ontimeout: () => reject(new Error('timeout'))
}));
// The worst weather wins
function skyFor({ temperature_2m: temp, weather_code: code, wind_gusts_10m: gusts }) {
  if (code >= 95) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'umbrella';
  if (temp < 12) return 'catscarf';
  if (temp >= 32) return 'fan';
  if (gusts > 45) return 'pinwheel';
  return null;
}
// The last answer is stored, so every tab and reload shares one request
function sky() {
  if (!city || !allows('weather')) return null;
  const saved = GM_getValue('sky', null), age = saved && saved.city === city.name ? Date.now() - saved.at : Infinity;
  if (age > SKY_MS && Date.now() - skyAsked > SKY_RETRY_MS && !document.hidden && allows('shown')) {
    skyAsked = Date.now();
    const asked = city;
    getJson(`https://api.open-meteo.com/v1/forecast?latitude=${asked.lat}&longitude=${asked.lon}&current=temperature_2m,weather_code,wind_gusts_10m`)
      .then((d) => { if (city === asked) { GM_setValue('sky', { city: asked.name, at: Date.now(), id: skyFor(d.current) }); update(); } })
      .catch((e) => console.warn('[Farah] weather:', e.message));
  }
  return age < SKY_STALE_MS ? saved.id : null;
}
// Places with that name, as { name, lat, lon }
async function findCities(typed) {
  const { results = [] } = await getJson(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(typed)}`);
  return results.map((p) => ({ name: [p.name, p.admin1, p.country].filter(Boolean).join(', '), lat: Number(p.latitude.toFixed(1)), lon: Number(p.longitude.toFixed(1)) }));
}
function setCity(place) {
  GM_setValue('city', city = place);
  GM_setValue('sky', null);
  skyAsked = 0;
  update();
}

// ---------- Mood: read the tag at the end of the reply, then hide it ----------
const TAG = /(?:^|\n)[\s\u200b]*\[mood:\s*([a-z][a-z _-]*)\][\s\u200b]*$/i;
const TAG_ONLY = /^[\s\u200b]*\[mood:\s*[a-z][a-z _-]*\][\s\u200b]*$/i;
const TAG_PARTIAL = /^\s*\[(?:m|mo|moo|mood(?::[^\]\n]*)?)?$/i; // still being streamed
const isStreaming = (area = document) => !!area.querySelector(SEL.streaming);
const moodId = (s) => s.trim().toLowerCase().replace(/[ -]+/g, '_');
const cutText = new WeakMap(); // block -> its text after the tag was cut out

const isUserText = (el) => !!el.closest(`${SEL.notReply}, ${SEL.sent}`);

// The nearest block around a text node, whatever element the site uses for a paragraph
function blockOf(node) {
  let el = node.parentElement;
  while (el.parentElement && el !== document.body && /^(inline|contents)/.test(getComputedStyle(el).display)) el = el.parentElement;
  return el;
}
// Text of a block with <br> as a line break, plus where each text node starts in it
function textOf(block) {
  const nodes = [], walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let text = '';
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (n.nodeType === 3) { nodes.push([n, text.length]); text += n.nodeValue; }
    else if (n.tagName === 'BR') text += '\n';
  }
  return { text, nodes };
}

function readTags(streaming) {
  // Elements can be reused for other text, so drop marks that no longer fit
  for (const el of document.querySelectorAll('[data-farah-hidden], [data-farah-mood]')) {
    const text = el.textContent;
    if (el.dataset.farahHidden ? TAG_ONLY.test(text) || (streaming && TAG_PARTIAL.test(text)) : cutText.get(el) === text) continue;
    if (el.dataset.farahHidden) el.style.removeProperty('display');
    delete el.dataset.farahHidden;
    delete el.dataset.farahMood;
  }
  const blocks = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (n.nodeValue.includes('[') && !isUserText(n.parentElement)) blocks.add(blockOf(n));
  }
  for (const block of blocks) {
    const { text, nodes } = textOf(block), tag = text.match(TAG);
    if (TAG_ONLY.test(text) || (streaming && TAG_PARTIAL.test(text))) {
      block.style.setProperty('display', 'none', 'important');
      block.dataset.farahHidden = '1';
      if (tag) block.dataset.farahMood = moodId(tag[1]);
    } else if (tag) {
      // The tag is the last line of a longer block: cut only that line
      for (const [n, start] of nodes) {
        const keep = Math.max(0, tag.index - start);
        if (keep < n.nodeValue.length) n.nodeValue = n.nodeValue.slice(0, keep);
      }
      block.dataset.farahMood = moodId(tag[1]);
      cutText.set(block, block.textContent);
    }
  }
}

// Whether a is further down the page than b. Lists can be reversed or virtualized, so position beats document order.
function isBelow(a, b) {
  const shown = (el) => { while (el.parentElement && !el.getBoundingClientRect().height) el = el.parentElement; return el; };
  const x = shown(a), y = shown(b);
  const gap = x.contains(y) || y.contains(x) ? 0 : x.getBoundingClientRect().bottom - y.getBoundingClientRect().bottom;
  return Math.abs(gap) > 1 ? gap > 0 : !!(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
}
const lowest = (list) => [...list].reduce((a, b) => !a || isBelow(b, a) ? b : a, null);

function replyTag(scope) {
  const tagged = lowest(scope.querySelectorAll('[data-farah-mood]'));
  if (!tagged) return null;
  // A tag above the last sent message belongs to a previous reply
  const sent = lowest(scope.querySelectorAll(SEL.sent));
  return !sent || isBelow(tagged, sent) ? tagged : null;
}

// Page structure around the last tags, without any message text, for fixing SEL when the site changes
function diagnostics() {
  const desc = (el) => el.tagName.toLowerCase() + [...el.attributes]
    .filter((a) => /^(role|contenteditable|data-(testid|is-streaming|farah-.*))$/.test(a.name)).map((a) => `[${a.name}="${a.value}"]`).join('');
  const chain = (el) => { const out = []; for (; el && el !== document.body; el = el.parentElement) out.push(desc(el)); return out; };
  const tags = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) if (/\[mood:/i.test(walk.currentNode.nodeValue)) tags.push(chain(walk.currentNode.parentElement));
  return JSON.stringify({
    version: VERSION, project: location.pathname.includes('/project/'), streaming: isStreaming(), mood, shown: anim.toId, wearing: worn.now, hair: hairNow(),
    read: [...document.querySelectorAll('[data-farah-mood]')].map((el) => el.dataset.farahMood),
    sent: document.querySelectorAll(SEL.sent).length, composers: document.querySelectorAll(SEL.composer).length, panes: composers().length, pane: composers().indexOf(currentComposer()), tags: tags.slice(-4),
    brand: [...document.querySelectorAll(SEL.homeLink), ...wordmarks()].map((el) => {
      const r = el.getBoundingClientRect();
      return { at: [r.left, r.top, r.width, r.height].map(Math.round), chain: chain(el).slice(0, 5), inside: [...el.children].map(desc) };
    })
  }, null, 2);
}


for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
  addEventListener(type, () => {
    const wasIdle = Date.now() - active > IDLE_MS;
    active = Date.now();
    if (wasIdle) update();
  }, { passive: true, capture: true });
}

// ---------- Name ----------
// Swap only the wordmark that is really on screen, in its own place. If none is found for sure, leave the page alone.
function inBrandSpot(el) {
  const r = el.getBoundingClientRect();
  return r.top >= 0 && r.top < 80 && r.left >= 0 && r.left < 200 && r.width > 30 && r.width < 200 && r.height >= 8 && r.height < 48;
}
const wordmarks = () => [...document.querySelectorAll('svg')].filter((el) => {
  const r = el.getBoundingClientRect();
  return r.width > r.height * 2 && inBrandSpot(el) && !host.contains(el);
});
function isBrand(el) {
  const named = (e) => !!e && (e.getAttribute('aria-label') || '').trim() === 'Claude';
  const link = el.closest(SEL.homeLink);
  if (named(el) || el.querySelector('title')?.textContent.trim() === 'Claude' || named(el.closest('[aria-label]'))) return true;
  return !!link || !!el.parentElement?.parentElement?.querySelector(SEL.homeLink);
}
function renameSvg(el) {
  const shapes = [...el.children].filter((c) => !/^(title|desc|defs|style)$/i.test(c.tagName));
  if (!shapes.length) return;
  const box = el.getBBox();
  if (!box.width || !box.height) return;
  const drawn = el.querySelector('path, text, use') || el, fill = getComputedStyle(drawn).fill;
  for (const shape of shapes) shape.style.setProperty('display', 'none', 'important');
  const word = svgEl('text', { x: box.x, y: box.y + box.height, 'font-size': box.height / 0.74, 'data-farah-word': '' }, el);
  word.textContent = NAME;
  Object.assign(word.style, { fontFamily: '"Anthropic Serif", Georgia, serif', fontWeight: '500', fill: fill === 'none' ? 'currentColor' : fill });
  el.style.overflow = 'visible';
}
function rename() {
  const done = [];
  for (const el of wordmarks()) {
    if (!el.querySelector('[data-farah-word]') && isBrand(el)) { renameSvg(el); done.push(el); }
  }
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode, el = n.parentElement;
    if (n.nodeValue.trim() !== 'Claude' || el.closest('svg, [contenteditable], [data-testid$="-message"]') || !inBrandSpot(el)) continue;
    n.nodeValue = n.nodeValue.replace('Claude', NAME);
    done.push(el);
  }
  for (const el of done) {
    const link = el.closest(SEL.homeLink);
    if (link?.getAttribute('aria-label') === 'Claude') link.setAttribute('aria-label', NAME);
  }
  if (/ - Claude$/.test(document.title)) document.title = document.title.replace(/Claude$/, NAME);
}

// ---------- Loop ----------
// What goes on in each pane, kept for all of them so that nothing is lost while she is in another one
const watched = new WeakMap(); // composer -> { streamStart, oldTag, tagEl, lastMood, working, began }
function watch(key, area, now) {
  const known = watched.get(key), w = known || { streamStart: 0, oldTag: null, tagEl: null, lastMood: 'neutral' };
  const streaming = isStreaming(area);
  const starts = streaming && !w.streamStart;
  w.began = starts && !!known; // a message was just sent, not a pane opened halfway
  if (starts) w.oldTag = w.tagEl;
  w.streamStart = streaming ? w.streamStart || now : 0;
  w.tagEl = replyTag(area);
  // In Projects a reply is posted whole while Claude is still working, so its tag counts before the work ends
  const wasWorking = w.working, before = w.seenTag;
  w.working = streaming && (!w.tagEl || w.tagEl === w.oldTag);
  w.seenTag = w.tagEl;
  // A reply is ready: the work ended, or a new tag stands below one that is still there
  if ((wasWorking && !w.working) || (before && w.tagEl && before !== w.tagEl && before.isConnected)) replyReady();
  if (w.tagEl) w.lastMood = w.tagEl.dataset.farahMood;
  watched.set(key, w);
}
function update() {
  readSettings(); // another tab may have changed them
  if (SITE) return beShy();
  const now = Date.now(), all = composers(), input = currentComposer(all);
  readTags(isStreaming());
  for (const el of all) watch(el, areaOf(el, all), now);
  if (!input) watch(document.body, document.body, now);
  const seen = watched.get(input || document.body);
  if (seen.began) turnAway(false);
  ({ streamStart, lastMood, working } = seen);
  const { tagEl } = seen;
  tagged = !!tagEl;
  mood = tagged ? tagEl.dataset.farahMood : 'neutral';
  const dressed = pickFor(new Date(), sky());
  setLook(dressed);
  tellApp(dressed);
  listen();
  rename();
  place();
  if (!document.hidden) openIfAsked();
  refreshPanel();
}
let queued = false;
let ranAt = 0;
if (!SITE) new MutationObserver(() => {
  // Timers of a hidden tab can come a minute late, and the reply's mood should not
  if (document.hidden && Date.now() - ranAt > 500) { ranAt = Date.now(); update(); }
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; readDraft(); update(); }, 120);
}).observe(document.body, { childList: true, characterData: true, subtree: true, attributeFilter: ['data-is-streaming'] });
addEventListener('resize', place);
setInterval(tick, 33);
setInterval(update, 1000); // layout shifts and timers that change no nodes
