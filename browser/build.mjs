// Joins art/ and this folder into the userscript: node browser/build.mjs
// The version comes from windows/Cargo.toml, so the script and the Windows app always share it.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const at = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const version = read('../windows/Cargo.toml').match(/^version = "(.+)"$/m)[1];
const script = ['header.js', '../art/face.js', '../art/hair.js', '../art/puppet.js', 'browser.js', 'link.js', 'sites.js', 'panel.js', 'start.js'].map(read).join('\n').replaceAll('{{VERSION}}', version) + '})();\n';

for (const file of readdirSync(at('.'))) if (/^farah\.\d.*\.user\.js$/.test(file)) rmSync(at(file));
writeFileSync(at(`farah.${version}.user.js`), script);
writeFileSync(at('../farah.user.js'), script); // the copy that Tampermonkey reads, so it never moves
console.log(`farah.${version}.user.js`);
