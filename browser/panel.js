// ---------- Settings panel: a big speech balloon of hers, opened by a right click on her ----------
const UPDATE_URL = 'https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js';
const PANEL = { W: 456, H: 640, LEAST: 320, GAP: 24 };
const CLOTHES = [
  { id: 'weather', name: 'Weather', items: [['umbrella', 'Rain'], ['storm', 'Storm'], ['catscarf', 'Cold'], ['fan', 'Heat'], ['pinwheel', 'Wind']] },
  { id: 'hours', name: 'Time of day', items: [['nightcap', 'Sleep mask'], ['coffee', 'Morning'], ['sunglasses', 'Weekend']] },
  { id: 'dates', name: 'Special dates', items: [['party', 'Birthday'], ['lantern', 'Ramadan'], ['eid', 'Eid'], ['sparkler', 'New Year'], ['feathers', 'Carnival'], ['frog', 'March 20'], ['moustache', 'April 1'], ['straw', 'June fair'], ['witch', 'Halloween'], ['cat', 'Friday 13'], ['antlers', 'Christmas']] }
];
const HAIRS = [['hijab', 'Hijab'], ['official', 'Loose'], ['scarf', 'Headscarf'], ['pencil', 'Pencil bun']];
const HABITS = [
  ['shown', 'Show her on claude.ai', 'Off, Settings in the Tampermonkey menu brings her back.'],
  ['bubbles', 'Speech bubble', 'A short line now and then.'],
  ['scenes', 'Little scenes', 'Bubblegum, the kitten, the pencil on long thoughts.'],
  ['typing', 'React to your writing', 'Erased drafts, caps lock, long texts.'],
  ['mouse', 'Glance at the mouse', 'She always follows the text cursor.']
];
const DESKTOP = [
  ['follow', 'Follow me to other windows', 'She goes along and comes back with you.'],
  ['skips', 'Skip when a reply is ready', 'Off, only the dot shows.'],
  ['music', 'Nod to the music', 'Only from music apps, such as Spotify, Cider or Apple Music.'],
  ['dinner', 'Ask about dinner', 'Late at night, after three hours without a break.']
];
const SCENES = [['gum', 'Bubblegum'], ['whistle', 'Whistling'], ['butterfly', 'Butterfly'], ['kitten', 'Kitten'], ['pencil', 'Pencil'], ['tongue', 'Tongue out'], ['sweat', 'Sweating'], ['steam', 'Steam']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// What she answers to a change: [turned off, turned on], each with a face. In Brazilian Portuguese, like her other lines.
const ANSWERS = {
  weather: [['Finalmente. Eu tava encharcada.', 'smug'], ['Lá vem a nuvem.', 'eye_roll']],
  hours: [['Sem café? Tu que sabe.', 'skeptical'], ['Café de volta. Obrigada.', 'fond']],
  dates: [['Nem no teu aniversário?', 'offended'], ['Vou separar os chapéus.', 'fond']],
  shown: [['Tá. Fui.', 'offended'], ['Voltei. Sentiu falta?', 'smirk']],
  bubbles: [['...', 'side_glance'], ['Ah, agora tu quer papo.', 'smirk']],
  scenes: [['Vou ficar paradinha, então.', 'side_glance'], ['Ainda tenho chiclete.', 'smirk']],
  typing: [['Não vi nada.', 'side_glance'], ['De olho nesse rascunho.', 'curious']],
  mouse: [['Mouse? Que mouse?', 'eye_roll'], ['Achei ele.', 'curious']],
  follow: [['Fico aqui, então.', 'stubborn'], ['Onde tu for, eu vou.', 'fond']],
  skips: [['Só o pontinho, discreta.', 'neutral'], ['Uns pulinhos, só.', 'smirk']],
  music: [['Danço por dentro.', 'side_glance'], ['Aumenta aí.', 'fond']],
  dinner: [['Depois não reclama de fome.', 'skeptical'], ['Alguém tem que cuidar.', 'smug']],
  hijab: [['De volta ao clássico.', 'fond']],
  official: [['Soltei. Não te acostuma.', 'smirk']],
  scarf: [['Bem anos cinquenta. Eu sei.', 'smug']],
  pencil: [['O lápis é meu. Nem pede.', 'side_glance']],
  hairLater: [['Depois do Ramadan e do Eid, combinado.', 'fond']],
  siteAdded: [['Tá. Vou fingir que não vi.', 'side_glance']],
  siteGone: [['Já posso olhar?', 'curious']],
  item: [['Tá, guardei.', 'neutral'], ['Essa eu gosto.', 'fond']]
};
const panel = { open: false, tab: 'clothes', line: '', checks: [], drawn: '' }; // checks: what to look at again when a setting changes

const panelEl = document.createElement('section');
panelEl.id = 'farah-panel';
panelEl.tabIndex = -1;
panelEl.setAttribute('aria-label', `${NAME}'s settings`);
Object.assign(panelEl.style, { position: 'fixed', left: '0', top: '0', zIndex: '42', display: 'none' });
document.body.append(panelEl);
// A constructed sheet, since the page's rules may refuse a <style>
const panelCss = new CSSStyleSheet();
panelCss.replaceSync(`
#farah-panel { color: #141413; font: 400 15px/1.4 var(--sans); outline: none; color-scheme: light; text-align: left; }
#farah-panel * { box-sizing: border-box; }
#farah-panel :is(p, h2) { margin: 0; }
#farah-panel h2 { font: 500 18px/1.3 var(--serif); }
#farah-panel button, #farah-panel a { font: inherit; color: inherit; margin: 0; padding: 0; border: 0; background: none; cursor: pointer; }
#farah-panel :is(button, input, select, a):focus-visible { outline: 3px solid #6A9BCC; outline-offset: 2px; }
#farah-panel :is(input, select) { font: inherit; color: #141413; background: #FAF9F5; min-width: 0; height: 40px; margin: 0; padding: 0 12px; border: 2px solid #141413; border-radius: 12px; box-shadow: none; appearance: auto; }
#farah-panel .paper { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#farah-panel .page { position: relative; height: 100%; padding: 18px 0 6px; display: flex; flex-direction: column; }
#farah-panel .head { padding: 0 16px 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
#farah-panel .line { font: 500 22px/1.25 var(--serif); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#farah-panel .close { flex: none; width: 44px; height: 44px; display: grid; place-items: center; }
#farah-panel .tabs { margin: 4px 24px 0; display: flex; border-bottom: 1px solid #E3DACC; }
#farah-panel .tabs button { flex: 1 1 0; height: 42px; font-weight: 500; color: #5E5D59; border-bottom: 3px solid transparent; }
#farah-panel .tabs [aria-pressed=true] { color: #141413; font-weight: 600; border-color: #D97757; }
#farah-panel .body { flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #B0AEA5 transparent; padding: 10px 24px 20px; display: flex; flex-direction: column; gap: 8px; }
#farah-panel .body > * { flex: none; }
#farah-panel .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
#farah-panel .grow { flex: 1 1 0; }
#farah-panel .habit { padding: 9px 0; border-bottom: 1px solid #E3DACC; }
#farah-panel .habit b { display: block; font-size: 16px; font-weight: 500; }
#farah-panel .note { font-size: 13.5px; line-height: 1.4; color: #5E5D59; }
#farah-panel .switch { flex: none; width: 46px; height: 44px; display: flex; align-items: center; }
#farah-panel .switch i { width: 46px; height: 26px; border: 2px solid #141413; border-radius: 13px; padding: 3px; display: block; }
#farah-panel .switch i::after { content: ""; display: block; width: 16px; height: 16px; border-radius: 8px; background: #141413; transition: transform 0.12s; }
#farah-panel .switch[aria-checked=true] i { background: #141413; }
#farah-panel .switch[aria-checked=true] i::after { background: #FAF9F5; transform: translateX(20px); }
#farah-panel .grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px 10px; padding: 4px 0 10px; }
#farah-panel .moods { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px 8px; }
#farah-panel .tile { min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 5px; font-size: 12.5px; line-height: 1.2; white-space: nowrap; }
#farah-panel .moods .tile { font-size: 12px; }
#farah-panel .tile svg { display: block; width: 100%; aspect-ratio: 1; border-radius: 25%; background: #D97757; }
#farah-panel .tile[aria-pressed=false] { color: #5E5D59; text-decoration: line-through; }
#farah-panel .tile[aria-pressed=false] svg { background: #E3DACC; }
#farah-panel .tile[aria-pressed=false] svg g { opacity: 0.4; }
#farah-panel .tile:disabled { cursor: default; }
#farah-panel .hairs { grid-template-columns: repeat(4, minmax(0, 1fr)); padding-bottom: 4px; }
#farah-panel .hairs .tile[aria-checked=true] { font-weight: 600; }
#farah-panel .hairs .tile[aria-checked=true] svg { box-shadow: 0 0 0 3px #FAF9F5, 0 0 0 6px #141413; }
#farah-panel .choices { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
#farah-panel .choice { min-height: 40px; padding: 0 6px; border: 2px solid #141413; border-radius: 12px; font-size: 13.5px; }
#farah-panel .places { display: flex; flex-direction: column; gap: 6px; }
#farah-panel .places .choice { text-align: left; padding: 0 12px; }
#farah-panel .solid { height: 40px; padding: 0 18px; border-radius: 12px; background: #141413; color: #FAF9F5; font-weight: 500; }
#farah-panel .link { font-size: 13.5px; color: #5E5D59; text-decoration: underline; text-underline-offset: 3px; }
#farah-panel .foot { margin: 0 24px; min-height: 44px; border-top: 1px solid #E3DACC; display: flex; align-items: center; gap: 18px; }
#farah-panel .foot :last-child { margin-left: auto; }
@media (prefers-reduced-motion: reduce) { #farah-panel .switch i::after { transition: none; } }
`);
document.adoptedStyleSheets = [...document.adoptedStyleSheets, panelCss];

// make('button', { class: 'x', click: f }, child, 'text')
function make(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k, v);
    else el.setAttribute(k, v);
  }
  if (tag === 'button') el.type = 'button';
  el.append(...children);
  return el;
}
// Runs now and again whenever a setting may have changed
function check(look) { panel.checks.push(look); look(); }

