#!/usr/bin/env node
// Add keys to one area of the catalogue: node scripts/i18n_add.mjs <area> <en.json> <hi.json> [te.json]
// English, Hindi and (when given) Telugu go to src/shared/i18n/locales/<lang>/<area>.js, appended at the end of the file (PACK-59: Telugu is split per
// area too; a new Telugu area gets its file and its line in te.js).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [ns, enF, hiF, teF] = process.argv.slice(2);
const LOC = join(import.meta.dirname, '../src/shared/i18n/locales');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const ph = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();
const en = read(enF);
for (const [lang, f] of [['hi', hiF], ['te', teF]]) if (f) for (const [k, v] of Object.entries(read(f))) if (ph(v) !== ph(en[k])) { console.error(`${lang}.${ns}.${k}: placeholders differ`); process.exit(1); }
function append(file, obj, indent = '  ') {
  let src = readFileSync(file, 'utf8');
  const fresh = Object.entries(obj).filter(([k]) => !src.includes(JSON.stringify(k) + ':') && !src.includes(`'${k}':`));
  if (!fresh.length) return 0;
  const at = src.lastIndexOf('}');
  const before = src.slice(0, at).replace(/\s*$/, '');
  src = `${before}${before.endsWith(',') || before.endsWith('{') ? '' : ','}\n${fresh.map(([k, v]) => `${indent}${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}\n${src.slice(at)}`;
  writeFileSync(file, src);
  return fresh.length;
}
console.log('en', append(join(LOC, 'en', `${ns}.js`), en), 'hi', append(join(LOC, 'hi', `${ns}.js`), read(hiF)));
if (teF) {
  const file = join(LOC, 'te', `${ns}.js`);
  if (!existsSync(file)) {
    writeFileSync(file, `// తెలుగు పాఠం of the area "${ns}" (part 166.3; one file per area since PACK-59).\nexport default {\n};\n`);
    const index = join(LOC, 'te.js');
    let src = readFileSync(index, 'utf8');
    const name = /^[a-z_][a-z0-9_]*$/i.test(ns) ? ns : `area_${ns.replace(/\W/g, '_')}`;
    const lastImport = src.lastIndexOf('\nimport ');
    const eol = src.indexOf('\n', lastImport + 1);
    src = `${src.slice(0, eol)}\nimport ${name} from './te/${ns}.js';${src.slice(eol)}`;
    const end = src.lastIndexOf('};');
    src = `${src.slice(0, end)}  ${name === ns ? ns : `${JSON.stringify(ns)}: ${name}`},\n${src.slice(end)}`;
    writeFileSync(index, src);
  }
  console.log('te', append(file, read(teF)));
}
