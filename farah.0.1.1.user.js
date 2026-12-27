// ==UserScript==
// @name         Farah for claude.ai
// @namespace    farah-face
// @version      0.1.1
// @description  An animated brush-drawn face beside the claude.ai composer that changes mood with each reply.
// @match        https://claude.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(() => {
'use strict';

const VERSION = '0.1.1';
const NAME = 'Farah';
const SIZE = 96;
const IDLE_MS = 4 * 60 * 1000;
const LONG_TASK_MS = 20 * 1000;

// Everything that depends on claude.ai's markup. If the site changes, fix it here.
const SEL = {
  composer: '[contenteditable="true"][aria-label*="prompt"], [contenteditable="true"][role="textbox"], [contenteditable="true"].ProseMirror',
  streaming: 'button[aria-label="Stop response"], [data-is-streaming="true"]',
  sent: '[data-testid="user-message"]',
  userText: '[data-testid="user-message"], [contenteditable], pre, code',
  homeLink: 'a[href="/new"], a[href="/"]'
};

// ---------- Face: every mood is the same set of brush lines, so any pose can turn into any other ----------
const FACE = (() => {
  const CLAY = [217, 119, 87], PINK = [196, 102, 134], INK = [20, 20, 19], IVORY = [250, 249, 245];
  // Open curve through points, n samples per segment
  const spline = (pts, n) => {
    const p = [pts[0], ...pts, pts[pts.length - 1]], out = [];
    for (let i = 1; i < p.length - 2; i++) {
      const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
      for (let k = 0; k < n; k++) {
        const t = k / n;
        out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
      }
    }
    out.push(p[p.length - 2]);
    return out;
  };
  const poly = (pts) => 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
  const disc = (x, y, rx, ry) => {
    if (rx < 0.3) return '';
    const f = (v) => v.toFixed(1);
    return `M${f(x - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x + rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 1 0 ${f(x - rx)} ${f(y)}Z`;
  };
  // Uneven brush stroke; ph picks the wobble, so a small shift redraws the same line
  const brush = (pts, w, ph) => {
    const s = spline(pts, 14), L = [], R = [];
    let d = 0;
    s.forEach(([x, y], i) => {
      const a = s[Math.max(i - 1, 0)], b = s[Math.min(i + 1, s.length - 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      d += l / 2;
      const r = w / 2 * (1 + 0.16 * Math.sin(d / 47 + ph) + 0.08 * Math.sin(d / 13 + ph * 2));
      const j = 1.6 * Math.sin(d / 29 + ph) + 0.7 * Math.sin(d / 7.3), nx = -dy / l, ny = dx / l;
      L.push([x + nx * (r + j), y + ny * (r + j)]);
      R.push([x - nx * (r - j), y - ny * (r - j)]);
    });
    const e = s[s.length - 1], c = w * 0.55;
    return poly([...L, ...R.reverse()]) + disc(s[0][0], s[0][1], c, c) + disc(e[0], e[1], c, c);
  };
  // Closed cut-paper shape; wound the same way as the strokes so overlaps never punch holes
  const blob = (p) => {
    const s = spline([...p, ...p.slice(0, 3)], 12).slice(12, -24);
    let area = 0;
    s.forEach((a, i) => { const b = s[(i + 1) % s.length]; area += a[0] * b[1] - b[0] * a[1]; });
    return poly(area > 0 ? s.reverse() : s);
  };

  const brow = (s, { dy = 0, inner = 0, arch = 0, tilt = 0 } = {}) => [
    [22, -10 + inner * 0.5 - tilt], [55, -24 + inner * 0.2 - arch * 0.6 - tilt * 0.6], [92, -32 - arch],
    [122, -12 - arch * 0.4 + tilt * 0.3], [136, 8 + tilt * 0.5], [108, -2 - arch * 0.3 + tilt * 0.2],
    [85, -7 - arch * 0.6], [52, 4 + inner * 0.25 - tilt * 0.6], [24, 16 + inner * 0.5 - tilt]
  ].map(([d, v]) => [505 + s * d, 438 + dy + v]);
  // Every eye is one upper line, one lower line and a pupil, so any eye can turn into any other
  const eyeOf = (kind, s, o = {}) => {
    const x = s < 0 ? 440 : 570, at = (y, p) => p.map(([a, b]) => [x + s * a, y + b]);
    if (kind === 'shut') return { up: at(o.y || 492, [[-38, 0], [0, 20], [34, 4], [56, -12]]), low: at(o.y || 492, [[14, 17], [20, 25], [26, 33]]), w: [15, 8], pupil: [x, 498, 0] };
    if (kind === 'happy') return { up: at(495, [[-38, 12], [0, -18], [34, 6], [56, -6]]), low: at(495, [[-10, -15], [0, -17], [10, -13]]), w: [17, 8], pupil: [x, 490, 0] };
    const { look = 0, up = 0, lid = 0, r = 18, wide = 0 } = o;
    return { up: at(490, [[-36, 6], [-6, -22 + lid - wide], [30, -18 + lid - wide], [56, -20]]), low: at(490, [[-30, 10], [0, 28 + wide * 0.7], [30, 8]]), w: [13, 7], pupil: [x + look, 495 + up, r] };
  };
  const LIPS = {
    flat: [[462, 648], [488, 636], [505, 644], [522, 636], [550, 646], [530, 668], [505, 674], [480, 668]],
    smirk: [[462, 652], [488, 638], [505, 646], [524, 634], [562, 622], [542, 658], [510, 674], [482, 668]],
    pout: [[472, 656], [488, 636], [505, 646], [522, 636], [540, 656], [522, 668], [505, 664], [488, 668]],
    smile: [[450, 638], [477, 645], [505, 650], [533, 646], [562, 638], [540, 678], [505, 694], [472, 678]],
    small: [[480, 652], [494, 640], [505, 647], [517, 640], [531, 652], [518, 667], [505, 670], [492, 667]],
    oh: [[482, 645], [490, 632], [505, 626], [520, 632], [530, 645], [526, 680], [505, 692], [485, 680]],
    laugh: [[438, 624], [470, 632], [505, 638], [540, 632], [574, 624], [552, 684], [505, 708], [460, 684]],
    crooked: [[460, 660], [486, 644], [506, 650], [526, 636], [552, 640], [536, 660], [508, 672], [482, 674]],
    sideways: [[498, 650], [516, 634], [531, 641], [546, 630], [566, 642], [550, 662], [531, 665], [512, 664]],
    pressed: [[470, 650], [490, 642], [505, 648], [520, 642], [542, 650], [522, 662], [505, 664], [488, 662]]
  };
  const INNER = {
    oh: [[[494, 652], [505, 642], [517, 652], [514, 673], [505, 679], [496, 673]], INK],
    laugh: [[[460, 641], [505, 652], [552, 641], [538, 674], [505, 690], [474, 674]], IVORY]
  };
  const CHEEK_L = [[392, 560], [428, 550], [448, 572], [416, 590], [388, 580]], CHEEK_R = [[565, 560], [600, 550], [622, 576], [592, 592], [562, 580]];
  const centre = (p) => p[0].map((_, j) => p.reduce((t, q) => t + q[j], 0) / p.length);
  const gone = (p) => p.map(() => centre(p));

  const pose = (bl, br, eye, lips, { eyeR = eye, cheeks = null, left = null, tint = CLAY } = {}) => {
    const [inPts, inTint] = INNER[lips] || [Array(6).fill(centre(LIPS[lips])), [184, 96, 106]];
    return {
      brows: [brow(-1, bl), brow(1, br)],
      eyes: [eyeOf(eye[0], -1, eye[1]), eyeOf(eyeR[0], 1, eyeR[1])],
      lips: LIPS[lips],
      fade: { inner: inPts, innerTint: inTint, left: left || (cheeks ? cheeks[0] : gone(CHEEK_L)), right: cheeks ? cheeks[1] : gone(CHEEK_R), tint }
    };
  };
  const open = (o) => ['open', o], warm = { cheeks: [CHEEK_L, CHEEK_R] };
  const both = (o, ...rest) => pose(o, o, ...rest);
  const POSES = {
    neutral: both({ inner: 10 }, open({ lid: 5 }), 'flat'),
    smirk: pose({ inner: 12 }, { dy: -18, arch: 16 }, open({ lid: 3 }), 'smirk'),
    side_glance: both({ arch: 6 }, open({ lid: 3, look: 14 }), 'smirk'),
    offended: both({ inner: 22, dy: 2 }, open({ lid: 7 }), 'pout'),
    smug: both({ dy: -6, inner: 8 }, ['shut'], 'smirk'),
    fond: both({ dy: -10, arch: 8 }, ['happy'], 'smile', warm),
    curious: pose({ dy: -8, arch: 4, tilt: 6 }, { dy: -18, arch: 8, tilt: 6 }, open({ r: 21, wide: 6 }), 'small'),
    thinking: pose({ inner: 8 }, { dy: -12, arch: 8 }, open({ look: 11, up: -12, wide: 4, r: 16 }), 'sideways'),
    skeptical: pose({ dy: 8, inner: 16 }, { dy: -18, arch: 14 }, open({ lid: 14, look: 9, r: 14 }), 'crooked', { eyeR: open({ lid: 2, look: 9 }) }),
    eye_roll: both({ dy: -12, arch: 4 }, open({ look: 5, up: -20, wide: 8, r: 15 }), 'flat'),
    laughing: both({ dy: -14, arch: 8 }, ['happy'], 'laugh'),
    stubborn: both({ dy: 12, inner: 26 }, open({ lid: 12, look: -13, r: 15 }), 'sideways', { left: [[395, 590], [425, 575], [445, 600], [425, 628], [396, 620]] }),
    conceding: both({ dy: -6, tilt: 16 }, open({ look: -13, up: 5, r: 16 }), 'crooked', warm),
    concerned: both({ dy: 4, tilt: 38 }, open({ r: 20, wide: 3 }), 'small'),
    flustered: both({ dy: -12, tilt: 12 }, open({ look: 13, up: 7, r: 17 }), 'small', { cheeks: [[[384, 556], [428, 544], [456, 572], [424, 600], [384, 588]], [[557, 560], [600, 544], [632, 574], [598, 602], [560, 588]]], tint: PINK }),
    startled: both({ dy: -20, arch: 4, tilt: 14 }, open({ r: 12, wide: 14 }), 'oh'),
    focused: both({ dy: 12, inner: 14 }, open({ up: 11, lid: 9, r: 16 }), 'pressed'),
    sleepy: both({ dy: -6, tilt: 20 }, ['shut', { y: 498 }], 'small')
  };
  // Marks beside the head: strokes [points, width], dots [x, y, r]
  const zig = (p, w) => p.slice(1).map((q, i) => [[p[i], q], w]);
  const MARKS = {
    curious: { at: [840, 230], lines: [[[[800, 170], [840, 135], [880, 165], [845, 205], [840, 245]], 19]], dots: [[840, 295, 14]] },
    thinking: { at: [840, 215], dots: [[800, 255, 11], [840, 215, 15], [890, 165, 21]] },
    eye_roll: { at: [840, 200], lines: [[[[790, 215], [830, 180], [862, 208], [840, 238], [815, 220], [835, 170], [895, 160]], 15]] },
    laughing: { at: [790, 260], lines: [[[[800, 250], [850, 215]], 17], [[[815, 320], [880, 315]], 17], [[[765, 195], [795, 145]], 17]] },
    conceding: { at: [800, 220], drop: [[800, 170], [828, 225], [815, 262], [785, 260], [773, 226]] },
    startled: { at: [790, 220], lines: [[[[790, 215], [840, 150]], 19], [[[820, 270], [895, 235]], 19], [[[740, 165], [755, 95]], 19]] },
    flustered: { at: [505, 573], lines: [408, 424, 582, 599].map((x) => [[[x, 560], [x - 9, 586]], 6]) },
    sleepy: { at: [830, 220], lines: [...zig([[770, 250], [815, 250], [770, 300], [818, 300]], 14), ...zig([[835, 140], [895, 140], [835, 205], [900, 205]], 18)] }
  };

  // Blend any two poses number by number. Brows lead, eyes follow, mouth lands last.
  const lerp = (a, b, t) => typeof a === 'number' ? a + (b - a) * t : a.map((v, i) => lerp(v, b[i], t));
  const span = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)));
  const ease = (t) => t * t * (3 - 2 * t);
  const spring = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const blendEye = (a, b, t, soft) => ({ up: lerp(a.up, b.up, t), low: lerp(a.low, b.low, t), w: lerp(a.w, b.w, soft), pupil: [...lerp(a.pupil.slice(0, 2), b.pupil.slice(0, 2), t), Math.max(0, lerp(a.pupil[2], b.pupil[2], soft))] });
  const mix = (a, b, t) => {
    if (t >= 1) return b;
    const br = spring(span(t, 0, 0.6)), ey = ease(span(t, 0.15, 0.7)), mo = spring(span(t, 0.35, 1)), so = ease(span(t, 0.35, 0.9));
    const fade = {};
    for (const k in a.fade) fade[k] = lerp(a.fade[k], b.fade[k], so);
    return { brows: lerp(a.brows, b.brows, br), eyes: a.eyes.map((e, i) => blendEye(e, b.eyes[i], ey, ey)), lips: lerp(a.lips, b.lips, mo), fade };
  };
  // amount 0..1 closes the eyes on top of any pose
  const blink = (p, amount) => amount <= 0 ? p : { ...p, eyes: p.eyes.map((e, i) => e.pupil[2] < 6 ? e : blendEye(e, eyeOf('shut', i ? 1 : -1), amount, amount)) };

  const wide = (p) => p.map(([x, y]) => [505 + (x - 505) * 1.14, y]);
  const HOOD = wide([[270, 860], [312, 660], [308, 420], [370, 240], [500, 175], [628, 225], [692, 400], [690, 650], [745, 860]]);
  const OPENING = wide([[370, 430], [375, 590], [430, 695], [505, 735], [580, 700], [635, 595], [638, 430], [590, 350], [505, 315], [420, 345], [370, 430]]);
  const PAPER = blob([[480, 160], [700, 230], [790, 470], [730, 720], [540, 830], [300, 790], [200, 560], [280, 280]]);
  const rgb = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;
  const tiny = (p) => { const c = centre(p); return p.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 1.5); };
  const soft = (p) => tiny(p) ? '' : blob(p);
  const draw = (p, take) => {
    const o = take ? 0.7 : 0;
    return {
      paper: PAPER,
      hijab: brush(HOOD, 30, 2.9 + o) + brush(OPENING, 23, 1.4 + o),
      nose: brush([[508, 520], [522, 585], [500, 600]], 10, 5 + o),
      brows: p.brows.map((b, i) => blob(b) + brush([...b, b[0]], 7, 3 + i * 2 + o)).join(''),
      eyes: p.eyes.map((e, i) => brush(e.up, e.w[0], 1 + i * 3 + o) + brush(e.low, e.w[1], 4 + i + o) + disc(e.pupil[0], e.pupil[1], e.pupil[2], e.pupil[2] * 1.15)).join(''),
      lips: blob(p.lips),
      inner: soft(p.fade.inner), innerFill: rgb(p.fade.innerTint),
      cheeks: soft(p.fade.left) + soft(p.fade.right), cheekFill: rgb(p.fade.tint)
    };
  };
  const marks = (id, take) => {
    const m = MARKS[id], o = take ? 0.7 : 0;
    if (!m) return { ink: '', drop: '', at: [0, 0] };
    return { at: m.at, ink: (m.lines || []).map(([p, w], i) => brush(p, w, 2 + i * 1.7 + o)).join('') + (m.dots || []).map((d) => disc(d[0], d[1], d[2], d[2] * 1.15)).join(''), drop: m.drop ? blob(m.drop) : '' };
  };
  return { POSES, mix, blink, draw, marks, span, spring };
})();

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
  position: 'fixed', left: '0', top: '0', width: SIZE + 'px', height: SIZE + 'px', zIndex: '40', display: 'none',
  borderRadius: SIZE / 4 + 'px', background: '#D97757', cursor: 'grab', touchAction: 'none', userSelect: 'none'
});
const svg = svgEl('svg', { viewBox: '80 65 860 860', width: SIZE, height: SIZE, fill: '#141413', role: 'img' });
const head = svgEl('g', {}, svg);
const part = {};
for (const [name, fill] of [['paper', '#FAF9F5'], ['hijab'], ['cheeks'], ['nose'], ['eyes'], ['brows'], ['lips', '#B8606A'], ['inner']]) {
  part[name] = svgEl('path', fill ? { fill } : {}, head);
}
const markGroup = svgEl('g', {}, head);
const markInk = svgEl('path', {}, markGroup);
const markDrop = svgEl('path', { fill: '#6A9BCC' }, markGroup);
host.append(svg);
document.body.append(host);

