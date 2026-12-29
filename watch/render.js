// A small reader of the Watch Face Format, only for the elements this face uses. It shows what the XML says, to check a build without a watch.
// moment: the data sources by name, plus AMBIENT, TAP: seconds since a tap, and DIGITS and HAIR: the options picked in the settings.
async function renderWatchFace(xml, files, moment) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error(doc.querySelector('parsererror').textContent);
  const pics = {};
  await Promise.all(Object.entries(files).map(async ([name, src]) => { const i = new Image(); i.src = src; await i.decode(); pics[name] = i; }));
  const know = { ...moment, SECOND_MILLISECOND: moment.SECOND + moment.MILLISECOND / 1000 };
  const FN = 'const { floor, sin, round, abs } = Math, rad = (d) => d * Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v));';
  const value = (code) => new Function('know', `${FN} return (${code.replace(/\[([A-Z0-9_.]+)\]/g, (_, k) => { if (!(k in know)) throw new Error(`Unknown source ${k}`); return `know["${k}"]`; })})`)(know);
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 480;
  const g = canvas.getContext('2d');
  g.beginPath(); g.arc(240, 240, 240, 0, 7); g.clip();
  const color = (c) => c.length === 9 ? `#${c.slice(3)}${c.slice(1, 3)}` : c;
  const tinted = (img, c, w, h) => { const o = document.createElement('canvas'); o.width = w; o.height = h; const k = o.getContext('2d'); k.drawImage(img, 0, 0, w, h); k.globalCompositeOperation = 'source-in'; k.fillStyle = color(c); k.fillRect(0, 0, w, h); return o; };
  const kids = (el, tag) => [...el.children].filter((c) => !tag || c.tagName === tag);
  const face = (font) => `${font.getAttribute('size')}px ${font.getAttribute('family') === 'SYNC_TO_DEVICE' ? 'sans-serif' : font.getAttribute('family')}`;
  const draw = (el, slot) => {
    if (el.tagName === 'Condition') {
      const tests = Object.fromEntries(kids(kids(el, 'Expressions')[0]).map((e) => [e.getAttribute('name'), e.textContent]));
      const hit = kids(el, 'Compare').find((c) => value(tests[c.getAttribute('expression')])) || kids(el, 'Default')[0];
      if (hit) kids(hit).forEach((c) => draw(c, slot));
      return;
    }
    if (el.tagName === 'ListConfiguration') { const id = { digits: moment.DIGITS || 'tall', hair: moment.HAIR || 'hijab' }[el.getAttribute('id')]; kids(kids(el).find((o) => o.getAttribute('id') === id)).forEach((c) => draw(c, slot)); return; }
    if (!['Group', 'PartImage', 'PartText', 'PartAnimatedImage', 'DigitalClock', 'TimeText', 'ComplicationSlot'].includes(el.tagName)) return;
    const a = { alpha: 255, angle: 0 };
    for (const { name, value: v } of el.attributes) a[name] = isNaN(v) ? v : +v;
    for (const t of kids(el, 'Transform')) a[t.getAttribute('target')] = value(t.getAttribute('value'));
    if (moment.AMBIENT) for (const v of kids(el, 'Variant')) a[v.getAttribute('target')] = value(v.getAttribute('value'));
    if (a.alpha <= 0) return;
    g.save(); g.globalAlpha *= a.alpha / 255; g.translate(a.x, a.y);
    if (a.angle) { g.translate(a.width / 2, a.height / 2); g.rotate(a.angle * Math.PI / 180); g.translate(-a.width / 2, -a.height / 2); }
    if (el.tagName === 'PartImage') {
      const name = kids(el, 'Image')[0].getAttribute('resource');
      if (name.startsWith('[')) { g.strokeStyle = color(a.tintColor); g.lineWidth = 3; g.strokeRect(a.width / 5, a.height / 5, a.width * 0.6, a.height * 0.6); } // the system draws its own icon here
      else g.drawImage(pics[name], 0, 0, a.width, a.height);
    } else if (el.tagName === 'PartText') {
      const font = el.querySelector('Font'), tpl = font.querySelector('Template') || font, params = kids(tpl).map((p) => p.getAttribute('expression')).map((e) => e === '[COMPLICATION.TEXT]' ? slot : value(e));
      g.font = face(font); g.fillStyle = color(font.getAttribute('color')); g.textAlign = 'center'; g.textBaseline = 'middle';
      const text = tpl.firstChild.data.replace(/%s/g, () => params.shift());
      if (g.measureText(text).width > a.width) throw new Error(`Too wide: ${text}`);
      g.fillText(text, a.width / 2, a.height / 2);
    } else if (el.tagName === 'PartAnimatedImage') {
      const strip = kids(el, 'SequenceImages')[0], f = Math.floor(moment.TAP * strip.getAttribute('frameRate')), img = kids(strip)[f];
      if (img) g.drawImage(pics[img.getAttribute('resource')], 0, 0, a.width, a.height);
    } else if (el.tagName === 'TimeText') {
      const text = String(a.format === 'hh' ? moment.HOUR_0_23 : moment.MINUTE).padStart(2, '0'), type = kids(el, 'Font')[0];
      if (type) {
        const end = a.align === 'END';
        g.font = face(type); g.fillStyle = color(type.getAttribute('color')); g.textAlign = end ? 'right' : 'left'; g.textBaseline = 'middle';
        g.fillText(text, end ? a.width : 0, a.height / 2); g.restore();
        return;
      }
      const f = kids(el, 'BitmapFont')[0], glyphs = kids([...doc.querySelectorAll('BitmapFonts > BitmapFont')].find((b) => b.getAttribute('name') === f.getAttribute('family')));
      [...text].forEach((n, i) => { const c = glyphs[n], w = +c.getAttribute('width'), h = +c.getAttribute('height'); g.drawImage(tinted(pics[c.getAttribute('resource')], f.getAttribute('color'), w, h), i * w, 0); });
    } else kids(el).forEach((c) => c.tagName === 'Complication' ? kids(c).forEach((p) => draw(p, a.slotId === 0 ? moment.STEPS : `${moment.BATTERY_PERCENT}%`)) : draw(c, slot));
    g.restore();
  };
  g.fillStyle = '#000'; g.fillRect(0, 0, 480, 480);
  kids(doc.querySelector('Scene')).forEach((c) => draw(c));
  return canvas.toDataURL('image/png');
}