// ---------- Drawings ----------
// The balloon's paper and brush line, with enough points along the way for a sheet this big. below: it hangs under her, so the tail points up.
function sheet(w, h, tail, below) {
  const { brush, blob } = FACE.tools, { K } = BALLOON, R = 16, c = R * 0.29;
  let edge = [];
  const side = (x0, y0, x1, y1, seed) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 64));
    for (let i = 0; i <= n; i++) {
      const off = i % n ? 1.5 * Math.sin(seed + i * 2.3) : 0, flat = y0 === y1;
      edge.push([x0 + (x1 - x0) * i / n + (flat ? 0 : off), y0 + (y1 - y0) * i / n + (flat ? off : 0)]);
    }
  };
  side(R, 0, w - R, 0, 1); edge.push([w - c, c]);
  side(w, R, w, h - R, 2); edge.push([w - c, h - c]);
  if (w - R > tail + 34) side(w - R, h, tail + 34, h, 3);
  edge.push([tail + 15, h], [tail + 8, h + 7], [tail - 1, h + 18], [tail - 6, h + 7], [tail - 12, h]);
  if (tail - 32 > R) side(tail - 32, h, R, h, 4);
  edge.push([c, h - c]);
  side(0, h - R, 0, R, 5); edge.push([c, c]);
  if (below) edge = edge.map(([x, y]) => [x, h - y]).reverse();
  const paper = (dx, dy, grow) => blob(edge.map(([x, y]) => [((x - w / 2) * (1 + grow / w) + w / 2 + dx) * K, ((y - h / 2) * (1 + grow / h) + h / 2 + dy) * K]));
  const line = edge.map(([x, y]) => [x * K, y * K]);
  return [{ d: paper(5, 6, 8), fill: '#D97757' }, { d: paper(-1, 1, 10), fill: '#FAF9F5' }, { d: brush([...line, line[0], line[1]], 22, 1.7), fill: INK }];
}
// A still of her in a mood or with an accessory, in the hair she has now unless another is asked for. Drawn once, then copied.
const portraits = {};
function portrait(look, id, cut = hairFor(new Date(), id)) {
  return (portraits[[look, id, cut]] ||= drawPortrait(look, id, cut)).cloneNode(true);
}
function drawPortrait(look, id, cut) {
  const f = FACE.draw(FACE.POSES[look], 0), { layers, fit, edge } = WEAR.wear(id, 0), mark = FACE.marks(look, 0), hair = HAIR.build(cut), { veil, rim: edges } = hair;
  const el = svgEl('svg', { viewBox: '80 65 860 860', 'aria-hidden': 'true' });
  if (veil) svgEl('path', { d: BLOB, fill: PAPER }, el);
  const g = svgEl('g', { transform: `matrix(${times(WEAR.fitOf(fit), WEAR.fitOf(hair.fit)).join(' ')})` }, el);
  const paths = [
    ...layers.back, ...(veil ? [] : [rimOf(edges.body), rimOf(edges.head)]),
    ...hair.back, ...hair.body, ...hair.under, ...(veil ? layers.mid : []), ...hair.lines, { d: f.cheeks, fill: f.cheekFill },
    ...['nose', 'eyes', 'brows'].map((name) => ({ d: f[name], fill: INK })), { d: f.lips, fill: LIPS }, { d: f.inner, fill: f.innerFill },
    ...layers.skin, ...hair.over, ...(edge && !veil ? rimmed(layers.front) : layers.front)
  ];
  for (const p of paths) if (p.d) rim(svgEl('path', { d: p.d, fill: p.fill }, g), p);
  if (!id) {
    const beside = svgEl('g', { transform: `translate(${mark.at[1] < 400 ? hair.mark.join(' ') : '0 0'})` }, g);
    svgEl('path', { d: mark.ink, fill: INK }, beside);
    svgEl('path', { d: mark.drop, fill: '#6A9BCC' }, beside);
  }
  return el;
}

