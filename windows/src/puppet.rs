//! Runs the shared JavaScript puppet and turns what it draws into pixels.

use rquickjs::{CatchResultExt, Context, Ctx, Function, Runtime, function::IntoArgs};
use tiny_skia::{Color, FillRule, LineJoin, Mask, Paint, Path, PathBuilder, Pixmap, Stroke, Transform};

const CODE: &str = concat!(
    include_str!("shim.js"),
    include_str!("../../art/face.js"),
    include_str!("../../art/hair.js"),
    include_str!("../../art/puppet.js"),
    include_str!("desktop.js")
);

/// Her side in pixels at 100% scaling, as SIZE in puppet.js.
pub const SIZE: f64 = 96.0;
/// The window around her, with room to turn and stretch.
pub const ROOM: f64 = 148.0;

/// Room around the box of a balloon, for its tail and its shadow.
pub const EDGE: f64 = 24.0;

pub struct Step {
    pub visible: bool,
    pub moving: bool,
    pub tossed: bool,
    pub pos: [f64; 2],
    pub bend: [f64; 3], // tilt in degrees, then the scale of each axis
    pub speed: [f64; 2],
}

struct Shape {
    path: Path,
    color: Color,
    /// How wide it is also stroked in its own color, or 0.
    edge: f32,
}

struct Group {
    matrix: Transform,
    opacity: f32,
    paths: Vec<Shape>,
}

pub struct Puppet {
    context: Context,
    groups: Vec<Group>,
}

impl Puppet {
    pub fn new() -> Self {
        let runtime = Runtime::new().expect("QuickJS runtime");
        let context = Context::full(&runtime).expect("QuickJS context");
        context.with(|ctx| ctx.eval::<(), _>(CODE).catch(&ctx).unwrap_or_else(|e| panic!("{e}")));
        Self { context, groups: Vec::new() }
    }

    /// Calls a function of desktop.js or puppet.js. A mistake in there costs one step, not the app.
    pub fn call<A: for<'js> IntoArgs<'js>>(&self, name: &str, args: A) {
        self.context.with(|ctx| {
            if let Err(e) = find(&ctx, name).and_then(|f| f.call::<_, ()>(args)).catch(&ctx) {
                eprintln!("{name}: {e}");
            }
        });
    }

    /// Calls a function that answers with text.
    pub fn ask<A: for<'js> IntoArgs<'js>>(&self, name: &str, args: A) -> Option<String> {
        self.context.with(|ctx| find(&ctx, name).and_then(|f| f.call(args)).catch(&ctx).map_err(|e| eprintln!("{name}: {e}")).ok())
    }

    pub fn eval(&self, code: &str) -> String {
        self.context.with(|ctx| ctx.eval::<String, _>(code).catch(&ctx).unwrap_or_else(|e| e.to_string()))
    }

    pub fn step(&self, now: f64, mouse: [f64; 2], idle_ms: f64) -> Option<Step> {
        self.context.with(|ctx| {
            let v = match find(&ctx, "step").and_then(|f| f.call::<_, Vec<f64>>((now, mouse[0], mouse[1], idle_ms))).catch(&ctx) {
                Ok(v) => v,
                Err(e) => {
                    eprintln!("step: {e}");
                    return None;
                }
            };
            Some(Step { visible: v[0] > 0.0, moving: v[1] > 0.0, tossed: v[2] > 0.0, pos: [v[3], v[4]], bend: [v[5], v[6], v[7]], speed: [v[8], v[9]] })
        })
    }

    /// Takes the last drawing, if there is a new one.
    pub fn redraw(&mut self) -> bool {
        let text = self.eval("(() => { const p = painted; painted = ''; return p; })()");
        if !text.starts_with("g ") {
            return false;
        }
        self.groups = read_groups(&text);
        true
    }

