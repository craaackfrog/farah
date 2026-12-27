//! Farah on the Windows desktop. The drawing and the manners are the JavaScript in ../../src, shared with the userscript.
#![windows_subsystem = "windows"]
#![cfg_attr(not(windows), allow(dead_code))]

mod link;
mod mcp;
#[cfg(windows)]
mod music;
mod puppet;
#[cfg(windows)]
mod window;

fn main() {
    if std::env::args().nth(1).as_deref() == Some("--mcp") {
        let _ = mcp::serve(std::io::stdin().lock(), std::io::stdout().lock(), show);
        return;
    }
    #[cfg(windows)]
    window::run();
    #[cfg(not(windows))]
    eprintln!("Farah's window only exists on Windows. Here you can run the tests.");
}

/// Hands a mood from the Claude app to the running Farah, opening her if she is not there.
fn show(mood: &str) -> Result<(), String> {
    let key = link::key(&link::folder()).map_err(|e| format!("Farah's key can't be read: {e}"))?;
    let news = serde_json::json!({ "tab": "claude", "mood": mood, "tagged": true, "lastMood": mood, "since": 0 }).to_string();
    let mut asked = false;
    for _ in 0..30 {
        match link::post(link::PORT, &key, "/mood", &news) {
            Ok(true) => return Ok(()),
            Ok(false) => return Err("Farah did not accept the mood.".into()),
            Err(_) if !asked => {
                asked = true;
                use std::process::{Command, Stdio};
                let me = std::env::current_exe().map_err(|e| e.to_string())?;
                Command::new(me).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map_err(|e| format!("Farah did not open: {e}"))?;
            }
            Err(_) => {}
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    Err("Farah is not open.".into())
}
