//! The door between Farah and the browser script: a tiny HTTP server that only this computer can reach.
//! Web pages can reach a local port too, so every request must carry the key, which a page can neither read nor send:
//! a custom header makes the browser ask first, and this server never says yes.

use serde::{Deserialize, Serialize};
use std::io::{ErrorKind, Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, atomic::{AtomicUsize, Ordering}};
use std::time::{Duration, Instant};

pub const PORT: u16 = 32724; // FARAH on a phone keypad
const MOST: usize = 16 * 1024; // bytes in the head or the body of a request
const CROWD: usize = 32; // open connections
const HOLD: Duration = Duration::from_secs(25);
const PANEL_WAITS: Duration = Duration::from_secs(60); // for a page that still has to load

#[derive(Default)]
pub struct State {
    pub out: bool,
    /// She went out by following the user, so she also comes back with them. A throw by hand keeps her out.
    pub follows: bool,
    /// The tab the user was last in, the only one that may take her along.
    seat: String,
    /// Whether something is playing, so she nods along in the page too.
    pub music: bool,
    /// A line for her to say in the page.
    pub say: Option<String>,
    /// Tabs with a reply that the user has not seen, oldest first.
    notices: Vec<Notice>,
    /// Where she enters the page, as JSON, for the tabs that hear of it right away.
    pub entry: Option<(Instant, String)>,
    pub listeners: usize,
    /// What was turned off in the panel, as the browser last sent it.
    pub settings: Settings,
    /// Since when the panel should open in the page that asks next.
    panel: Option<Instant>,
    pub news: Vec<(&'static str, String)>,
}

/// The settings of art/puppet.js. The app never changes them, only keeps the newest.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Settings {
    off: Vec<String>,
    birthday: u32,
    /// Empty from a script older than 0.26, which means the hijab.
    #[serde(default)]
    hair: String,
    at: u64,
}

impl Settings {
    pub fn load(folder: &Path) -> Self {
        std::fs::read_to_string(folder.join("settings.json")).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
    }

    pub fn save(&self, folder: &Path) -> std::io::Result<()> {
        std::fs::write(folder.join("settings.json"), self.to_json())
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("plain fields")
    }
}

impl State {
    fn wants_panel(&self) -> bool {
        self.panel.is_some_and(|at| at.elapsed() < PANEL_WAITS)
    }
}

struct Notice {
    tab: String,
    seen: Instant,
    go: bool,
}

pub struct Link {
    pub state: Mutex<State>,
    changed: Condvar,
    key: String,
    port: u16,
    wake: Box<dyn Fn() + Send + Sync>,
}

