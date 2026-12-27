# Farah

A userscript that puts an animated, brush-drawn face beside the claude.ai composer. It changes mood with each reply and dresses for the date, the hour and the weather.

## Install

Open `farah.[version].user.js`, copy it into a new Tampermonkey script and reload claude.ai. The settings are in the Tampermonkey menu.

The mood comes from a last line such as `[mood: smirk]` in each reply, which the script reads and hides. Claude has to be told to write it.

## Versions

- Versions follow [SemVer](https://semver.org).
- The root holds only the current version, named `farah.[version].user.js`. A new version renames the file, so each change shows as a diff.
- Every version has its own commit, titled with its number. Versions 0.1.2 to 0.1.4 were not kept.
