# Farah

A userscript that puts an animated, brush-drawn face beside the claude.ai composer. It changes mood with each reply and dresses for the date, the hour and the weather.

## Install

Open [farah.user.js](https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js) with Tampermonkey installed and confirm. From 0.16.0 on, Tampermonkey updates the script from that same address. The settings are in the Tampermonkey menu.

The mood comes from a last line such as `[mood: smirk]` in each reply, which the script reads and hides. Claude has to be told to write it.

## The Windows app

`farah.[version].exe` puts her on the desktop: no installer, one window with no web page inside. She starts above the clock, and right-clicking her or her icon by the clock opens the menu. It is not signed, so Windows warns the first time.

**With the browser.** Choose "Copy link code" in her menu, then "Link the Windows app" in the Tampermonkey menu and paste it. From then on she is in one place at a time. Throw her hard at an edge of the page and she lands on the desktop. Throw her hard over the browser and she goes back in. While she is out she still follows the mood of the replies.

She also comes along by herself when you go to another tab or window, and goes back when you return to claude.ai. If you threw her out by hand, she stays out until you throw her back. "Follow me to other tabs and windows" in the Tampermonkey menu turns this off.

**What she does on the desktop**

- When a reply is ready and you are elsewhere, she waves and shows a dot. A click on her brings you to the tab.
- She nods along to what Windows says is playing and sometimes comments on it. Titles never leave the app.
- After three hours without a ten-minute break, late at night, she asks about dinner. Once a night.
- She steps aside while something fills her screen, such as a film, a game or a presentation.

**With the Claude app for Windows.** Open `farah.[version].mcpb` with it. That adds a tool, `set_mood`, which Claude calls to change her face.

The app listens on `127.0.0.1:32724` only, and refuses every request without the link code. It receives moods, accessories, the place of the text caret, the size of the page and whether a reply is ready, never the conversation. The code is kept in `.farah` in your user folder.

## The watch face

`farah-watch.[version].apk` is a Wear OS face for the Galaxy Watch8, on true black. Her mood follows the hour, and rain, a low battery, a racing heart, the step goal and New Year change it too. Tapping her startles her. Always-on mode shows only her sleeping outline. Hold the face and open its settings to choose the digits (tall ones like the Galaxy lock screen, One UI Sans, Figtree, Lexend or the brush) and what the two corner shortcuts show.

It has its own version, at the top of `watch/build.mjs`, and no code inside, only images and a Watch Face Format file. To build it:

    python3 watch/fonts.py fonts OneUI-variable.ttf
    FRAMEWORK=/usr/share/android-framework-res/framework-res.apk KEYSTORE=key.jks FONTS=fonts node watch/build.mjs out

`fonts.py` downloads Figtree and Lexend. One UI Sans is Samsung's and is not in this repository: give its variable font file to have it bundled, or leave it out and the watch's own font stands in. The build needs Playwright, Python's `fonttools` and the Ubuntu packages `aapt`, `zipalign`, `apksigner` and `android-framework-res`. Updates only install over a build signed with the same key, which is not in this repository. `out/previews` then shows every mood, read back from the finished file.

## Where things live

One folder for each place she lives in, and one for what they share.

| Folder | What is in it |
| --- | --- |
| `art/` | Her drawing (`face.js`), how she moves (`puppet.js`) and the icons. Every platform reads from here and none keeps a copy, so a change to her face reaches all of them. |
| `browser/` | What she needs on claude.ai, and the current `farah.[version].user.js`. `node browser/build.mjs` joins it with `art/` into the script. |
| `watch/` | The Wear OS face, described above. `watch/build.mjs` builds the `.apk`. |
| `windows/` | The Windows app, in Rust. `cargo test` in there runs on any system, and `windows/pack.sh dist` builds the `.exe` and the `.mcpb`. |

A new platform gets its own folder beside these, with its own build. `android/` is the name set aside for the next one. A platform folder may use `art/`, never another platform's code.

`farah.user.js` stays at the root, because installed scripts update from that address. Built apps go in `dist/`, which git ignores, and signing keys never go in the repository.

## Builds on GitHub

- **Windows app.** Every change to `windows/` or `art/` is built. In a pull request the files are at the bottom of the run's page. On `main`, a new version goes to [Releases](https://github.com/craaackfrog/farah/releases) by itself, and a version already there is left alone.
- **Watch face.** Every change to `watch/` or `art/` is built to check it, and the run keeps the previews. The `.apk` to install is not published there, because it needs the signing key and One UI Sans.

## Versions

- Versions follow [SemVer](https://semver.org).
- The version is written once, in `windows/Cargo.toml`, for the script and the Windows app.
- `browser/farah.[version].user.js` is the current script. `farah.user.js` is an exact copy of it at an address that never changes, which is what Tampermonkey reads. `node browser/build.mjs` writes both, so run it in every release, or nobody gets the update.
- Every version has its own commit, titled with its number. Versions 0.1.2 to 0.1.4 were not kept.
