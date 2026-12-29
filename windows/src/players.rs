//! Which apps count as music. Everything else that Windows calls audio, such as a browser tab, is none of her business.

/// Part of the id that Windows gives an app, in small letters and digits only: `Spotify.exe` and
/// `SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify` are both `spotify`. The ids come from github.com/music-presence/media-players.
/// The reversed names, such as `musicapple`, are web players that were installed as an app.
const PLAYERS: [&str; 20] = [
    "spotify", "cider", "applemusic", "musicapple", "itunes", "tidal", "wimpmusic", "deezer", "amazonmusic", "musicamazon",
    "youtubemusic", "musicyoutube", "qobuz", "soundcloud", "foobar2000", "musicbee", "aimp", "winamp", "plexamp", "dopamine",
];

pub fn is_player(app: &str) -> bool {
    let id: String = app.chars().filter(char::is_ascii_alphanumeric).map(|c| c.to_ascii_lowercase()).collect();
    PLAYERS.iter().any(|player| id.contains(player))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn music_apps_count_and_browsers_do_not() {
        for app in ["Spotify.exe", "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", "Cider.exe", "CiderCollective.Cider_a6qxe093bx5xj!App", "AppleInc.AppleMusicWin_nzyj5cx40ttqa!App",
            "music.apple.com-A5F611C_7vh1tm7h3g5s0!App", "Amazon Music.exe", "com.github.th-ch.youtube-music", "TIDAL.exe"] {
            assert!(is_player(app), "{app}");
        }
        for app in ["", "Chrome", "chrome.exe", "MSEdge", "Brave", "firefox.exe", "308046B0AF4A39CB", "Vivaldi.exe", "vlc.exe", "Discord.exe", "Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic"] {
            assert!(!is_player(app), "{app}");
        }
    }
}
