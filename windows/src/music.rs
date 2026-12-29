//! What is playing, as Windows tells any app that asks. It stays in this process.

use crate::players::is_player;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use windows::Media::Control::{GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
use windows::Media::MediaPlaybackType;
use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize};

/// Title and artist, or nothing while no music app plays.
pub type Track = Option<(String, String)>;

pub fn listen() -> Arc<Mutex<Track>> {
    let track = Arc::new(Mutex::new(None));
    let writer = track.clone();
    std::thread::spawn(move || {
        unsafe {
            if RoInitialize(RO_INIT_MULTITHREADED).is_err() {
                return;
            }
        }
        // Not there on some editions of Windows. Then she just never nods.
        let Ok(manager) = Manager::RequestAsync().and_then(|wait| wait.join()) else { return };
        loop {
            *writer.lock().unwrap() = playing(&manager).unwrap_or(None);
            std::thread::sleep(Duration::from_secs(2));
        }
    });
    track
}

fn playing(manager: &Manager) -> windows::core::Result<Track> {
    for session in manager.GetSessions()? {
        // Before anything else is read, so the title of any other sound never gets here
        if !is_player(&session.SourceAppUserModelId()?.to_string()) {
            continue;
        }
        let info = session.GetPlaybackInfo()?;
        let video = info.PlaybackType().and_then(|t| t.Value()).is_ok_and(|t| t == MediaPlaybackType::Video);
        if info.PlaybackStatus()? == Status::Playing && !video {
            let about = session.TryGetMediaPropertiesAsync()?.join()?;
            return Ok(Some((about.Title()?.to_string(), about.Artist()?.to_string())));
        }
    }
    Ok(None)
}
