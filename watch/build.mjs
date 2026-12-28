// Builds the watch face: node watch/build.mjs <out folder>
// Draws every image from scene.js in Chromium, writes the Watch Face Format project and packs a signed APK.
// Needs playwright, aapt2, zipalign and apksigner. FRAMEWORK is the framework-res.apk of Android 14, KEYSTORE the signing key (password: android).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const VERSION = '0.1.0', CODE = 1;
const { FRAMEWORK, KEYSTORE } = process.env;
if (!process.argv[2] || !FRAMEWORK || !KEYSTORE) throw new Error('Usage: FRAMEWORK=framework-res.apk KEYSTORE=key.jks node watch/build.mjs <out folder>');
const out = resolve(process.argv[2]), res = `${out}/project/res`;
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
rmSync(`${out}/project`, { recursive: true, force: true });
for (const dir of ['drawable-nodpi', 'raw', 'xml', 'values']) mkdirSync(`${res}/${dir}`, { recursive: true });

const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 480, height: 480 } });
await page.addScriptTag({ content: `${read('../art/face.js')}\n${read('scene.js')}\n${read('render.js')}` });

// ---------- Images: each one is drawn on the whole canvas, then cut to what it covers ----------
const images = {};
const image = async (name, code, box = null) => {
  if (images[name]) return images[name];
  const { url, at } = await page.evaluate(async ([js, cut]) => {
    const img = new Image();
    const text = WATCH.svg((0, eval)(js)).replace('<svg ', '<svg width="480" height="480" ');
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })); });
    const c = document.createElement('canvas'); c.width = c.height = 480;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const px = g.getImageData(0, 0, 480, 480).data;
    let [l, t, r, b] = [480, 480, -1, -1];
    if (cut) [l, t, r, b] = [cut[0], cut[1], cut[0] + cut[2] - 1, cut[1] + cut[3] - 1];
    else for (let y = 0; y < 480; y++) for (let x = 0; x < 480; x++) if (px[(y * 480 + x) * 4 + 3] && Math.hypot(x - 239.5, y - 239.5) < 241) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    const o = document.createElement('canvas'); o.width = r - l + 1; o.height = b - t + 1;
    o.getContext('2d').drawImage(c, -l, -t);
    return { url: o.toDataURL('image/png'), at: [l, t, r - l + 1, b - t + 1] };
  }, [code, box]);
  writeFileSync(`${res}/drawable-nodpi/${name}.png`, Buffer.from(url.split(',')[1], 'base64'));
  return images[name] = { name, at };
};
const ask = (js) => page.evaluate((code) => (0, eval)(code), js);

// ---------- Watch Face Format ----------
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const box = ([x, y, w, h]) => `x="${x}" y="${y}" width="${w}" height="${h}"`;
const picture = ({ name, at }, inside = '') => `<PartImage ${box(at)}>${inside}<Image resource="${name}"/></PartImage>`;
const when = (cases, other = '') => `<Condition><Expressions>${cases.map(([name, test]) => `<Expression name="${name}"><![CDATA[${test}]]></Expression>`).join('')}</Expressions>${cases.map(([name, , body]) => `<Compare expression="${name}">${body}</Compare>`).join('')}${other && `<Default>${other}</Default>`}</Condition>`;
const FULL = 'x="0" y="0" width="480" height="480"';
const { STATES, GAZE, BLINK, CLOCK } = await ask('({ STATES: WATCH.STATES, GAZE: WATCH.GAZE, BLINK: WATCH.BLINK, CLOCK: WATCH.CLOCK })');

const dateText = (color) => `<PartText x="110" y="34" width="260" height="26"><Text align="CENTER" ellipsis="TRUE"><Font family="SYNC_TO_DEVICE" size="19" weight="MEDIUM" color="${color}"><Template>%s %s<Parameter expression="[DAY_OF_WEEK_S]"/><Parameter expression="[DAY]"/></Template></Font></Text></PartText>`;

