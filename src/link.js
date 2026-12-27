// ---------- Link to the Windows app: she can be thrown out of the browser and back in ----------
// The app listens on this computer only and answers only to the key that it shows in its own menu. It gets her mood,
// what she wears, where the caret is and the size of the page, never a word of the conversation.
const APP = 'http://127.0.0.1:32724'; // FARAH on a phone keypad
const ESCAPE_SPEED = 1000; // px per second. Hitting the edge of the page slower than this only bounces.
const AWAY_MS = 600; // a quicker switch than this doesn't move her
const DRAFT_MS = 30 * 1000; // how long after loading a new chat may ask for the text written on the desktop
const RETRY_MS = 10 * 1000, TELL_EVERY = 45 * 1000;
const link = { key: GM_getValue('linkKey', ''), up: false, out: GM_getValue('out', false), wait: null, retry: 0, told: '', toldAt: 0, leaving: false, landing: false, calling: false, follow: GM_getValue('follow', true), awayTimer: 0, tab: Math.random().toString(36).slice(2) };

function askApp(path, body, done, timeout = 5000) {
  return GM_xmlhttpRequest({
    method: 'POST', url: APP + path, anonymous: true, timeout, data: JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'X-Farah-Key': link.key },
    onload: (r) => { let answer = null; if (r.status === 200) try { answer = JSON.parse(r.responseText); } catch { /* not the app */ } done(answer, r.status); },
    onerror: () => done(null, 0), ontimeout: () => done(null, 0)
  });
}
const pageView = () => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio });

function setOut(out, at) {
  const changed = link.out !== out;
  link.out = out;
  if (GM_getValue('out', false) !== out) GM_setValue('out', out);
  if (!changed) return;
  if (out) {
    if (idle) stopIdle();
    grab = null;
    body.mode = 'rest';
    link.told = '';
    update();
    return;
  }
  if (at && at.awake) { woken = true; update(); } // you woke her on the desktop
  place();
  // Thrown back in: she keeps the speed she came with
  if (at && at.from && !calm.matches && host.style.display !== 'none') {
    // She followed you back: glide from her spot on the desktop to her place here
    Object.assign(body, { pos: [at.x, at.y], speed: [0, 0] });
    wake();
  } else if (at && 'vx' in at && !calm.matches && host.style.display !== 'none') {
    link.landing = true; // only your own hand sends her out again
    Object.assign(body, { mode: 'thrown', pos: [at.x, at.y].map((v, i) => within(v, bounds()[i])), speed: [at.vx, at.vy] });
    wake();
  }
}
// One open question to the app, which answers when she changes places. Hidden tabs don't ask.
function listen() {
  if (!link.key || document.hidden || link.wait || Date.now() < link.retry) return;
  const mine = link.wait = {};
  if (!link.up) {
    // A wait can stay open for long, so first ask whether anyone is there
    mine.request = askApp('/hello', {}, (answer) => {
      if (link.wait !== mine) return;
      link.wait = null;
      link.up = !!answer;
      if (!answer) { link.retry = Date.now() + RETRY_MS; setOut(false); return; }
      listen();
      arrived();
    });
    return;
  }
  mine.request = askApp(link.out ? '/wait/out' : '/wait/in', { music }, (answer) => {
    if (link.wait !== mine) return;
    link.wait = null;
    link.up = !!answer;
    if (!answer) link.retry = Date.now() + RETRY_MS;
    music = !!answer && !!answer.music;
    if (answer && answer.say && mayTalk()) say(answer.say);
    setOut(!!answer && answer.out, answer && answer.at);
    listen();
  }, 40 * 1000);
}
function stopListening() {
  const { wait } = link;
  link.wait = null;
  link.retry = 0;
  wait?.request?.abort?.();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopListening();
  else { link.out = GM_getValue('out', false); update(); listen(); }
});

host.addEventListener('pointerdown', () => { link.landing = false; });