// ---------- Animation ----------
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const anim = { from: FACE.POSES.neutral, to: FACE.POSES.neutral, fromId: 'neutral', toId: 'neutral', t: 1, shut: 0, take: 0 };

function paint() {
  const { t, take } = anim;
  const cover = t < 1 ? Math.max(0, 1 - Math.abs(t - 0.38) / 0.22) * 0.9 : 0; // half-blink while the gaze jumps
  const f = FACE.draw(FACE.blink(FACE.mix(anim.from, anim.to, t), Math.max(cover, anim.shut)), take);
  for (const name in part) part[name].setAttribute('d', f[name]);
  part.cheeks.setAttribute('fill', f.cheekFill);
  part.inner.setAttribute('fill', f.innerFill);
  const leaving = t < 0.3, mark = FACE.marks(leaving ? anim.fromId : anim.toId, take), [x, y] = mark.at;
  const pop = leaving ? 1 - t / 0.3 : Math.max(0, FACE.spring(FACE.span(t, 0.5, 1)));
  markInk.setAttribute('d', mark.ink);
  markDrop.setAttribute('d', mark.drop);
  markGroup.setAttribute('transform', `translate(${x} ${y}) scale(${pop < 0.08 ? 0 : pop.toFixed(3)}) translate(${-x} ${-y})`);
  head.setAttribute('transform', `translate(0 ${(Math.sin(Math.PI * t) * 9).toFixed(1)})`);
}