// ---------- Opening, closing and staying beside her ----------
const paperEl = svgEl('svg', { class: 'paper', 'aria-hidden': 'true' }, panelEl), panelSheets = [0, 1, 2].map(() => svgEl('path', {}, paperEl));
const lineEl = make('p', { class: 'line', lang: 'pt-BR', 'aria-live': 'polite' }), tabsEl = make('div', { class: 'tabs' }), bodyEl = make('div', { class: 'body' });
const cross = svgEl('svg', { width: 18, height: 18, viewBox: '0 0 18 18', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'aria-hidden': 'true' });
svgEl('path', { d: 'M3 3.5 15 15M15 3 3 15' }, cross);
panelEl.append(make('div', { class: 'page' },
  make('div', { class: 'head' }, lineEl, make('button', { class: 'close', 'aria-label': 'Close', click: () => closePanel() }, cross)),
  tabsEl, bodyEl,
  make('div', { class: 'foot' },
    make('button', { class: 'link', click: () => { for (const key in offsets) GM_setValue(key, offsets[key] = null); answer('De volta pro meu canto.', 'smirk'); } }, 'Reset position'),
    make('button', { class: 'link', click: () => { GM_setClipboard(diagnostics()); answer('Copiado.', 'neutral'); } }, 'Copy diagnostics'),
    make('a', { class: 'link', href: UPDATE_URL, target: '_blank', rel: 'noopener' }, 'Update'),
    make('span', { class: 'note' }, VERSION))));

