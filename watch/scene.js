// What the watch face shows and when. The build turns this into the APK, and the design board plays it live.
// Expects FACE, WEAR and PLAYS from ../art/face.js, and HAIR from ../art/hair.js. Units are the 480 x 480 canvas of the Watch Face Format.
const WATCH = (() => {
  const { brush, disc, blob } = FACE.tools;
  const INK = '#000000', IVORY = '#FAF9F5', CLAY = '#D97757', STRAW = '#EBCB8B';
  // The Galaxy Watch8 draws over the face: status icons in the top 62 units, and the open Now Bar at x 143 to 337, y 387 to 452.
  // So the date starts below the icons, and her chin stays above the Now Bar with only her shoulders behind it.
  const JAW = 741, FLOOR = 379, SCALE = 0.357, stand = (s) => [s, 0, 0, s, 240 - 505 * s, FLOOR - JAW * s], HEAD = stand(SCALE);
  const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  // On black her hijab is cloth in clay around a paper face. It has a drawing of its own, simpler than the one in art/.
  const wide = (p) => p.map(([x, y]) => [505 + (x - 505) * 1.14, y]);
  const HOOD = wide([[270, 860], [312, 660], [308, 420], [370, 240], [500, 175], [628, 225], [692, 400], [690, 650], [745, 860]]);
  const OPENING = wide([[370, 430], [375, 590], [430, 695], [505, 735], [580, 700], [635, 595], [638, 430], [590, 350], [505, 315], [420, 345], [370, 430]]);
  const CLOTH = blob([...HOOD, [650, 880], [505, 890], [360, 880]]), SKIN = blob(OPENING.slice(0, -1));
  const SHOULDERS = blob([[400, 700], [272, 800], [190, 850], [130, 930], [100, 1040], [100, 1350], [910, 1350], [910, 1040], [880, 930], [820, 850], [738, 800], [610, 700]]);
  const FOLD = [...wide([[283, 800]]), ...HOOD.slice(1, -1), ...wide([[729, 797]])]; // the line stops where the shoulders begin
  const LINES = [0, 0.7].map((o) => brush(FOLD, 30, 2.9 + o) + brush(OPENING, 23, 1.4 + o));
  // Hair down is wider and taller than the hijab, so the head is a little smaller
  const HEADS = { hijab: HEAD, official: stand(0.33) };
  const DRESS = 'M165 990H835L890 1400H110Z'; // carries her black top on to the edge of the screen
  const RIM = 22; // the ivory line that keeps black hair off the black
  // Hats shrink the head towards the shoulders. Here the chin stays put instead, or the round edge would cut her mouth.
  // Tall things shrink a little more so they stay under the digits, and the cup's lean would push her onto a corner shortcut
  const SHRINK = { party: 0.85, cat: 0.86, umbrella: 0.85 }, CENTRED = ['coffee'];
  const CHIN = 735, fitted = (wear) => { const [k, dx] = WEAR.wear(wear, 0).fit, s = k * (SHRINK[wear] || 1); return [s, 0, 0, s, 505 * (1 - s) + (CENTRED.includes(wear) ? 0 : dx), CHIN * (1 - s)]; };
  // The two corner shortcuts: where their boxes sit on the watch
  const SLOTS = [29, 359].map((x) => ({ x, y: 244, w: 92, h: 82 }));

  // Accessories made for a light page: a paper edge keeps their black lines visible, and the cup moves in from the round edge
  const NUDGE = { coffee: [-100, -335], party: [0, 24], cat: [0, 14] };
  const LOOSE_NUDGE = { coffee: [-50, -390] };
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
    { id: 'rain', look: 'offended', wear: 'umbrella', when: '[WEATHER.IS_AVAILABLE] && ([WEATHER.CONDITION] == 4 || [WEATHER.CONDITION] == 6 || [WEATHER.CONDITION] == 9 || [WEATHER.CONDITION] == 12)' },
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
  const floating = (mark, wear, take, hair = 'hijab') => {
    const { fit, mark: aside } = WEAR.wear(wear, take), k = FACE.marks(mark, take), high = k.at[1] < 400, [x, y] = high ? aside.map((v, i) => v + (hair === 'hijab' ? 0 : HAIR.build(hair).mark[i])) : [0, 0], lift = wear === 'party' ? -100 : mark === 'startled' ? 60 : 0; // clear of the right shortcut and the digits
    return [{ m: times(times(HEADS[hair], fitted(wear)), [1, 0, 0, 1, x, y + lift]), paths: [{ d: k.ink, fill: high ? IVORY : INK }, { d: k.drop, fill: '#6A9BCC' }].filter((p) => p.d) }];
  };
  const markOf = (s, take, hair) => s.wear === 'umbrella' ? [] : floating(s.look, s.wear, take, hair); // the rain already fills that spot

  // Her head as groups of { m, paths }, back to front. pupils: 'with', 'without' or 'only'.
  const head = (pose, { wear = null, take = 0, mark = null, props = [], pupils = 'with', hair = 'hijab' } = {}) => {
    const down = hair === 'hijab' ? null : HAIR.build(hair, take), { layers, fit } = WEAR.wear(wear, take), m = times(HEADS[hair], fitted(wear)), aloft = times(m, [1, 0, 0, 1, ...((down && LOOSE_NUDGE[wear]) || NUDGE[wear] || [0, 0])]);
    const dots = pose.eyes.map(({ pupil: [x, y, r] }) => ({ d: disc(x, y, r, r * 1.15), fill: INK }));
    if (pupils === 'only') return [{ m, paths: dots.filter((p) => p.d) }];
    const f = FACE.draw(pupils === 'with' ? pose : { ...pose, eyes: pose.eyes.map((e) => ({ ...e, pupil: [e.pupil[0], e.pupil[1], 0] })) }, take);
    const groups = [
      { m: aloft, paths: [...edge(layers.back), ...layers.back] },
      { m, paths: [
        ...(hair === 'hijab' ? [{ d: SHOULDERS, fill: CLAY }, { d: CLOTH, fill: CLAY }, { d: SKIN, fill: IVORY }, ...layers.mid, { d: LINES[take ? 1 : 0], fill: INK }] : [...[DRESS, down.rim.body, down.rim.head].map((d) => ({ d, fill: IVORY, edge: RIM })), { d: DRESS, fill: INK }, ...down.back, ...down.body, ...down.under]),
        { d: f.cheeks, fill: f.cheekFill },
        ...['nose', 'eyes', 'brows'].map((k) => ({ d: f[k], fill: INK })), { d: f.lips, fill: CLAY }, { d: f.inner, fill: f.innerFill },
        ...layers.skin, ...props, ...(down ? down.over : [])
      ] },
      { m: aloft, paths: [...edge(layers.front), ...layers.front] }
    ];
    if (mark) groups.push(...floating(mark, wear, take, hair));
    return groups.map((g) => ({ ...g, paths: g.paths.filter((p) => p.d) }));
  };
  const stateHead = (s, take, pupils, hair) => head(poseOf(s.look), { wear: s.wear, take, mark: s.wear === 'umbrella' ? null : s.look, pupils, hair, props: s.sweat ? PLAYS.at('sweat', 2600, take).props : [] });

  // The eyes glance to each side for a few seconds a minute, and only when the mood leaves them free
  const roams = (s) => poseOf(s.look).eyes[0].pupil[2] > 6 && FACE.follow(s.look) > 0;
  const GAZE = [[9, 20], [40, 51]]; // seconds of the minute
  const BLINK = { every: 6, at: 3, half: 0.24, shut: [0.06, 0.18] }; // seconds: she blinks for `half`, fully shut in between
  const EYES = [[345, 380], [665, 548]]; // the part of the face a blink repaints
  const eyeBox = (s, hair) => { const m = times(HEADS[hair], fitted(s.wear)), [a, b] = EYES.map(([x, y]) => [Math.round(m[0] * x + m[4]), Math.round(m[3] * y + m[5])]); return [a[0], a[1], b[0] - a[0], b[1] - a[1]]; };
  const reach = (s, hair) => { const k = times(HEADS[hair], fitted(s.wear))[0]; return { side: 17 * k * FACE.follow(s.look), own: (poseOf(s.look).eyes[0].pupil[0] - 440) * k }; };

  // A poke: startled, then offended. The frames cover whatever she was doing, so every mood in the same outfit shares them.
  // ticks: how long each frame stays, at 12 a second.
  const poke = (wear, hair) => {
    const base = FACE.POSES.neutral, hit = FACE.POSES.startled, cross = FACE.POSES.offended;
    const between = (a, b) => [0.35, 0.65].map((t) => ({ pose: FACE.mix(a, b, t), take: 0, ticks: 1 }));
    const frames = [
      ...between(base, hit), { pose: hit, take: 1, ticks: 4, mark: 'startled' }, { pose: hit, take: 0, ticks: 4, mark: 'startled' },
      ...between(hit, cross), { pose: cross, take: 1, ticks: 6 }, { pose: cross, take: 0, ticks: 6 }, { pose: FACE.blink(cross, 1), take: 0, ticks: 1 }
    ];
    // Black over the marks of the mood underneath, or they would show around the frames
    const wipes = STATES.filter((s) => (s.wear || null) === wear).flatMap((s) => [0, 1].flatMap((take) => markOf(s, take, hair))).map((g) => ({ m: g.m, paths: g.paths.map((p) => ({ d: p.d, fill: INK, edge: 24 })) }));
    return frames.map(({ pose, take, mark, ticks }) => ({ ticks, groups: [...wipes, ...head(pose, { wear, take, mark, hair })] }));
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
  // Tall rounded digits after the Galaxy lock screen clock, on a 46 x 100 sheet
  const TALL = {
    0: 'M8.5 23C8.5 4 37.5 4 37.5 23V77C37.5 96 8.5 96 8.5 77Z',
    1: 'M30 9V91M30 9C27 22 19 28 9 29',
    2: 'M9 27C9 3 37 3 37 27C37 46 15 66 9 91H37',
    3: 'M9 23C9 4 37 3 37 28C37 43 30 49 20 49C31 49 37 57 37 72C37 97 9 96 9 77',
    4: 'M31 9C30 32 19 52 9 69H35M35 48V91',
    5: 'M36 9H12L10 47C18 37 37 40 37 66C37 96 9 97 9 77',
    6: 'M36 17C30 3 9 7 9 40V72C9 97 37 97 37 71C37 47 14 44 9 58',
    7: 'M9 27V9H37C33 40 22 60 21 91',
    8: 'M23 9C5 9 5 48 23 48C41 48 41 9 23 9ZM23 48C3 48 3 91 23 91C43 91 43 48 23 48Z',
    9: 'M10 83C16 97 37 93 37 60V28C37 3 9 3 9 29C9 53 32 56 37 42'
  };
  const TALLCLOCK = { y: 90, w: 44, h: 84, hours: 140, minutes: 252 };
  const tall = (n, width) => ({ d: TALL[n], stroke: width, m: [0.84, 0, 0, 0.84, (TALLCLOCK.w - 46 * 0.84) / 2, 0] });
  const tallColon = (width) => [{ m: [1, 0, 0, 1, 0, 0], paths: [30, 62].map((y) => ({ d: `M240 ${TALLCLOCK.y + TALLCLOCK.h * y / 100}v8.5`, stroke: width, fill: IVORY })) }];

  // The clock row. Brushed digits are 56 x 84, hours in ivory and minutes in clay
  const CLOCK = { y: 88, w: 56, h: 84, k: 0.56, hours: 112, minutes: 256, colon: [240, [115, 144]], brush: 22, thin: 8, type: 96 }; // type: the size in the watch's own font

  const colon = () => [{ m: [1, 0, 0, 1, 0, 0], paths: CLOCK.colon[1].map((y, i) => ({ d: brush([[239 + i, y - 2], [241, y + 3]], 13, 1 + i), fill: IVORY })) }];

  // Always on: her sleeping outline in dark clay, and thin digits
  const outline = (hair = 'hijab') => {
    const pose = FACE.POSES.sleepy, f = FACE.draw(pose, 0), w = (e) => ({ ...e, w: [9, 5] });
    const thin = FACE.draw({ ...pose, eyes: pose.eyes.map(w) }, 0), lips = pose.lips;
    const around = hair === 'hijab' ? [brush([[100, 1040], [130, 930], [190, 850], ...FOLD, [820, 850], [880, 930], [910, 1040]], 9, 2.9), brush(OPENING, 7, 1.4)] : HAIR.outline();
    return [{ m: HEADS[hair], paths: [...around, f.nose, thin.eyes, ...pose.brows.map((b, i) => brush([...b.slice(0, 5)], 8, 3 + i)), brush([...lips, lips[0]], 5, 2)].map((d) => ({ d, fill: '#A65A41' })) }];
  };

  const black = (c) => c === '#141413' ? INK : c; // her ink is true black here, so those pixels stay off
  const stroked = (p) => `<path d="${p.d}" transform="matrix(${(p.m || [1, 0, 0, 1, 0, 0]).join(' ')})" fill="none" stroke="${p.fill}" stroke-width="${p.stroke}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const svg = (groups, view = '0 0 480 480') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${groups.map((g) => `<g transform="matrix(${g.m.join(' ')})">${g.paths.map((p) => p.stroke ? stroked(p) : `<path d="${p.d}" fill="${black(p.fill)}"${p.edge ? ` stroke="${black(p.fill)}" stroke-width="${p.edge}" stroke-linejoin="round"` : ''}/>`).join('')}</g>`).join('')}</svg>`;
  const blinkOf = (s, amount) => FACE.blink(poseOf(s.look), amount);
  return { STATES, stateHead, head, blinkOf, roams, GAZE, BLINK, eyeBox, reach, poke, digit, colon, tall, tallColon, TALLCLOCK, SLOTS, CLOCK, outline, svg, colors: { INK, IVORY, CLAY, STRAW } };
})();
