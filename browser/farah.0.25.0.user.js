// ==UserScript==
// @name         Farah for claude.ai
// @namespace    farah-face
// @version      0.25.0
// @description  An animated brush-drawn face beside the claude.ai composer that changes mood with each reply and dresses for the date, the hour and the weather.
// @match        https://claude.ai/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        window.focus
// @connect      api.open-meteo.com
// @connect      geocoding-api.open-meteo.com
// @connect      127.0.0.1
// @updateURL    https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js
// @downloadURL  https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js
// ==/UserScript==
(() => {
'use strict';

const VERSION = '0.25.0';

// Farah's drawing: her face, her accessories and her little scenes, as SVG path data. Knows nothing about where it is shown.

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
    grit: [[440, 640], [472, 626], [505, 630], [540, 625], [572, 638], [560, 672], [505, 682], [452, 674]],
    blow: [[484, 650], [493, 637], [505, 632], [517, 637], [526, 650], [519, 666], [505, 672], [491, 666]],
    pressed: [[470, 650], [490, 642], [505, 648], [520, 642], [542, 650], [522, 662], [505, 664], [488, 662]]
  };
  const INNER = {
    oh: [[[494, 652], [505, 642], [517, 652], [514, 673], [505, 679], [496, 673]], INK],
    grit: [[[455, 644], [505, 638], [558, 643], [549, 664], [505, 670], [462, 666]], IVORY],
    blow: [[[497, 651], [505, 644], [513, 651], [511, 660], [505, 663], [499, 660]], INK],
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
  // Extra poses for the idle scenes. They are not moods, so a tag can't ask for them.
  const EXTRAS = {
    chew_a: both({ dy: -2, inner: 8 }, open({ lid: 6, look: -5 }), 'crooked'),
    chew_b: both({ dy: 1, inner: 8 }, open({ lid: 6, look: -5 }), 'sideways'),
    blow: both({ dy: -14, arch: 6 }, open({ look: 9, up: 9, r: 16 }), 'blow', { eyeR: open({ look: -9, up: 9, r: 16 }), ...warm }),
    whistle: both({ dy: -14, arch: 8 }, open({ look: 11, up: -10, wide: 4, r: 16 }), 'blow'),
    bite: both({ dy: 6, inner: 18 }, open({ look: 9, up: -10, wide: 2, r: 16 }), 'grit'),
    bite_down: both({ dy: 14, inner: 24 }, open({ look: -4, up: 10, lid: 8, r: 16 }), 'grit'),
    tongue: both({ dy: 13, inner: 22 }, open({ look: -5, up: 10, lid: 7, r: 16 }), 'sideways'),
    tongue_up: pose({ dy: 10, inner: 20 }, { dy: -10, arch: 8 }, open({ look: 10, up: -9, lid: 1, r: 16 }), 'sideways'),
    strain: both({ dy: 14, inner: 28 }, open({ lid: 10, r: 14 }), 'grit', warm),
    strain_shut: both({ dy: 10, inner: 30 }, ['shut', { y: 506 }], 'grit', warm),
    overheat: both({ dy: -4, tilt: 26 }, open({ r: 11, wide: 10 }), 'pressed', { cheeks: [[[380, 552], [430, 540], [460, 574], [426, 606], [380, 592]], [[553, 556], [602, 540], [636, 576], [600, 608], [556, 592]]], tint: PINK }),
    dizzy: both({ dy: -10, tilt: 22 }, open({ r: 0, wide: 12 }), 'sideways'),
    watch: both({ dy: -12, arch: 6 }, open({ r: 18, wide: 5 }), 'small'),
    crossed: both({ dy: -12, tilt: 12 }, open({ look: 17, up: 9, r: 16, wide: 4 }), 'small', { eyeR: open({ look: -17, up: 9, r: 16, wide: 4 }) })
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

  // How much each mood lets the eyes leave its own look. The rest follow fully.
  const FOLLOW = { side_glance: 0.4, thinking: 0.4, conceding: 0.4, flustered: 0.4, skeptical: 0.7, laughing: 0.5, eye_roll: 0, stubborn: 0, smug: 0, sleepy: 0 };
  const follow = (id) => FOLLOW[id] ?? 1;
  // Turn the pupils towards x, y (-1..1), keeping them between the lids
  const gaze = (p, { x, y, w }) => w < 0.01 ? p : { ...p, eyes: p.eyes.map((e, i) => {
    const [px, py, r] = e.pupil, h = r * 1.15 - 5;
    const top = Math.min(495, e.up[1][1] - e.w[0] / 2 + h), bottom = Math.max(495, e.low[1][1] + e.w[1] / 2 - h);
    const ty = Math.min(bottom, Math.max(top, 495 + y * 16));
    return { ...e, pupil: [...lerp([px, py], [(i ? 570 : 440) + x * 17, ty], w), r] };
  }) };

  const wide = (p) => p.map(([x, y]) => [505 + (x - 505) * 1.14, y]);
  const HOOD = wide([[270, 860], [312, 660], [308, 420], [370, 240], [500, 175], [628, 225], [692, 400], [690, 650], [745, 860]]);
  const OPENING = wide([[370, 430], [375, 590], [430, 695], [505, 735], [580, 700], [635, 595], [638, 430], [590, 350], [505, 315], [420, 345], [370, 430]]);
  const PAPER = blob([[480, 160], [700, 230], [790, 470], [730, 720], [540, 830], [300, 790], [200, 560], [280, 280]]);
  const rgb = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;
  const tiny = (p) => { const c = centre(p); return p.every((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < 1.5); };
  const soft = (p) => tiny(p) ? '' : blob(p);
  // The same in every pose, so each take of these is drawn once
  const still = [0, 0.7].map((o) => ({ hijab: brush(HOOD, 30, 2.9 + o) + brush(OPENING, 23, 1.4 + o), nose: brush([[508, 520], [522, 585], [500, 600]], 10, 5 + o) }));
  const draw = (p, take) => {
    const o = take ? 0.7 : 0;
    return {
      paper: PAPER,
      ...still[take ? 1 : 0],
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
  // Seen from behind: only cloth, with the folds of the drape
  const back = (take) => {
    const o = take ? 0.7 : 0;
    return {
      cloth: blob([...HOOD, [650, 850], [505, 838], [360, 850]]),
      lines: brush(HOOD, 30, 2.9 + o) + brush([[512, 250], [496, 420], [452, 600], [420, 790]], 15, 1.2 + o) + brush([[572, 280], [600, 450], [604, 620], [636, 800]], 13, 3.1 + o) + brush([[420, 330], [384, 480], [368, 640]], 11, 4.4 + o)
    };
  };
  return { back, POSES, EXTRAS, mix, blink, gaze, follow, draw, marks, span, spring, tools: { brush, blob, disc, HOOD, OPENING } };
})();

// ---------- Accessories: same cut paper and brush, drawn in the face's own coordinates ----------
const WEAR = (() => {
  const { brush, blob, disc, HOOD, OPENING } = FACE.tools;
  const INK = '#141413', IVORY = '#FAF9F5', BLUE = '#6A9BCC', PINK = '#C46686', OLIVE = '#788C5D', STRAW = '#EBCB8B', RED = '#B8606A';
  const ring = (cx, cy, rx, ry, n = 10) => Array.from({ length: n }, (_, i) => [cx + rx * Math.cos(i / n * 2 * Math.PI), cy + ry * Math.sin(i / n * 2 * Math.PI)]);
  // o shifts the wobble between the two takes, as in the face
  const kit = (o) => {
    let n = 0;
    const line = (pts, w = 16, fill = INK) => ({ d: brush(pts, w, 1.3 + (n++) * 1.9 + o), fill });
    const cut = (pts, fill, w = 16) => [{ d: blob(pts), fill }, ...(w ? [line([...pts, pts[0], pts[1]], w)] : [])];
    const dot = (x, y, r, fill = INK) => ({ d: disc(x, y, r, r * 1.12), fill });
    const tube = (pts, w, fill) => [line(pts, w + 22), line(pts, w, fill)];
    return { line, cut, dot, tube };
  };
  // fit: how the head makes room, [scale, dx, dy]. mark: how far the mood marks step aside. pin: the point it pops from.
  const ITEMS = {
    // The id is older than the drawing: it was a nightcap, and the script and the app still call it that
    nightcap: { fit: [1, 0, 0], mark: [0, 0], draw: ({ line, cut }) => ({ front: [
      line([[372, 318], [318, 344], [292, 396]], 16), line([[640, 318], [694, 344], [718, 396]], 16),
      ...cut([[370, 300], [412, 272], [468, 270], [506, 292], [544, 270], [600, 272], [642, 300], [636, 346], [596, 372], [546, 368], [506, 346], [466, 368], [416, 372], [376, 346]], PINK, 15),
      line([[408, 322], [438, 338], [470, 322]], 11, IVORY), line([[542, 322], [574, 338], [604, 322]], 11, IVORY),
      line([[418, 334], [410, 348]], 8, IVORY), line([[460, 334], [468, 348]], 8, IVORY), line([[552, 334], [544, 348]], 8, IVORY), line([[594, 334], [602, 348]], 8, IVORY)
    ] }) },
    coffee: { pin: [820, 710], fit: [0.94, -52, 18], mark: [-10, 0], draw: ({ line, cut }) => ({ front: [
      line([[900, 668], [968, 660], [966, 742], [888, 752]], 20),
      ...cut([[738, 630], [820, 640], [904, 630], [898, 720], [880, 792], [820, 804], [762, 792], [744, 720]], IVORY),
      { d: blob([[746, 690], [820, 700], [898, 690], [890, 738], [820, 748], [752, 738]]), fill: BLUE },
      line([[800, 590], [784, 556], [810, 526], [796, 496]], 15), line([[846, 588], [830, 546], [860, 508], [844, 466]], 15), line([[892, 590], [878, 560], [904, 530], [892, 504]], 15)
    ] }) },
    sunglasses: { fit: [0.97, 0, 10], mark: [0, 0], draw: ({ line, cut }) => ({ front: [
      line([[352, 226], [300, 262], [276, 330]], 17), line([[656, 218], [706, 262], [728, 330]], 17),
      ...cut([[352, 208], [420, 194], [484, 204], [484, 252], [446, 292], [392, 290], [356, 256]], BLUE, 20),
      ...cut([[526, 204], [590, 190], [658, 200], [654, 250], [620, 288], [566, 292], [528, 254]], BLUE, 20),
      line([[482, 222], [505, 212], [528, 222]], 18),
      line([[386, 252], [412, 222]], 12, IVORY), line([[562, 250], [588, 220]], 12, IVORY)
    ] }) },
    party: { fit: [0.84, 0, 66], mark: [40, 30], draw: ({ line, cut, dot }) => ({ front: [
      ...cut([[388, 250], [420, 160], [456, 60], [492, -40], [514, -72], [532, -40], [566, 60], [596, 150], [624, 238], [570, 262], [500, 270], [436, 266]], PINK),
      line([[424, 176], [500, 190], [588, 160]], 17, IVORY), line([[458, 76], [510, 88], [560, 66]], 17, IVORY),
      dot(456, 226, 13, IVORY), dot(516, 232, 13, IVORY), dot(574, 214, 13, IVORY), dot(488, 134, 12, IVORY), dot(544, 124, 12, IVORY),
      ...cut([[514, -118], [532, -92], [566, -96], [548, -66], [566, -36], [532, -42], [512, -16], [498, -44], [464, -40], [482, -68], [466, -98], [498, -92]], IVORY, 13)
    ] }) },
    sparkler: { pin: [860, 640], fit: [0.9, -70, 30], mark: [-10, -40], draw: ({ line, cut, dot }) => {
      const at = (a, r) => [872 + r * Math.cos(a), 440 + r * Math.sin(a)];
      const star = (r1, r2) => Array.from({ length: 18 }, (_, i) => at(i / 18 * 2 * Math.PI + 0.1, i % 2 ? r2 : r1));
      return { front: [
        line([[868, 480], [860, 660], [836, 850]], 20),
        ...cut(star(112, 44), STRAW, 13), { d: blob(star(58, 26)), fill: IVORY },
        dot(772, 322, 10), dot(968, 322, 10), dot(984, 540, 10), dot(774, 560, 10)
      ] };
    } },
    feathers: { fit: [0.8, 0, 78], mark: [120, 60], draw: ({ line, cut, dot }) => {
      const plume = (deg, len, fill) => {
        const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
        const p = ([u, v]) => [505 + v * c + u * s, 270 + v * s - u * c];
        return [...cut([[90, -16], [len * 0.6, -50], [len * 0.9, -44], [len, 0], [len * 0.9, 44], [len * 0.6, 50], [90, 16]].map(p), fill, 14), line([[110, 0], [len * 0.8, 3]].map(p), 9)];
      };
      return {
        back: [...plume(-66, 330, BLUE), ...plume(66, 330, BLUE), ...plume(-44, 370, STRAW), ...plume(44, 370, STRAW), ...plume(-22, 395, PINK), ...plume(22, 395, PINK), ...plume(0, 415, OLIVE)],
        front: [...cut([[326, 262], [410, 212], [505, 196], [598, 208], [686, 252], [692, 306], [606, 268], [505, 254], [406, 270], [322, 314]], STRAW), dot(412, 240, 13, PINK), dot(598, 238, 13, PINK), ...cut([[505, 176], [536, 224], [505, 276], [474, 224]], BLUE, 12)]
      };
    } },
    straw: { fit: [0.84, 0, 48], mark: [60, 240], draw: ({ line, cut }) => ({ front: [
      ...cut([[214, 262], [300, 222], [400, 206], [505, 200], [610, 204], [712, 218], [800, 256], [742, 296], [640, 306], [505, 300], [370, 310], [268, 300]], STRAW),
      line([[214, 262], [178, 250]], 11), line([[800, 256], [836, 238]], 11), line([[224, 284], [192, 298]], 11), line([[788, 278], [822, 290]], 11),
      ...cut([[374, 236], [384, 120], [420, 34], [505, 14], [592, 30], [628, 116], [640, 232], [505, 252]], STRAW),
      { d: blob([[378, 168], [505, 186], [634, 164], [640, 232], [505, 252], [374, 236]]), fill: PINK },
      line([[380, 168], [505, 186], [632, 164]], 12), line([[374, 238], [505, 254], [640, 234]], 14),
      line([[446, 60], [438, 130]], 9), line([[508, 48], [506, 136]], 9), line([[566, 58], [576, 126]], 9), line([[288, 262], [350, 254]], 9), line([[660, 256], [724, 260]], 9)
    ] }) },
    witch: { fit: [0.82, 0, 64], mark: [60, 240], draw: ({ line, cut }) => ({ front: [
      ...cut([[226, 278], [320, 232], [420, 216], [505, 212], [596, 214], [690, 228], [788, 270], [700, 300], [600, 296], [505, 288], [406, 298], [306, 304]], INK),
      ...cut([[388, 236], [414, 120], [452, 10], [500, -80], [590, -112], [664, -70], [588, -54], [566, 10], [594, 120], [626, 232], [505, 250]], INK),
      { d: blob([[394, 186], [505, 206], [612, 182], [624, 230], [505, 250], [386, 236]]), fill: OLIVE },
      line([[478, 194], [540, 192], [542, 244], [480, 246], [477, 192]], 13, STRAW),
      line([[494, 20], [486, 80], [470, 130]], 10, IVORY)
    ] }) },
    antlers: { fit: [0.84, 0, 58], mark: [60, 130], draw: ({ line, cut, dot }) => {
      const side = (s) => {
        const p = (a) => a.map(([x, y]) => [505 + s * x, y]);
        const parts = [p([[92, 214], [128, 100], [214, 10], [226, -76]]), p([[126, 108], [76, 40], [84, -24]]), p([[186, 38], [262, 34], [306, -14]])];
        return [...parts.map((q) => line(q, 50)), ...parts.map((q) => line(q, 25, STRAW))];
      };
      return {
        back: [...side(-1), ...side(1)],
        front: [...cut([[330, 262], [410, 212], [505, 196], [598, 208], [682, 252], [688, 296], [606, 256], [505, 242], [406, 258], [326, 306]], RED)],
        skin: [dot(508, 590, 30, RED), dot(518, 579, 7, IVORY)]
      };
    } },
    moustache: { pin: [505, 625], fit: [1, 0, 0], mark: [0, 0], draw: ({ cut }) => ({ skin: [
      ...cut([[506, 616], [540, 600], [578, 616], [606, 612], [622, 588], [628, 616], [604, 644], [560, 648], [506, 632], [452, 650], [408, 646], [382, 618], [388, 590], [404, 614], [434, 618], [472, 602]], INK, 8)
    ] }) },
    frog: { fit: [0.85, 0, 60], mark: [80, 30], draw: ({ line, cut, dot }) => ({ front: [
      ...cut([[352, 238], [336, 196], [372, 168], [410, 192], [420, 244], [384, 262]], OLIVE), ...cut([[656, 230], [674, 188], [636, 162], [600, 186], [590, 240], [626, 256]], OLIVE),
      ...cut([[372, 150], [392, 76], [440, 40], [505, 34], [570, 40], [618, 74], [638, 148], [606, 216], [505, 238], [402, 218]], OLIVE),
      ...cut(ring(432, 36, 46, 46), IVORY, 15), ...cut(ring(576, 36, 46, 46), IVORY, 15), dot(438, 38, 19), dot(570, 38, 19),
      line([[420, 128], [462, 158], [505, 164], [550, 158], [592, 126]], 14),
      { d: disc(414, 158, 20, 13), fill: PINK }, { d: disc(598, 156, 20, 13), fill: PINK },
      line([[432, 252], [446, 228], [462, 254]], 12), line([[548, 254], [562, 228], [578, 250]], 12)
    ] }) },
    cat: { fit: [0.85, 0, 56], mark: [60, 130], draw: ({ line, cut, dot }) => ({ front: [
      line([[382, 210], [292, 214], [240, 290], [262, 372], [222, 408]], 32),
      ...cut([[352, 250], [346, 170], [396, 108], [480, 98], [560, 120], [640, 160], [664, 236], [600, 258], [500, 262], [410, 262]], INK),
      ...cut([[500, 90], [490, 30], [500, -62], [548, -22], [596, -26], [640, -70], [660, 20], [656, 90], [630, 140], [578, 152], [528, 138]], INK, 10),
      { d: disc(546, 56, 21, 20), fill: STRAW }, { d: disc(612, 52, 21, 20), fill: STRAW }, { d: disc(548, 57, 6, 16), fill: INK }, { d: disc(610, 53, 6, 16), fill: INK },
      { d: blob([[568, 86], [590, 85], [580, 99]]), fill: PINK },
      line([[508, 94], [452, 86]], 6, IVORY), line([[510, 110], [458, 118]], 6, IVORY), line([[648, 90], [704, 78]], 6, IVORY), line([[648, 106], [702, 110]], 6, IVORY)
    ] }) },
    lantern: { pin: [868, 610], fit: [0.92, -60, 24], mark: [-10, -30], draw: ({ line, cut, dot }) => ({ front: [
      line([[868, 452], [842, 420], [868, 388], [896, 418], [872, 452]], 13),
      ...cut([[868, 440], [902, 478], [934, 520], [868, 532], [802, 520], [834, 478]], STRAW),
      ...cut([[806, 526], [868, 536], [930, 526], [958, 610], [928, 706], [868, 716], [808, 706], [778, 610]], BLUE),
      { d: blob([[868, 566], [902, 618], [868, 676], [834, 618]]), fill: STRAW }, { d: blob([[868, 592], [884, 620], [868, 650], [852, 620]]), fill: IVORY },
      line([[838, 540], [812, 612], [836, 700]], 10), line([[898, 540], [924, 612], [900, 700]], 10),
      ...cut([[808, 706], [868, 716], [928, 706], [948, 760], [868, 772], [788, 760]], STRAW),
      dot(756, 520, 8, IVORY), dot(984, 516, 8, IVORY), dot(750, 690, 8, IVORY), dot(990, 696, 8, IVORY)
    ] }) },
    eid: { pin: [505, 560], fit: [0.97, 0, 10], mark: [0, 0], draw: ({ line, dot }) => {
      const star = (x, y, q) => ({ d: blob(Array.from({ length: 16 }, (_, i) => { const a = i / 16 * 2 * Math.PI, k = i % 2 ? q * 0.5 : q; return [x + k * Math.cos(a), y + k * Math.sin(a)]; })), fill: IVORY });
      const edge = OPENING.slice(0, -1).map(([x, y]) => [505 + (x - 505) * 1.24, 525 + (y - 525) * 1.18]);
      const beads = edge.flatMap((p, i) => { const q = edge[(i + 1) % edge.length]; return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]; });
      return {
        mid: [
          { d: blob([...HOOD, [650, 850], [505, 838], [360, 850]]), fill: OLIVE },
          star(438, 238, 22), star(572, 236, 22), star(318, 520, 20), star(686, 540, 20), star(326, 690, 22), star(684, 706, 22), star(430, 792, 20), star(580, 794, 20),
          ...beads.map(([x, y]) => dot(x, y, 11, STRAW)),
          { d: blob(OPENING.slice(0, -1)), fill: IVORY }
        ],
        front: [[14, INK], [0, STRAW]].map(([g, fill]) => ({ d: blob([[650, 262], [612, 296], [606, 352], [640, 396], [694, 398], [728, 366], [690, 366], [656, 340], [646, 300]].map(([x, y]) => { const l = Math.hypot(x - 645, y - 345) || 1; return [x + (x - 645) / l * g, y + (y - 345) / l * g]; })), fill })).concat(dot(692, 316, 17), dot(692, 316, 9, IVORY))
      };
    } },
    // The id is older than the drawing here too: her own small cloud, raining on nobody else
    umbrella: { fit: [0.8, 0, 72], mark: [90, 250], draw: ({ line, cut }) => ({ front: [
      ...cut([[300, 60], [290, 0], [345, -40], [410, -40], [460, -95], [545, -95], [590, -50], [660, -55], [715, -10], [705, 55], [610, 75], [505, 68], [390, 78]], '#5F7186'),
      line([[380, 8], [420, -14], [462, 2]], 11, IVORY), line([[552, 0], [596, -20], [634, 2]], 11, IVORY),
      ...[[345, 125], [430, 118], [515, 128], [600, 116], [680, 128], [280, 230], [735, 235], [262, 380], [752, 400]].map(([x, y]) => line([[x + 5, y - 24], [x - 5, y + 24]], 17, BLUE))
    ] }) },
    storm: { fit: [0.82, 0, 66], mark: [100, 270], draw: ({ line, cut }) => ({ front: [
      ...cut([[742, 90], [682, 206], [738, 204], [690, 330], [828, 164], [766, 166], [812, 90]], STRAW, 13),
      ...cut([[262, 118], [206, 60], [250, -10], [330, -20], [376, -94], [490, -112], [570, -62], [660, -84], [738, -30], [744, 14], [820, 40], [820, 112], [740, 138], [500, 130], [350, 142]], '#5F7186'),
      line([[340, 36], [388, -6], [440, 8]], 12, IVORY), line([[560, 30], [614, -2], [660, 22]], 12, IVORY),
      ...[[250, 210], [350, 192], [226, 330]].map(([x, y]) => line([[x + 8, y - 26], [x - 8, y + 22]], 17, BLUE))
    ] }) },
    catscarf: { pin: [500, 830], fit: [0.94, -10, -42], mark: [0, 0], draw: ({ line, cut }) => {
      const FUR = '#EBDCC0', TAN = '#C99A5B';
      return { front: [
        line([[300, 800], [222, 838], [204, 900], [250, 934]], 58), line([[300, 800], [222, 838], [204, 900], [250, 934]], 32, FUR), line([[206, 890], [222, 918], [250, 934]], 30, TAN),
        ...cut([[252, 790], [330, 758], [430, 782], [520, 790], [620, 772], [700, 760], [724, 850], [640, 902], [500, 914], [360, 902], [268, 868]], FUR),
        line([[360, 772], [378, 820], [362, 862]], 20, TAN), line([[446, 790], [460, 838], [444, 880]], 20, TAN), line([[536, 794], [548, 840], [534, 882]], 20, TAN),
        ...cut([[632, 760], [622, 690], [636, 640], [688, 690], [732, 686], [786, 646], [796, 700], [796, 770], [764, 836], [710, 852], [656, 830]], FUR),
        line([[708, 694], [710, 724]], 14, TAN), line([[680, 700], [686, 722]], 12, TAN), line([[738, 698], [734, 720]], 12, TAN),
        line([[656, 752], [676, 768], [696, 754]], 11), line([[728, 754], [748, 768], [768, 750]], 11),
        { d: blob([[698, 784], [726, 784], [712, 802]]), fill: PINK }, line([[688, 804], [700, 816], [712, 806], [724, 816], [736, 804]], 8),
        line([[646, 790], [590, 782]], 7), line([[648, 806], [596, 812]], 7), line([[780, 788], [834, 778]], 7), line([[778, 804], [830, 808]], 7)
      ] };
    } },
    fan: { pin: [868, 838], fit: [0.92, -66, 24], mark: [0, -20], draw: ({ line, cut, dot }) => {
      const at = (deg, q) => [868 + q * Math.cos(deg * Math.PI / 180), 838 + q * Math.sin(deg * Math.PI / 180)];
      const arc = (q, a = -166, b = -64) => Array.from({ length: 9 }, (_, i) => at(a + (b - a) * i / 8, q + (i % 2 ? -9 : 9)));
      return { front: [
        ...cut([...arc(256), ...arc(110).reverse()], BLUE, 0), { d: blob([...arc(256), ...arc(208).reverse()]), fill: IVORY },
        ...arc(246).map((p) => line([[868, 838], p], 11)), line(arc(258), 16), line(arc(112), 11), dot(868, 838, 20), dot(868, 838, 9, STRAW)
      ] };
    } },
    pinwheel: { pin: [872, 700], fit: [0.92, -66, 24], mark: [0, -30], draw: ({ line, cut, dot }) => {
      const at = (deg, q) => [872 + q * Math.cos(deg * Math.PI / 180), 500 + q * Math.sin(deg * Math.PI / 180)];
      return { front: [
        line([[872, 510], [866, 700], [872, 900]], 20),
        ...[BLUE, STRAW, PINK, IVORY].flatMap((c, i) => { const a = i * 90 - 70; return cut([at(a, 8), at(a - 8, 76), at(a, 146), at(a + 30, 122), at(a + 58, 84), at(a + 60, 40)], c, 13); }),
        dot(872, 500, 20), dot(872, 500, 9, STRAW),
        line([[700, 330], [752, 308], [790, 330]], 12), line([[960, 690], [1000, 676], [1020, 640]], 12)
      ] };
    } }
  };
  const NOTHING = { fit: [1, 0, 0], mark: [0, 0], pin: [505, 250], layers: { back: [], mid: [], skin: [], front: [] } };
  const cache = {};
  // Layers, from back to front: back (behind the head), mid (on the cloth), skin (moves with the face), front
  const wear = (id, take) => {
    const it = ITEMS[id];
    if (!it) return NOTHING;
    return cache[id + take] ||= { ...NOTHING, ...it, layers: { ...NOTHING.layers, ...it.draw(kit(take ? 0.7 : 0)) } };
  };
  // Scale from the chin line, so the head keeps standing on the same spot
  const fitOf = ([s, dx, dy]) => [s, 0, 0, s, 505 * (1 - s) + dx, 860 * (1 - s) + dy];
  return { ids: Object.keys(ITEMS), wear, fitOf };
})();

// ---------- Scenes: idles for when nothing is happening, efforts for when a thought takes long ----------
const PLAYS = (() => {
  const { brush, blob, disc } = FACE.tools, { span } = FACE;
  const INK = '#141413', IVORY = '#FAF9F5', BLUE = '#6A9BCC', GUM = '#E3A0B7', ROSE = '#C46686', STRAW = '#EBCB8B';
  const ease = (t) => t * t * (3 - 2 * t);
  const ring = (cx, cy, rx, ry, n = 10) => Array.from({ length: n }, (_, i) => [cx + rx * Math.cos(i / n * 2 * Math.PI), cy + ry * Math.sin(i / n * 2 * Math.PI)]);
  // Drawing tools for a thing at x, y with its own size and turn; o shifts the wobble between the two takes
  const kit = (take, x, y, size = 1, turn = 0) => {
    const c = Math.cos(turn) * size, s = Math.sin(turn) * size, o = take ? 0.7 : 0;
    const at = (pts) => pts.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]);
    let n = 0;
    const line = (pts, w = 14, fill = INK) => ({ d: brush(at(pts), w * size, 1.3 + (n++) * 1.9 + o), fill });
    const cut = (pts, fill, w = 14) => [{ d: blob(at(pts)), fill }, line([...pts, pts[0], pts[1]], w)];
    const dot = (a, b, r, fill = INK) => { const [[px, py]] = at([[a, b]]); return { d: disc(px, py, r * size, r * size * 1.12), fill }; };
    return { line, cut, dot };
  };
  // Position along [ms, x, y] stops, easing in and out of each
  const along = (stops, ms) => {
    let i = 0;
    while (i < stops.length - 2 && ms > stops[i + 1][0]) i++;
    const a = stops[i], b = stops[i + 1], t = ease(span(ms, a[0], b[0]));
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  // The eyes turn towards a point of the drawing
  const lookAt = ([x, y]) => { const dx = x - 505, dy = y - 500, r = Math.max(300, Math.hypot(dx, dy)); return { x: dx / r, y: dy / r, w: 1 }; };

  const HANDS = ['coffee', 'lantern', 'sparkler', 'fan', 'pinwheel']; // accessories held in the lower right
  // clash: accessories that take the same spot. framed: the props belong to the square, not to her head.
  const gum = {
    clash: ['moustache', 'catscarf'],
    ms: 7600,
    looks: [[0, 'chew_a'], [420, 'chew_b'], [840, 'chew_a'], [1260, 'chew_b'], [1700, 'blow'], [4700, 'startled'], [6200, 'side_glance']],
    draw(ms, take) {
      if (ms < 1950) return [];
      if (ms < 4700) {
        const breath = ms - 1950, size = 150 * ease(span(ms, 1950, 4500)) ** 0.8 + 5 * Math.sin(breath / 170);
        if (size < 8) return [];
        const { line, cut } = kit(take, 507, 652 + size * 0.12, size / 100);
        return [...cut(ring(0, 0, 100, 96), GUM, 1400 / Math.max(size, 40)), line([[-62, -18], [-48, -48], [-20, -64]], 13, IVORY)];
      }
      const size = 1 - ease(span(ms, 6100, 6900));
      if (size < 0.05) return [];
      const { cut } = kit(take, 507, 650, size * (0.75 + 0.25 * ease(span(ms, 4700, 5000))));
      return cut([[-128, -30], [-84, -40], [-62, -92], [-24, -46], [22, -104], [44, -44], [112, -62], [92, -8], [136, 34], [74, 36], [54, 92], [14, 50], [-32, 96], [-50, 42], [-112, 56], [-86, 8]], GUM, 12);
    }
  };

  const whistle = {
    clash: HANDS,
    ms: 7800,
    looks: [[0, 'whistle']],
    draw(ms, take) {
      return [500, 1700, 2900, 4100, 5300].flatMap((from, i) => {
        const t = span(ms, from, from + 2300);
        if (t <= 0 || t >= 1) return [];
        const x = 560 + 310 * Math.min(1, t * 1.7) + 24 * Math.sin(t * 9 + i), y = 640 - 470 * t;
        const { line, dot } = kit(take, x, y, 1.15 * Math.min(1, t * 4, (1 - t) * 5), 0.2 * Math.sin(t * 8 + i));
        return i % 2
          ? [dot(-34, 34, 22), dot(40, 22, 22), line([[-16, 30], [-14, -44]], 13), line([[58, 18], [60, -56]], 13), line([[-14, -42], [60, -56]], 22)]
          : [dot(-12, 34, 25), line([[10, 32], [12, -52]], 14), line([[12, -50], [38, -34], [42, -6]], 15)];
      });
    }
  };

  const FLIGHT = [[0, 1130, 130], [900, 850, 250], [1700, 760, 185], [2600, 400, 185], [3500, 170, 330], [4300, 330, 520], [5000, 508, 612], [6500, 508, 612], [7300, 680, 330], [8400, 960, -320]];
  const butterfly = {
    clash: ['moustache'],
    ms: 8600,
    looks: [[0, 'watch'], [5000, 'crossed'], [6600, 'fond']],
    where: (ms) => { const [x, y] = along(FLIGHT, ms), air = ms > 5000 && ms < 6500 ? 0 : 1; return [x, y + air * 14 * Math.sin(ms / 130)]; },
    eyes: (ms) => ms > 4900 && ms < 6600 ? null : lookAt(butterfly.where(ms)),
    draw(ms, take) {
      const [x, y] = butterfly.where(ms), landed = ms > 5000 && ms < 6500;
      const open = 0.35 + 0.65 * Math.abs(Math.cos(ms / (landed ? 420 : 95)));
      const { line, cut } = kit(take, x, y, landed ? 0.85 : 0.95, landed ? 0 : 0.25);
      const wing = (s) => [
        ...cut([[4, 4], [34, 2], [64, 22], [52, 54], [22, 46]].map(([a, b]) => [s * a * open, b]), STRAW, 10),
        ...cut([[4, -4], [22, -52], [66, -74], [88, -40], [58, -2]].map(([a, b]) => [s * a * open, b]), BLUE, 11)
      ];
      return [...wing(-1), ...wing(1), line([[0, -30], [1, 8], [0, 44]], 16), line([[-2, -34], [-20, -66]], 7), line([[2, -34], [20, -66]], 7)];
    }
  };

  const kitten = {
    clash: [...HANDS, 'catscarf'], framed: true,
    ms: 8200,
    looks: [[0, 'watch'], [2000, 'fond'], [7300, 'smirk']],
    eyes: (ms) => ms < 7300 ? lookAt([800, 800]) : null,
    draw(ms, take) {
      const up = ease(span(ms, 300, 1100)) - ease(span(ms, 6700, 7500));
      if (up < 0.02) return [];
      const { line, cut, dot } = kit(take, 782, 1050 - 262 * up, 1, 0.07 * Math.sin(ms / 420));
      const shut = (ms > 1700 && ms < 1880) || (ms > 5000 && ms < 6300);
      const eye = (x) => shut ? [line([[x - 17, 0], [x, 12], [x + 17, 0]], 10)] : [dot(x, 2, 15), dot(x - 4, -6, 4.5, IVORY)];
      // One paw bats at her cheek
      const bat = span(ms, 2600, 2900) - span(ms, 4300, 4600), wave = 16 * Math.sin(ms / 95) * bat;
      const [px, py] = [-128 + wave, 34 - 96 * bat];
      const paw = bat > 0.02 ? [
        ...cut([[-92, 112], [px - 22, py + 44], [px - 34, py + 4], [px - 20, py - 26], [px + 10, py - 30], [px + 30, py - 6], [px + 24, py + 36], [-56, 108]], STRAW, 12),
        line([[px - 12, py - 24], [px - 10, py - 4]], 8), line([[px + 8, py - 26], [px + 8, py - 6]], 8)
      ] : [];
      return [
        ...cut([[-92, 170], [-88, 90], [0, 60], [88, 90], [96, 170], [0, 196]], STRAW),
        ...cut([[-104, 4], [-106, -52], [-98, -118], [-52, -84], [0, -92], [52, -84], [98, -118], [106, -52], [104, 4], [72, 66], [0, 84], [-72, 66]], STRAW),
        line([[-22, -78], [-20, -50]], 11), line([[0, -82], [0, -46]], 11), line([[22, -78], [20, -50]], 11),
        ...eye(-44), ...eye(44),
        ...cut([[-11, 24], [0, 20], [11, 24], [0, 36]], ROSE, 4),
        line([[-22, 44], [-10, 52], [0, 38], [10, 52], [22, 44]], 8),
        line([[-74, 24], [-126, 14]], 6), line([[-74, 38], [-124, 46]], 6), line([[74, 24], [126, 14]], 6), line([[74, 38], [124, 46]], 6),
        ...paw
      ];
    }
  };

  // ---------- Efforts: the same kind of scene, for when a thought takes long ----------
  const pencil = {
    clash: ['moustache'],
    ms: 6400,
    looks: [[0, 'bite'], [2300, 'bite_down'], [4300, 'bite']],
    draw(ms, take) {
      const inn = ease(span(ms, 0, 450)) - ease(span(ms, 6000, 6400));
      if (inn < 0.05) return [];
      const chew = Math.sin(ms / 150) * (Math.sin(ms / 900) > -0.2 ? 1 : 0.15);
      const { line, cut } = kit(take, 512, 664 + 4 * chew, inn, -0.1 + 0.05 * chew);
      return [
        ...cut([[-196, -20], [-150, -22], [150, -22], [150, 22], [-150, 22], [-196, 20]], STRAW, 13),
        ...cut([[-216, -21], [-172, -22], [-172, 22], [-216, 21], [-226, 0]], ROSE, 12),
        ...cut([[148, -22], [186, -9], [222, 1], [186, 10], [148, 22]], IVORY, 12),
        line([[204, -1], [222, 1]], 17), line([[-140, 1], [-66, 1]], 6), line([[66, 1], [136, 1]], 6),
        line([[-34, -20], [-30, 2]], 8), line([[-4, -21], [-2, 4]], 8), line([[26, -20], [27, 2]], 8)
      ];
    }
  };
  const tongue = {
    clash: [],
    ms: 6000,
    looks: [[0, 'tongue'], [2900, 'tongue_up'], [4500, 'tongue']],
    draw(ms, take) {
      const out = ease(span(ms, 250, 650)) - ease(span(ms, 5500, 5900));
      if (out < 0.05) return [];
      const { line, cut } = kit(take, 548, 648, 1, -0.35 + 0.16 * Math.sin(ms / 260));
      const long = 78 * out;
      return [...cut([[-27, -4], [27, -4], [30, long * 0.6], [16, long], [0, long + 6], [-16, long], [-30, long * 0.6]], GUM, 11), line([[0, 6], [1, long * 0.62]], 7)];
    }
  };
  const sweat = {
    clash: ['moustache'],
    ms: 6600,
    looks: [[0, 'strain'], [1500, 'strain_shut'], [3900, 'strain'], [5600, 'strain_shut']],
    draw(ms, take) {
      // Drops swell on the forehead, then run down outside the face
      const drops = [[300, 640, 380, 34], [1500, 384, 400, -30], [2700, 655, 420, 26], [3900, 378, 440, -24]].flatMap(([from, x, y, away]) => {
        const t = span(ms, from, from + 2300);
        if (t <= 0 || t >= 1) return [];
        const run = Math.max(0, t - 0.35) / 0.65, { line, cut } = kit(take, x + away * run, y + 300 * run * run, 1.15 * Math.min(1, t * 5, (1 - t) * 7));
        return [...cut([[0, -46], [17, -12], [27, 14], [14, 36], [-14, 36], [-27, 14], [-17, -12]], BLUE, 10), line([[-11, 12], [-6, 22]], 7, IVORY)];
      });
      const { line } = kit(take, 505, 650), squeeze = 3 * Math.sin(ms / 45);
      const teeth = [-34, -11, 12, 35].map((x) => line([[x, -15], [x + 1, 17]], 6));
      return [...teeth, line([[-54, 1], [54, 1 + squeeze * 0.3]], 6), ...drops];
    }
  };
  const steam = {
    clash: ['umbrella', 'storm', 'feathers'],
    ms: 7000,
    looks: [[0, 'focused'], [1300, 'overheat'], [5600, 'side_glance']],
    draw(ms, take) {
      return [[1300, -1], [1500, 1], [2200, -1], [2450, 1], [3100, -1], [3350, 1], [4000, -1], [4250, 1]].flatMap(([from, s]) => {
        const t = span(ms, from, from + 1500);
        if (t <= 0 || t >= 1) return [];
        const { cut } = kit(take, 505 + s * (235 + 120 * ease(t)), 330 - 190 * t, 0.45 + 0.65 * Math.min(1, t * 2.2) - 0.9 * Math.max(0, t - 0.7));
        return cut([[-70, 16], [-62, -24], [-28, -34], [-6, -62], [38, -46], [48, -18], [74, 0], [56, 36], [16, 34], [-20, 46], [-50, 38]], IVORY, 13);
      });
    }
  };

  // Shaken or thrown too hard: her eyes turn into spirals and she sees stars
  const dizzy = {
    ms: 5200,
    looks: [[0, 'dizzy'], [4300, 'offended']],
    draw(ms, take) {
      const fade = Math.min(1, ms / 250) * (1 - span(ms, 4000, 4300));
      if (fade < 0.05) return [];
      const swirl = Array.from({ length: 15 }, (_, i) => { const a = i * 0.9, r = 4 + i * 2.5; return [r * Math.cos(a), r * Math.sin(a)]; });
      const eyes = [[440, 1], [570, -1]].flatMap(([x, way]) => {
        const { line, dot } = kit(take, x, 496, fade, way * ms / 170);
        return [dot(0, 0, 50), dot(0, 0, 42, IVORY), line(swirl, 9)];
      });
      // Stars circle the head; the ones at the back are smaller
      const stars = [0, 1, 2, 3].map((i) => {
        const a = ms / 420 + i * Math.PI / 2, near = 0.75 + 0.25 * Math.sin(a), { cut } = kit(take, 505 + 290 * Math.cos(a), 215 + 60 * Math.sin(a), fade * near, a);
        return cut(Array.from({ length: 10 }, (_, k) => { const b = k / 10 * 2 * Math.PI, r = k % 2 ? 22 : 52; return [r * Math.cos(b), r * Math.sin(b)]; }), STRAW, 12);
      });
      return [...eyes, ...stars.flat()];
    }
  };

  // A reply is ready: she smiles while the place she lives in makes her skip
  const call = { clash: [], ms: 2600, looks: [[0, 'fond']], draw: () => [] };

  const IDLE = { gum, whistle, butterfly, kitten }, EFFORT = { pencil, tongue, sweat, steam }, SCENES = { ...IDLE, ...EFFORT, dizzy, call };
  // What is on screen at a moment of a scene: the pose, the props in front of her, and where the eyes go
  const at = (id, ms, take = 0) => {
    const s = SCENES[id];
    return { look: s.looks.filter(([from]) => ms >= from).pop()[1], props: s.draw(ms, take).filter((p) => p.d), eyes: s.eyes ? s.eyes(ms) : null };
  };
  // Scenes that go with what she is wearing
  const fitting = (ids, worn) => ids.filter((id) => !SCENES[id].clash.includes(worn));
  return { idle: Object.keys(IDLE), effort: Object.keys(EFFORT), at, fitting, ms: (id) => SCENES[id].ms, framed: (id) => !!SCENES[id].framed };
})();

// ---------- Balloon: the speech bubble's shape, in the same cut paper and brush as the face ----------
const BALLOON = (() => {
  const { brush, blob } = FACE.tools, K = 860 / 96; // the brush works in the face's units, the balloon in px
  const TAIL = 15;
  const TILT = [0, 0.7]; // the two takes of the wobble
  // w, h: the text box. tail: where along it the tail starts. below: the balloon hangs under her, so the tail points up.
  const draw = (w, h, tail, below, take) => {
    const flip = (pts) => below ? pts.map(([x, y]) => [x, h - y]).reverse() : pts;
    const edge = flip([
      [13, 1], [w * 0.34, -2], [w * 0.68, 1.5], [w - 13, -1], [w - 2, 10], [w + 1.5, h * 0.5], [w - 1, h - 11], [w - 14, h],
      ...(w - tail > 34 ? [[(w + tail) / 2 + 4, h + 1.5]] : []), [tail + 13, h], [tail + 8, h + 6], [tail - 1, h + TAIL], [tail - 5, h + 6], [tail - 9, h + 0.5],
      ...(tail > 34 ? [[tail / 2 + 2, h - 1]] : []), [14, h + 1], [2, h - 9], [-1.5, h * 0.48], [1, 11]
    ]);
    // The paper is a little bigger than the line and sits a little off it, like the hijab and its outline
    const paper = (dx, dy, grow) => blob(edge.map(([x, y]) => [((x - w / 2) * (1 + grow / w) + w / 2 + dx) * K, ((y - h / 2) * (1 + grow / h) + h / 2 + dy) * K]));
    const line = edge.map(([x, y]) => [x * K, y * K]);
    return [
      { d: paper(4, 5, 7), fill: '#D97757' },
      { d: paper(-1, 1, 9), fill: '#FAF9F5' },
      { d: brush([...line, line[0], line[1]], 19, 1.7 + TILT[take]), fill: '#141413' }
    ];
  };
  return { draw, TAIL, K };
})();

// Farah as a puppet: which pose, where her eyes go, what she wears, how she moves. Shared by every place she lives in.
// The files are joined into one scope, so each place supplies these itself:
//   calm.matches  whether to skip motion        onScreen()       whether anyone can see her
//   paint()       draw compose() somewhere      drawBody()       put her at body.pos, turned by bent()
//   bounds()      [[minX, maxX], [minY, maxY]]  keepPlace(pos)   she was put down or landed here
//   hitWall()     she is about to bounce        caretPoint(field)  where the text caret is
//   update()      choose the look again         say(line), hush(), mayTalk(), spokeAt(), noteSpoke(ms)
//   describe()    she looks different now       hijri(day)

const SIZE = 96;
const IDLE_MS = 4 * 60 * 1000;
const LONG_TASK_MS = 20 * 1000;
const READ_MS = 4000; // how long she keeps watching the text after the last key
const GLANCE_MS = 2500; // how long she watches the mouse before losing interest
const GLANCE_EVERY = [25 * 1000, 50 * 1000]; // shortest and longest wait before she looks at the mouse again
const IDLE_EVERY = [45 * 1000, 90 * 1000]; // the same for the little idle scenes
const EFFORT_EVERY = [25 * 1000, 40 * 1000]; // and for the effort scenes, while a thought takes long
const REST_MS = 15 * 1000; // no idle scene this soon after typing or after a new mood

// ---------- Settings: what was turned off. Each place keeps a copy, and the newest one wins ----------
// off holds ids: 'weather', 'hours' and 'dates' for groups of accessories, an accessory's own id, and
// 'shown', 'bubbles', 'scenes', 'typing', 'mouse', 'follow', 'skips', 'music' and 'dinner' for what she does.
// birthday is month * 100 + day, or 0 when it is not set. at is when they last changed.
let settings = { off: [], birthday: 0, at: 0 };
const allows = (id) => !settings.off.includes(id);

// ---------- Animation ----------
const anim = { from: FACE.POSES.neutral, to: FACE.POSES.neutral, fromId: 'neutral', toId: 'neutral', t: 1, shut: 0, take: 0, cover: true };
const worn = { from: [1, 0, 0], old: null, now: null, t: 1 }; // the accessory, and the fit it changes from
const eyes = { x: 0, y: 0, w: 0 }; // where the eyes are now: direction, and how far they left the mood's own look

const fitNow = () => { const to = WEAR.wear(worn.now, 0).fit, e = worn.t * worn.t * (3 - 2 * worn.t); return worn.from.map((v, i) => v + (to[i] - v) * e); };
// The old accessory shrinks away, then the new one pops in
const turn = { away: false, t: 0 }; // t: 0 facing you, 1 back turned
const FACE_ONLY = ['sunglasses', 'eid']; // accessories with a front layer that can't be seen from behind
const scenery = { list: [], framed: false, o: 0 }; // the props of the scene on screen, and how visible they are

// Matrices are [a, b, c, d, e, f], as in SVG
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const shift = (x, y) => [1, 0, 0, 1, x, y];
const scaleAt = (x, y, sx, sy = sx) => [sx, 0, 0, sy, x - x * sx, y - y * sy];
const INK = '#141413';

// Everything on screen at this moment, from back to front: groups of { m: matrix, o: opacity, paths: [{ d, fill }] }
function compose() {
  const { t, take } = anim, groups = [];
  const add = (m, paths, o = 1) => groups.push({ m, o, paths: paths.filter((p) => p.d) });
  const cover = t < 1 && anim.cover ? Math.max(0, 1 - Math.abs(t - 0.38) / 0.22) * 0.9 : 0; // half-blink while the gaze jumps
  const f = FACE.draw(FACE.blink(FACE.gaze(FACE.mix(anim.from, anim.to, t), eyes), Math.max(cover, anim.shut)), take);
  const changing = worn.t < 0.35, { layers, pin: [px, py], mark: aside } = WEAR.wear(changing ? worn.old : worn.now, take);
  const size = worn.t >= 1 ? 1 : changing ? 1 - worn.t / 0.35 : Math.max(0, FACE.spring(FACE.span(worn.t, 0.35, 1)));
  const behind = turn.t > 0.5, side = Math.max(0.04, Math.abs(Math.cos(Math.PI * turn.t * turn.t * (3 - 2 * turn.t))));
  // The fit makes room for hats, and the head bobs as the mood changes
  const beat = nodding() ? Math.sin(Math.PI * nod / 8) : 0, lean = beat * 0.07;
  const sway = times(times(shift(505, 800 + Math.abs(beat) * 20), [Math.cos(lean), Math.sin(lean), -Math.sin(lean), Math.cos(lean), 0, 0]), shift(-505, -800));
  const head = times(times(times(WEAR.fitOf(fitNow()), scaleAt(505, 0, side, 1)), sway), shift(0, Math.sin(Math.PI * t) * 9));
  // The face turns a little inside the hijab, which reads better than pupils alone at this size
  const features = times(head, shift(eyes.x * eyes.w * 13, eyes.y * eyes.w * 9));
  const outfit = (m, list) => { if (size >= 0.08) add(times(m, scaleAt(px, py, size)), list); };

  outfit(head, layers.back);
  add(head, [{ d: f.paper, fill: '#FAF9F5' }]);
  if (behind) {
    const { cloth, lines } = FACE.back(take);
    add(head, [{ d: cloth, fill: worn.now === 'eid' ? '#788C5D' : '#FAF9F5' }, { d: lines, fill: INK }]);
  } else {
    outfit(head, layers.mid);
    add(head, [{ d: f.hijab, fill: INK }]);
    add(features, [{ d: f.cheeks, fill: f.cheekFill }, ...['nose', 'eyes', 'brows'].map((name) => ({ d: f[name], fill: INK })), { d: f.lips, fill: '#B8606A' }, { d: f.inner, fill: f.innerFill }]);
    outfit(features, layers.skin);
  }
  if (!behind || !FACE_ONLY.includes(worn.now)) outfit(head, layers.front);
  if (behind) return groups;
  const leaving = t < 0.3, mark = FACE.marks(leaving ? anim.fromId : anim.toId, take), [x, y] = mark.at;
  const pop = leaving ? 1 - t / 0.3 : Math.max(0, FACE.spring(FACE.span(t, 0.5, 1)));
  const [mx, my] = y < 400 ? aside : [0, 0]; // marks in the air step aside for a hat, marks on the cheeks stay
  if (pop >= 0.08) add(times(times(head, shift(mx, my)), scaleAt(x, y, pop)), [{ d: mark.ink, fill: INK }, { d: mark.drop, fill: '#6A9BCC' }]);
  if (scenery.o > 0) add(scenery.framed ? shift(0, 0) : head, scenery.list, scenery.o);
  return groups;
}

function show(id, scene = false) {
  const to = FACE.POSES[id] || (scene && FACE.EXTRAS[id]);
  if (!to) return show('neutral');
  if (id === anim.toId) return;
  // Start from whatever is on screen, so a change mid-change never jumps
  anim.from = FACE.mix(anim.from, anim.to, anim.t);
  anim.fromId = anim.toId;
  anim.to = to;
  anim.cover = !scene; // scenes change pose too often to blink every time
  anim.toId = id;
  anim.t = calm.matches ? 1 : 0;
  describe();
  if (calm.matches) paint();
}
function wear(id) {
  if (id === worn.now) return;
  worn.from = fitNow();
  worn.old = worn.now;
  worn.now = id;
  worn.t = calm.matches ? 1 : 0;
  describe();
  if (calm.matches) paint();
}
const between = ([min, max]) => min + Math.random() * (max - min);

// ---------- Gaze: she always watches the caret while you type, and the mouse only now and then. This part only reads positions. ----------
const target = { x: 0, y: 0, field: null, moved: false, until: 0, next: 0 };
const aim = { x: 0, y: 0 };
let typedAt = -Infinity;
// The mouse moved to x, y. She only sometimes cares.
function glance(x, y) {
  if (!allows('mouse')) return;
  const now = performance.now();
  if (now >= target.until && now >= target.next) {
    target.field = null;
    target.until = now + GLANCE_MS;
    target.next = target.until + between(GLANCE_EVERY);
  }
  if (now < target.until && !target.field) Object.assign(target, { x, y, moved: true });
}
// Moves the eyes one step and says whether anything changed
function stepEyes(now, dt, scene) {
  if (scene) {
    if (scene.eyes) Object.assign(aim, { x: scene.eyes.x, y: scene.eyes.y });
  } else if (target.moved) {
    target.moved = false;
    const [x, y] = target.field ? caretPoint(target.field) : [target.x, target.y];
    const dx = x - body.pos[0] - SIZE / 2, dy = y - body.pos[1] - SIZE / 2;
    const reach = Math.max(SIZE * 1.5, Math.hypot(dx, dy));
    aim.x = dx / reach;
    aim.y = dy / reach;
  }
  const w = scene ? (scene.eyes ? scene.eyes.w : 0) : now < target.until ? FACE.follow(anim.toId) : 0;
  if (Math.abs(aim.x - eyes.x) + Math.abs(aim.y - eyes.y) + Math.abs(w - eyes.w) < 0.01) return false;
  const k = 1 - Math.exp(-dt / 80);
  eyes.x += (aim.x - eyes.x) * k;
  eyes.y += (aim.y - eyes.y) * k;
  eyes.w += (w - eyes.w) * k;
  return true;
}

// ---------- Playing the scenes ----------
let idle = null; // { id, ms, over }: the scene, how far it is, and the mood it interrupts
let nextIdle = performance.now() + between(IDLE_EVERY) / 2, nextEffort = 0, moodAt = performance.now();
const played = { idle: null, effort: null }; // the last of each kind, so none repeats right away
let lastMood = 'neutral'; // of the last tagged reply, even after a new message
let mood = 'neutral', tagged = false, shown = 'neutral', working = false, streamStart = 0; // what the reply asks for, and what she shows
let active = Date.now(), tryOn = null; // tryOn: an accessory being tried on in the settings
function startIdle(kind, id) {
  played[kind] = id;
  idle = { id, ms: 0, over: shown };
  Object.assign(scenery, { list: [], framed: PLAYS.framed(id), o: 1 });
  if (kind !== 'idle') { if (LINES[kind]) maySay(kind); } else maySay(new Date().getHours() < 5 ? 'late' : 'idle');
}
function stopIdle() {
  idle = null;
  target.moved = false;
  nextIdle = performance.now() + between(IDLE_EVERY);
  nextEffort = performance.now() + between(EFFORT_EVERY);
}
// Plain replies are where serious subjects land, so a tagged neutral keeps her still, and so does concerned
const mayIdle = (now) => allows('scenes') && !turn.away && now > nextIdle && now - Math.max(typedAt, moodAt) > REST_MS && now > target.until && body.mode === 'rest' && !tryOn && !working
  && !['concerned', 'sleepy', 'offended'].includes(shown) && !(tagged && mood === 'neutral');
// She only looks focused once a thought is long. If the talk was heavy, she just works.
const mayStrain = (now) => allows('scenes') && !turn.away && shown === 'focused' && working && now > nextEffort && now - moodAt > 1500 && now - typedAt > READ_MS && now > target.until
  && body.mode === 'rest' && !tryOn && lastMood !== 'concerned';
function playNext(kind) {
  const rest = PLAYS.fitting(PLAYS[kind], worn.now).filter((id) => id !== played[kind]);
  startIdle(kind, rest[Math.floor(Math.random() * rest.length)]);
}
let last = performance.now(), boil = 0, blinkAt = last + 2500;
// One step of the animation, about 30 times a second
function tick() {
  const now = performance.now(), dt = Math.min(100, now - last);
  last = now;
  if (calm.matches || !onScreen()) return;
  let dirty = false;
  if (anim.t < 1) { anim.t = Math.min(1, anim.t + dt / 560); blinkAt = Math.max(blinkAt, now + 900); dirty = true; }
  if (worn.t < 1) { worn.t = Math.min(1, worn.t + dt / 520); dirty = true; }
  const facing = turn.away ? 1 : 0;
  if (turn.t !== facing) { turn.t = facing ? Math.min(1, turn.t + dt / 520) : Math.max(0, turn.t - dt / 520); dirty = true; }
  const b = (now - blinkAt) / 190, shut = b > 0 && b < 1 ? Math.sin(Math.PI * b) : 0;
  if (b >= 1) blinkAt = now + 2200 + Math.random() * 3200;
  if (shut !== anim.shut) { anim.shut = shut; dirty = true; }
  if ((boil += dt) > 230) { boil = 0; anim.take = 1 - anim.take; dirty = true; }
  if (!idle && mayStrain(now)) playNext('effort');
  else if (!idle && mayIdle(now)) playNext('idle');
  let scene = null;
  if (idle && (idle.ms += dt) >= PLAYS.ms(idle.id)) { stopIdle(); update(); }
  if (idle) {
    scene = PLAYS.at(idle.id, idle.ms, anim.take);
    show(scene.look, true);
    scenery.list = scene.props;
    dirty = true;
  } else if (scenery.o > 0) {
    scenery.o = Math.max(0, scenery.o - dt / 200);
    dirty = true;
  }
  const step = nodding() ? Math.floor(now / 80) % 16 : 0;
  if (step !== nod) { nod = step; dirty = true; }
  if (stepEyes(now, dt, scene)) dirty = true;
  if (dirty) paint();
}

// ---------- Weight: she trails behind the hand, tilts as she moves, slides when thrown and bounces off the window ----------
const PULL = 400, DRAG = 24.5; // spring towards the goal; less drag overshoots more
const SLIDE = 2.2; // how fast a throw loses speed
const BOUNCE = 0.55; // share of the speed kept after hitting an edge
const TOP_SPEED = 3800; // px per second
const WILD_SPEED = 1200; // faster than this makes her dizzy little by little
const THROW_SPEED = 220; // slower than this is putting her down, not throwing her
// mode: rest (goal is her place), held (goal follows the hand) or thrown (no goal)
const body = { mode: 'rest', pos: [0, 0], speed: [0, 0], goal: [0, 0], tilt: 0, spin: 0, squash: [0, 0], whirl: 0, frame: 0, at: 0 };

// How the body is turned and squashed right now
const bent = () => { const [sx, sy] = body.squash; return body.frame ? { tilt: body.tilt, sx: 1 - sx + sy * 0.6, sy: 1 - sy + sx * 0.6 } : { tilt: 0, sx: 1, sy: 1 }; };
const within = (v, [min, max]) => Math.min(Math.max(min, v), max);
// Put her exactly on the goal, with no motion left
function settle() {
  cancelAnimationFrame(body.frame);
  Object.assign(body, { mode: body.mode === 'held' ? 'held' : 'rest', pos: [...body.goal], speed: [0, 0], tilt: 0, spin: 0, squash: [0, 0], whirl: 0, frame: 0 });
  drawBody();
}
function wake() {
  if (calm.matches) return settle();
  if (body.frame || (body.pos[0] === body.goal[0] && body.pos[1] === body.goal[1])) return;
  body.at = performance.now();
  body.frame = requestAnimationFrame(move);
}
function stepBody(dt) {
  const { pos, speed, goal, squash } = body, walls = bounds();
  for (const i of [0, 1]) {
    if (body.mode === 'thrown') speed[i] *= Math.exp(-SLIDE * dt);
    else speed[i] += ((goal[i] - pos[i]) * PULL - speed[i] * DRAG) * dt;
    pos[i] += speed[i] * dt;
    squash[i] *= Math.exp(-11 * dt);
    const inside = within(pos[i], walls[i]);
    if (body.mode === 'thrown' && inside !== pos[i]) {
      if ((pos[i] - inside) * speed[i] > 0) {
        hitWall();
        squash[i] = Math.max(squash[i], Math.min(0.28, Math.abs(speed[i]) / 5000));
        body.spin += (i ? speed[0] : -speed[1]) * 0.12;
        speed[i] *= -BOUNCE;
      }
      pos[i] = inside;
    }
  }
  const pace = Math.hypot(...speed);
  body.whirl = body.mode === 'rest' ? 0 : Math.max(0, body.whirl + (pace > WILD_SPEED ? pace / WILD_SPEED : -0.6) * dt);
  const lean = Math.max(-24, Math.min(24, speed[0] * 0.016));
  body.spin += ((lean - body.tilt) * 170 - body.spin * 11) * dt;
  body.tilt += body.spin * dt;
}
function move(now) {
  // Small fixed steps, so she behaves the same on slow and fast screens
  for (let left = Math.min(0.064, Math.max(0, now - body.at) / 1000); left > 0; left -= 0.004) stepBody(Math.min(left, 0.004));
  body.at = now;
  if (body.whirl > 1.1) { body.whirl = 0; if (!turn.away) startIdle('dizzy', 'dizzy'); }
  const slow = Math.hypot(...body.speed) < 8, level = Math.abs(body.tilt) < 0.4 && Math.abs(body.spin) < 6;
  if (body.mode === 'thrown' && slow) {
    body.mode = 'rest';
    keepPlace(body.goal = body.pos.map(Math.round));
  }
  if (slow && level && Math.max(...body.squash) < 0.01 && Math.hypot(body.goal[0] - body.pos[0], body.goal[1] - body.pos[1]) < 0.5) return settle();
  body.frame = requestAnimationFrame(move);
  drawBody();
}

// A look that wins over the mood for a moment
let reaction = { id: null, until: 0 };
function react(id, ms) {
  reaction = { id, until: Date.now() + ms };
  setTimeout(update, ms + 50);
  update();
}
// Every poke in a row annoys her more. After the last step she turns her back until you send a message.
const POKES = [['offended', 1500], ['skeptical', 2000], ['eye_roll', 2300], ['stubborn', 2600]];
const POKE_MS = 5000; // a longer pause starts over
let pokes = 0, pokedAt = 0;
let woken = false; // a click ended the sleep that the last reply asked for
function turnAway(away) {
  if (turn.away === away) return;
  turn.away = away;
  pokes = 0;
  if (idle) stopIdle();
  if (away) maySay('away');
  else hush();
  if (calm.matches) { turn.t = away ? 1 : 0; paint(); }
  describe();
}
function poke() {
  if (turn.away || lastMood === 'concerned') return;
  if (shown === 'sleepy') {
    // Waking her is not a poke yet
    woken = true;
    active = Date.now();
    react('startled', 1800);
    maySay('woken');
    return;
  }
  const now = Date.now();
  pokes = now - pokedAt < POKE_MS ? pokes + 1 : 1;
  pokedAt = now;
  if (pokes > POKES.length) { reaction.until = 0; turnAway(true); }
  else react(...POKES[pokes - 1]);
}
// Slow strokes over her head, back and forth, make her melt. Crossing over her on the way somewhere does not count.
const STROKE = { slowest: 25, fastest: 520, length: SIZE * 2.2 }; // px per second, and px of stroking it takes
const stroke = { x: 0, y: 0, at: 0, far: 0 };
function strokeTo(px, py) {
  const now = performance.now(), dt = now - stroke.at, far = Math.hypot(px - stroke.x, py - stroke.y), pace = far / dt * 1000;
  Object.assign(stroke, { x: px, y: py, at: now });
  if (grab || turn.away || dt > 400 || pace > STROKE.fastest) { stroke.far = 0; return; }
  if (pace > STROKE.slowest) stroke.far += far;
  if (stroke.far < STROKE.length) return;
  const petted = reaction.id === 'fond' && reaction.until > Date.now();
  if (!petted) { react('fond', 2200); maySay('petted'); }
  else if (reaction.until < Date.now() + 1500) react('fond', 2200);
}

// ---------- The hand: press, drag and let go ----------
let grab = null;
function take() {
  body.mode = 'held';
  if (idle) stopIdle();
}
function press(px, py) {
  const [x, y] = body.pos;
  grab = { dx: px - x, dy: py - y, x: px, y: py };
  if (body.mode === 'thrown') { body.goal = [x, y]; take(); } // caught in the air
}
function dragTo(px, py) {
  if (!grab || (body.mode !== 'held' && Math.hypot(px - grab.x, py - grab.y) < 5)) return;
  if (body.mode !== 'held') take();
  body.goal = [px - grab.dx, py - grab.dy];
  wake();
}
// clicked: the button came up by itself, so a press that never moved is a poke
function letGo(clicked) {
  if (!grab) return;
  if (body.mode === 'held') {
    const speed = Math.hypot(...body.speed);
    if (speed > THROW_SPEED) {
      body.mode = 'thrown';
      body.speed = body.speed.map((v) => v * Math.min(1, TOP_SPEED / speed));
    } else {
      body.mode = 'rest';
      body.goal = body.goal.map((v, i) => Math.round(within(v, bounds()[i])));
      keepPlace(body.goal);
      wake();
    }
  } else if (clicked) {
    poke();
  }
  grab = null;
  update();
}

// ---------- What she shows: a reaction, then the work, then the mood ----------
function setLook(dressed) {
  const now = Date.now();
  if (mood !== 'sleepy' || working) woken = false;
  const id = now < reaction.until ? reaction.id
    : working ? (now - streamStart > LONG_TASK_MS ? 'focused' : 'thinking')
    : now - active > IDLE_MS ? 'sleepy'
    : FACE.POSES[mood] && !woken ? mood : 'neutral';
  if (id !== shown) { shown = id; moodAt = performance.now(); }
  if (idle && (idle.over !== shown || (idle.id !== 'dizzy' && typedAt > performance.now() - 1500))) stopIdle();
  if (!idle) show(shown);
  // A costume is wrong when someone is having a bad time
  wear(shown === 'concerned' ? null : tryOn || dressed);
}

// ---------- What she says: a short line, rarely ----------
// What she says is in Brazilian Portuguese, on purpose. The rest of the script stays in English.
const LINES = {
  idle: ['Sem pressa. Eu moro aqui.', 'Pensei numa coisa. Já esqueci.', 'Eu e esse cursor já somos amigos.', 'Pisca duas vezes se precisar de uma pausa.', 'Eu não tô entediada. Tu que tá.'],
  late: ['Tá tarde. Só comentando.', 'Cama existe, sabia?', 'Mais uma mensagem e dormir, hein.'],
  effort: ['Quase. Eu acho.', 'Essa é de mastigar.', 'Não apressa a sobrancelha.'],
  dizzy: ['Qual dos dois de ti fez isso?', 'De novo! Não. Talvez.'],
  petted: ['Tá, só mais cinco minutinhos.', 'Eu permito.'],
  erased: ['Eu vi, viu?', 'E tava bom, ainda.'],
  shouting: ['Eu tô ouvindo, calma.', 'Que susto, criatura.'],
  away: ['Hunf.', 'Tô de mal.'],
  music: ['Essa eu conheço.', 'Aumenta. Ninguém vai reclamar.', '"{title}". Anotado.', '"{title}" de novo na minha cabeça, obrigada.', '{artist}? Tá, tu tem gosto.'],
  dinner: ['Três horas sem parar. Já jantou?', 'Banho. Água. Cama. Nessa ordem.', 'Eu durmo em pé. Tu não. Vai.'],
  ready: ['Terminei lá. Vem ver.', 'Tem resposta pra ti.', 'Ei. Clica em mim.'],
  woken: ['Eu não tava dormindo. Eu tava piscando devagar.', 'Quem foi? Ah. Tu.', 'Eu tava sonhando com gatinho.']
};
const SPEAK_EVERY = 20 * 60 * 1000; // at least this long between lines
const SPEAK_CHANCE = 0.4;
const SPEAK_MS = 5000;
let lastLine = '';
function lineFor(occasion, words = {}) {
  const all = LINES[occasion], lines = all.filter((line) => line !== lastLine && (line.match(/{(\w+)}/g) || []).every((slot) => words[slot.slice(1, -1)]));
  return lines[Math.floor(Math.random() * lines.length)].replace(/{(\w+)}/g, (_, slot) => words[slot]);
}
function maySay(occasion, words) {
  if (!mayTalk() || lastMood === 'concerned' || (tagged && mood === 'neutral')) return;
  if (Date.now() - spokeAt() < SPEAK_EVERY || Math.random() > SPEAK_CHANCE) return;
  noteSpoke(Date.now());
  say(lineFor(occasion, words));
}
// Where a balloon of w by h goes in a room of [left, top, right, bottom]: above her, or below when there is no room. The tail keeps pointing at her.
function balloonSpot(w, h, [l, t, r]) {
  const [x, y] = body.pos, room = BALLOON.TAIL + 6, below = y - h - room < t + 6;
  const left = Math.min(Math.max(l + 8, x + SIZE / 2 - w / 2), r - w - 10), tail = Math.round(Math.min(Math.max(24, x + SIZE / 2 - left), w - 24));
  return { left: Math.round(left), top: Math.round(below ? y + SIZE + room : y - h - room), tail, below };
}

// ---------- Music: she nods along while something plays ----------
let music = false, nod = 0; // nod: which of the 16 drawings of a nod is on screen
const nodding = () => music && allows('music') && !turn.away && !idle && body.mode === 'rest' && !['concerned', 'sleepy'].includes(shown);

// ---------- What to wear: dates first, then the sky, then hours ----------
// Easter Sunday for a year, since Carnival moves with it
const easter = (y) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const e = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - d - (c % 4)) % 7, f = d + e - 7 * Math.floor((a + 11 * d + 22 * e) / 451) + 114;
  return new Date(y, Math.floor(f / 31) - 1, f % 31 + 1);
};
// sky is an accessory id or null.
// hijri(day) comes from the host: the Islamic month * 100 + day in the Umm al-Qura calendar, which can differ from local moon sighting by a day.
function pickFor(now, sky) {
  const y = now.getFullYear(), md = (now.getMonth() + 1) * 100 + now.getDate(), hour = now.getHours(), weekday = now.getDay();
  const day = new Date(y, now.getMonth(), now.getDate(), 12), toEaster = Math.round((easter(y) - day) / 864e5 + 0.5);
  const moon = hijri(day), ramadan = Math.floor(moon / 100) === 9;
  // The first one that is due and not turned off
  const found = [
    ['dates', 'party', md === settings.birthday],
    ['dates', 'eid', (moon >= 1001 && moon <= 1003) || (moon >= 1210 && moon <= 1213)],
    ['dates', 'lantern', ramadan && (hour >= 18 || hour < 6)],
    ['dates', 'sparkler', md === 1231 || md === 101],
    ['dates', 'feathers', toEaster >= 47 && toEaster <= 50],
    ['dates', 'frog', md === 320],
    ['dates', 'moustache', md === 401],
    ['dates', 'witch', md === 1031],
    ['dates', 'cat', now.getDate() === 13 && weekday === 5],
    ['dates', 'straw', md >= 612 && md <= 629],
    ['dates', 'antlers', md >= 1213 && md <= 1225],
    ['hours', 'nightcap', hour < 6],
    ['weather', sky, !!sky],
    ['hours', 'coffee', hour >= 6 && hour < 10 && !ramadan],
    ['hours', 'sunglasses', weekday % 6 === 0 && hour >= 10 && hour < 18]
  ].find(([group, id, due]) => due && allows(group) && allows(id));
  return found ? found[1] : null;
}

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

