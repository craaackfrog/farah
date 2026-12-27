//! Her window: borderless, see-through, above the others, and never taking the keyboard. Plus the icon by the clock.

use crate::link::{self, Link};
use crate::music::{self, Track};
use crate::puppet::{EDGE, Puppet, ROOM, SIZE};
use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::mem::{size_of, zeroed};
use std::ptr::{null, null_mut};
use std::sync::{Arc, Mutex};
use std::time::Instant;
use tiny_skia::Pixmap;
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::{Dwm::*, Gdi::*};
use windows_sys::Win32::System::DataExchange::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Memory::*;
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::HiDpi::*;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
use windows_sys::Win32::UI::Shell::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

const TRAY: u32 = WM_APP + 1;
const NEWS: u32 = WM_APP + 2;
const UNICODE_TEXT: u32 = 13;
const EM_SETSEL: u32 = 0xB1;
const EM_SETLIMITTEXT: u32 = 0xC5;
const IVORY: u32 = 0x00F5_F9FA; // blue first, as Windows writes colors
const INK: u32 = 0x0013_1414;
const WRITE_KEY: u32 = b'F' as u32; // with Ctrl and Alt
const WRITE_BOX: [f64; 2] = [320.0, 112.0];
const PAD: [f64; 2] = [18.0, 11.0]; // from the box of the balloon to its text
const DRAFT_WAIT: u128 = 45_000; // ms for the new chat to take the text

enum Event {
    Down,
    Move,
    Up,
    Lost,
    Menu,
    TrayGone,
    Write,
    Send,
    StopWriting,
    WriterLeft,
}

