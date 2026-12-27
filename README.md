# Farah

A userscript that puts an animated, brush-drawn face beside the claude.ai composer. It changes mood with each reply and dresses for the date, the hour and the weather.

## Install

Open [farah.user.js](https://raw.githubusercontent.com/craaackfrog/farah/main/farah.user.js) with Tampermonkey installed and confirm. From 0.16.0 on, Tampermonkey updates the script from that same address. The settings are in the Tampermonkey menu.

The mood comes from a last line such as `[mood: smirk]` in each reply, which the script reads and hides. Claude has to be told to write it.

## Versions

- Versions follow [SemVer](https://semver.org).
- The current version is `farah.[version].user.js`. A new version renames the file, so each change shows as a diff.
- `farah.user.js` is an exact copy of it at an address that never changes, which is what Tampermonkey reads. Copy the new version over it in every release, or nobody gets the update.
- Every version has its own commit, titled with its number. Versions 0.1.2 to 0.1.4 were not kept.
