GM_registerMenuCommand('Settings', SITE ? settingsAtHome : openPanel);
listen();
paint();
update();
console.info(`[Farah] ${VERSION} ready`);