thread_local! {
    // The window procedure only takes notes, so the menu and the drag can't call back into the middle of a step
    static EVENTS: RefCell<Vec<Event>> = const { RefCell::new(Vec::new()) };
    static TASKBAR_CREATED: Cell<u32> = const { Cell::new(0) };
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn complain(text: &str) {
    unsafe { MessageBoxW(null_mut(), wide(text).as_ptr(), wide("Farah").as_ptr(), MB_OK | MB_ICONINFORMATION) };
}

unsafe extern "system" fn procedure(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    let note = |event| EVENTS.with_borrow_mut(|e| e.push(event));
    match message {
        WM_LBUTTONDOWN => {
            note(Event::Down);
            unsafe { SetCapture(window) };
        }
        WM_LBUTTONUP => {
            note(Event::Up);
            unsafe { ReleaseCapture() };
        }
        WM_CAPTURECHANGED => note(Event::Lost),
        WM_MOUSEMOVE => note(Event::Move),
        WM_RBUTTONUP => note(Event::Menu),
        TRAY if matches!(l as u32, WM_RBUTTONUP | WM_LBUTTONUP) => note(Event::Menu),
        WM_MOUSEACTIVATE => return MA_NOACTIVATE as LRESULT,
        WM_SETCURSOR => unsafe {
            SetCursor(LoadCursorW(null_mut(), IDC_HAND));
            return 1;
        },
        WM_HOTKEY => note(Event::Write),
        WM_CLOSE | WM_DESTROY => unsafe { PostQuitMessage(0) },
        m if m != 0 && m == TASKBAR_CREATED.get() => note(Event::TrayGone),
        _ => return unsafe { DefWindowProcW(window, message, w, l) },
    }
    0
}

/// The window that holds the text field, over the balloon.
unsafe extern "system" fn write_procedure(window: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match message {
        WM_CTLCOLOREDIT => unsafe {
            SetBkColor(w as HDC, IVORY);
            SetTextColor(w as HDC, INK);
            GetClassLongPtrW(window, GCLP_HBRBACKGROUND) as LRESULT
        },
        WM_ACTIVATE if w & 0xFFFF == WA_INACTIVE as usize => {
            EVENTS.with_borrow_mut(|e| e.push(Event::WriterLeft));
            0
        }
        WM_CLOSE => 0,
        _ => unsafe { DefWindowProcW(window, message, w, l) },
    }
}

/// The page of the linked browser on the screen: the corner where it starts and the screen pixels in each of its own.
#[derive(Clone, Copy, PartialEq)]
struct Page {
    x: f64,
    y: f64,
    dpr: f64,
}

/// The browser window she came from, and the size of the page in it.
struct Home {
    window: HWND,
    width: f64,
    height: f64,
    dpr: f64,
}

impl Home {
    fn page(&self) -> Option<Page> {
        unsafe {
            if IsWindowVisible(self.window) == 0 || IsIconic(self.window) != 0 {
                return None;
            }
            // The page fills the browser's window from the bottom left
            let r = frame_of(self.window)?;
            Some(Page { x: r.left as f64, y: r.bottom as f64 - self.height * self.dpr, dpr: self.dpr })
        }
    }
}

/// The window's edges without its invisible shadow.
fn frame_of(window: HWND) -> Option<RECT> {
    unsafe {
        let mut r: RECT = zeroed();
        let ok = DwmGetWindowAttribute(window, DWMWA_EXTENDED_FRAME_BOUNDS as u32, (&raw mut r).cast(), size_of::<RECT>() as u32) == 0 || GetWindowRect(window, &mut r) != 0;
        ok.then_some(r)
    }
}

struct App {
    window: HWND,
    balloon: HWND,
    writer: HWND,
    field: HWND,
    font: HFONT,
    words: String,
    words_box: [f64; 2],
    writing: bool,
    field_at: [i32; 4],
    sent: Option<Instant>,
    notices: usize,
    track: Arc<Mutex<Track>>,
    heard: Track,
    puppet: Puppet,
    link: Arc<Link>,
    key: String,
    scale: f64,
    icon: HICON,
    home: Option<Home>,
    page: Option<Page>,
    screens: String,
    shown: bool,
    bend: [f64; 3],
    pos: [f64; 2],
    start: Instant,
    looked: Instant,
    follow: bool,
    /// Since when no page shows her, while she is in the browser.
    lost: Option<Instant>,
}

pub fn run() {
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let key = match link::key(&link::folder()) {
            Ok(key) => key,
            Err(e) => return complain(&format!("The link code can't be saved in {}: {e}", link::folder().display())),
        };
        let thread = GetCurrentThreadId();
        let wake = Box::new(move || {
            PostThreadMessageW(thread, NEWS, 0, 0);
        });
        let Ok(link) = Link::open(key.clone(), link::PORT, true, wake) else {
            return complain(&format!("Farah is already open: look for her by the clock. If she is not there, another program is using port {}.", link::PORT));
        };

        TASKBAR_CREATED.set(RegisterWindowMessageW(wide("TaskbarCreated").as_ptr()));
        let (class, instance) = (wide("FarahWindow"), GetModuleHandleW(null()));
        RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(procedure), hInstance: instance, lpszClassName: class.as_ptr(), ..zeroed() });
        let write_class = wide("FarahWriter");
        RegisterClassW(&WNDCLASSW { lpfnWndProc: Some(write_procedure), hInstance: instance, lpszClassName: write_class.as_ptr(), hbrBackground: CreateSolidBrush(IVORY), ..zeroed() });
        let create = |ex, class: &[u16], style, parent| CreateWindowExW(ex, class.as_ptr(), wide("Farah").as_ptr(), style, 0, 0, 1, 1, parent, null_mut(), instance, null());
        let above = WS_EX_TOPMOST | WS_EX_TOOLWINDOW;
        let window = create(WS_EX_LAYERED | WS_EX_NOACTIVATE | above, &class, WS_POPUP, null_mut());
        let balloon = create(WS_EX_LAYERED | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | above, &class, WS_POPUP, null_mut());
        let writer = create(above, &write_class, WS_POPUP, null_mut());
        let field = create(0, &wide("EDIT"), WS_CHILD | WS_VISIBLE | (ES_MULTILINE | ES_AUTOVSCROLL) as u32, writer);
        SetWindowTextW(field, wide("").as_ptr());
        if window.is_null() {
            return complain("Windows did not let Farah open her window.");
        }
        let now = Instant::now();
        let scale = GetDpiForSystem() as f64 / 96.0;
        // The page falls back to Georgia too
        let font = CreateFontW(-(16.0 * scale).round() as i32, 0, 0, 0, FW_MEDIUM as i32, 0, 0, 0, DEFAULT_CHARSET as u32, 0, 0, ANTIALIASED_QUALITY as u32, 0, wide("Georgia").as_ptr());
        SendMessageW(field, WM_SETFONT, font as WPARAM, 0);
        SendMessageW(field, EM_SETLIMITTEXT, 8000, 0);
        RegisterHotKey(window, 1, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, WRITE_KEY); // if another app has it, the menu still works
        let mut app = App {
            window,
            balloon,
            writer,
            field,
            font,
            words: String::new(),
            words_box: [0.0; 2],
            writing: false,
            field_at: [0; 4],
            sent: None,
            notices: 0,
            track: music::listen(),
            heard: None,
            puppet: Puppet::new(),
            link,
            key,
            scale,
            icon: null_mut(),
            home: None,
            page: None,
            screens: String::new(),
            shown: false,
            bend: [0.0, 1.0, 1.0],
            pos: [0.0; 2],
            start: now,
            looked: now,
            follow: false,
            lost: None,
        };
        app.look_around();
        // She starts above the clock
        let mut work: RECT = zeroed();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, (&raw mut work).cast(), 0);
        app.puppet.call("startAt", (work.right as f64 / app.scale - SIZE - 24.0, work.bottom as f64 / app.scale - SIZE - 16.0));
        app.puppet.redraw();
        app.icon = icon(&app.puppet.render(32.0 * app.scale / SIZE, [0.0, 1.0, 1.0], SIZE));
        app.tray(NIM_ADD);
        app.live();
        app.tray(NIM_DELETE);
    }
}