function openPanel() {
  if (panel.open) return;
  panel.open = true;
  hush();
  panelEl.style.setProperty('--serif', pageFont('Serif'));
  panelEl.style.setProperty('--sans', pageFont('Sans'));
  lineEl.textContent = allows('bubbles') ? 'Fala. O que eu paro de fazer?' : '...';
  showTab(panel.tab);
  panelEl.style.display = 'block';
  update();
  panelEl.focus({ preventScroll: true });
}
function closePanel() {
  if (!panel.open) return;
  const had = panelEl.contains(document.activeElement);
  panel.open = false;
  tryOn = tryHair = null;
  panelEl.style.display = 'none';
  update();
  if (had) currentComposer()?.focus({ preventScroll: true });
}
// On the side of her with more room, and always inside the window
function placePanel() {
  if (!panel.open) return;
  const { W, H, LEAST, GAP } = PANEL, there = host.style.display !== 'none';
  const [x, y] = there ? body.pos : [innerWidth - SIZE - 24, innerHeight - SIZE - 24];
  const above = y - GAP - 12, under = innerHeight - y - SIZE - GAP - 12, below = above < LEAST && under > above;
  const w = Math.min(W, innerWidth - 24), h = Math.round(Math.max(Math.min(H, below ? under : above), Math.min(LEAST, innerHeight - 24)));
  const left = Math.round(Math.max(12, Math.min(x + SIZE / 2 - w * 0.6, innerWidth - w - 14))), top = Math.round(below ? y + SIZE + GAP : Math.max(12, y - GAP - h));
  const tail = Math.round(within(x + SIZE / 2 - left, [44, w - 44]));
  panelEl.style.transform = `translate(${left}px, ${top}px)`;
  const key = [w, h, tail, below].join();
  if (key === panel.drawn) return;
  panel.drawn = key;
  Object.assign(panelEl.style, { width: w + 'px', height: h + 'px' });
  paperEl.setAttribute('viewBox', `0 0 ${w * BALLOON.K} ${h * BALLOON.K}`);
  sheet(w, h, tail, below).forEach((p, i) => { panelSheets[i].setAttribute('d', p.d); panelSheets[i].setAttribute('fill', p.fill); });
}
function refreshPanel() { if (panel.open) for (const look of panel.checks) look(); }
addEventListener('pointerdown', (e) => {
  if (panel.open && e.target instanceof Node && !panelEl.contains(e.target) && !host.contains(e.target)) closePanel();
}, { passive: true, capture: true });
// The page has shortcuts of its own, and none of them is meant while you are in here
for (const type of ['keydown', 'keyup', 'keypress']) {
  panelEl.addEventListener(type, (e) => {
    e.stopPropagation();
    if (type === 'keydown' && e.key === 'Escape') closePanel();
  });
}

