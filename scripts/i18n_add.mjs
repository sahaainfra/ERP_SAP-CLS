#!/usr/bin/env node
// Add keys to one area of the catalogue: node scripts/i18n_add.mjs <area> <en.json> <hi.json> [te.json]
// English and Hindi go to src/shared/i18n/locales/<lang>/<area>.js (appended at the end of the file); Telugu, when given, into the area's block of te.js.
import { readFileSync, writeFileSync } from 'node:fs';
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
  // te.js: one object per area; add the area when missing, else append inside its block
  const file = join(LOC, 'te.js');
  let src = readFileSync(file, 'utf8');
  const te = read(teF);
  const open = src.indexOf(`\n  ${ns}: {`);
  if (open < 0) {
    const end = src.lastIndexOf('}');
    src = `${src.slice(0, end).replace(/\s*$/, '')}\n  ${ns}: {\n${Object.entries(te).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}\n  },\n${src.slice(end)}`;
  } else {
    // the block ends at the first line that is exactly "  }," after it
    const close = src.indexOf('\n  },', open);
    const block = src.slice(open, close);
    const fresh = Object.entries(te).filter(([k]) => !block.includes(JSON.stringify(k) + ':') && !block.includes(`'${k}':`));
    src = `${src.slice(0, close)}\n${fresh.map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)},`).join('\n')}${src.slice(close)}`;
  }
  writeFileSync(file, src);
  console.log('te ok');
}