impl App {
    fn live(&mut self) {
        loop {
            unsafe {
                let mut message: MSG = zeroed();
                while PeekMessageW(&mut message, null_mut(), 0, 0, PM_REMOVE) != 0 {
                    if message.message == WM_QUIT {
                        return;
                    }
                    if !self.writer_takes(&message) {
                        TranslateMessage(&message);
                        DispatchMessageW(&message);
                    }
                }
            }
            for event in EVENTS.take() {
                if !self.handle(event) {
                    return;
                }
            }
            let news = std::mem::take(&mut self.link.state.lock().unwrap().news);
            for (kind, body) in news {
                self.hear(kind, &body);
            }
            let notices = self.link.notices();
            if notices != self.notices {
                self.notices = notices;
                self.puppet.call("setNotices", (notices as i32,));
            }
            if self.looked.elapsed().as_millis() > 1000 {
                self.look_around();
            }
            let moving = self.step();
            self.speak();
            unsafe {
                // While she moves, keep pace with the screen. At rest, sleep until something happens or the next step is due.
                if !moving || DwmFlush() != 0 {
                    let wait = if moving { 8 } else if self.shown || self.writing || !self.words.is_empty() { 33 } else { 1000 };
                    MsgWaitForMultipleObjectsEx(0, null(), wait, QS_ALLINPUT, MWMO_INPUTAVAILABLE);
                }
            }
        }
    }

    fn cursor(&self) -> [f64; 2] {
        let mut p = POINT { x: 0, y: 0 };
        unsafe { GetCursorPos(&mut p) };
        [p.x as f64 / self.scale, p.y as f64 / self.scale]
    }

    /// Returns false when it is time to go.
    fn handle(&mut self, event: Event) -> bool {
        let [x, y] = self.cursor();
        match event {
            Event::Down => self.puppet.call("press", (x, y)),
            Event::Move => {
                self.puppet.call("strokeTo", (x, y));
                self.puppet.call("dragTo", (x, y));
            }
            Event::Up => {
                self.puppet.call("release", (true,));
                if self.puppet.eval("(() => { const c = called; called = false; return String(c); })()") == "true" {
                    self.go_to_reply();
                }
            }
            Event::Write if self.writing => self.stop_writing(),
            Event::Write => self.write(),
            Event::Send => self.send(),
            Event::StopWriting => self.stop_writing(),
            // Only if the keyboard is really elsewhere by now
            Event::WriterLeft if unsafe { GetForegroundWindow() } == self.writer => {}
            Event::WriterLeft => self.stop_writing(),
            Event::Lost => self.puppet.call("release", (false,)),
            Event::TrayGone => self.tray(NIM_ADD),
            Event::Menu => return self.menu(),
        }
        true
    }