impl Link {
    /// Fails when the port is taken, which mostly means that she is already running.
    pub fn open(key: String, port: u16, out: bool, wake: Box<dyn Fn() + Send + Sync>) -> std::io::Result<Arc<Self>> {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, port))?;
        let port = listener.local_addr()?.port();
        let link = Arc::new(Self { state: Mutex::new(State { out, follows: true, ..State::default() }), changed: Condvar::new(), key, port, wake });
        let (server, crowd) = (link.clone(), Arc::new(AtomicUsize::new(0)));
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let (link, crowd) = (server.clone(), crowd.clone());
                if crowd.fetch_add(1, Ordering::SeqCst) >= CROWD {
                    crowd.fetch_sub(1, Ordering::SeqCst);
                    continue;
                }
                std::thread::spawn(move || {
                    let _ = link.serve(stream);
                    crowd.fetch_sub(1, Ordering::SeqCst);
                });
            }
        });
        Ok(link)
    }

    pub fn set_out(&self, out: bool, entry: Option<String>) {
        let mut state = self.state.lock().unwrap();
        state.out = out;
        state.follows = false;
        state.entry = entry.map(|e| (Instant::now(), e));
        self.changed.notify_all();
    }

    /// She leaves by herself, and comes back when the user does.
    pub fn come_out(&self) {
        self.set_out(true, None);
        self.state.lock().unwrap().follows = true;
    }

    pub fn set_music(&self, music: bool) {
        self.state.lock().unwrap().music = music;
        self.changed.notify_all();
    }

    pub fn say_in_page(&self, line: String) {
        self.state.lock().unwrap().say = Some(line);
        self.changed.notify_all();
    }

    /// Asks the next page that listens to open the settings.
    pub fn ask_panel(&self) {
        self.state.lock().unwrap().panel = Some(Instant::now());
        self.changed.notify_all();
    }

    /// Whether no page has opened them yet.
    pub fn panel_waits(&self) -> bool {
        self.state.lock().unwrap().wants_panel()
    }

    /// How many replies wait. A tab that stopped asking was closed.
    pub fn notices(&self) -> usize {
        let mut state = self.state.lock().unwrap();
        state.notices.retain(|n| n.seen.elapsed() < Duration::from_secs(5));
        state.notices.iter().filter(|n| !n.go).count()
    }

    /// Calls the tab of the oldest one to the front.
    pub fn answer_notice(&self) {
        if let Some(notice) = self.state.lock().unwrap().notices.iter_mut().find(|n| !n.go) {
            notice.go = true;
        }
        self.changed.notify_all();
    }

    fn serve(&self, mut stream: TcpStream) -> std::io::Result<()> {
        stream.set_read_timeout(Some(Duration::from_secs(5)))?;
        stream.set_write_timeout(Some(Duration::from_secs(5)))?;
        let (status, body) = match read_request(&mut stream)? {
            Some(request) if self.trusts(&request) => self.answer(&request, &stream),
            Some(_) => (403, String::new()),
            None => (400, String::new()),
        };
        write!(stream, "HTTP/1.1 {status} -\r\nContent-Type: application/json\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}", body.len())
    }

    fn trusts(&self, request: &Request) -> bool {
        // The host check stops a page whose own name was pointed at this computer
        request.method == "POST" && request.header("host") == Some(&format!("127.0.0.1:{}", self.port)) && request.header("x-farah-key").is_some_and(|k| same(k, &self.key))
    }

    fn answer(&self, request: &Request, stream: &TcpStream) -> (u16, String) {
        let body = request.body.clone();
        match request.path.as_str() {
            "/hello" => (200, "{}".into()),
            "/mood" => {
                self.tell("mood", body);
                (200, "{}".into())
            }
            "/out" => {
                {
                    let mut state = self.state.lock().unwrap();
                    if state.out {
                        return (409, String::new());
                    }
                    state.out = true;
                    state.follows = false;
                    self.changed.notify_all();
                }
                self.tell("out", body);
                (200, "{}".into())
            }
            "/follow/in" => {
                {
                    let mut state = self.state.lock().unwrap();
                    let seat = tab(&body);
                    state.notices.retain(|n| n.tab != seat);
                    state.seat = seat;
                    self.changed.notify_all();
                }
                self.tell("in", body);
                (200, "{}".into())
            }
            "/follow/out" => {
                {
                    let mut state = self.state.lock().unwrap();
                    if state.out || state.seat != tab(&body) {
                        return (409, String::new());
                    }
                    state.out = true;
                    state.follows = true;
                    self.changed.notify_all();
                }
                self.tell("follow", body);
                (200, "{}".into())
            }
            "/settings" => {
                let Ok(theirs) = serde_json::from_str::<Settings>(&body) else { return (400, String::new()) };
                let mut state = self.state.lock().unwrap();
                let newer = theirs.at > state.settings.at;
                if newer {
                    state.settings = theirs;
                }
                let ours = state.settings.to_json();
                drop(state);
                if newer {
                    self.tell("settings", ours.clone());
                }
                (200, ours)
            }
            "/notice" => (200, self.hold_notice(tab(&body), stream)),
            "/wait/in" => (200, self.hold(false, json(&body)["music"] == true, stream)),
            "/wait/out" => (200, self.hold(true, json(&body)["music"] == true, stream)),
            _ => (404, String::new()),
        }
    }

    fn tell(&self, kind: &'static str, body: String) {
        let mut state = self.state.lock().unwrap();
        if state.news.len() < 64 {
            state.news.push((kind, body));
        }
        drop(state);
        (self.wake)();
    }

    /// Answers when the user goes to the tab or clicks on her, or after a while, for the tab to ask again.
    fn hold_notice(&self, tab: String, stream: &TcpStream) -> String {
        let end = Instant::now() + HOLD;
        let mut state = self.state.lock().unwrap();
        if state.notices.len() < 50 && !state.notices.iter().any(|n| n.tab == tab) {
            state.notices.push(Notice { tab: tab.clone(), seen: Instant::now(), go: false });
            (self.wake)();
        }
        loop {
            let Some(i) = state.notices.iter().position(|n| n.tab == tab) else { return r#"{"go":false,"keep":false}"#.into() };
            if state.notices[i].go {
                state.notices.remove(i);
                return r#"{"go":true,"keep":false}"#.into();
            }
            if !is_open(stream) {
                state.notices.remove(i);
                return String::new();
            }
            state.notices[i].seen = Instant::now();
            if Instant::now() > end {
                return r#"{"go":false,"keep":true}"#.into();
            }
            state = self.changed.wait_timeout(state, Duration::from_millis(300)).unwrap().0;
        }
    }

    /// Answers when something is no longer as the page believes, or after a while.
    fn hold(&self, believed: bool, music: bool, stream: &TcpStream) -> String {
        let end = Instant::now() + HOLD;
        let mut state = self.state.lock().unwrap();
        state.listeners += 1;
        while state.out == believed && state.music == music && (state.out || state.say.is_none()) && !state.wants_panel() && Instant::now() < end && is_open(stream) {
            state = self.changed.wait_timeout(state, Duration::from_millis(300)).unwrap().0;
        }
        state.listeners -= 1;
        let say = if state.out { None } else { state.say.take() };
        // A page that is gone can't open it
        let panel = state.wants_panel() && is_open(stream);
        if panel {
            state.panel = None;
        }
        let entry = state.entry.as_ref().filter(|(at, _)| state.out != believed && at.elapsed() < Duration::from_secs(2));
        format!(r#"{{"out":{},"at":{},"music":{},"say":{},"panel":{panel}}}"#, state.out, entry.map_or("null", |(_, e)| e), state.music, serde_json::json!(say))
    }
}

fn json(body: &str) -> serde_json::Value {
    serde_json::from_str(body).unwrap_or_default()
}

fn tab(body: &str) -> String {
    json(body)["tab"].as_str().unwrap_or_default().to_owned()
}

fn is_open(stream: &TcpStream) -> bool {
    let _ = stream.set_nonblocking(true);
    let open = match stream.peek(&mut [0]) {
        Ok(n) => n > 0,
        Err(e) => e.kind() == ErrorKind::WouldBlock,
    };
    let _ = stream.set_nonblocking(false);
    open
}

/// Compares without telling by the time it takes how much was right.
fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

struct Request {
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    body: String,
}

impl Request {
    fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(n, _)| n == name).map(|(_, v)| v.as_str())
    }
}