// ---------- Following: she goes along to other tabs and windows, and comes back with you ----------
const isHere = () => !document.hidden && document.hasFocus();
// Said on every return, since the app only lets the page you were last in take her out
function arrived() {
  clearTimeout(link.awayTimer);
  if (!link.key || !isHere()) return;
  const fresh = performance.now() < DRAFT_MS && location.pathname === '/new'; // may be the tab that the app opened for a draft
  askApp('/follow/in', { tab: link.tab, follow: link.follow, view: pageView(), fresh }, (answer) => { if (answer && answer.draft) writeDraft(answer.draft); });
}
function left() {
  clearTimeout(link.awayTimer);
  link.awayTimer = setTimeout(() => {
    if (isHere() || !link.up || link.out || link.leaving || !link.follow || hidden) return;
    link.leaving = true;
    const [x, y] = body.pos;
    askApp('/follow/out', { tab: link.tab, x, y }, wentOut);
  }, AWAY_MS);
}
const presence = () => (isHere() ? arrived() : left());
for (const type of ['focus', 'blur']) addEventListener(type, presence);
document.addEventListener('visibilitychange', presence);

function wentOut(answer) {
  link.leaving = false;
  if (!answer) return;
  stopListening(); // it was waiting for news that is now old
  setOut(true);
  listen();
}
function hitWall() {
  if (!link.up || link.out || link.leaving || link.landing || Math.hypot(...body.speed) < ESCAPE_SPEED) return;
  link.leaving = true;
  const [x, y] = body.pos, [vx, vy] = body.speed;
  askApp('/out', { x, y, vx, vy, view: pageView() }, wentOut);
}
// While she is out, every tab tells the app when something changes in it, and now and then that it is still there
function tellApp(dressed) {
  if (!link.key || !(document.hidden ? GM_getValue('out', false) : link.out)) return;
  const now = Date.now(), watching = target.field && performance.now() < target.until;
  const news = {
    tab: link.tab, bubbles, mood: woken ? 'neutral' : mood, tagged, lastMood, since: working ? streamStart : 0, wear: dressed,
    react: reaction.until > now ? [reaction.id, reaction.until] : null,
    caret: watching ? [...caretPoint(target.field).map(Math.round), Math.round((now + target.until - performance.now()) / 1000) * 1000] : null,
    view: document.hasFocus() ? pageView() : null
  };
  const text = JSON.stringify(news);
  if (text === link.told && now - link.toldAt < TELL_EVERY) return;
  link.told = text;
  link.toldAt = now;
  askApp('/mood', news, () => {});
}
// ---------- A reply is ready while you are elsewhere: she waves, and a click on her brings you here ----------
function replyReady() {
  if (!link.key || link.calling || isHere() || !GM_getValue('out', false)) return;
  link.calling = true;
  const ask = () => askApp('/notice', { tab: link.tab }, (answer) => {
    if (answer && answer.keep && !isHere()) return ask();
    link.calling = false;
    if (answer && answer.go) window.focus(); // Tampermonkey's own, which brings the tab to the front
  }, 40 * 1000);
  ask();
}

// ---------- Text written on the desktop: goes into the composer of a new chat, for you to send ----------
function writeDraft(text, tries = 0) {
  const field = currentComposer();
  if (!field) { if (tries < 60) setTimeout(() => writeDraft(text, tries + 1), 250); return; }
  field.focus();
  // Editors read a paste better than typed lines. If this one ignores it, type.
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const ignored = field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  if (ignored) document.execCommand('insertText', false, text);
}
function askKey() {
  const typed = prompt('Link code of the Windows app: right-click Farah by the clock and choose "Copy link code". Leave it empty to unlink.', '');
  if (typed === null) return;
  const key = typed.trim().toLowerCase();
  if (key && !/^[0-9a-f]{32}$/.test(key)) { alert('That is not a link code. Nothing was changed.'); return; }
  stopListening();
  GM_setValue('linkKey', link.key = key);
  if (!key) { link.up = false; setOut(false); return; }
  link.up = false;
  askApp('/hello', {}, (answer, status) => {
    alert(answer ? 'Linked. Throw her hard at an edge of the page.' : status === 403 ? 'The app did not accept that code.' : 'The app did not answer. Is it open? The code was saved.');
    listen();
  });
}
GM_registerMenuCommand('Link the Windows app', askKey);
GM_registerMenuCommand('Follow me to other tabs and windows: on or off', () => {
  GM_setValue('follow', link.follow = !link.follow);
  alert(link.follow ? 'She will follow you, with the Windows app open.' : 'She will stay where you leave her.');
});
listen();