// ---------- Settings: kept by Tampermonkey, the same for every tab ----------
// Up to 0.24 there was one value for each
const OLD_SETTINGS = {
  off: [['shown', !GM_getValue('hidden', false)], ['bubbles', GM_getValue('bubbles', true)], ['follow', GM_getValue('follow', true)]].filter(([, on]) => !on).map(([id]) => id),
  birthday: GM_getValue('birthday', 0), at: 0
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
  position: 'fixed', left: '0', top: '0', width: SIZE + 'px', height: SIZE + 'px', zIndex: '40', display: 'none',
  borderRadius: SIZE / 4 + 'px', background: '#D97757', overflow: 'hidden', cursor: 'grab', touchAction: 'none', userSelect: 'none'
});
const svg = svgEl('svg', { viewBox: '80 65 860 860', width: SIZE, height: SIZE, role: 'img' });
host.append(svg);
document.body.append(host);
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
    paths.forEach((p, k) => { g.children[k].setAttribute('d', p.d); g.children[k].setAttribute('fill', p.fill); });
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
const mayTalk = () => allows('bubbles') && allows('shown') && !link.out && !document.hidden && !panel.open;
const spokeAt = () => GM_getValue('spokeAt', 0), noteSpoke = (at) => GM_setValue('spokeAt', at);