    /// Her orange tile in the middle of a transparent square, `scale` screen pixels for each of hers.
    pub fn render(&self, scale: f64, [tilt, sx, sy]: [f64; 3], room: f64) -> Pixmap {
        let side = (room * scale).ceil() as u32;
        let mut picture = Pixmap::new(side, side).expect("a size above zero");
        let middle = side as f32 / 2.0;
        let place = Transform::from_translate((-SIZE / 2.0) as f32, (-SIZE / 2.0) as f32)
            .post_scale((sx * scale) as f32, (sy * scale) as f32)
            .post_rotate(tilt as f32)
            .post_translate(middle, middle);
        let tile = rounded(SIZE as f32, SIZE as f32 / 4.0);
        let mut mask = Mask::new(side, side).expect("a size above zero");
        mask.fill_path(&tile, FillRule::Winding, true, place);
        picture.fill_path(&tile, &paint(Color::from_rgba8(217, 119, 87, 255), 1.0), FillRule::Winding, place, None);
        // The same part of the drawing as the SVG's viewBox
        let view = place.pre_scale(SIZE as f32 / 860.0, SIZE as f32 / 860.0).pre_translate(-80.0, -65.0);
        draw(&mut picture, &self.groups, view, Some(&mask));
        picture
    }

    /// Her speech balloon around a box of `w` by `h`: the corner of the picture on the desktop, and the picture if it changed.
    pub fn balloon(&self, w: f64, h: f64, scale: f64) -> Option<([f64; 2], Option<Pixmap>)> {
        let text = self.ask("balloon", (w, h))?;
        let (corner, drawing) = text.split_once('\n')?;
        let (x, y) = corner.split_once(' ')?;
        let corner = [x.parse::<f64>().ok()? - EDGE, y.parse::<f64>().ok()? - EDGE];
        if drawing.is_empty() {
            return Some((corner, None));
        }
        let mut picture = Pixmap::new(((w + 2.0 * EDGE) * scale).ceil() as u32, ((h + 2.0 * EDGE) * scale).ceil() as u32)?;
        draw(&mut picture, &read_groups(drawing), Transform::from_translate(EDGE as f32, EDGE as f32).post_scale(scale as f32, scale as f32), None);
        Some((corner, Some(picture)))
    }
}

fn draw(picture: &mut Pixmap, groups: &[Group], view: Transform, mask: Option<&Mask>) {
    for group in groups {
        for Shape { path, color, edge } in &group.paths {
            let (paint, place) = (paint(*color, group.opacity), view.pre_concat(group.matrix));
            picture.fill_path(path, &paint, FillRule::Winding, place, mask);
            if *edge > 0.0 {
                let stroke = Stroke { width: *edge, line_join: LineJoin::Round, ..Stroke::default() };
                picture.stroke_path(path, &paint, &stroke, place, mask);
            }
        }
    }
}

fn find<'js>(ctx: &Ctx<'js>, name: &str) -> rquickjs::Result<Function<'js>> {
    ctx.eval(name)
}

fn paint(mut color: Color, opacity: f32) -> Paint<'static> {
    color.apply_opacity(opacity);
    let mut paint = Paint { anti_alias: true, ..Paint::default() };
    paint.set_color(color);
    paint
}

/// How far a cubic's handles reach to follow a quarter of a circle.
const QUARTER: f32 = 0.552_284_8;

fn rounded(size: f32, r: f32) -> Path {
    let (k, far) = (r * (1.0 - QUARTER), size - r);
    let mut p = PathBuilder::new();
    p.move_to(r, 0.0);
    p.line_to(far, 0.0);
    p.cubic_to(size - k, 0.0, size, k, size, r);
    p.line_to(size, far);
    p.cubic_to(size, size - k, size - k, size, far, size);
    p.line_to(r, size);
    p.cubic_to(k, size, 0.0, size - k, 0.0, far);
    p.line_to(0.0, r);
    p.cubic_to(0.0, k, k, 0.0, r, 0.0);
    p.close();
    p.finish().expect("a tile")
}

fn read_groups(text: &str) -> Vec<Group> {
    let mut groups: Vec<Group> = Vec::new();
    for line in text.lines() {
        if let Some(numbers) = line.strip_prefix("g ") {
            let n: Vec<f32> = numbers.split(' ').filter_map(|v| v.parse().ok()).collect();
            if let [a, b, c, d, e, f, opacity] = n[..] {
                groups.push(Group { matrix: Transform::from_row(a, b, c, d, e, f), opacity, paths: Vec::new() });
            }
        } else if let (Some((look, d)), Some(group)) = (line.strip_prefix("p ").and_then(|l| l.split_once('\t')), groups.last_mut()) {
            let (fill, edge) = look.split_once(' ').unwrap_or((look, "0"));
            group.paths.extend(read_path(d).zip(read_color(fill)).map(|(path, color)| Shape { path, color, edge: edge.parse().unwrap_or(0.0) }));
        }
    }
    groups
}