function show(id) {
  if (!FACE.POSES[id]) id = 'neutral';
  if (id === anim.toId) return;
  // Start from whatever is on screen, so a change mid-change never jumps
  anim.from = FACE.mix(anim.from, anim.to, anim.t);
  anim.fromId = anim.toId;
  anim.to = FACE.POSES[id];
  anim.toId = id;
  anim.t = calm.matches ? 1 : 0;
  svg.setAttribute('aria-label', `${NAME}, mood: ${id.replace('_', ' ')}`);
  if (calm.matches) paint();
}

let last = performance.now(), boil = 0, blinkAt = last + 2500;
setInterval(() => {
  const now = performance.now(), dt = Math.min(100, now - last);
  last = now;
  if (document.hidden || calm.matches || host.style.display === 'none') return;
  let dirty = false;
  if (anim.t < 1) { anim.t = Math.min(1, anim.t + dt / 560); blinkAt = Math.max(blinkAt, now + 900); dirty = true; }
  const b = (now - blinkAt) / 190, shut = b > 0 && b < 1 ? Math.sin(Math.PI * b) : 0;
  if (b >= 1) blinkAt = now + 2200 + Math.random() * 3200;
  if (shut !== anim.shut) { anim.shut = shut; dirty = true; }
  if ((boil += dt) > 230) { boil = 0; anim.take = 1 - anim.take; dirty = true; }
  if (dirty) paint();
}, 33);

