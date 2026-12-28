// What the watch face shows and when. The build turns this into the APK, and the design board plays it live.
// Expects FACE, WEAR and PLAYS from ../art/face.js. Units are the 480 x 480 canvas of the Watch Face Format.
const WATCH = (() => {
  const { brush, disc, blob } = FACE.tools;
  const INK = '#000000', IVORY = '#FAF9F5', CLAY = '#D97757', STRAW = '#EBCB8B';
  const SCALE = 0.45, HEAD = [SCALE, 0, 0, SCALE, 240 - 505 * SCALE, 208 - 160 * SCALE]; // her head stands on the bottom edge
  const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  // On black her hijab is cloth in clay around a paper face
  const CLOTH = blob([...FACE.tools.HOOD, [650, 880], [505, 890], [360, 880]]), SKIN = blob(FACE.tools.OPENING.slice(0, -1));
  // Hats shrink the head towards the shoulders. Here the chin stays put instead, or the round edge would cut her mouth.
  const CHIN = 735, fitted = ([s, dx, dy]) => [s, 0, 0, s, 505 * (1 - s) + dx, CHIN * (1 - s)];
  // Accessories made for a light page: a paper edge keeps their black lines visible, and the cup moves in from the round edge
  const NUDGE = { coffee: [-78, -165], party: [0, 24], cat: [0, 14], umbrella: [0, 10] };
  const edge = (paths) => paths.map((p) => ({ d: p.d, fill: IVORY, edge: 13 }));
  const poseOf = (id) => FACE.POSES[id] || FACE.EXTRAS[id];

  // First match wins. when: a Watch Face Format expression.
  const hour = (from, to = from) => `[HOUR_0_23] >= ${from} && [HOUR_0_23] <= ${to}`;
  const STATES = [
    { id: 'racing', look: 'strain', sweat: true, when: '[HEART_RATE] >= 130' },
    { id: 'low', look: 'concerned', when: '[BATTERY_PERCENT] <= 15 && ![BATTERY_CHARGING_STATUS]' },
    { id: 'newyear', look: 'laughing', wear: 'party', when: '([MONTH] == 12 && [DAY] == 31) || ([MONTH] == 1 && [DAY] == 1)' },
    { id: 'awake', look: 'skeptical', wear: 'nightcap', when: hour(0, 2) },
    { id: 'asleep', look: 'sleepy', wear: 'nightcap', when: '[HOUR_0_23] == 23 || [HOUR_0_23] <= 5' },
    { id: 'rain', look: 'eye_roll', wear: 'umbrella', when: '[WEATHER.IS_AVAILABLE] && ([WEATHER.CONDITION] == 4 || [WEATHER.CONDITION] == 6 || [WEATHER.CONDITION] == 9 || [WEATHER.CONDITION] == 12)' },
    { id: 'goal', look: 'fond', when: '[STEP_PERCENT] >= 100 && [MINUTE] < 15' },
    { id: 'coffee', look: 'side_glance', wear: 'coffee', when: hour(6, 8) },
    { id: 'focused', look: 'focused', when: hour(9) },
    { id: 'curious', look: 'curious', when: `${hour(10)} || [HOUR_0_23] == 19` },
    { id: 'lunch', look: 'skeptical', when: hour(12) },
    { id: 'smug', look: 'smug', when: hour(13) },
    { id: 'thinking', look: 'thinking', when: hour(14) },
    { id: 'glance', look: 'side_glance', when: hour(15) },
    { id: 'eyeroll', look: 'eye_roll', when: hour(16) },
    { id: 'laughing', look: 'laughing', when: hour(17) },
    { id: 'dinner', look: 'stubborn', when: hour(20) },
    { id: 'cat', look: 'fond', wear: 'cat', when: hour(21) },
    { id: 'bed', look: 'side_glance', when: hour(22) },
    { id: 'smirk', look: 'smirk', when: null }
  ];

  // The marks beside her head float on black here, so their ink turns ivory
  const floating = (mark, wear, take) => {
    const { fit, mark: aside } = WEAR.wear(wear, take), k = FACE.marks(mark, take), high = k.at[1] < 400, [x, y] = high ? aside : [0, 0];
    return [{ m: times(times(HEAD, fitted(fit)), [1, 0, 0, 1, x, y]), paths: [{ d: k.ink, fill: high ? IVORY : INK }, { d: k.drop, fill: '#6A9BCC' }].filter((p) => p.d) }];
  };
  const markOf = (s, take) => s.wear === 'umbrella' ? [] : floating(s.look, s.wear, take); // the rain already fills that spot

  // Her head as groups of { m, paths }, back to front. pupils: 'with', 'without' or 'only'.
  const head = (pose, { wear = null, take = 0, mark = null, props = [], pupils = 'with' } = {}) => {
    const { layers, fit } = WEAR.wear(wear, take), m = times(HEAD, fitted(fit)), aloft = times(m, [1, 0, 0, 1, ...(NUDGE[wear] || [0, 0])]);
    const dots = pose.eyes.map(({ pupil: [x, y, r] }) => ({ d: disc(x, y, r, r * 1.15), fill: INK }));
    if (pupils === 'only') return [{ m, paths: dots.filter((p) => p.d) }];
    const f = FACE.draw(pupils === 'with' ? pose : { ...pose, eyes: pose.eyes.map((e) => ({ ...e, pupil: [e.pupil[0], e.pupil[1], 0] })) }, take);
    const groups = [
      { m: aloft, paths: [...edge(layers.back), ...layers.back] },
      { m, paths: [
        { d: CLOTH, fill: CLAY }, { d: SKIN, fill: IVORY }, ...layers.mid, { d: f.hijab, fill: INK }, { d: f.cheeks, fill: f.cheekFill },
        ...['nose', 'eyes', 'brows'].map((k) => ({ d: f[k], fill: INK })), { d: f.lips, fill: '#B8606A' }, { d: f.inner, fill: f.innerFill },
        ...layers.skin, ...props
      ] },
      { m: aloft, paths: [...edge(layers.front), ...layers.front] }
    ];
    if (mark) groups.push(...floating(mark, wear, take));
    return groups.map((g) => ({ ...g, paths: g.paths.filter((p) => p.d) }));
  };
  const stateHead = (s, take, pupils) => head(poseOf(s.look), { wear: s.wear, take, mark: s.wear === 'umbrella' ? null : s.look, pupils, props: s.sweat ? PLAYS.at('sweat', 2600, take).props : [] });

  // The eyes glance to each side for a few seconds a minute, and only when the mood leaves them free
  const roams = (s) => poseOf(s.look).eyes[0].pupil[2] > 6 && FACE.follow(s.look) > 0;
  const GAZE = [[9, 20], [40, 51]]; // seconds of the minute
  const BLINK = { every: 6, at: 3, half: 0.24, shut: [0.06, 0.18] }; // seconds: she blinks for `half`, fully shut in between
  const EYES = [[345, 380], [665, 548]]; // the part of the face a blink repaints
  const eyeBox = (s) => { const m = times(HEAD, fitted(WEAR.wear(s.wear, 0).fit)), [a, b] = EYES.map(([x, y]) => [Math.round(m[0] * x + m[4]), Math.round(m[3] * y + m[5])]); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
  const reach = (s) => { const [k] = WEAR.wear(s.wear, 0).fit; return { side: 17 * SCALE * k * FACE.follow(s.look), own: (poseOf(s.look).eyes[0].pupil[0] - 440) * SCALE * k }; };

  // A poke: startled, then offended. The frames cover whatever she was doing, so every mood in the same outfit shares them.
  // ticks: how long each frame stays, at 12 a second.
  const poke = (wear) => {
    const base = FACE.POSES.neutral, hit = FACE.POSES.startled, cross = FACE.POSES.offended;
    const between = (a, b) => [0.35, 0.65].map((t) => ({ pose: FACE.mix(a, b, t), take: 0, ticks: 1 }));
    const frames = [
      ...between(base, hit), { pose: hit, take: 1, ticks: 4, mark: 'startled' }, { pose: hit, take: 0, ticks: 4, mark: 'startled' },
      ...between(hit, cross), { pose: cross, take: 1, ticks: 6 }, { pose: cross, take: 0, ticks: 6 }, { pose: FACE.blink(cross, 1), take: 0, ticks: 1 }
    ];
    // Black over the marks of the mood underneath, or they would show around the frames
    const wipes = STATES.filter((s) => (s.wear || null) === wear).flatMap((s) => [0, 1].flatMap((take) => markOf(s, take))).map((g) => ({ m: g.m, paths: g.paths.map((p) => ({ d: p.d, fill: INK, edge: 24 })) }));
    return frames.map(({ pose, take, mark, ticks }) => ({ ticks, groups: [...wipes, ...head(pose, { wear, take, mark })] }));
  };

  // Digits in the same brush, on a 100 x 150 sheet
  const DIGITS = {
    0: [[[50, 14], [20, 40], [15, 82], [28, 126], [52, 137], [78, 118], [86, 74], [76, 32], [50, 14], [36, 20]]],
    1: [[[24, 42], [44, 30], [58, 13], [57, 72], [55, 137]]],
    2: [[[18, 44], [30, 19], [56, 13], [80, 31], [76, 62], [48, 98], [18, 133]], [[18, 134], [52, 130], [86, 134]]],
    3: [[[20, 28], [48, 13], [77, 28], [74, 57], [44, 71]], [[44, 71], [78, 83], [84, 112], [58, 136], [18, 124]]],
    4: [[[62, 14], [40, 58], [13, 97]], [[13, 97], [52, 95], [90, 96]], [[67, 58], [66, 98], [64, 138]]],
    5: [[[80, 16], [54, 17], [28, 16]], [[28, 16], [24, 42], [21, 68]], [[21, 68], [50, 57], [80, 74], [83, 107], [57, 135], [17, 124]]],
    6: [[[70, 14], [40, 36], [18, 78], [20, 116], [48, 137], [78, 121], [82, 91], [60, 72], [32, 82], [19, 102]]],
    7: [[[16, 17], [50, 19], [85, 16]], [[85, 16], [62, 66], [44, 137]]],
    8: [[[52, 71], [24, 53], [27, 24], [52, 13], [77, 26], [76, 54], [50, 71], [20, 92], [20, 122], [50, 138], [81, 121], [81, 93], [52, 71], [40, 66]]],
    9: [[[79, 46], [62, 73], [34, 72], [18, 46], [30, 20], [56, 13], [79, 32], [82, 66], [70, 106], [46, 138]]]
  };
  const digit = (n, w) => DIGITS[n].map((p, i) => brush(p, w, 1.1 + n * 0.9 + i * 1.7)).join('');
  // The clock row. Brushed digits are 62 x 93, hours in ivory and minutes in clay
  const CLOCK = { y: 62, w: 62, h: 93, k: 0.62, hours: 100, minutes: 256, colon: [240, [92, 124]], brush: 22, thin: 8, type: 108 }; // type: the size in the watch's own font

  const colon = () => [{ m: [1, 0, 0, 1, 0, 0], paths: CLOCK.colon[1].map((y, i) => ({ d: brush([[239 + i, y - 2], [241, y + 3]], 13, 1 + i), fill: IVORY })) }];

  // Always on: her sleeping outline in dark clay, and thin digits
  const outline = () => {
    const pose = FACE.POSES.sleepy, f = FACE.draw(pose, 0), { HOOD, OPENING } = FACE.tools, w = (e) => ({ ...e, w: [9, 5] });
    const thin = FACE.draw({ ...pose, eyes: pose.eyes.map(w) }, 0), lips = pose.lips;
    return [{ m: HEAD, paths: [brush(HOOD, 9, 2.9), brush(OPENING, 7, 1.4), f.nose, thin.eyes, ...pose.brows.map((b, i) => brush([...b.slice(0, 5)], 8, 3 + i)), brush([...lips, lips[0]], 5, 2)].map((d) => ({ d, fill: '#A65A41' })) }];
  };

  const black = (c) => c === '#141413' ? INK : c; // her ink is true black here, so those pixels stay off
  const svg = (groups, view = '0 0 480 480') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${groups.map((g) => `<g transform="matrix(${g.m.join(' ')})">${g.paths.map((p) => `<path d="${p.d}" fill="${black(p.fill)}"${p.edge ? ` stroke="${black(p.fill)}" stroke-width="${p.edge}" stroke-linejoin="round"` : ''}/>`).join('')}</g>`).join('')}</svg>`;
  const blinkOf = (s, amount) => FACE.blink(poseOf(s.look), amount);
  return { STATES, stateHead, head, blinkOf, roams, GAZE, BLINK, eyeBox, reach, poke, digit, colon, CLOCK, outline, svg, colors: { INK, IVORY, CLAY, STRAW } };
})();
