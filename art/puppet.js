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
// birthday is month * 100 + day, or 0 when it is not set. hair is one of HAIR.ids. at is when they last changed.
let settings = { off: [], birthday: 0, hair: 'hijab', at: 0 };
const allows = (id) => !settings.off.includes(id);

// ---------- Animation ----------
const anim = { from: FACE.POSES.neutral, to: FACE.POSES.neutral, fromId: 'neutral', toId: 'neutral', t: 1, shut: 0, take: 0, cover: true };
const worn = { from: [1, 0, 0], old: null, now: null, t: 1 }; // the accessory, and the fit it changes from
const eyes = { x: 0, y: 0, w: 0 }; // where the eyes are now: direction, and how far they left the mood's own look

const fitNow = () => { const to = WEAR.wear(worn.now, 0).fit, e = worn.t * worn.t * (3 - 2 * worn.t); return worn.from.map((v, i) => v + (to[i] - v) * e); };
// The old accessory shrinks away, then the new one pops in
const turn = { away: false, t: 0 }; // t: 0 facing you, 1 back turned
const FACE_ONLY = ['sunglasses', 'eid']; // accessories with a front layer that can't be seen from behind
const scenery = { list: [], framed: false, edge: false, o: 0 }; // the props of the scene on screen, and how visible they are
const locks = { old: null, now: null, t: 1 }; // her hair or hijab. She spins once to change it.
const bed = { mess: 0, asleep: false, wokeAt: -Infinity, beat: 0 }; // hair down gets messy in her sleep: mess goes from 0 to 1

// Matrices are [a, b, c, d, e, f], as in SVG
const times = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const shift = (x, y) => [1, 0, 0, 1, x, y];
const scaleAt = (x, y, sx, sy = sx) => [sx, 0, 0, sy, x - x * sx, y - y * sy];
const INK = '#141413';

// ---------- Hair ----------
const LIPS = '#D97757', PAPER = '#FAF9F5';
const rimOf = (d, edge = 34) => ({ d, fill: PAPER, edge });
const rimmed = (list) => [rimOf(list.map((p) => p.d).join(''), 14), ...list];
const wave = (ms, long, late = 0) => Math.sin(2 * Math.PI * (ms / long + late));
// The tufts rise and fall with her breath, and jump when she wakes
function bedSway() {
  const now = performance.now(), calm = bed.asleep ? bed.mess : 0, since = now - bed.wokeAt, shock = since < 2500 ? Math.exp(-since / 420) * Math.cos(2 * Math.PI * since / 300) : 0;
  return {
    mess: bed.mess, loose: 9 * calm * wave(now, 3000, 0.1) + 20 * shock,
    top: [7 * calm * wave(now, 3000) + 30 * shock, 1 + 0.3 * Math.abs(shock)], side: [-6 * calm * wave(now, 3000, 0.12) - 24 * shock, 1],
    back: [6 * calm * wave(now, 3000, 0.2) + 26 * shock, 1], low: [5 * calm * wave(now, 3000, 0.3) + 18 * shock, 1]
  };
}
const hairNow = () => locks.t < 0.5 ? locks.old : locks.now;
const drawHair = (id, take) => id === 'official' && bed.mess > 0 ? HAIR.build('bed', take, bedSway()) : HAIR.build(id, take);
const holy = (now) => { const moon = hijri(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)); return { ramadan: Math.floor(moon / 100) === 9, eid: (moon >= 1001 && moon <= 1003) || (moon >= 1210 && moon <= 1213) }; };
// The hijab comes back by itself in Ramadan and Eid, and with what she wears for them
function hairFor(now, dressed) {
  const { ramadan, eid } = holy(now);
  return ramadan || eid || dressed === 'eid' || dressed === 'lantern' || !HAIR.ids.includes(settings.hair) ? 'hijab' : settings.hair;
}
function comb(id) {
  if (id === locks.now) return;
  locks.old = locks.now || id;
  locks.t = calm.matches || !locks.now ? 1 : 0;
  locks.now = id;
  if (calm.matches) paint();
}
// Falls asleep messy, stays so for a moment after waking, then tidies up. Says whether anything moved.
function stepBed(now, dt) {
  const asleep = shown === 'sleepy' && !idle && hairNow() === 'official';
  if (bed.asleep && !asleep) bed.wokeAt = now;
  bed.asleep = asleep;
  const want = asleep || now - bed.wokeAt < 3000 ? 1 : 0, before = bed.mess;
  bed.mess = want ? Math.min(1, bed.mess + dt / 900) : Math.max(0, bed.mess - dt / 500);
  const beat = bed.mess ? Math.floor(now / (now - bed.wokeAt < 2500 ? 33 : 80)) : 0, moved = beat !== bed.beat;
  bed.beat = beat;
  return moved || before !== bed.mess;
}