    fn hear(&mut self, kind: &str, body: &str) {
        let Ok(news) = serde_json::from_str::<serde_json::Value>(body) else { return };
        let number = |v: &serde_json::Value| v.as_f64().unwrap_or(0.0);
        let view = &news["view"];
        // The page only sends its size while it has the keyboard, so the window in front is the browser
        if view.is_object() && number(&view["dpr"]) > 0.0 {
            let window = unsafe { GetForegroundWindow() };
            self.home = (!window.is_null()).then(|| Home { window, width: number(&view["w"]), height: number(&view["h"]), dpr: number(&view["dpr"]) });
            self.find_page();
        }
        if kind == "mood" {
            return self.puppet.call("hear", (body,));
        }
        if kind == "in" {
            self.follow = news["follow"] == true;
            let coming = { let state = self.link.state.lock().unwrap(); state.out && state.follows };
            if coming && news["follow"] == true {
                let from = self.page.map(|page| {
                    let [x, y] = self.in_page(page, self.pos);
                    serde_json::json!({ "from": true, "x": x, "y": y })
                });
                self.go_home(from);
            }
            return;
        }
        if kind == "follow" {
            self.find_page();
            self.puppet.call("forget", ());
        }
        if let Some(page) = self.page {
            // Her corner is measured from the page, in its pixels. Keep her middle where it was, as her size may differ.
            let k = page.dpr / self.scale;
            let at = |origin: f64, v: &serde_json::Value| origin / self.scale + (number(v) + SIZE / 2.0) * k - SIZE / 2.0;
            let (x, y) = (at(page.x, &news["x"]), at(page.y, &news["y"]));
            if kind == "follow" {
                return self.puppet.call("hop", (x, y));
            }
            self.puppet.call("arrive", (x, y, number(&news["vx"]) * k, number(&news["vy"]) * k));
        } else {
            self.puppet.call("setOut", (true,));
        }
    }

    /// Her corner in the page's own pixels, when it is at `pos` on the desktop.
    fn in_page(&self, page: Page, [x, y]: [f64; 2]) -> [f64; 2] {
        let at = |v: f64, origin: f64| ((v + SIZE / 2.0) * self.scale - origin) / page.dpr - SIZE / 2.0;
        [at(x, page.x), at(y, page.y)]
    }

    fn find_page(&mut self) {
        let page = self.home.as_ref().and_then(Home::page);
        if page != self.page {
            self.page = page;
            let code = page.map_or("null".into(), |p| format!("[{}, {}, {}]", p.x / self.scale, p.y / self.scale, p.dpr / self.scale));
            self.puppet.eval(&format!("page = {code}; ''"));
        }
    }

