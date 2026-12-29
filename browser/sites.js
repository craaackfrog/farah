// ---------- Sites you picked: she keeps the sleep mask on or looks away whistling, and now and then something startles her ----------
// She reads nothing on these pages, has no lines about them, and never tells the Windows app where she is.
const MASKED = [20 * 1000, 45 * 1000]; // shortest and longest time between two whistles
const SCARE_EVERY = [2 * 60 * 1000, 6 * 60 * 1000], SCARE_SOON = [10 * 1000, 90 * 1000], SCARE_MS = 2200;
let whistleAt = Date.now() + between(MASKED);
// Kept for all pages together, since each one you open starts the script again
const scareIn = (range) => GM_setValue('scareAt', Date.now() + between(range));
if (SITE && GM_getValue('scareAt', 0) < Date.now()) scareIn(SCARE_SOON);

function beShy() {
  const now = Date.now(), free = onScreen() && body.mode === 'rest' && !idle && now > reaction.until;
  if (free && now > GM_getValue('scareAt', 0)) {
    scareIn(SCARE_EVERY);
    turnAway(false);
    return react('startled', SCARE_MS); // comes back here
  }
  if (free && now > whistleAt) {
    whistleAt = now + between(MASKED);
    turnAway(false);
    if (shown !== 'sleepy' && !calm.matches) startIdle('idle', 'whistle');
  }
  // Up on her forehead when her eyes have something to do. As something tried on, it also keeps the other scenes away.
  tryOn = idle || now < reaction.until ? 'nightcap' : 'blindfold';
  setLook(null);
  listen();
  stayOnTop();
  place();
}

// "https://www.example.com/page" -> "example.com", or null when it is not a site
function siteFrom(typed) {
  try {
    const { hostname } = new URL(/^[a-z]+:\/\//i.test(typed) ? typed : 'https://' + typed.replace(/^\*\./, ''));
    const site = hostname.replace(/^www\./, '');
    return /^[^.]+(\.[^.]+)+$/.test(site) && site !== 'claude.ai' ? site : null;
  } catch { return null; }
}

// Other sites could read the settings if they were open there, so they open on claude.ai
const ASKED_MS = 60 * 1000;
function settingsAtHome() {
  GM_setValue('panelAskedAt', Date.now());
  GM_openInTab(HOME + 'new', { active: true });
}
function openIfAsked() {
  const at = GM_getValue('panelAskedAt', 0);
  if (!at) return;
  GM_setValue('panelAskedAt', 0);
  if (Date.now() - at < ASKED_MS) openPanel();
}
