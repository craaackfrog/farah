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

`farah-watch.[version].apk` is a Wear OS face for the Galaxy Watch8, on true black. Her mood follows the hour, and rain, a low battery, a racing heart, the step goal and New Year change it too. Tapping her startles her. Always-on mode shows only her sleeping outline. Hold the face and open its settings to change the digits between the watch's own font and the brush, and to change what the two corners show.

It has its own version, at the top of `watch/build.mjs`, and no code inside, only images and a Watch Face Format file. To build it:

    FRAMEWORK=/usr/share/android-framework-res/framework-res.apk KEYSTORE=key.jks node watch/build.mjs out

That needs Playwright and the Ubuntu packages `aapt`, `zipalign`, `apksigner` and `android-framework-res`. Updates only install over a build signed with the same key, which is not in this repository. `out/previews` then shows every mood, read back from the finished file.

## Source

- `src/face.js` is the drawing and `src/puppet.js` is how she moves. The script and the app share both.
- `src/browser.js` and `src/link.js` are what she needs on claude.ai. `node build.mjs` joins everything into the script.
- `app/` is the Windows app, in Rust. `cargo test` in there runs on any system, and `app/pack.sh dist` builds the `.exe` and the `.mcpb`.

## Versions

- Versions follow [SemVer](https://semver.org).
- The version is written once, in `app/Cargo.toml`, for the script and the app.
- `farah.[version].user.js` is the current script. `farah.user.js` is an exact copy of it at an address that never changes, which is what Tampermonkey reads. `node build.mjs` writes both, so run it in every release, or nobody gets the update.
- Every version has its own commit, titled with its number. Versions 0.1.2 to 0.1.4 were not kept.