// ---------- Position: beside the composer when there is room, perched on top of it when there is not ----------
let offset = GM_getValue('offset', null); // set by dragging, measured from the composer's top right corner
let hidden = GM_getValue('hidden', false);
let dragging = false;

const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 150 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
function composerBox() {
  const input = [...document.querySelectorAll(SEL.composer)].find(visible);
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
function place() {
  if (dragging) return;
  const found = hidden ? null : composerBox();
  host.style.display = found ? 'block' : 'none';
  if (!found) return;
  const { box, column } = found, room = (column ? column.right : innerWidth) - box.right;
  let x, y;
  if (offset) { x = box.right + offset.x; y = box.top + offset.y; }
  else if (room >= SIZE + 24) { x = box.right + 12; y = box.bottom - SIZE; }
  else { x = box.right - SIZE - 8; y = box.top - SIZE - 8; }
  x = Math.min(Math.max(4, x), innerWidth - SIZE - 4);
  y = Math.min(Math.max(4, y), innerHeight - SIZE - 4);
  host.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

let grab = null, poked = 0;
host.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const r = host.getBoundingClientRect();
  grab = { dx: e.clientX - r.left, dy: e.clientY - r.top, x: e.clientX, y: e.clientY };
  host.setPointerCapture(e.pointerId);
  e.preventDefault(); // keep the caret in the composer
});
host.addEventListener('pointermove', (e) => {
  if (!grab || (!dragging && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 5)) return;
  dragging = true;
  host.style.cursor = 'grabbing';
  host.style.transform = `translate(${e.clientX - grab.dx}px, ${e.clientY - grab.dy}px)`;
});
const drop = (e) => {
  if (!grab) return;
  if (dragging) {
    const found = composerBox(), r = host.getBoundingClientRect();
    if (found) GM_setValue('offset', offset = { x: r.left - found.box.right, y: r.top - found.box.top });
  } else if (e.type === 'pointerup') {
    poked = Date.now() + 1500;
    setTimeout(update, 1550);
  }
  grab = null;
  dragging = false;
  host.style.cursor = 'grab';
  update();
};
host.addEventListener('pointerup', drop);
host.addEventListener('pointercancel', drop);