const BLOB = FACE.draw(FACE.POSES.neutral, 0).paper; // the white shape behind her
// Everything on screen at this moment, from back to front: groups of { m: matrix, o: opacity, paths: [{ d, fill, edge }] }. edge: how wide the path is also stroked in its own color.
function compose() {
  const { t, take } = anim, groups = [];
  const add = (m, paths, o = 1) => groups.push({ m, o, paths: paths.filter((p) => p.d) });
  const cover = t < 1 && anim.cover ? Math.max(0, 1 - Math.abs(t - 0.38) / 0.22) * 0.9 : 0; // half-blink while the gaze jumps
  const f = FACE.draw(FACE.blink(FACE.gaze(FACE.mix(anim.from, anim.to, t), eyes), Math.max(cover, anim.shut)), take);
  const changing = worn.t < 0.35, { layers, pin: [px, py], mark: aside, edge } = WEAR.wear(changing ? worn.old : worn.now, take);
  const size = worn.t >= 1 ? 1 : changing ? 1 - worn.t / 0.35 : Math.max(0, FACE.spring(FACE.span(worn.t, 0.35, 1)));
  const behind = turn.t > 0.5, spun = (v) => Math.abs(Math.cos(Math.PI * v * v * (3 - 2 * v))), side = Math.max(0.04, spun(turn.t) * spun(locks.t));
  const id = hairNow() || 'hijab', hair = behind ? HAIR.behind(id, take) : drawHair(id, take), { veil, rim } = hair;
  // The fit makes room for hats, and the head bobs as the mood changes
  const beat = nodding() ? Math.sin(Math.PI * nod / 8) : 0, lean = beat * 0.07;
  const sway = times(times(shift(505, 800 + Math.abs(beat) * 20), [Math.cos(lean), Math.sin(lean), -Math.sin(lean), Math.cos(lean), 0, 0]), shift(-505, -800));
  const wall = times(WEAR.fitOf(fitNow()), WEAR.fitOf(hair.fit)); // what stays put while she moves
  const still = times(wall, scaleAt(505, 0, side, 1)); // the shoulders
  const head = times(times(still, sway), shift(0, Math.sin(Math.PI * t) * 9));
  // The face turns a little inside the hijab or the hair, which reads better than pupils alone at this size
  const features = times(head, shift(eyes.x * eyes.w * 13, eyes.y * eyes.w * 9));
  const outfit = (m, list) => { if (size >= 0.08) add(times(m, scaleAt(px, py, size)), list); };

  outfit(head, layers.back);
  if (veil) add(wall, [{ d: BLOB, fill: PAPER }]); // moving with her, it would pass for a bigger hijab
  else { add(still, [rimOf(rim.body)]); add(head, [rimOf(rim.head)]); }
  add(head, hair.back);
  add(still, hair.body);
  add(head, behind && worn.now === 'eid' ? hair.under.map((p) => ({ ...p, fill: '#788C5D' })) : hair.under);
  if (!behind && veil) outfit(head, layers.mid);
  add(head, hair.lines);
  if (!behind) {
    add(features, [{ d: f.cheeks, fill: f.cheekFill }, ...['nose', 'eyes', 'brows'].map((name) => ({ d: f[name], fill: INK })), { d: f.lips, fill: LIPS }, { d: f.inner, fill: f.innerFill }]);
    outfit(features, layers.skin);
    add(head, hair.over);
  }
  if (!behind || !FACE_ONLY.includes(worn.now)) outfit(head, edge && !veil ? rimmed(layers.front) : layers.front);
  if (behind) return groups;
  const leaving = t < 0.3, mark = FACE.marks(leaving ? anim.fromId : anim.toId, take), [x, y] = mark.at;
  const pop = leaving ? 1 - t / 0.3 : Math.max(0, FACE.spring(FACE.span(t, 0.5, 1)));
  const [mx, my] = y < 400 ? aside.map((v, i) => v + hair.mark[i]) : [0, 0]; // marks in the air step aside for hats and hair, marks on the cheeks stay
  if (pop >= 0.08) add(times(times(head, shift(mx, my)), scaleAt(x, y, pop)), [{ d: mark.ink, fill: INK }, { d: mark.drop, fill: '#6A9BCC' }]);
  if (scenery.o > 0) add(scenery.framed ? shift(0, 0) : head, scenery.edge && !veil && scenery.list.length ? rimmed(scenery.list) : scenery.list, scenery.o);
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
let active = Date.now(), tryOn = null, tryHair = null; // an accessory or a hairstyle being tried on in the settings
function startIdle(kind, id) {
  played[kind] = id;
  idle = { id, ms: 0, over: shown };
  Object.assign(scenery, { list: [], framed: PLAYS.framed(id), edge: PLAYS.edge(id), o: 1 });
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
  if (locks.t < 1) { locks.t = Math.min(1, locks.t + dt / 620); dirty = true; }
  if (stepBed(now, dt)) dirty = true;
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
  const next = shown === 'concerned' ? null : tryOn || dressed;
  wear(next);
  comb(tryHair || hairFor(new Date(), next));
  const mess = shown === 'sleepy' && locks.now === 'official' ? 1 : 0;
  if (calm.matches && mess !== bed.mess) { bed.mess = mess; paint(); }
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
  const { ramadan, eid } = holy(now);
  // The first one that is due and not turned off
  const found = [
    ['dates', 'party', md === settings.birthday],
    ['dates', 'eid', eid],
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