    /// Things that change now and then: the screens, the browser's place, and whether something fills the screen.
    fn look_around(&mut self) {
        self.looked = Instant::now();
        self.find_page();
        let track = self.track.lock().unwrap().clone();
        if track != self.heard {
            self.link.set_music(track.is_some());
            self.puppet.call("setMusic", (track.as_ref().map(|t| t.0.clone()), track.as_ref().map(|t| t.1.clone())));
            self.heard = track;
        }
        let line = self.puppet.eval("(() => { const l = forPage; forPage = ''; return l; })()");
        if !line.is_empty() {
            self.link.say_in_page(line);
        }
        self.check_draft();
        self.check_browser();
        let mut screens: Vec<String> = Vec::new();
        unsafe {
            EnumDisplayMonitors(null_mut(), null(), Some(note_screen), (&raw mut screens) as LPARAM);
            let screens = format!("setScreens([{}].map((s) => ({{ all: s.slice(0, 4).map((v) => v / {k}), work: s.slice(4).map((v) => v / {k}) }}))); ''", screens.join(","), k = self.scale);
            if screens != self.screens {
                self.puppet.eval(&screens);
                self.screens = screens;
            }
            // Films, games and presentations have their screen to themselves
            let mut state: QUERY_USER_NOTIFICATION_STATE = 0;
            let full = SHQueryUserNotificationState(&mut state) == 0 && matches!(state, QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE);
            let here = POINT { x: ((self.pos[0] + SIZE / 2.0) * self.scale) as i32, y: ((self.pos[1] + SIZE / 2.0) * self.scale) as i32 };
            let front = GetForegroundWindow();
            let elsewhere = state != QUNS_PRESENTATION_MODE && !front.is_null() && MonitorFromWindow(front, MONITOR_DEFAULTTONEAREST) != MonitorFromPoint(here, MONITOR_DEFAULTTONEAREST);
            let busy = full && !elsewhere;
            self.puppet.eval(&format!("covered = {busy}; ''"));
            if self.shown {
                SetWindowPos(self.window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
            }
        }
    }

    /// Moves her one step along and shows it. Returns whether she is in motion.
    fn step(&mut self) -> bool {
        let idle = unsafe {
            let mut last = LASTINPUTINFO { cbSize: size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
            if GetLastInputInfo(&mut last) == 0 { 0 } else { GetTickCount().wrapping_sub(last.dwTime) }
        };
        let now = self.start.elapsed().as_secs_f64() * 1000.0;
        let Some(step) = self.puppet.step(now, self.cursor(), f64::from(idle)) else { return false };
        if !step.visible {
            if self.shown {
                unsafe { ShowWindow(self.window, SW_HIDE) };
                self.shown = false;
            }
            return false;
        }
        let redraw = self.puppet.redraw() || step.bend != self.bend || !self.shown;
        self.bend = step.bend;
        self.pos = step.pos;
        let corner = step.pos.map(|v| ((v + (SIZE - ROOM) / 2.0) * self.scale).round() as i32);
        if redraw {
            let picture = self.puppet.render(self.scale, step.bend, ROOM);
            put(self.window, corner, Some(&picture));
        } else {
            put(self.window, corner, None);
        }
        if !self.shown {
            unsafe { ShowWindow(self.window, SW_SHOWNOACTIVATE) };
            self.shown = true;
        }
        if step.tossed {
            self.enter_browser(step.pos, step.speed);
        }
        step.moving
    }

    /// Shows what she says, or the balloon to write in, beside her.
    fn speak(&mut self) {
        let words = if self.writing { String::new() } else { self.puppet.ask("words", ()).unwrap_or_default() };
        if words != self.words {
            if !words.is_empty() {
                self.words_box = self.measure(&words);
                self.puppet.eval("balloonKey = ''");
            }
            self.words = words;
        }
        if self.words.is_empty() && !self.writing {
            unsafe { ShowWindow(self.balloon, SW_HIDE) };
            return;
        }
        let [w, h] = if self.writing { WRITE_BOX } else { self.words_box };
        let Some((corner, mut picture)) = self.puppet.balloon(w, h, self.scale) else { return };
        if let Some(picture) = &mut picture {
            let r = [EDGE + PAD[0], EDGE + PAD[1], w - 2.0 * PAD[0], h - 2.0 * PAD[1]].map(|v| (v * self.scale).round() as i32);
            if self.writing {
                cut_out(picture, r);
            } else {
                write_words(picture, &self.words, self.font, r);
            }
        }
        let at = corner.map(|v| (v * self.scale).round() as i32);
        put(self.balloon, at, picture.as_ref());
        unsafe {
            if IsWindowVisible(self.balloon) == 0 {
                ShowWindow(self.balloon, SW_SHOWNOACTIVATE);
            }
            if self.writing {
                let [x, y, w, h] = [corner[0] + EDGE + PAD[0], corner[1] + EDGE + PAD[1], w - 2.0 * PAD[0], h - 2.0 * PAD[1]].map(|v| (v * self.scale).round() as i32);
                if self.field_at != [x, y, w, h] {
                    self.field_at = [x, y, w, h];
                    SetWindowPos(self.writer, HWND_TOPMOST, x, y, w, h, SWP_NOACTIVATE);
                    SetWindowPos(self.field, null_mut(), 0, 0, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
                }
            }
        }
    }

    /// The box that fits the words, with lines of about the same length.
    fn measure(&self, words: &str) -> [f64; 2] {
        let size = |width: i32| unsafe {
            let screen = GetDC(null_mut());
            let before = SelectObject(screen, self.font);
            let mut r = RECT { left: 0, top: 0, right: width, bottom: 0 };
            DrawTextW(screen, wide(words).as_ptr(), -1, &mut r, DT_CALCRECT | DT_WORDBREAK | DT_NOPREFIX);
            SelectObject(screen, before);
            ReleaseDC(null_mut(), screen);
            [r.right, r.bottom]
        };
        let step = (4.0 * self.scale) as i32;
        let mut width = (180.0 * self.scale) as i32;
        let [mut w, h] = size(width);
        while width > 60 {
            width -= step;
            let [narrower, taller] = size(width);
            if taller != h || narrower > width {
                break;
            }
            w = narrower;
        }
        // A pixel to spare, or the last word may wrap when it is drawn
        [(w + 2) as f64 / self.scale + 2.0 * PAD[0], h as f64 / self.scale + 2.0 * PAD[1]]
    }

    // ---------- Writing to Claude from anywhere ----------

    fn write(&mut self) {
        self.writing = true;
        self.field_at = [0; 4];
        self.puppet.eval("writing = true; balloonKey = ''");
        self.speak();
        unsafe {
            ShowWindow(self.writer, SW_SHOW);
            SetForegroundWindow(self.writer);
            SetFocus(self.field);
        }
    }

    /// The text stays in the field for next time.
    fn stop_writing(&mut self) {
        if self.writing {
            self.writing = false;
            self.puppet.eval("writing = false; ''");
            unsafe { ShowWindow(self.writer, SW_HIDE) };
        }
    }

    /// Enter sends, Shift+Enter starts a line, Esc closes.
    fn writer_takes(&self, message: &MSG) -> bool {
        if message.hwnd != self.field || message.message != WM_KEYDOWN {
            return false;
        }
        let held = |key: VIRTUAL_KEY| unsafe { GetKeyState(i32::from(key)) } < 0;
        match message.wParam as VIRTUAL_KEY {
            VK_RETURN if !held(VK_SHIFT) => EVENTS.with_borrow_mut(|e| e.push(Event::Send)),
            VK_ESCAPE => EVENTS.with_borrow_mut(|e| e.push(Event::StopWriting)),
            VK_A if held(VK_CONTROL) => unsafe {
                SendMessageW(self.field, EM_SETSEL, 0, -1);
            },
            _ => return false,
        }
        true
    }

    /// Opens a new chat, which takes the text through the link. It is never in the address, and never sent by itself.
    fn send(&mut self) {
        let text = unsafe {
            let mut buffer = vec![0u16; GetWindowTextLengthW(self.field) as usize + 1];
            let n = GetWindowTextW(self.field, buffer.as_mut_ptr(), buffer.len() as i32);
            String::from_utf16_lossy(&buffer[..n as usize]).replace("\r\n", "\n")
        };
        if !text.trim().is_empty() {
            self.link.state.lock().unwrap().draft = Some(text.trim().to_owned());
            self.sent = Some(Instant::now());
            unsafe { ShellExecuteW(null_mut(), wide("open").as_ptr(), wide("https://claude.ai/new").as_ptr(), null(), null(), SW_SHOWNORMAL) };
        }
        self.stop_writing();
    }

    fn check_draft(&mut self) {
        let Some(sent) = self.sent else { return };
        let mut state = self.link.state.lock().unwrap();
        if state.draft.is_none() {
            self.sent = None;
            unsafe { SetWindowTextW(self.field, wide("").as_ptr()) };
        } else if sent.elapsed().as_millis() > DRAFT_WAIT {
            state.draft = None;
            self.sent = None;
            self.puppet.eval("say(lineFor('lost'), 9000); ''");
        }
    }

    /// The browser was closed with her inside: she comes out.
    fn check_browser(&mut self) {
        let alone = { let state = self.link.state.lock().unwrap(); self.follow && !state.out && state.listeners == 0 };
        if !alone {
            self.lost = None;
        } else if self.lost.get_or_insert_with(Instant::now).elapsed().as_secs() >= 6 {
            self.lost = None;
            self.link.come_out();
            self.puppet.call("forget", ());
            self.puppet.call("setOut", (true,));
        }
    }

    /// Brings the browser forward and asks the tab with the oldest reply to show itself.
    fn go_to_reply(&mut self) {
        unsafe {
            AllowSetForegroundWindow(ASFW_ANY);
            if let Some(home) = self.home.as_ref().filter(|h| IsWindow(h.window) != 0) {
                if IsIconic(home.window) != 0 {
                    ShowWindow(home.window, SW_RESTORE);
                }
                SetForegroundWindow(home.window);
            }
        }
        self.link.answer_notice();
    }

    /// Thrown hard over the browser, she goes in, if a page there is ready to catch her.
    fn enter_browser(&mut self, [x, y]: [f64; 2], [vx, vy]: [f64; 2]) {
        self.find_page();
        let (Some(home), Some(page)) = (&self.home, self.page) else { return };
        let middle = [(x + SIZE / 2.0) * self.scale, (y + SIZE / 2.0) * self.scale];
        let corner = self.in_page(page, [x, y]);
        let inside = corner.map(|v| v + SIZE / 2.0);
        let hit = inside[0] >= 0.0 && inside[0] < home.width && inside[1] >= 0.0 && inside[1] < home.height;
        if !hit || self.link.state.lock().unwrap().listeners == 0 || window_under(self.window, middle) != home.window {
            return;
        }
        let k = self.scale / page.dpr;
        let entry = serde_json::json!({ "x": corner[0], "y": corner[1], "vx": vx * k, "vy": vy * k });
        self.go_home(Some(entry));
    }

    fn go_home(&mut self, entry: Option<serde_json::Value>) {
        let mut entry = entry.unwrap_or_else(|| serde_json::json!({}));
        entry["awake"] = (self.puppet.eval("String(woken)") == "true").into();
        self.link.set_out(false, Some(entry.to_string()));
        self.puppet.call("setOut", (false,));
    }

    fn menu(&mut self) -> bool {
        let out = self.link.state.lock().unwrap().out;
        let picked = unsafe {
            let menu = CreatePopupMenu();
            for (id, text) in [(1, if out { "Send her to the browser" } else { "Bring her to the desktop" }), (4, "Write to Claude\tCtrl+Alt+F"), (2, "Copy link code"), (3, "Quit")] {
                AppendMenuW(menu, MF_STRING, id, wide(text).as_ptr());
            }
            let mut p = POINT { x: 0, y: 0 };
            GetCursorPos(&mut p);
            SetForegroundWindow(self.window); // or the menu would stay open after a click elsewhere
            let picked = TrackPopupMenu(menu, TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON, p.x, p.y, 0, self.window, null());
            DestroyMenu(menu);
            picked
        };
        match picked {
            1 if out => self.go_home(None),
            1 => {
                self.link.set_out(true, None);
                self.puppet.call("setOut", (true,));
            }
            2 => copy(self.window, &self.key),
            3 => return false,
            4 => self.write(),
            _ => {}
        }
        true
    }

    fn tray(&self, what: NOTIFY_ICON_MESSAGE) {
        unsafe {
            let mut data: NOTIFYICONDATAW = zeroed();
            data.cbSize = size_of::<NOTIFYICONDATAW>() as u32;
            data.hWnd = self.window;
            data.uID = 1;
            data.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
            data.uCallbackMessage = TRAY;
            data.hIcon = self.icon;
            for (to, from) in data.szTip.iter_mut().zip(wide("Farah")) {
                *to = from;
            }
            Shell_NotifyIconW(what, &data);
        }
    }
}

/// Moves a layered window, and changes what it shows if there is a picture.
fn put(window: HWND, [x, y]: [i32; 2], picture: Option<&Pixmap>) {
    let at = POINT { x, y };
    unsafe {
        let Some(picture) = picture else {
            SetWindowPos(window, null_mut(), x, y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
            return;
        };
        let screen = GetDC(null_mut());
        let (canvas, bitmap) = (CreateCompatibleDC(screen), bitmap(picture));
        let before = SelectObject(canvas, bitmap);
        let (size, zero) = (size_of_picture(picture), POINT { x: 0, y: 0 });
        let blend = BLENDFUNCTION { BlendOp: AC_SRC_OVER as u8, BlendFlags: 0, SourceConstantAlpha: 255, AlphaFormat: AC_SRC_ALPHA as u8 };
        UpdateLayeredWindow(window, screen, &at, &size, canvas, &zero, 0, &blend, ULW_ALPHA);
        SelectObject(canvas, before);
        DeleteObject(bitmap);
        DeleteDC(canvas);
        ReleaseDC(null_mut(), screen);
    }
}

/// Leaves a hole, a little smaller than the field, so the field shows whichever window is on top.
fn cut_out(picture: &mut Pixmap, [x, y, w, h]: [i32; 4]) {
    let width = picture.width() as usize * 4;
    for row in picture.data_mut().chunks_exact_mut(width).skip(y as usize + 1).take(h as usize - 2) {
        row[(x as usize + 1) * 4..(x + w - 1) as usize * 4].fill(0);
    }
}

/// Writes centered ink into x, y, width and height of the picture.
fn write_words(picture: &mut Pixmap, words: &str, font: HFONT, [x, y, w, h]: [i32; 4]) {
    unsafe {
        let Some(blank) = Pixmap::new(w as u32, h as u32) else { return };
        let mut info: BITMAPINFO = zeroed();
        info.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..zeroed() };
        let (canvas, mut bits) = (CreateCompatibleDC(null_mut()), null_mut::<c_void>());
        let sheet = CreateDIBSection(null_mut(), &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        if !sheet.is_null() {
            let before = (SelectObject(canvas, sheet), SelectObject(canvas, font));
            SetBkMode(canvas, TRANSPARENT as i32);
            SetTextColor(canvas, 0x00FF_FFFF);
            let mut r = RECT { left: 0, top: 0, right: w, bottom: h };
            DrawTextW(canvas, wide(words).as_ptr(), -1, &mut r, DT_CENTER | DT_WORDBREAK | DT_NOPREFIX);
            GdiFlush();
            // White on black, so the brightness is how much ink each pixel takes
            let ink = std::slice::from_raw_parts(bits.cast::<u8>(), blank.data().len());
            let width = picture.width() as usize;
            for (row, line) in ink.chunks_exact(w as usize * 4).enumerate() {
                let from = ((y as usize + row) * width + x as usize) * 4;
                let Some(to) = picture.data_mut().get_mut(from..from + line.len()) else { break };
                for (to, from) in to.chunks_exact_mut(4).zip(line.chunks_exact(4)) {
                    let a = u32::from(from[1]);
                    for (channel, full) in to.iter_mut().zip([0x14, 0x14, 0x13, 0xFF]) {
                        *channel = ((u32::from(*channel) * (255 - a) + full * a) / 255) as u8;
                    }
                }
            }
            SelectObject(canvas, before.0);
            SelectObject(canvas, before.1);
            DeleteObject(sheet);
        }
        DeleteDC(canvas);
    }
}

fn size_of_picture(picture: &Pixmap) -> windows_sys::Win32::Foundation::SIZE {
    windows_sys::Win32::Foundation::SIZE { cx: picture.width() as i32, cy: picture.height() as i32 }
}

unsafe extern "system" fn note_screen(monitor: HMONITOR, _: HDC, _: *mut RECT, list: LPARAM) -> windows_sys::core::BOOL {
    unsafe {
        let mut info: MONITORINFO = zeroed();
        info.cbSize = size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(monitor, &mut info) != 0 {
            let (a, w) = (info.rcMonitor, info.rcWork);
            (*(list as *mut Vec<String>)).push(format!("[{},{},{},{},{},{},{},{}]", a.left, a.top, a.right, a.bottom, w.left, w.top, w.right, w.bottom));
        }
    }
    1
}

/// The topmost window at a point, looking through hers.
fn window_under(hers: HWND, [x, y]: [f64; 2]) -> HWND {
    unsafe {
        let mut window = GetTopWindow(null_mut());
        while !window.is_null() {
            let mut cloaked = 0u32; // hidden by Windows itself, as on another virtual desktop
            DwmGetWindowAttribute(window, DWMWA_CLOAKED as u32, (&raw mut cloaked).cast(), 4);
            if window != hers && IsWindowVisible(window) != 0 && IsIconic(window) == 0 && cloaked == 0 && GetWindowLongW(window, GWL_EXSTYLE) as u32 & WS_EX_TRANSPARENT == 0 {
                if let Some(r) = frame_of(window) {
                    if x >= r.left as f64 && x < r.right as f64 && y >= r.top as f64 && y < r.bottom as f64 {
                        return window;
                    }
                }
            }
            window = GetWindow(window, GW_HWNDNEXT);
        }
        null_mut()
    }
}

/// A Windows bitmap of the picture, blue first and top row first.
fn bitmap(picture: &Pixmap) -> HBITMAP {
    unsafe {
        let mut info: BITMAPINFO = zeroed();
        info.bmiHeader = BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: picture.width() as i32,
            biHeight: -(picture.height() as i32),
            biPlanes: 1,
            biBitCount: 32,
            ..zeroed()
        };
        let mut bits: *mut c_void = null_mut();
        let bitmap = CreateDIBSection(null_mut(), &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        if !bitmap.is_null() {
            let to = std::slice::from_raw_parts_mut(bits.cast::<u8>(), picture.data().len());
            for (to, from) in to.chunks_exact_mut(4).zip(picture.data().chunks_exact(4)) {
                to.copy_from_slice(&[from[2], from[1], from[0], from[3]]);
            }
        }
        bitmap
    }
}

fn icon(picture: &Pixmap) -> HICON {
    unsafe {
        let (color, mask) = (bitmap(picture), CreateBitmap(picture.width() as i32, picture.height() as i32, 1, 1, null()));
        let icon = CreateIconIndirect(&ICONINFO { fIcon: 1, xHotspot: 0, yHotspot: 0, hbmMask: mask, hbmColor: color });
        DeleteObject(color);
        DeleteObject(mask);
        icon
    }
}

fn copy(window: HWND, text: &str) {
    unsafe {
        if OpenClipboard(window) == 0 {
            return complain("The clipboard is busy. Try again.");
        }
        EmptyClipboard();
        let text = wide(text);
        let memory = GlobalAlloc(GMEM_MOVEABLE, text.len() * 2);
        if !memory.is_null() {
            let to = GlobalLock(memory).cast::<u16>();
            std::ptr::copy_nonoverlapping(text.as_ptr(), to, text.len());
            GlobalUnlock(memory);
            SetClipboardData(UNICODE_TEXT, memory);
        }
        CloseClipboard();
    }
}