// ---------- Position: beside the composer when there is room, perched on top of it when there is not ----------
// Set by dragging, measured from the composer's top right corner. A side panel, such as a thread, has its own.
const offsets = { offset: GM_getValue('offset', null), offsetSide: GM_getValue('offsetSide', null) };

// ---------- Eyes: the mouse and the caret. This part only reads positions. ----------
addEventListener('pointermove', (e) => {
  if (!e.movementX && !e.movementY) return; // a page shifting under a still mouse sends moves too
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
const offsetKey = () => { const all = composers(); return all.indexOf(currentComposer(all)) > 0 ? 'offsetSide' : 'offset'; };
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
  if (panel.open) closePanel();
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
    version: VERSION, project: location.pathname.includes('/project/'), streaming: isStreaming(), mood, shown: anim.toId, wearing: worn.now,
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
  refreshPanel();
}
let queued = false;
let ranAt = 0;
new MutationObserver(() => {
  // Timers of a hidden tab can come a minute late, and the reply's mood should not
  if (document.hidden && Date.now() - ranAt > 500) { ranAt = Date.now(); update(); }
  if (queued) return;
  queued = true;
  setTimeout(() => { queued = false; readDraft(); update(); }, 120);
}).observe(document.body, { childList: true, characterData: true, subtree: true, attributeFilter: ['data-is-streaming'] });
addEventListener('resize', place);
setInterval(tick, 33);
setInterval(update, 1000); // layout shifts and timers that change no nodes

// ---------- Link to the Windows app: she can be thrown out of the browser and back in ----------
// The app listens on this computer only and answers only to the key that it shows in its own menu. It gets her mood,
// what she wears, where the caret is and the size of the page, never a word of the conversation.
const APP = 'http://127.0.0.1:32724'; // FARAH on a phone keypad
const ESCAPE_SPEED = 1000; // px per second. Hitting the edge of the page slower than this only bounces.
const AWAY_MS = 600; // a quicker switch than this doesn't move her
const RETRY_MS = 10 * 1000, TELL_EVERY = 45 * 1000;
const link = { key: GM_getValue('linkKey', ''), up: false, out: GM_getValue('out', false), wait: null, retry: 0, told: '', toldAt: 0, leaving: false, landing: false, calling: false, awayTimer: 0, tab: Math.random().toString(36).slice(2) };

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
      shareSettings();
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
    if (answer && answer.panel) openPanel();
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
  askApp('/follow/in', { tab: link.tab, follow: allows('follow'), view: pageView() }, () => {});
}
function left() {
  clearTimeout(link.awayTimer);
  link.awayTimer = setTimeout(() => {
    if (isHere() || !link.up || link.out || link.leaving || !allows('follow') || !allows('shown')) return;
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
    tab: link.tab, mood: woken ? 'neutral' : mood, tagged, lastMood, since: working ? streamStart : 0, wear: dressed,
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
// ---------- A reply is ready while you are elsewhere: she skips, and a click on her brings you here ----------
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


// ---------- The app keeps a copy of the settings, so they hold with the browser closed. The newest copy wins. ----------
function shareSettings() {
  if (!link.key) return;
  askApp('/settings', settings, (theirs) => { if (theirs && theirs.at > settings.at) keepSettings(theirs); });
}
// Links to the app with the code it shows, or unlinks with an empty one. done hears how it went: 200, 403 or 0 for no answer.
function linkTo(key, done) {
  stopListening();
  GM_setValue('linkKey', link.key = key);
  link.up = false;
  if (!key) { setOut(false); return done(200); }
  askApp('/hello', {}, (answer, status) => { listen(); done(answer ? 200 : status); });
}

// ---------- Settings panel: a big speech balloon of hers, opened by a right click on her ----------
const UPDATE_URL = 'https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js';
const PANEL = { W: 456, H: 640, LEAST: 320, GAP: 24 };
const CLOTHES = [
  { id: 'weather', name: 'Weather', items: [['umbrella', 'Rain'], ['storm', 'Storm'], ['catscarf', 'Cold'], ['fan', 'Heat'], ['pinwheel', 'Wind']] },
  { id: 'hours', name: 'Time of day', items: [['nightcap', 'Sleep mask'], ['coffee', 'Morning'], ['sunglasses', 'Weekend']] },
  { id: 'dates', name: 'Special dates', items: [['party', 'Birthday'], ['lantern', 'Ramadan'], ['eid', 'Eid'], ['sparkler', 'New Year'], ['feathers', 'Carnival'], ['frog', 'March 20'], ['moustache', 'April 1'], ['straw', 'June fair'], ['witch', 'Halloween'], ['cat', 'Friday 13'], ['antlers', 'Christmas']] }
];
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
  ['music', 'Nod to the music', 'And comment on it, sometimes.'],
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
// A still of her in a mood or with an accessory. Drawn once, then copied.
const portraits = {};
function portrait(look, id) {
  return (portraits[look + id] ||= drawPortrait(look, id)).cloneNode(true);
}
function drawPortrait(look, id) {
  const f = FACE.draw(FACE.POSES[look], 0), { layers, fit } = WEAR.wear(id, 0), mark = FACE.marks(look, 0);
  const el = svgEl('svg', { viewBox: '80 65 860 860', 'aria-hidden': 'true' }), g = svgEl('g', { transform: `matrix(${WEAR.fitOf(fit).join(' ')})` }, el);
  const paths = [
    ...layers.back, { d: f.paper, fill: '#FAF9F5' }, ...layers.mid, { d: f.hijab, fill: INK }, { d: f.cheeks, fill: f.cheekFill },
    ...['nose', 'eyes', 'brows'].map((name) => ({ d: f[name], fill: INK })), { d: f.lips, fill: '#B8606A' }, { d: f.inner, fill: f.innerFill },
    ...layers.skin, ...layers.front, ...(id ? [] : [{ d: mark.ink, fill: INK }, { d: mark.drop, fill: '#6A9BCC' }])
  ];
  for (const { d, fill } of paths) if (d) svgEl('path', { d, fill }, g);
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
  tryOn = null;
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

// ---------- Tabs ----------
const TABS = { clothes: ['Clothes', clothesTab], habits: ['Habits', () => HABITS.map(habit)], desktop: ['Desktop', desktopTab], preview: ['Preview', previewTab] };
function showTab(id) {
  panel.tab = id;
  panel.checks = [];
  tryOn = null;
  tabsEl.replaceChildren(...Object.entries(TABS).map(([tab, [name]]) => make('button', { 'aria-pressed': tab === id, click: () => { showTab(tab); tabsEl.querySelector('[aria-pressed=true]').focus(); } }, name)));
  bodyEl.replaceChildren(...TABS[id][1]());
  bodyEl.scrollTop = 0;
}
function clothesTab() {
  return CLOTHES.flatMap(({ id: group, name, items }) => [
    make('div', { class: 'row' }, make('h2', {}, name), switchFor(group, name)),
    ...(group === 'weather' ? cityField() : group === 'dates' ? [birthdayField()] : []),
    make('div', { class: 'grid' }, ...items.map(([id, label]) => {
      const on = () => wearing(id), off = () => { if (tryOn === id) wearing(null); };
      const el = make('button', { class: 'tile', click: () => flip(id, 'item'), pointerenter: on, pointerleave: off, focus: on, blur: off }, portrait(id === 'nightcap' ? 'sleepy' : 'neutral', id), label);
      check(() => { el.disabled = !allows(group); el.setAttribute('aria-pressed', allows(group) && allows(id)); });
      return el;
    }))
  ]);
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

GM_registerMenuCommand('Settings', openPanel);
listen();
paint();
update();
console.info(`[Farah] ${VERSION} ready`);
})();