// ---------- Changing things ----------
function answer(line, look) {
  lineEl.textContent = allows('bubbles') ? line : '...';
  if (look && lastMood !== 'concerned') react(look, 2600);
}
function change(next) {
  keepSettings({ ...settings, ...next, at: Date.now() });
  shareSettings();
}
function flip(id, about = id) {
  const on = !allows(id);
  change({ off: on ? settings.off.filter((other) => other !== id) : [...settings.off, id] });
  answer(...ANSWERS[about][on ? 1 : 0]);
}
function switchFor(id, name) {
  const el = make('button', { class: 'switch', role: 'switch', 'aria-label': name, click: () => flip(id) }, make('i'));
  check(() => el.setAttribute('aria-checked', allows(id)));
  return el;
}
const habit = ([id, name, about]) => make('div', { class: 'row habit' }, make('div', {}, make('b', {}, name), make('span', { class: 'note' }, about)), switchFor(id, name));
function wearing(id) {
  tryOn = id;
  update();
}
function combing(id) {
  tryHair = id;
  update();
}
function pickHair(id) {
  change({ hair: id });
  answer(...ANSWERS[hairFor(new Date(), null) === id ? id : 'hairLater'][0]);
  // Every portrait below follows the new hair
  const { scrollTop } = bodyEl;
  showTab('clothes');
  bodyEl.scrollTop = scrollTop;
  bodyEl.querySelector(`[data-hair=${id}]`).focus({ preventScroll: true });
}

