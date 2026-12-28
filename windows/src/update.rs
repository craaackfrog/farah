//! Keeps Farah up to date from the releases on GitHub. The new program is downloaded beside this one, checked, tried out,
//! and only then takes its place. Windows allows renaming a program while it runs.

use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

#[cfg(not(feature = "try-updates"))]
const LATEST: &str = "https://api.github.com/repos/craaackfrog/farah/releases/latest";
#[cfg(not(feature = "try-updates"))]
const FILES: &str = "https://github.com/craaackfrog/farah/releases/download/";
// To try an update without releasing one: cargo build --features try-updates
#[cfg(feature = "try-updates")]
const LATEST: &str = "http://127.0.0.1:32725/latest";
#[cfg(feature = "try-updates")]
const FILES: &str = "http://127.0.0.1:32725/";

const PROGRAM: &str = "farah.exe";
pub const MOST: usize = 32 * 1024 * 1024; // bytes in a download

#[derive(Clone, Debug, PartialEq)]
pub struct Release {
    pub version: String,
    url: String,
    size: usize,
    sha256: String,
}

fn numbers(version: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> = version.split('.').map(|n| n.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

impl Release {
    /// The newest release, if it is newer than `mine` and says everything needed to check it.
    fn read(answer: &[u8], mine: &str) -> Option<Self> {
        let answer: serde_json::Value = serde_json::from_slice(answer).ok()?;
        let version = answer["tag_name"].as_str()?.strip_prefix('v')?;
        if numbers(version)? <= numbers(mine)? {
            return None;
        }
        let file = answer["assets"].as_array()?.iter().find(|a| a["name"] == PROGRAM)?;
        let url = file["browser_download_url"].as_str().filter(|url| url.starts_with(FILES))?;
        let sha256 = file["digest"].as_str()?.strip_prefix("sha256:")?;
        Some(Self { version: version.into(), url: url.into(), size: file["size"].as_u64()?.try_into().ok()?, sha256: sha256.to_ascii_lowercase() })
    }

    fn matches(&self, data: &[u8]) -> bool {
        let sum: String = Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect();
        data.len() == self.size && sum == self.sha256
    }
}

/// `farah.exe` with another ending beside it.
fn beside(program: &Path, ending: &str) -> PathBuf {
    program.with_extension(ending)
}

/// Looks for a newer version and leaves it ready beside `program`. `get` downloads, `works` tries the new program out.
fn fetch(program: &Path, mine: &str, get: impl Fn(&str) -> Result<Vec<u8>, String>, works: impl Fn(&Path) -> bool) -> Result<Option<String>, String> {
    let Some(release) = Release::read(&get(LATEST)?, mine) else { return Ok(None) };
    let data = get(&release.url)?;
    if !release.matches(&data) {
        return Err("the download is not the file that GitHub describes".into());
    }
    let new = beside(program, "new.exe");
    std::fs::write(&new, data).map_err(|e| e.to_string())?;
    if !works(&new) {
        let _ = std::fs::remove_file(&new);
        return Err(format!("{} does not start here", release.version));
    }
    Ok(Some(release.version))
}

/// Puts the new program in the place of this one. If anything fails, everything is as before.
pub fn swap(program: &Path) -> std::io::Result<()> {
    let (new, old) = (beside(program, "new.exe"), beside(program, "old.exe"));
    let _ = std::fs::remove_file(&old);
    std::fs::rename(program, &old)?;
    std::fs::rename(&new, program).inspect_err(|_| {
        let _ = std::fs::rename(&old, program);
    })
}

/// Goes back to the old program, when the new one could not be opened.
pub fn swap_back(program: &Path) {
    let _ = std::fs::remove_file(program);
    let _ = std::fs::rename(beside(program, "old.exe"), program);
}

#[cfg(windows)]
pub use watch::{Search, Updates};

#[cfg(windows)]
mod watch {
    use super::*;
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use std::sync::{Arc, Condvar, Mutex};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Networking::WinHttp::*;

    const FIRST: Duration = Duration::from_secs(if cfg!(feature = "try-updates") { 3 } else { 60 });
    const EVERY: Duration = Duration::from_secs(12 * 60 * 60);
    const AGAIN: Duration = Duration::from_secs(60 * 60); // after a failure, such as no network
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    /// How the search for a new version is going.
    #[derive(Clone, Default, PartialEq)]
    pub enum Search {
        /// This copy is updated by something else.
        #[default]
        Never,
        Waiting,
        Looking,
        Latest,
        Failed,
        /// The version that waits beside this one, ready to take over.
        Ready(String),
    }

    /// Looks for updates now and then, or right away when asked.
    #[derive(Clone, Default)]
    pub struct Updates(Arc<(Mutex<(Search, bool)>, Condvar)>); // the bool: someone asked

    impl Updates {
        pub fn watch(program: PathBuf) -> Self {
            let updates = Self::default();
            // The copy inside the Claude app's extension belongs to that app
            if program.ancestors().nth(2).is_some_and(|folder| folder.join("manifest.json").exists()) {
                return updates;
            }
            updates.set(Search::Waiting);
            let me = updates.clone();
            std::thread::spawn(move || {
                me.wait(FIRST);
                let _ = std::fs::remove_file(beside(&program, "old.exe"));
                loop {
                    me.set(Search::Looking);
                    let (found, wait) = match fetch(&program, env!("CARGO_PKG_VERSION"), get, works) {
                        Ok(Some(version)) => (Search::Ready(version), Duration::MAX),
                        Ok(None) => (Search::Latest, EVERY),
                        Err(e) => {
                            eprintln!("update: {e}");
                            (Search::Failed, AGAIN)
                        }
                    };
                    *me.0.0.lock().unwrap() = (found, false); // whoever asked meanwhile has the answer too
                    me.wait(wait);
                }
            });
            updates
        }

        pub fn get(&self) -> Search {
            self.0.0.lock().unwrap().0.clone()
        }

        pub fn set(&self, search: Search) {
            self.0.0.lock().unwrap().0 = search;
        }

        pub fn ask(&self) {
            *self.0.0.lock().unwrap() = (Search::Looking, true);
            self.0.1.notify_one();
        }

        /// Until the time is over or someone asks.
        fn wait(&self, time: Duration) {
            let (state, asked) = &*self.0;
            let state = state.lock().unwrap();
            if time == Duration::MAX {
                drop(asked.wait_while(state, |s| !s.1));
            } else {
                drop(asked.wait_timeout_while(state, time, |s| !s.1));
            }
        }
    }

    /// Whether the new program starts and can draw her.
    fn works(program: &Path) -> bool {
        let Ok(mut child) = Command::new(program).arg("--check").creation_flags(CREATE_NO_WINDOW).spawn() else { return false };
        let end = Instant::now() + Duration::from_secs(30);
        while Instant::now() < end {
            match child.try_wait() {
                Ok(Some(status)) => return status.success(),
                Ok(None) => std::thread::sleep(Duration::from_millis(100)),
                Err(_) => break,
            }
        }
        let _ = child.kill();
        false
    }

    struct Handle(*mut std::ffi::c_void);
    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe { WinHttpCloseHandle(self.0) };
        }
    }

    /// Downloads with Windows' own client, which checks certificates and never follows a redirect away from https.
    fn get(url: &str) -> Result<Vec<u8>, String> {
        let failed = |what: &str| format!("{what}: {}", std::io::Error::last_os_error());
        let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (scheme, rest) = url.split_once("://").ok_or("not an address")?;
        let (host, path) = rest.split_once('/').ok_or("not an address")?;
        let (secure, port) = if scheme == "https" { (WINHTTP_FLAG_SECURE, 443) } else { (0, 80) };
        let (host, port) = host.split_once(':').map_or((host, port), |(h, p)| (h, p.parse().unwrap_or(port)));
        let handle = |h: *mut std::ffi::c_void, what| if h.is_null() { Err(failed(what)) } else { Ok(Handle(h)) };
        unsafe {
            let session = handle(WinHttpOpen(wide("Farah").as_ptr(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, std::ptr::null(), std::ptr::null(), 0), "WinHTTP")?;
            let server = handle(WinHttpConnect(session.0, wide(host).as_ptr(), port, 0), "connect")?;
            let request = WinHttpOpenRequest(server.0, wide("GET").as_ptr(), wide(&format!("/{path}")).as_ptr(), std::ptr::null(), std::ptr::null(), std::ptr::null(), secure);
            let request = handle(request, "request")?;
            if WinHttpSendRequest(request.0, std::ptr::null(), 0, std::ptr::null(), 0, 0, 0) == 0 || WinHttpReceiveResponse(request.0, std::ptr::null_mut()) == 0 {
                return Err(failed("no answer"));
            }
            let (mut status, mut size) = (0u32, 4u32);
            WinHttpQueryHeaders(request.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, std::ptr::null(), (&raw mut status).cast(), &mut size, std::ptr::null_mut());
            if status != 200 {
                return Err(format!("HTTP {status}"));
            }
            let (mut data, mut chunk) = (Vec::new(), vec![0u8; 64 * 1024]);
            loop {
                let mut n = 0;
                if WinHttpReadData(request.0, chunk.as_mut_ptr().cast(), chunk.len() as u32, &mut n) == 0 {
                    return Err(failed("the download stopped"));
                }
                if n == 0 {
                    return Ok(data);
                }
                data.extend_from_slice(&chunk[..n as usize]);
                if data.len() > MOST {
                    return Err("the download is too big".into());
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn answer(tag: &str, name: &str, url: &str, data: &[u8]) -> Vec<u8> {
        let sum: String = Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect();
        serde_json::json!({ "tag_name": tag, "assets": [{ "name": name, "size": data.len(), "digest": format!("sha256:{sum}"), "browser_download_url": url }] }).to_string().into_bytes()
    }

    #[test]
    fn only_a_newer_release_from_the_repository_counts() {
        let url = format!("{FILES}v0.10.0/farah.exe");
        let read = |tag: &str, name: &str, url: &str| Release::read(&answer(tag, name, url, b"new"), "0.9.1").map(|r| r.version);
        assert_eq!(read("v0.10.0", PROGRAM, &url).as_deref(), Some("0.10.0"), "ten is more than nine");
        for (tag, name, url) in [
            ("v0.9.1", PROGRAM, &*url),
            ("v0.8.9", PROGRAM, &url),
            ("nightly", PROGRAM, &url),
            ("v0.10.0", "farah.mcpb", &url),
            ("v0.10.0", PROGRAM, "https://github.com/someone/farah/releases/download/v0.10.0/farah.exe"),
        ] {
            assert_eq!(read(tag, name, url), None, "{tag} {name} {url}");
        }
        assert_eq!(Release::read(br#"{"message":"rate limit"}"#, "0.9.1"), None);
    }

    #[test]
    fn a_checked_download_takes_over_and_a_bad_one_leaves_no_trace() {
        let folder = std::env::temp_dir().join(format!("farah-update-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let program = folder.join("farah.0.9.1.exe"); // any name will do, and it stays
        std::fs::write(&program, "old").unwrap();
        let url = format!("{FILES}v0.10.0/farah.exe");
        let get = |data: &'static [u8]| { let url = url.clone(); move |asked: &str| Ok(if asked == url { data.to_vec() } else { answer("v0.10.0", PROGRAM, &url, b"new") }) };
        let files = || { let mut f: Vec<_> = std::fs::read_dir(&folder).unwrap().map(|f| f.unwrap().file_name().into_string().unwrap()).collect(); f.sort(); f };

        assert!(fetch(&program, "0.9.1", get(b"bad"), |_| panic!("never run")).is_err());
        assert!(fetch(&program, "0.9.1", get(b"new"), |_| false).is_err());
        assert_eq!(files(), ["farah.0.9.1.exe"]);
        assert!(swap(&program).is_err());
        assert_eq!(std::fs::read(&program).unwrap(), b"old", "with nothing new, the old one is back");

        assert_eq!(fetch(&program, "0.9.1", get(b"new"), |new| std::fs::read(new).unwrap() == b"new").unwrap().as_deref(), Some("0.10.0"));
        swap(&program).unwrap();
        assert_eq!(std::fs::read(&program).unwrap(), b"new");
        assert_eq!(files(), ["farah.0.9.1.exe", "farah.0.9.1.old.exe"]);
        swap_back(&program);
        assert_eq!(std::fs::read(&program).unwrap(), b"old");
        std::fs::remove_dir_all(folder).unwrap();
    }
}