/// `#rrggbb` or `rgb(r,g,b)`, the two ways face.js writes a color.
fn read_color(text: &str) -> Option<Color> {
    let v: Vec<u8> = match text.strip_prefix('#') {
        Some(hex) => (0..3).filter_map(|i| u8::from_str_radix(hex.get(i * 2..i * 2 + 2)?, 16).ok()).collect(),
        None => text.strip_prefix("rgb(")?.strip_suffix(')')?.split(',').filter_map(|n| n.parse().ok()).collect(),
    };
    if let [r, g, b] = v[..] { Some(Color::from_rgba8(r, g, b, 255)) } else { None }
}

/// The path data that face.js writes: M, L, Z, and half ellipses as `A rx ry 0 1 0 x y`.
fn read_path(d: &str) -> Option<Path> {
    let mut path = PathBuilder::new();
    let mut from = (0.0, 0.0);
    let mut rest = d;
    while let Some(command) = rest.chars().next() {
        let end = rest[1..].find(|c: char| c.is_ascii_uppercase()).map_or(rest.len(), |i| i + 1);
        let n: Vec<f32> = rest[1..end].split(' ').filter_map(|v| v.parse().ok()).collect();
        rest = &rest[end..];
        match (command, &n[..]) {
            ('M', &[x, y]) => {
                path.move_to(x, y);
                from = (x, y);
            }
            ('L', &[x, y]) => {
                path.line_to(x, y);
                from = (x, y);
            }
            ('A', &[_, ry, _, _, _, x, y]) => {
                // Sweep 0 between two points at the same height: below when it goes right, above when it goes left
                let (cx, rx) = ((from.0 + x) / 2.0, (x - from.0) / 2.0);
                let far = y + ry * rx.signum();
                let (kx, ky) = (rx * QUARTER, (far - y) * QUARTER);
                path.cubic_to(from.0, y + ky, cx - kx, far, cx, far);
                path.cubic_to(cx + kx, far, x, y + ky, x, y);
                from = (x, y);
            }
            ('Z', _) => path.close(),
            _ => return None,
        }
    }
    path.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(puppet: &mut Puppet, from: u32, ms: u32) -> Step {
        let mut last = None;
        for t in (from..from + ms).step_by(16) {
            last = puppet.step(f64::from(t), [0.0, 0.0], 0.0);
            assert!(last.is_some());
        }
        puppet.redraw();
        last.unwrap()
    }

    #[test]
    fn every_look_and_accessory_is_drawn() {
        let mut p = Puppet::new();
        p.call("startAt", (500.0, 500.0));
        let ids = p.eval("[...Object.keys(FACE.POSES)].join()");
        assert_eq!(ids, crate::mcp::MOODS.join(","), "the moods offered to Claude are the ones she has");
        for id in ids.split(',') {
            p.eval(&format!("anim.toId = ''; show('{id}'); ''"));
            anim_done(&mut p);
            let picture = p.render(2.0, [0.0, 1.0, 1.0], ROOM);
            assert_eq!(picture.pixel(0, 0).unwrap().alpha(), 0);
            assert_eq!(picture.pixel(148, 148).unwrap().alpha(), 255);
        }
        for id in p.eval("WEAR.ids.join()").split(',') {
            p.eval(&format!("wear('{id}'); ''"));
            anim_done(&mut p);
            let wanted: usize = p.eval("String(compose().reduce((n, g) => n + g.paths.length, 0))").parse().unwrap();
            assert_eq!(p.groups.iter().map(|g| g.paths.len()).sum::<usize>(), wanted, "{id}: every path was read");
        }
        for id in p.eval("HAIR.ids.join()").split(',') {
            for away in [0, 1] {
                p.eval(&format!("settings.hair = '{id}'; wear('cat'); comb('{id}'); locks.t = 1; bed.mess = 1; turn.t = {away}; ''"));
                anim_done(&mut p);
                let wanted: usize = p.eval("String(compose().reduce((n, g) => n + g.paths.length, 0))").parse().unwrap();
                assert!(wanted > 5);
                assert_eq!(p.groups.iter().map(|g| g.paths.len()).sum::<usize>(), wanted, "{id}: every path was read");
                let rims = p.groups.iter().flat_map(|g| &g.paths).filter(|s| s.edge > 0.0).count();
                assert_eq!(rims, if id == "hijab" { 0 } else { 3 }, "{id}: shoulders, hair and the black cat stand out");
            }
        }
    }

    /// Writes the icons of the program and of the bundle: cargo test -- --ignored icon
    #[test]
    #[ignore = "writes a file"]
    fn icon() {
        let mut p = Puppet::new();
        p.eval("show('smirk'); ''");
        anim_done(&mut p);
        let sizes = [16u32, 32, 48, 256];
        let images: Vec<_> = sizes.iter().map(|&n| p.render(f64::from(n) / SIZE, [0.0, 1.0, 1.0], SIZE).encode_png().unwrap()).collect();
        let (mut head, mut at) = (vec![0, 0, 1, 0, sizes.len() as u8, 0], 6 + 16 * sizes.len());
        for (n, image) in sizes.iter().zip(&images) {
            head.extend([*n as u8, *n as u8, 0, 0, 1, 0, 32, 0]); // 256 is written as 0
            head.extend((image.len() as u32).to_le_bytes());
            head.extend((at as u32).to_le_bytes());
            at += image.len();
        }
        std::fs::write("../art/farah.ico", [head, images.concat()].concat()).unwrap();
        std::fs::write("../art/icon.png", p.render(512.0 / SIZE, [0.0, 1.0, 1.0], SIZE).encode_png().unwrap()).unwrap();
    }

    fn anim_done(p: &mut Puppet) {
        p.eval("anim.t = 1; worn.t = 1; paint(); ''");
        assert!(p.redraw());
    }

    #[test]
    fn a_hard_throw_lands_inside_the_screens() {
        let mut p = Puppet::new();
        p.eval("setScreens([{ all: [0, 0, 1000, 800], work: [0, 0, 1000, 760] }, { all: [1000, 0, 2000, 800], work: [1000, 0, 2000, 800] }]); ''");
        p.call("arrive", (900.0, 300.0, 3500.0, 200.0));
        let end = run(&mut p, 0, 8000);
        assert!(!end.moving && end.pos[0] > 1000.0 && end.pos[0] <= 2000.0 - SIZE, "crossed to the second screen: {:?}", end.pos);
        p.call("arrive", (300.0, 300.0, 0.0, 3000.0));
        let end = run(&mut p, 8000, 8000);
        assert!(end.pos[1] <= 760.0 - SIZE, "stays above the taskbar: {:?}", end.pos);

        // Only a throw by hand asks to go into the browser, and it is over once she has left
        let [x, y] = end.pos.map(|v| v + 40.0);
        p.call("press", (x, y));
        for i in 1..8 {
            p.call("dragTo", (x - 60.0 * f64::from(i), y - 30.0 * f64::from(i)));
            run(&mut p, 16000 + i * 16, 16);
        }
        p.call("release", (true,));
        assert!(run(&mut p, 16200, 16).tossed);
        p.call("setOut", (false,));
        assert!(!run(&mut p, 16300, 16).visible);
        p.call("arrive", (300.0, 300.0, 2000.0, 0.0));
        let end = run(&mut p, 16400, 16);
        assert!(end.visible && !end.tossed);
    }

    #[test]
    fn the_tab_that_changes_is_the_one_she_hears() {
        let mut p = Puppet::new();
        p.call("startAt", (100.0, 100.0));
        let say = |p: &Puppet, tab: &str, mood: &str, view: &str| p.call("hear", (format!(r#"{{"tab":"{tab}","mood":"{mood}","tagged":true,"since":0,"wear":null,"view":{view}}}"#),));
        say(&p, "a", "fond", "{}");
        say(&p, "b", "smirk", "null"); // a hidden tab speaking for the first time
        assert_eq!(p.eval("shown"), "fond");
        say(&p, "b", "laughing", "null"); // its reply just ended
        say(&p, "a", "fond", "{}"); // only still there
        assert_eq!(p.eval("shown"), "laughing");
        say(&p, "claude", "curious", "null");
        assert_eq!(p.eval("shown"), "curious");
        run(&mut p, 0, 2000);
        assert_eq!(p.eval("shown"), "curious");

        // Her eyes go to the text caret, up and to the left of her here
        p.eval("page = [-600, -600, 2]; ''");
        p.call("hear", (r#"{"tab":"a","mood":"curious","tagged":true,"since":0,"wear":null,"view":{},"caret":[10,20,9e15]}"#,));
        run(&mut p, 2000, 1000);
        assert_eq!(p.eval("String(eyes.x < -0.5 && eyes.y < -0.5 && eyes.w > 0.9)"), "true");
    }

    #[test]
    fn a_waiting_reply_makes_her_skip_and_takes_the_click() {
        let mut p = Puppet::new();
        p.call("startAt", (800.0, 600.0));
        p.eval("naggedAt = Date.now(); ''");
        p.call("setNotices", (1,));
        let steps: Vec<Step> = (0..3200).step_by(16).map(|t| p.step(f64::from(t), [0.0, 0.0], 0.0).unwrap()).collect();
        let most = |of: fn(&Step) -> f64| steps.iter().map(of).fold(0.0, f64::max);
        let far = [most(|s| 600.0 - s.pos[1]), most(|s| s.pos[0] - 800.0), most(|s| 800.0 - s.pos[0]), most(|s| s.bend[0].abs())];
        assert!(far[0] > 3.0 && far[1] > 0.5 && far[2] > 0.5 && far[3] > 1.0, "up, both ways and tilted: {far:?}");
        assert!(far[0] < 10.0 && far[3] < 6.0, "a light skip: {far:?}");
        assert_eq!(p.eval("idle.id"), "call");
        run(&mut p, 3200, 1000);
        assert_eq!(p.eval("body.pos.join()"), "800,600", "back in her place");
        assert_eq!(p.eval("String(LINES.ready.includes(words()))"), "true");
        let ([x, y], picture) = p.balloon(150.0, 50.0, 1.0).unwrap();
        assert!(picture.is_some() && y + EDGE + 50.0 < 600.0 && x > 700.0, "above her: {x} {y}");
        p.call("press", (820.0, 620.0));
        p.call("release", (true,));
        assert_eq!(p.eval("String(called) + pokes"), "true0");
    }

    #[test]
    fn dinner_is_asked_once_a_night() {
        let mut p = Puppet::new();
        p.call("startAt", (800.0, 600.0));
        p.eval("Date.prototype.getHours = () => 23; satAt = Date.now() - 2 * 36e5; ''");
        run(&mut p, 0, 100);
        assert_eq!(p.eval("words()"), "", "two hours are fine");
        p.eval("satAt = Date.now() - 4 * 36e5; ''");
        run(&mut p, 100, 100);
        assert_eq!(p.eval("String(LINES.dinner.includes(words()))"), "true");
        run(&mut p, 200, 9000);
        assert_eq!(p.eval("words()"), "");
        p.call("setOut", (false,));
        p.eval("naggedAt = -Infinity; ''");
        run(&mut p, 9200, 100);
        assert_eq!(p.eval("String(LINES.dinner.includes(forPage))"), "true", "in the page, the page says it");
    }

    #[test]
    fn she_answers_a_check_for_updates() {
        let mut p = Puppet::new();
        run(&mut p, 0, 100);
        for (kind, version) in [("found", "9.9.9"), ("latest", "9.9.9"), ("failed", "")] {
            p.call("tellUpdate", (kind, version));
            assert_eq!(p.eval(&format!("String(words().length > 9 && words().includes('{version}'))")), "true", "{kind}");
        }
    }

    #[test]
    fn she_nods_to_music_only_when_free() {
        let mut p = Puppet::new();
        p.call("startAt", (800.0, 600.0));
        p.eval("saidAt = 0; Math.random = () => 0.3; nextIdle = Infinity; ''");
        p.call("setMusic", ("A very long song name that would not fit in a balloon at all", ""));
        assert_eq!(p.eval("String(nodding() && !/[{}]/.test(words()) && words().length < 70)"), "true");
        run(&mut p, 0, 200);
        assert_eq!(p.eval("String(nod > 0)"), "true");
        p.eval("shown = 'concerned'; ''");
        assert_eq!(p.eval("String(nodding())"), "false");
        p.call("setMusic", (None::<String>, None::<String>));
        assert_eq!(p.eval("String(music)"), "false");
    }

    #[test]
    fn one_click_wakes_her() {
        let mut p = Puppet::new();
        p.call("startAt", (100.0, 100.0));
        let say = |p: &Puppet, mood: &str, since: u8| p.call("hear", (format!(r#"{{"tab":"a","mood":"{mood}","tagged":true,"since":{since},"wear":null,"view":{{}}}}"#),));
        let click = |p: &Puppet| {
            p.call("press", (120.0, 120.0));
            p.call("release", (true,));
        };
        say(&p, "sleepy", 0);
        assert_eq!(p.eval("shown"), "sleepy");
        click(&p);
        assert_eq!(p.eval("shown"), "startled");
        p.eval("reaction.until = 0; ''");
        run(&mut p, 0, 2000);
        assert_eq!(p.eval("shown + pokes"), "neutral0", "awake, and it was not a poke");
        click(&p);
        assert_eq!(p.eval("shown"), "offended", "the next one is");
        p.eval("reaction.until = 0; ''");
        say(&p, "sleepy", 1);
        say(&p, "sleepy", 0);
        assert_eq!(p.eval("shown"), "sleepy", "a new sleepy reply puts her back to sleep");
    }

    #[test]
    fn knows_ramadan_and_eid() {
        let p = Puppet::new();
        let wear = |date: &str| p.eval(&format!("String(pickFor(new Date({date}), null))"));
        assert_eq!(wear("2027, 1, 8, 19"), "lantern");
        assert_eq!(wear("2027, 2, 9, 12"), "eid");
        assert_eq!(wear("2027, 2, 12, 19"), "null");
        assert_eq!(wear("2026, 11, 31, 12"), "sparkler");
        let hair = |date: &str| p.eval(&format!("settings.hair = 'official'; hairFor(new Date({date}), null)"));
        assert_eq!(hair("2027, 1, 8, 12"), "hijab", "all day in Ramadan");
        assert_eq!(hair("2027, 2, 9, 12"), "hijab");
        assert_eq!(hair("2027, 2, 12, 12"), "official");
        assert_eq!(p.eval("hairFor(new Date(2027, 5, 1), 'lantern')"), "hijab", "and with what she wears for them");
    }

    #[test]
    fn what_is_turned_off_stays_off() {
        let mut p = Puppet::new();
        p.call("startAt", (800.0, 600.0));
        let set = |p: &Puppet, off: &str| p.call("setSettings", (format!(r#"{{"off":[{off}],"birthday":320,"at":1}}"#),));
        let wear = |p: &Puppet, date: &str, sky: &str| p.eval(&format!("String(pickFor(new Date({date}), {sky}))"));
        set(&p, "");
        assert_eq!(wear(&p, "2026, 2, 20, 12", "'umbrella'"), "party");
        assert_eq!(wear(&p, "2026, 2, 18, 8", "'umbrella'"), "umbrella");
        set(&p, r#""umbrella","party""#);
        assert_eq!(wear(&p, "2026, 2, 20, 12", "null"), "frog", "the next thing for that day");
        assert_eq!(wear(&p, "2026, 2, 18, 8", "'umbrella'"), "coffee");
        assert_eq!(wear(&p, "2026, 2, 18, 8", "'storm'"), "storm");
        set(&p, r#""weather","hours","dates""#);
        assert_eq!(wear(&p, "2026, 2, 20, 8", "'storm'"), "null");
        set(&p, r#""nightcap""#);
        assert_eq!(wear(&p, "2026, 2, 18, 3", "null"), "null", "no coffee at three in the morning");

        set(&p, r#""skips","music","dinner","bubbles""#);
        p.call("setNotices", (1,));
        p.call("setMusic", ("Song", "Band"));
        p.eval("Date.prototype.getHours = () => 23; satAt = Date.now() - 4 * 36e5; Math.random = () => 0; saidAt = 0; nextIdle = Infinity; ''");
        run(&mut p, 0, 3000);
        assert_eq!(p.eval("[words(), forPage, String(nodding()), String(idle), body.pos.join(), notices].join('|')"), "||false|null|800,600|1", "only the dot");
    }
}