// ---------- Tabs ----------
const TABS = { clothes: ['Clothes', clothesTab], habits: ['Habits', () => HABITS.map(habit)], sites: ['Sites', sitesTab], desktop: ['Desktop', desktopTab], preview: ['Preview', previewTab] };
function showTab(id) {
  panel.tab = id;
  panel.checks = [];
  tryOn = tryHair = null;
  tabsEl.replaceChildren(...Object.entries(TABS).map(([tab, [name]]) => make('button', { 'aria-pressed': tab === id, click: () => { showTab(tab); tabsEl.querySelector('[aria-pressed=true]').focus(); } }, name)));
  bodyEl.replaceChildren(...TABS[id][1]());
  bodyEl.scrollTop = 0;
}
function hairTiles() {
  const now = () => HAIR.ids.includes(settings.hair) ? settings.hair : 'hijab';
  return [
    make('h2', {}, 'Hair'),
    make('div', { class: 'grid hairs', role: 'radiogroup', 'aria-label': 'Hair' }, ...HAIRS.map(([id, label]) => {
      const on = () => combing(id), off = () => { if (tryHair === id) combing(null); };
      const el = make('button', { class: 'tile', role: 'radio', 'data-hair': id, click: () => pickHair(id), pointerenter: on, pointerleave: off, focus: on, blur: off }, portrait('smirk', null, id), label);
      check(() => el.setAttribute('aria-checked', now() === id));
      return el;
    })),
    make('p', { class: 'note' }, 'Loose, it gets messy when she naps. In Ramadan and Eid the hijab comes back by itself.')
  ];
}
function clothesTab() {
  return [...hairTiles(), ...CLOTHES.flatMap(({ id: group, name, items }) => [
    make('div', { class: 'row' }, make('h2', {}, name), switchFor(group, name)),
    ...(group === 'weather' ? cityField() : group === 'dates' ? [birthdayField()] : []),
    make('div', { class: 'grid' }, ...items.map(([id, label]) => {
      const on = () => wearing(id), off = () => { if (tryOn === id) wearing(null); };
      const el = make('button', { class: 'tile', click: () => flip(id, 'item'), pointerenter: on, pointerleave: off, focus: on, blur: off }, portrait(id === 'nightcap' ? 'sleepy' : 'neutral', id), label);
      check(() => { el.disabled = !allows(group); el.setAttribute('aria-pressed', allows(group) && allows(id)); });
      return el;
    }))
  ])];
}
function cityField() {
  const field = make('input', { type: 'text', 'aria-label': 'City', placeholder: 'Your city', autocomplete: 'off', class: 'grow', change: search, keydown: (e) => { if (e.key === 'Enter') field.blur(); } });
  const note = make('p', { class: 'note', role: 'status' }), places = make('div', { class: 'places' });
  let asked = 0;
  const tell = (text) => { note.textContent = text; };
  function done(place) {
    asked++;
    setCity(place);
    field.value = place ? place.name : '';
    places.replaceChildren();
    tell(place ? 'Weather by Open-Meteo.com.' : 'Without a city she ignores the weather. It goes to Open-Meteo.com, which gives the forecast.');
  }
  async function search() {
    const typed = field.value.trim(), mine = ++asked;
    if (!typed) return done(null);
    if (city && typed === city.name) return;
    tell('Looking for it...');
    places.replaceChildren();
    try {
      const found = await findCities(typed);
      if (mine !== asked) return;
      if (found.length === 1) return done(found[0]);
      tell(found.length ? 'Which one?' : `Open-Meteo doesn't know "${typed}". Try only the city's name.`);
      places.replaceChildren(...found.map((place) => make('button', { class: 'choice', click: () => done(place) }, place.name)));
    } catch (e) {
      if (mine === asked) tell(`Could not reach Open-Meteo (${e.message}). Nothing was changed.`);
    }
  }
  field.value = city ? city.name : '';
  tell(city ? 'Weather by Open-Meteo.com.' : 'Without a city she ignores the weather. It goes to Open-Meteo.com, which gives the forecast.');
  return [make('div', { class: 'row' }, make('span', {}, 'City'), field), note, places];
}
function birthdayField() {
  const select = (label, names) => {
    const el = make('select', { 'aria-label': label, change: keep }, make('option', { value: 0 }, label));
    names.forEach((name, i) => el.append(make('option', { value: i + 1 }, name)));
    return el;
  };
  const day = select('Day', Array.from({ length: 31 }, (_, i) => String(i + 1))), month = select('Month', MONTHS);
  // Half a date counts as none
  function keep() {
    const m = Number(month.value), last = m ? new Date(2024, m, 0).getDate() : 31;
    if (Number(day.value) > last) day.value = last;
    const d = Number(day.value);
    change({ birthday: m && d ? m * 100 + d : 0 });
  }
  day.value = settings.birthday % 100;
  month.value = Math.floor(settings.birthday / 100);
  return make('div', { class: 'row' }, make('span', { class: 'grow' }, 'Your birthday'), day, month);
}
function sitesTab() {
  const field = make('input', { type: 'text', 'aria-label': 'Site', placeholder: 'example.com', autocomplete: 'off', spellcheck: 'false', class: 'grow', keydown: (e) => { if (e.key === 'Enter') add(); } });
  const note = make('p', { class: 'note', role: 'status' }), list = make('div');
  const draw = () => list.replaceChildren(...readSites().map((site) => make('div', { class: 'row habit' }, make('b', {}, site), make('button', { class: 'link', 'aria-label': `Remove ${site}`, click: () => {
    GM_setValue('sites', readSites().filter((other) => other !== site));
    draw();
    field.focus();
    answer(...ANSWERS.siteGone[0]);
  } }, 'Remove'))));
  function add() {
    const typed = field.value.split(/[\s,;]+/).filter(Boolean), bad = typed.filter((text) => !siteFrom(text));
    const sites = readSites(), found = [...new Set(typed.map(siteFrom).filter(Boolean))].filter((site) => !sites.includes(site));
    note.textContent = bad.length ? `Not a site: ${bad.join(', ')}` : '';
    field.value = bad.join(' ');
    if (!found.length) return;
    GM_setValue('sites', [...sites, ...found].sort());
    draw();
    answer(...ANSWERS.siteAdded[0]);
  }
  draw();
  return [
    make('h2', {}, 'Where she looks away'),
    make('p', { class: 'note' }, 'On these sites she sits in the corner with the sleep mask on, or whistles at nothing. Now and then something startles her. She reads nothing there and says nothing.'),
    make('div', { class: 'row' }, field, make('button', { class: 'solid', click: add }, 'Add')), note, list,
    make('p', { class: 'note' }, 'The list stays in this browser, and the Windows app never gets it. Pages already open need a reload.')
  ];
}
function desktopTab() {
  if (!link.key) {
    const field = make('input', { type: 'text', 'aria-label': 'Link code', placeholder: 'Link code', autocomplete: 'off', class: 'grow', keydown: (e) => { if (e.key === 'Enter') go(); } });
    const note = make('p', { class: 'note', role: 'status' });
    const go = () => {
      const key = field.value.trim().toLowerCase();
      if (!/^[0-9a-f]{32}$/.test(key)) { note.textContent = 'That is not a link code.'; return; }
      note.textContent = 'Calling the app...';
      linkTo(key, (status) => {
        if (status === 200) answer('Agora eu tenho duas casas.', 'fond');
        else if (status === 403) { linkTo('', () => {}); note.textContent = 'The app did not accept that code.'; return; }
        if (panel.tab === 'desktop') showTab('desktop');
      });
    };
    return [
      make('h2', {}, 'Link the Windows app'), make('p', {}, 'Right-click her icon by the clock, choose "Copy link code" and paste it here.'),
      make('div', { class: 'row' }, field, make('button', { class: 'solid', click: go }, 'Link')), note
    ];
  }
  const title = make('h2'), note = make('p', { class: 'note' });
  let up = null;
  check(() => {
    if (up === link.up) return; // writing the same words again would look like a change of the page
    up = link.up;
    title.textContent = up ? 'Windows app linked' : 'Windows app not answering';
    note.textContent = up ? 'She takes these settings along, and they hold with the browser closed. Only the weather needs it open.' : 'Is it open? It gets the new settings when it comes back.';
  });
  const unlink = () => linkTo('', () => { answer('Só o navegador, então.', 'side_glance'); showTab('desktop'); });
  return [make('div', { class: 'row' }, title, make('button', { class: 'link', click: unlink }, 'Unlink')), note, ...DESKTOP.map(habit)];
}
function previewTab() {
  const mood = (id) => make('button', { class: 'tile', click: () => { turnAway(false); react(id, 3500); } }, portrait(id, null), (id[0].toUpperCase() + id.slice(1)).replace('_', ' '));
  const scene = ([id, name]) => make('button', { class: 'choice', click: () => {
    turnAway(false);
    if (idle) stopIdle();
    reaction.until = 0;
    update();
    startIdle(PLAYS.idle.includes(id) ? 'idle' : 'effort', id);
  } }, name);
  return [
    make('h2', {}, 'Moods'), make('div', { class: 'grid moods' }, ...Object.keys(FACE.POSES).map(mood)),
    ...(calm.matches ? [] : [make('h2', {}, 'Little scenes'), make('div', { class: 'choices' }, ...SCENES.map(scene))])
  ];
}