fn read_request(stream: &mut TcpStream) -> std::io::Result<Option<Request>> {
    let (mut data, mut chunk) = (Vec::new(), [0; 2048]);
    let end = loop {
        if let Some(i) = data.windows(4).position(|w| w == b"\r\n\r\n") {
            break i;
        }
        let n = stream.read(&mut chunk)?;
        if n == 0 || data.len() > MOST {
            return Ok(None);
        }
        data.extend_from_slice(&chunk[..n]);
    };
    let head = String::from_utf8_lossy(&data[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or_default().split(' ');
    let headers: Vec<_> = lines.filter_map(|l| l.split_once(':')).map(|(n, v)| (n.trim().to_ascii_lowercase(), v.trim().to_owned())).collect();
    let mut request = Request { method: first.next().unwrap_or_default().into(), path: first.next().unwrap_or_default().into(), headers, body: String::new() };
    let length = request.header("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
    if length > MOST {
        return Ok(None);
    }
    let mut body = data.split_off(end + 4);
    while body.len() < length {
        let n = stream.read(&mut chunk)?;
        if n == 0 {
            return Ok(None);
        }
        body.extend_from_slice(&chunk[..n]);
    }
    request.body = String::from_utf8_lossy(&body).into_owned();
    Ok(Some(request))
}

/// Sends one request to the running app, for `farah --mcp`.
pub fn post(port: u16, key: &str, path: &str, body: &str) -> std::io::Result<bool> {
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port))?;
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    write!(stream, "POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nX-Farah-Key: {key}\r\nContent-Length: {}\r\n\r\n{body}", body.len())?;
    let mut answer = String::new();
    stream.read_to_string(&mut answer)?;
    Ok(answer.starts_with("HTTP/1.1 200"))
}

/// The folder where the key lives, private to this Windows user. Not in AppData, because Windows gives packaged apps,
/// such as Claude, a separate copy of that one, and `farah --mcp` would find another key there.
pub fn folder() -> PathBuf {
    std::env::home_dir().unwrap_or_else(std::env::temp_dir).join(".farah")
}

/// Reads the key, or makes one the first time.
pub fn key(folder: &Path) -> std::io::Result<String> {
    let file = folder.join("key");
    if let Ok(key) = std::fs::read_to_string(&file) {
        if key.len() == 32 && key.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Ok(key);
        }
    }
    let mut bytes = [0u8; 16];
    getrandom::fill(&mut bytes).map_err(std::io::Error::other)?;
    let key: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    std::fs::create_dir_all(folder)?;
    std::fs::write(&file, &key)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: &str = "0123456789abcdef0123456789abcdef";

    fn send(port: u16, text: &str) -> String {
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        s.write_all(text.as_bytes()).unwrap();
        let mut answer = String::new();
        s.read_to_string(&mut answer).unwrap();
        answer
    }

    #[test]
    fn only_the_key_opens_the_door() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let p = link.port;
        assert!(post(p, KEY, "/hello", "{}").unwrap());
        assert!(!post(p, "0123456789abcdef0123456789abcdee", "/hello", "{}").unwrap());
        assert!(!post(p, "", "/mood", "{}").unwrap());
        let ok = format!("X-Farah-Key: {KEY}\r\n\r\n");
        for (name, text) in [
            ("no key", format!("POST /mood HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\n\r\n")),
            ("another host", format!("POST /mood HTTP/1.1\r\nHost: evil.example:{p}\r\n{ok}")),
            ("a page asking first", format!("OPTIONS /mood HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nOrigin: https://evil.example\r\nAccess-Control-Request-Headers: x-farah-key\r\n\r\n")),
            ("a plain visit", format!("GET /mood HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\n{ok}")),
        ] {
            let answer = send(p, &text);
            assert!(answer.starts_with("HTTP/1.1 403") && !answer.to_lowercase().contains("access-control"), "{name}: {answer}");
        }
        assert!(send(p, &format!("POST /mood HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nContent-Length: 99999999\r\n{ok}")).starts_with("HTTP/1.1 400"));
        assert!(link.state.lock().unwrap().news.is_empty());
    }

    #[test]
    fn she_is_in_one_place_and_the_page_hears_of_it() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let p = link.port;
        assert!(post(p, KEY, "/out", r#"{"x":1}"#).unwrap());
        assert!(!post(p, KEY, "/out", "{}").unwrap(), "a second window can't throw her too");
        assert_eq!(link.state.lock().unwrap().news, [("out", r#"{"x":1}"#.to_owned())]);
        let ask = |path: &str| send(p, &format!("POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nX-Farah-Key: {KEY}\r\n\r\n"));
        assert!(ask("/wait/in").ends_with(r#"{"out":true,"at":null,"music":false,"say":null,"panel":false}"#));
        let home = link.clone();
        std::thread::spawn(move || {
            while home.state.lock().unwrap().listeners == 0 {
                std::thread::sleep(Duration::from_millis(5));
            }
            home.set_out(false, Some(r#"{"x":5}"#.into()));
        });
        assert!(ask("/wait/out").ends_with(r#"{"out":false,"at":{"x":5},"music":false,"say":null,"panel":false}"#));
        assert_eq!(link.state.lock().unwrap().listeners, 0);
    }

    #[test]
    fn the_newest_settings_win() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let p = link.port;
        let send = move |body: &str| send(p, &format!("POST /settings HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nX-Farah-Key: {KEY}\r\nContent-Length: {}\r\n\r\n{body}", body.len()));
        let new = r#"{"off":["weather"],"birthday":320,"hair":"pencil","at":5}"#;
        assert!(send(new).ends_with(new));
        assert!(send(r#"{"off":[],"birthday":0,"at":0}"#).ends_with(new), "a browser that knows less learns them");
        assert!(send(r#"{"off":"all"}"#).starts_with("HTTP/1.1 400"));
        assert_eq!(link.state.lock().unwrap().news, [("settings", new.to_owned())]);

        let folder = std::env::temp_dir().join(format!("farah-settings-{}", std::process::id()));
        assert_eq!(Settings::load(&folder), Settings::default());
        std::fs::create_dir_all(&folder).unwrap();
        let settings = link.state.lock().unwrap().settings.clone();
        settings.save(&folder).unwrap();
        assert_eq!(Settings::load(&folder), settings);
        std::fs::write(folder.join("settings.json"), "{").unwrap();
        assert_eq!(Settings::load(&folder), Settings::default());
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn one_page_opens_the_panel() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let p = link.port;
        let ask = move || send(p, &format!("POST /wait/in HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nX-Farah-Key: {KEY}\r\n\r\n"));
        link.ask_panel();
        assert!(link.panel_waits());
        assert!(ask().ends_with(r#""panel":true}"#));
        assert!(!link.panel_waits());
    }

    #[test]
    fn only_the_tab_you_were_in_takes_her_along() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let ask = |path: &str, tab: &str| post(link.port, KEY, path, &format!(r#"{{"tab":"{tab}"}}"#)).unwrap();
        let state = || { let s = link.state.lock().unwrap(); (s.out, s.follows) };
        assert!(ask("/follow/in", "a") && ask("/follow/in", "b"));
        assert!(!ask("/follow/out", "a"), "you went from a to b, not away");
        assert!(ask("/follow/out", "b"));
        assert_eq!(state(), (true, true));
        link.set_out(false, None);
        assert!(ask("/out", "b"));
        assert_eq!(state(), (true, false), "thrown by hand, she stays");
        assert!(!ask("/follow/out", "b"));
        assert_eq!(state(), (true, false));
    }

    #[test]
    fn a_reply_waits_until_you_come() {
        let link = Link::open(KEY.into(), 0, true, Box::new(|| {})).unwrap();
        let p = link.port;
        let request = move |path: &str, body: &str| send(p, &format!("POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{p}\r\nX-Farah-Key: {KEY}\r\nContent-Length: {}\r\n\r\n{body}", body.len()));
        let until = |n| assert!((0..200).any(|_| { std::thread::sleep(Duration::from_millis(10)); link.notices() == n }));
        let ask = |tab: &'static str| std::thread::spawn(move || request("/notice", &format!(r#"{{"tab":"{tab}"}}"#)));
        let (a, b) = (ask("a"), { until(1); ask("b") });
        until(2);
        link.answer_notice();
        assert!(a.join().unwrap().ends_with(r#"{"go":true,"keep":false}"#), "the oldest is called first");
        assert_eq!(link.notices(), 1);
        request("/follow/in", r#"{"tab":"b"}"#);
        assert!(b.join().unwrap().ends_with(r#"{"go":false,"keep":false}"#), "you went there yourself");
        assert_eq!(link.notices(), 0);
    }

    #[test]
    fn a_tab_that_left_no_longer_counts() {
        let link = Link::open(KEY.into(), 0, false, Box::new(|| {})).unwrap();
        let mut s = TcpStream::connect((Ipv4Addr::LOCALHOST, link.port)).unwrap();
        write!(s, "POST /wait/in HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nX-Farah-Key: {KEY}\r\n\r\n", link.port).unwrap();
        let wait = |n| (0..200).any(|_| { std::thread::sleep(Duration::from_millis(10)); link.state.lock().unwrap().listeners == n });
        assert!(wait(1));
        drop(s);
        assert!(wait(0));
    }

    #[test]
    fn the_key_is_made_once() {
        let folder = std::env::temp_dir().join(format!("farah-test-{}", std::process::id()));
        let first = key(&folder).unwrap();
        assert_eq!((first.len(), key(&folder).unwrap()), (32, first));
        std::fs::remove_dir_all(folder).unwrap();
    }
}