const second = '[SECOND_MILLISECOND]';
const gaze = GAZE.map(([from, to]) => `clamp(${second} - ${from}, 0, 1) - clamp(${second} - ${to}, 0, 1)`).join(' + ');
const POKE = [60, 140, 400, 340]; // room for her head, any hat and the marks beside it
const poses = {};
for (const [i, s] of STATES.entries()) {
  const at = `WATCH.STATES[${i}]`, roams = await ask(`WATCH.roams(${at})`), open = await ask(`WATCH.blinkOf(${at}, 1) !== FACE.POSES['${s.look}'] && (FACE.POSES['${s.look}'] || FACE.EXTRAS['${s.look}']).eyes[0].pupil[2] > 6`);
  const [a, b] = [await image(`${s.id}_a`, `WATCH.stateHead(${at}, 0, '${roams ? 'without' : 'with'}')`), await image(`${s.id}_b`, `WATCH.stateHead(${at}, 1, '${roams ? 'without' : 'with'}')`)];
  let body = when([['even', '[SECOND] % 2 == 0', picture(a)]], picture(b));
  if (roams) {
    const p = await image(`${s.id}_eyes`, `WATCH.stateHead(${at}, 0, 'only')`), { side, own } = await ask(`WATCH.reach(${at})`);
    body += picture(p, `<Transform target="x" value="${esc(`${p.at[0]} + (${gaze}) * (${side.toFixed(2)} * sin(rad(${second} * 6)) - ${own.toFixed(2)})`)}"/>`);
  }
  if (open) {
    const cut = await ask(`WATCH.eyeBox(${at})`), lids = (n) => `WATCH.head(WATCH.blinkOf(${at}, ${n}), { wear: ${JSON.stringify(s.wear || null)} })`;
    const half = await image(`${s.id}_half`, lids(0.5), cut), shut = await image(`${s.id}_shut`, lids(1), cut), now = `[SECOND] % ${BLINK.every} == ${BLINK.at}`;
    body += when([['shut', `${now} && [MILLISECOND] >= ${BLINK.shut[0] * 1000} && [MILLISECOND] < ${BLINK.shut[1] * 1000}`, picture(shut)], ['half', `${now} && [MILLISECOND] < ${BLINK.half * 1000}`, picture(half)]]);
  }
  // The poke: one strip of frames for each outfit
  const wear = s.wear || 'plain', strip = [], frames = await ask(`WATCH.poke(${JSON.stringify(s.wear || null)}).map((f) => f.ticks)`);
  for (const [n, ticks] of frames.entries()) strip.push(...Array(ticks).fill(await image(`poke_${wear}_${n}`, `WATCH.poke(${JSON.stringify(s.wear || null)})[${n}].groups`, POKE)));
  body += `<PartAnimatedImage ${box(POKE)}><AnimationController play="TAP" beforePlaying="HIDE" afterPlaying="HIDE"/><SequenceImages frameRate="12">${strip.map((f) => `<Image resource="${f.name}"/>`).join('')}</SequenceImages></PartAnimatedImage>`;
  poses[s.id] = `<Group name="${s.id}" ${FULL}>${body}</Group>`;
}

// ---------- Digits ----------
const size = [CLOCK.w, CLOCK.h], fonts = [];
for (const [font, width] of [['brush', CLOCK.brush], ['thin', CLOCK.thin]]) {
  const glyphs = [];
  for (let n = 0; n < 10; n++) glyphs.push(await image(`${font}_${n}`, `[{ m: [${CLOCK.k}, 0, 0, ${CLOCK.k}, 0, 0], paths: [{ d: WATCH.digit(${n}, ${width}), fill: '#FFFFFF' }] }]`, [0, 0, ...size]));
  fonts.push(`<BitmapFont name="${font}">${glyphs.map((g, n) => `<Character name="${n}" resource="${g.name}" width="${size[0]}" height="${size[1]}"/>`).join('')}</BitmapFont>`);
}
const clock = (font, hours, minutes) => `<DigitalClock ${FULL}>${[['hh', CLOCK.hours, hours], ['mm', CLOCK.minutes, minutes]].map(([format, x, color]) => `<TimeText format="${format}" align="CENTER" ${box([x, CLOCK.y, size[0] * 2, size[1]])}><BitmapFont family="${font}" size="${size[1]}" color="${color}"/></TimeText>`).join('')}</DigitalClock>`;

// The same row in the watch's own font. Hours end and minutes start beside the colon, whatever the width of its digits.
const typed = (weight, hours, minutes) => `<Group name="typed" ${FULL}><DigitalClock ${FULL}>${[['hh', 'END', 56, hours], ['mm', 'START', 254, minutes]].map(([format, align, x, color]) => `<TimeText format="${format}" align="${align}" ${box([x, 44, 170, 130])}><Font family="SYNC_TO_DEVICE" size="${CLOCK.type}" weight="${weight}" color="${color}"/></TimeText>`).join('')}</DigitalClock><PartText ${box([220, 48, 40, 110])}><Text align="CENTER"><Font family="SYNC_TO_DEVICE" size="84" weight="${weight}" color="${hours}">:</Font></Text></PartText></Group>`;
const brushed = (font, hours, minutes, dots) => `<Group name="brushed" ${FULL}>${clock(font, hours, minutes)}${dots}</Group>`;
const chosen = (system, brush) => `<ListConfiguration id="digits"><ListOption id="system">${system}</ListOption><ListOption id="brush">${brush}</ListOption></ListConfiguration>`;

const slot = (id, name, x, provider) => `<ComplicationSlot slotId="${id}" name="${name}" displayName="${name}" x="${x}" y="292" width="78" height="60" supportedTypes="SHORT_TEXT EMPTY"><DefaultProviderPolicy defaultSystemProvider="${provider}" defaultSystemProviderType="SHORT_TEXT"/><BoundingRoundBox x="0" y="0" width="78" height="60" cornerRadius="20"/><Variant mode="AMBIENT" target="alpha" value="0"/><Complication type="SHORT_TEXT"><PartImage x="27" y="2" width="24" height="24" tintColor="#FFD97757"><Image resource="[COMPLICATION.MONOCHROMATIC_IMAGE]"/></PartImage><PartText x="0" y="30" width="78" height="26"><Text align="CENTER" ellipsis="TRUE"><Font family="SYNC_TO_DEVICE" size="20" weight="MEDIUM" color="#FFFAF9F5"><Template>%s<Parameter expression="[COMPLICATION.TEXT]"/></Template></Font></Text></PartText></Complication></ComplicationSlot>`;

