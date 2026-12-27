// Joins src/ into the userscript: node build.mjs
// The version comes from app/Cargo.toml, so the script and the Windows app always share it.
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';

const at = (path) => new URL(path, import.meta.url);
const read = (path) => readFileSync(at(path), 'utf8');
const version = read('app/Cargo.toml').match(/^version = "(.+)"$/m)[1];
const script = ['header', 'face', 'puppet', 'browser', 'link', 'start'].map((name) => read(`src/${name}.js`)).join('\n').replaceAll('{{VERSION}}', version) + '})();\n';

for (const file of readdirSync(at('.'))) if (/^farah\.\d.*\.user\.js$/.test(file)) rmSync(at(file));
writeFileSync(at(`farah.${version}.user.js`), script);
writeFileSync(at('farah.user.js'), script); // the copy that Tampermonkey reads
console.log(`farah.${version}.user.js`);