// ---------- Mood: read the tag at the end of the reply, then hide it ----------
const TAG = /(?:^|\n)\s*\[mood:\s*([a-z][a-z _-]*)\]\s*$/i;
const TAG_ONLY = /^\s*\[mood:\s*[a-z][a-z _-]*\]\s*$/i;
const TAG_PARTIAL = /^\s*\[(?:m|mo|moo|mood(?::[^\]\n]*)?)?$/i; // still being streamed
const isStreaming = () => !!document.querySelector(SEL.streaming);

function readTags(streaming) {
  for (const p of document.querySelectorAll('p, li')) {
    const text = p.textContent;
    if (p.dataset.farahHidden && !TAG_ONLY.test(text) && !TAG_PARTIAL.test(text)) {
      p.style.removeProperty('display');
      delete p.dataset.farahHidden;
      delete p.dataset.farahMood;
    }
    if (!text.includes('[') || p.closest(SEL.userText)) continue;
    const whole = TAG_ONLY.test(text);
    if (whole || (streaming && TAG_PARTIAL.test(text))) {
      p.style.setProperty('display', 'none', 'important');
      p.dataset.farahHidden = '1';
    }
    if (whole) p.dataset.farahMood = moodId(text.match(TAG)[1]);
    else if (!streaming) {
      // The tag landed on the last line of a longer paragraph: cut only that line
      const node = p.lastChild;
      if (node && node.nodeType === 3 && TAG.test(node.nodeValue)) {
        p.dataset.farahMood = moodId(node.nodeValue.match(TAG)[1]);
        node.nodeValue = node.nodeValue.replace(TAG, '');
      }
    }
  }
}
const moodId = (s) => s.trim().toLowerCase().replace(/[ -]+/g, '_');