const outline = await image('outline', 'WATCH.outline()'), colon = await image('colon', 'WATCH.colon()');
const last = STATES.at(-1);
const xml = `<?xml version="1.0" encoding="utf-8"?>
<WatchFace width="480" height="480" clipShape="CIRCLE">
<Metadata key="CLOCK_TYPE" value="DIGITAL"/><Metadata key="PREVIEW_TIME" value="10:09:30"/>
<UserConfigurations><ListConfiguration id="digits" displayName="digits_label" defaultValue="system"><ListOption id="system" displayName="digits_system"/><ListOption id="brush" displayName="digits_brush"/></ListConfiguration></UserConfigurations>
<BitmapFonts>${fonts.join('')}</BitmapFonts>
<Scene backgroundColor="#FF000000">
${slot(0, 'slot_left', 26, 'STEP_COUNT')}
${slot(1, 'slot_right', 376, 'WATCH_BATTERY')}
<Group name="awake" ${FULL} alpha="255"><Variant mode="AMBIENT" target="alpha" value="0"/>
${dateText('#FFFAF9F5')}
${chosen(typed('SEMI_BOLD', '#FFFAF9F5', '#FFD97757'), brushed('brush', '#FFFAF9F5', '#FFD97757', picture(colon)))}
${when(STATES.slice(0, -1).map((s) => [s.id, s.when, poses[s.id]]), poses[last.id])}
</Group>
<Group name="always_on" ${FULL} alpha="0"><Variant mode="AMBIENT" target="alpha" value="255"/>
${dateText('#FF8A8984')}
${chosen(typed('LIGHT', '#FFB8B6B0', '#FFA65A41'), brushed('thin', '#FFB8B6B0', '#FFA65A41', ''))}
${picture(outline)}
</Group>
</Scene>
</WatchFace>
`;
writeFileSync(`${res}/raw/watchface.xml`, xml);
writeFileSync(`${res}/values/strings.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<resources><string name="app_name">Farah</string><string name="digits_label">Fonte da hora</string><string name="digits_system">Do relógio</string><string name="digits_brush">Pincel</string><string name="slot_left">Esquerda</string><string name="slot_right">Direita</string></resources>\n');
writeFileSync(`${res}/xml/watch_face_info.xml`, '<?xml version="1.0" encoding="utf-8"?>\n<WatchFaceInfo><Preview value="@drawable/preview"/><Category value="CATEGORY_EMPTY"/><AvailableInRetail value="true"/><MultipleInstancesAllowed value="false"/><Editable value="true"/></WatchFaceInfo>\n');
writeFileSync(`${out}/project/AndroidManifest.xml`, `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="app.farah.watchface" android:versionCode="${CODE}" android:versionName="${VERSION}">
  <uses-sdk android:minSdkVersion="34" android:targetSdkVersion="35"/>
  <uses-feature android:name="android.hardware.type.watch"/>
  <application android:label="@string/app_name" android:icon="@drawable/preview" android:hasCode="false" android:allowBackup="false">
    <meta-data android:name="com.google.android.wearable.standalone" android:value="true"/>
    <property android:name="com.google.wear.watchface.format.version" android:value="2"/>
  </application>
</manifest>
`);

// ---------- Previews, drawn from the finished XML and images rather than from scene.js ----------
const files = Object.fromEntries(Object.keys(images).map((name) => [name, `data:image/png;base64,${readFileSync(`${res}/drawable-nodpi/${name}.png`, 'base64')}`]));
export const shot = async (moment) => Buffer.from((await page.evaluate(([x, f, m]) => renderWatchFace(x, f, m), [xml, files, moment])).split(',')[1], 'base64');
const { MOMENTS } = await import('./moments.mjs');
mkdirSync(`${out}/previews`, { recursive: true });
for (const [name, moment] of Object.entries(MOMENTS)) writeFileSync(`${out}/previews/${name}.png`, await shot(moment));
writeFileSync(`${res}/drawable-nodpi/preview.png`, await shot(MOMENTS.smirk));
await browser.close();

// ---------- APK ----------
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const apk = `${out}/farah-watch.${VERSION}.apk`;
run('aapt2', 'compile', '--dir', res, '-o', `${out}/project/res.zip`);
run('aapt2', 'link', '-I', FRAMEWORK, '--manifest', `${out}/project/AndroidManifest.xml`, '-o', `${out}/project/raw.apk`, `${out}/project/res.zip`);
run('zipalign', '-f', '4', `${out}/project/raw.apk`, `${out}/project/aligned.apk`);
run('apksigner', 'sign', '--ks', KEYSTORE, '--ks-pass', 'pass:android', '--out', apk, `${out}/project/aligned.apk`);
console.log(apk);