function replyMood() {
  const tagged = [...document.querySelectorAll('[data-farah-mood]')].pop();
  if (!tagged) return 'neutral';
  // A tag older than the last sent message belongs to a previous reply
  const sent = [...document.querySelectorAll(SEL.sent)].pop();
  const current = !sent || sent.compareDocumentPosition(tagged) & Node.DOCUMENT_POSITION_FOLLOWING;
  return current ? tagged.dataset.farahMood : 'neutral';
}

let active = Date.now(), streamStart = 0, preview = null, mood = 'neutral';
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
  addEventListener(type, () => {
    const wasIdle = Date.now() - active > IDLE_MS;
    active = Date.now();
    if (wasIdle) update();
  }, { passive: true, capture: true });
}

// ---------- Name ----------
function rename() {
  for (const a of document.querySelectorAll(SEL.homeLink)) {
    if (a.dataset.farahName) continue;
    const label = (a.getAttribute('aria-label') || a.textContent || a.querySelector('[aria-label]')?.getAttribute('aria-label') || a.querySelector('title')?.textContent || '').trim();
    if (label !== 'Claude') continue;
    a.dataset.farahName = '1';
    a.setAttribute('aria-label', NAME);
    const color = getComputedStyle(a).color;
    if (getComputedStyle(a).position === 'static') a.style.position = 'relative';
    for (const child of a.children) child.style.visibility = 'hidden';
    if (!a.children.length) { a.firstChild.nodeValue = NAME; continue; }
    const word = document.createElement('span');
    word.textContent = NAME;
    word.setAttribute('aria-hidden', 'true');
    Object.assign(word.style, { position: 'absolute', left: '0', top: '50%', transform: 'translateY(-50%)', whiteSpace: 'nowrap', font: '500 20px/1 "Anthropic Serif", Georgia, serif', color });
    a.append(word);
  }
  if (/ - Claude$/.test(document.title)) document.title = document.title.replace(/Claude$/, NAME);
}

// ---------- Loop ----------
function update() {
  const streaming = isStreaming(), now = Date.now();
  streamStart = streaming ? streamStart || now : 0;
  readTags(streaming);
  if (!streaming) mood = replyMood();
  show(now < poked ? 'offended'
    : preview ? preview
    : streaming ? (now - streamStart > LONG_TASK_MS ? 'focused' : 'thinking')
    : now - active > IDLE_MS ? 'sleepy'
    : mood);
  rename();
  place();
}
let queued = false;
new MutationObserver(() => {
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; update(); }, 120);
}).observe(document.body, { childList: true, characterData: true, subtree: true });
addEventListener('resize', place);
setInterval(update, 1000); // layout shifts and timers that change no nodes

GM_registerMenuCommand('Show or hide the face', () => { GM_setValue('hidden', hidden = !hidden); place(); });
GM_registerMenuCommand('Reset position', () => { GM_setValue('offset', offset = null); place(); });
GM_registerMenuCommand('Preview next mood', () => {
  const ids = Object.keys(FACE.POSES);
  preview = ids[ids.indexOf(preview) + 1] || null;
  update();
});

paint();
update();
console.info(`[Farah] ${VERSION} ready`);
})();