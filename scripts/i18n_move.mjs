#!/usr/bin/env node
// Audit AUD-DEF-016 (D-163): move the user-visible English text of JSX files into the translation catalogue.
//
//   node scripts/i18n_move.mjs --ns <area> <file.jsx>...      rewrite the files: text becomes t('key') from useT('<area>'), the English goes to
//                                                             src/shared/i18n/locales/en/<area>.js, a Hindi text already in the catalogue for the
//                                                             same English is reused, and the keys still without Hindi are printed as JSON
//   node scripts/i18n_move.mjs --hi <area> <todo.json>        merge Hindi ({ key: text }) into src/shared/i18n/locales/hi/<area>.js
//   --dry                                                     report only, change nothing
//
// It finds the text the lint rule eslint-rules/no-hardcoded-text.js refuses (JSX text, the attributes people read, a literal shown as a child) and:
// - joins a sentence split around simple values (`Showing {n} of {total}`) into one key with placeholders, so a translation can reorder it; a
//   value that might be an element or a condition is not joined (the pieces are then keys of their own);
// - adds `const t = useT('<area>')` at the top of the component that shows the text (a function with a capital name, used as an element), or
//   uses translate('<area>', key) in a helper function; text outside any function is left for a person;
// - keeps the spaces around the text exactly as React drew them, so the English screen does not change.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, relative, basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Linter } from 'eslint';

const ROOT = join(import.meta.dirname, '..');
const LOCALES = join(ROOT, 'src/shared/i18n/locales');
const I18N = join(ROOT, 'src/client/platform/i18n/index.js');
const ATTRIBUTES = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'aria-description', 'aria-placeholder']);
const PROPS = new Set(['subtitle', 'message', 'what', 'description', 'hint', 'help', 'emptyText', 'emptyMessage', 'confirmLabel', 'cancelLabel', 'heading', 'caption', 'legend', 'text']);
const ALLOWED_TAGS = new Set(['code', 'kbd', 'pre', 'style', 'script']);
const hasWords = (s) => /\p{L}{2,}/u.test(String(s).replace(/\bERP\b/g, ''));
// a value whose name suggests an element (a slot of the component), never put inside a translated sentence
const ELEMENTISH = /^(children|icon|title|label|content|actions?|extra|element|node|body|header|footer|help|hint|badge|link|button|prefix|suffix|left|right|slot|status|tag|chip|description|message|error|info|warning|note|caption|summary|text|heading|subtitle|trigger|menu|view|render.*|.*(El|Node|Element|Icon|Badge|Link|Button|Jsx|View))$/;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const rest = args.filter((a) => a !== '--dry');

const str = (v) => JSON.stringify(v);
async function loadArea(lang, ns) {
  const file = join(LOCALES, lang, `${ns}.js`);
  if (!existsSync(file)) return { file, data: {}, header: null };
  const src = readFileSync(file, 'utf8');
  const header = src.slice(0, src.indexOf('export default')).trimEnd();
  const mod = await import(`${pathToFileURL(file).href}?v=${Date.now()}`);
  // a file this script wrote itself starts with its own header line and is rewritten whole
  const generated = /audit AUD-DEF-016: the \w+ screens/.test(header);
  return { file, data: { ...mod.default }, original: { ...mod.default }, header, generated };
}
function writeArea(lang, ns, area, describe) {
  // an area file written by hand keeps its comments and order: only the new keys are added at its end
  if (existsSync(area.file) && !area.generated) {
    const src = readFileSync(area.file, 'utf8');
    const have = new Set(Object.keys(area.original ?? {}));
    const add = Object.entries(area.data).filter(([k]) => !have.has(k));
    if (!add.length) return;
    const body = add.map(([k, v]) => `  ${str(k)}: ${str(v)},`).join('\n');
    const at = src.lastIndexOf('}');
    const before = src.slice(0, at).replace(/\s*$/, '');
    writeFileSync(area.file, `${before}${before.endsWith(',') || before.endsWith('{') ? '' : ','}\n  // audit AUD-DEF-016 (scripts/i18n_move.mjs)\n${body}\n${src.slice(at)}`);
    area.original = { ...area.data };
    return;
  }
  const header = area.header || `// ${lang === 'en' ? 'English' : 'हिन्दी'} text of the area \`${ns}\` (audit AUD-DEF-016: ${describe}).`;
  const body = Object.entries(area.data).map(([k, v]) => `  ${str(k)}: ${str(v)},`).join('\n');
  writeFileSync(area.file, `${header}\nexport default {\n${body}\n};\n`);
}
/** Register a new area in en.js and hi.js (the index of each language). */
function register(ns) {
  for (const lang of ['en', 'hi']) {
    const file = join(LOCALES, `${lang}.js`);
    let src = readFileSync(file, 'utf8');
    if (new RegExp(`from './${lang}/${ns}\\.js'`).test(src)) continue;
    const imports = [...src.matchAll(/^import .* from '\.\/(en|hi)\/.*';$/gm)];
    const last = imports[imports.length - 1];
    const at = last.index + last[0].length;
    const id = `${ns}_area`;
    src = `${src.slice(0, at)}\nimport ${id} from './${lang}/${ns}.js';${src.slice(at)}`;
    src = /\n};\s*$/.test(src) ? src.replace(/\n};\s*$/, `\n  ${ns}: ${id},\n};\n`) : src.replace(/ };\s*$/, `, ${ns}: ${id} };\n`);
    writeFileSync(file, src);
  }
}

if (rest[0] === '--hi') {
  const [, ns, todo] = rest;
  const hi = await loadArea('hi', ns);
  const en = await loadArea('en', ns);
  const add = JSON.parse(readFileSync(todo, 'utf8'));
  const ph = (s) => [...new Set([...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();
  let bad = 0;
  for (const [k, v] of Object.entries(add)) {
    if (en.data[k] === undefined) { console.error(`no English key ${ns}.${k}`); bad++; continue; }
    if (ph(en.data[k]) !== ph(v)) { console.error(`placeholders differ ${ns}.${k}: ${en.data[k]} | ${v}`); bad++; continue; }
    hi.data[k] = v;
  }
  // keep the order of the English
  hi.data = Object.fromEntries(Object.keys(en.data).filter((k) => hi.data[k] !== undefined).map((k) => [k, hi.data[k]]));
  if (!dry) writeArea('hi', ns, hi, `the ${ns} screens`);
  const missing = Object.keys(en.data).filter((k) => hi.data[k] === undefined);
  console.log(`hi.${ns}: ${Object.keys(hi.data).length} of ${Object.keys(en.data).length}; ${missing.length} missing; ${bad} refused`);
  process.exit(bad ? 1 : 0);
}

if (rest[0] !== '--ns' || !rest[1]) { console.error('usage: i18n_move.mjs --ns <area> <file.jsx>... | --hi <area> <todo.json>'); process.exit(2); }
const NS = rest[1];
const files = rest.slice(2);

// English -> Hindi already in the catalogue, for reuse
const { CATALOGUE } = await import(`${pathToFileURL(join(LOCALES, 'index.js')).href}?v=${Date.now()}`);
const known = new Map();
for (const [ns, keys] of Object.entries(CATALOGUE.en)) for (const [k, v] of Object.entries(keys)) { const h = CATALOGUE.hi[ns]?.[k]; if (h && !known.has(v)) known.set(v, h); }

const en = await loadArea('en', NS);
const hi = await loadArea('hi', NS);
const textToKey = new Map(Object.entries(en.data).map(([k, v]) => [`${v}`, k]).reverse()); // reuse a key for the same English across files of the area? no: keys are per file
const todo = {};
let moved = 0; let left = 0;

const slug = (text) => {
  const words = text.replace(/\{\w+\}/g, ' ').normalize('NFKD').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (!words.length) return 'text';
  return words.map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase())).join('').replace(/^\d/, 'n$&');
};
const fileSlug = (file) => { const b = basename(file, '.jsx').replace(/Page$/, ''); return b[0].toLowerCase() + b.slice(1); };

for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const found = [];
  let sourceCode;
  const walkLiterals = (e, push) => {
    if (!e) return;
    if (e.type === 'Literal' && typeof e.value === 'string') { if (hasWords(e.value)) push(e, e.value); }
    else if (e.type === 'ConditionalExpression') { walkLiterals(e.consequent, push); walkLiterals(e.alternate, push); }
    else if (e.type === 'LogicalExpression') walkLiterals(e.right, push);
    else if (e.type === 'TemplateLiteral' && e.expressions.length === 0 && hasWords(e.quasis[0].value.cooked)) push(e, e.quasis[0].value.cooked);
  };
  const collector = {
    create(context) {
      sourceCode = context.sourceCode;
      const inAllowedTag = (node) => { for (let p = node.parent; p; p = p.parent) if (p.type === 'JSXElement' && p.openingElement.name.type === 'JSXIdentifier' && ALLOWED_TAGS.has(p.openingElement.name.name)) return true; return false; };
      return {
        JSXText(node) { const text = node.value.replace(/\s+/g, ' ').trim(); if (text && hasWords(text) && !inAllowedTag(node)) found.push({ kind: 'text', node }); },
        JSXAttribute(node) {
          if (node.name.type !== 'JSXIdentifier' || !ATTRIBUTES.has(node.name.name)) return;
          const v = node.value;
          if (v?.type === 'Literal' && typeof v.value === 'string' && hasWords(v.value)) found.push({ kind: 'attr', node: v });
        },
        // beyond the rule: a literal (or a choice of literals) given to an attribute or prop people read, and the page title
        'JSXAttribute > JSXExpressionContainer'(node) {
          const a = node.parent;
          if (a.name.type !== 'JSXIdentifier' || !(ATTRIBUTES.has(a.name.name) || PROPS.has(a.name.name))) return;
          walkLiterals(node.expression, (e, value) => found.push({ kind: 'expr', node: e, value }));
        },
        CallExpression(node) {
          if (node.callee.type === 'Identifier' && node.callee.name === 'usePageTitle') walkLiterals(node.arguments[0], (e, value) => found.push({ kind: 'expr', node: e, value }));
        },
        JSXExpressionContainer(node) {
          if (node.parent.type !== 'JSXElement' && node.parent.type !== 'JSXFragment') return;
          const walk = (e) => {
            if (!e) return;
            if (e.type === 'Literal' && typeof e.value === 'string') { if (hasWords(e.value) && !inAllowedTag(node)) found.push({ kind: 'expr', node: e }); }
            else if (e.type === 'ConditionalExpression') { walk(e.consequent); walk(e.alternate); }
            else if (e.type === 'LogicalExpression') walk(e.right);
            else if (e.type === 'TemplateLiteral' && e.expressions.length === 0 && hasWords(e.quasis[0].value.cooked) && !inAllowedTag(node)) found.push({ kind: 'expr', node: e, value: e.quasis[0].value.cooked });
          };
          walk(node.expression);
        },
      };
    },
  };
  const linter = new Linter();
  const msgs = linter.verify(src, [{ files: ['**/*.jsx'], languageOptions: { ecmaVersion: 2025, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } }, plugins: { c: { rules: { collect: collector } } }, rules: { 'c/collect': 'error' } }], { filename: 'a.jsx' });
  if (msgs.some((m) => m.fatal)) { console.error(`${file}: parse error ${msgs[0].message}`); continue; }
  if (!found.length) continue;

  const fslug = fileSlug(file);
  const keysOfFile = new Map(); // English -> key within this file
  const usedKeys = new Set(Object.keys(en.data));
  const keyFor = (text) => {
    if (keysOfFile.has(text)) return keysOfFile.get(text);
    // the same English already filed for this file (a second run) keeps its key
    for (const [k, v] of Object.entries(en.data)) if (v === text && k.startsWith(`${fslug}.`)) { keysOfFile.set(text, k); return k; }
    let k = `${fslug}.${slug(text)}`; let i = 2;
    while (usedKeys.has(k) && en.data[k] !== text) k = `${fslug}.${slug(text)}${i++}`;
    usedKeys.add(k); keysOfFile.set(text, k);
    en.data[k] = text;
    if (hi.data[k] === undefined) { const h = known.get(text); if (h) hi.data[k] = h; else todo[k] = text; }
    return k;
  };

  // --- which function holds a node, and how it translates
  const callsOf = new Set([...src.matchAll(/(?<![\w.])([A-Z]\w*)\s*\(/g)].filter((m) => !/function\s+$/.test(src.slice(Math.max(0, m.index - 10), m.index))).map((m) => m[1]));
  const fnName = (fn) => {
    if (fn.type === 'FunctionDeclaration') return fn.id?.name;
    let p = fn.parent;
    while (p && p.type === 'CallExpression') p = p.parent; // memo(...), forwardRef(...)
    if (p?.type === 'VariableDeclarator' && p.id.type === 'Identifier') return p.id.name;
    if (p?.type === 'ExportDefaultDeclaration') return 'Default';
    return null;
  };
  const isComponent = (fn) => { const n = fnName(fn); return Boolean(n && /^[A-Z]/.test(n) && !callsOf.has(n)); };
  const holder = (node) => {
    let comp = null; let any = null;
    for (let p = node.parent; p; p = p.parent) {
      if (/Function/.test(p.type) && p.type !== 'FunctionBody') {
        any ??= p;
        if (isComponent(p)) { comp = p; break; }
      }
      if (p.type === 'ClassDeclaration' || p.type === 'ClassExpression') break;
    }
    if (comp) return { kind: 'hook', fn: comp };
    if (any) return { kind: 'call' };
    return { kind: 'none' };
  };
  const scopesWithin = (fn) => sourceCode.scopeManager.scopes.filter((s) => s.block.range[0] >= fn.range[0] && s.block.range[1] <= fn.range[1]);
  const nameFree = (fn, name) => {
    for (const s of scopesWithin(fn)) {
      if (s.variables.some((v) => v.name === name)) return false;
      if (s.through.some((r) => r.identifier.name === name)) return false;
    }
    // a name of the module scope (an import) would be shadowed: also refuse
    return !sourceCode.scopeManager.globalScope.childScopes.some((s) => s.variables.some((v) => v.name === name));
  };
  const hookOf = new Map(); // fn -> name
  const existingHook = (fn) => {
    if (fn.body.type !== 'BlockStatement') return null;
    for (const st of fn.body.body) {
      if (st.type !== 'VariableDeclaration') continue;
      for (const d of st.declarations) {
        if (d.id.type === 'Identifier' && d.init?.type === 'CallExpression' && d.init.callee.name === 'useT' && d.init.arguments[0]?.value === NS) return d.id.name;
      }
    }
    return null;
  };
  const nameFor = (fn) => {
    if (hookOf.has(fn)) return hookOf.get(fn).name;
    const have = existingHook(fn);
    if (have) { hookOf.set(fn, { name: have, existing: true }); return have; }
    // a name bound to another area anywhere in the file is not reused (one name, one area per file: tests read it that way)
    const taken = new Set([...src.matchAll(/const (\w+) = useT\('(\w+)'\)/g)].filter((m) => m[2] !== NS).map((m) => m[1]));
    const name = ['t', 'tt', 'tx', 'tl', 'tm'].find((n) => !taken.has(n) && nameFree(fn, n));
    if (!name) return null;
    hookOf.set(fn, { name, existing: false });
    return name;
  };
  let usesTranslate = false;
  const callFor = (node) => {
    const h = holder(node);
    if (h.kind === 'hook') { const n = nameFor(h.fn); if (n) return (key, params) => `${n}(${str(key).replace(/^"|"$/g, "'").replace(/^'(.*)'$/, (m, k) => `'${k.replace(/'/g, "\\'")}'`)}${params ? `, ${params}` : ''})`; }
    if (h.kind === 'call' || h.kind === 'hook') { usesTranslate = true; return (key, params) => `translate('${NS}', '${key}'${params ? `, ${params}` : ''})`; }
    return null;
  };

  // --- edits
  const edits = []; // { start, end, text }
  const done = new Set();
  const jsxTextParts = (raw) => {
    // React's whitespace rule for JSX text: lines trimmed (but not the outer edges of the first and last line), empty lines dropped, joined with ' '
    const lines = raw.split(/\r\n|\n|\r/);
    let out = '';
    lines.forEach((line, i) => {
      let l = line.replace(/\t/g, ' ');
      if (i !== 0) l = l.replace(/^ +/, '');
      if (i !== lines.length - 1) l = l.replace(/ +$/, '');
      if (l) { if (out) out += ' '; out += l; }
    });
    return out;
  };
  const simpleValue = (e) => {
    if (!e || e.type === 'JSXEmptyExpression') return false;
    let jsx = false;
    const seen = (n) => { if (!n || typeof n !== 'object') return; if (n.type?.startsWith('JSX')) jsx = true; for (const [k, v] of Object.entries(n)) if (k !== 'parent' && v && typeof v === 'object') (Array.isArray(v) ? v.forEach(seen) : seen(v)); };
    seen(e);
    if (jsx) return false;
    if (e.type === 'Literal') return typeof e.value === 'number';
    if (e.type === 'Identifier') {
      if (ELEMENTISH.test(e.name)) return false;
      const ref = sourceCode.getScope(e).references.find((r) => r.identifier === e) ?? null;
      const def = ref?.resolved?.defs?.[0];
      if (def?.type === 'Variable' && def.node.init && /JSX|Conditional|Logical/.test(def.node.init.type)) return false;
      return true;
    }
    if (e.type === 'MemberExpression') return !e.computed ? !ELEMENTISH.test(e.property.name) : e.property.type === 'Literal' || e.property.type === 'Identifier';
    if (e.type === 'CallExpression') {
      const c = e.callee;
      const name = c.type === 'MemberExpression' ? c.property.name : c.name;
      return /^(fmt|format\w*|money|number|date|dateTime|time|percent|quantity|compact|inr|String|Number|toLocaleString|toFixed|join|words|t|tt|tx)$/.test(name ?? '');
    }
    if (e.type === 'TemplateLiteral') return true;
    if (e.type === 'BinaryExpression') return ['+', '-', '*', '/'].includes(e.operator) && simpleValue(e.left) !== false && simpleValue(e.right) !== false;
    return false;
  };
  const phName = (e, used) => {
    let base = e.type === 'Identifier' ? e.name : e.type === 'MemberExpression' && !e.computed ? e.property.name : e.type === 'CallExpression' && e.arguments[0]?.type === 'Identifier' ? e.arguments[0].name : e.type === 'CallExpression' && e.arguments[0]?.type === 'MemberExpression' && !e.arguments[0].computed ? e.arguments[0].property.name : 'v';
    if (base === 'length' && e.object) base = (e.object.type === 'Identifier' ? e.object.name : e.object.property?.name ?? 'n') + 'Count';
    base = base.replace(/[^\w]/g, '') || 'v';
    let n = base; let i = 2;
    while (used.has(n)) n = `${base}${i++}`;
    used.add(n);
    return n;
  };

  // 1. sentences: runs of text and simple values among the children of an element
  const parents = new Set(found.filter((f) => f.kind === 'text').map((f) => f.node.parent));
  for (const parent of parents) {
    const kids = parent.children;
    let i = 0;
    while (i < kids.length) {
      // a run starts and ends on text with words; values between are joined only when simple
      if (!(kids[i].type === 'JSXText' && found.some((f) => f.node === kids[i]))) { i++; continue; }
      let j = i;
      let k = i + 1;
      while (k < kids.length) {
        const c = kids[k];
        if (c.type === 'JSXText') { if (jsxTextParts(c.value) === '' && /\n/.test(c.value)) break; j = k; k++; continue; }
        if (c.type === 'JSXExpressionContainer' && simpleValue(c.expression)) {
          // only worth it if text follows
          let m = k + 1; while (m < kids.length && kids[m].type === 'JSXExpressionContainer' && simpleValue(kids[m].expression)) m++;
          if (m < kids.length && kids[m].type === 'JSXText' && hasWords(kids[m].value)) { k = m; continue; }
        }
        break;
      }
      // also allow values before the first text: `{n} rows` (walk back from i)
      let s = i;
      while (s - 1 >= 0 && kids[s - 1].type === 'JSXExpressionContainer' && simpleValue(kids[s - 1].expression)) s--;
      if (s < i && s - 1 >= 0 && kids[s - 1].type === 'JSXText' && jsxTextParts(kids[s - 1].value) !== '' && !/\n\s*$/.test(kids[s - 1].value)) s = i; // glued to earlier text that is not part of the run: keep simple
      // trailing values glued to the last text: `Total: {n}`
      let e = j;
      while (e + 1 < kids.length && kids[e + 1].type === 'JSXExpressionContainer' && simpleValue(kids[e + 1].expression)) e++;
      const run = kids.slice(s, e + 1);
      const call = callFor(kids[i]);
      if (!call) { i = j + 1; continue; }
      const used = new Set();
      const params = [];
      let text = '';
      for (const c of run) {
        if (c.type === 'JSXText') text += jsxTextParts(c.value).length || !/\n/.test(c.value) ? (/\n/.test(c.value) ? (jsxTextParts(c.value) ? (/^\s*\n/.test(c.value) && text ? ' ' : '') + jsxTextParts(c.value) + (/\n\s*$/.test(c.value) && c !== run[run.length - 1] ? ' ' : '') : '') : c.value) : '';
        else { const n = phName(c.expression, used); params.push(`${n}: ${sourceCode.getText(c.expression)}${c.expression.type === 'Identifier' || c.expression.type === 'MemberExpression' ? " ?? ''" : ''}`); text += `{${n}}`; }
      }
      const lead = text.match(/^\s*/)[0] ? ' ' : '';
      const trail = text.match(/\s*$/)[0] ? ' ' : '';
      const core = text.trim().replace(/ {2,}/g, ' ');
      if (!hasWords(core.replace(/\{\w+\}/g, ''))) { i = e + 1; continue; }
      if (/[{}]/.test(core.replace(/\{\w+\}/g, ''))) { i = e + 1; left++; continue; }
      const key = keyFor(core);
      const repl = `${lead ? "{' '}" : ''}{${call(key, params.length ? `{ ${params.join(', ')} }` : null)}}${trail ? "{' '}" : ''}`;
      edits.push({ start: run[0].range[0], end: run[run.length - 1].range[1], text: repl });
      for (const c of run) done.add(c);
      moved++;
      i = e + 1;
    }
  }
  // 2. attributes and literals
  for (const f of found) {
    if (f.kind === 'text') { if (!done.has(f.node)) left++; continue; }
    const value = f.value ?? f.node.value;
    const call = callFor(f.node);
    if (!call) { left++; continue; }
    const core = value.trim();
    if (/[{}]/.test(core)) { left++; continue; }
    const key = keyFor(core);
    // a label with outer spaces keeps them (rare); the attribute value becomes an expression
    const [pre, post] = [value.match(/^\s*/)[0], value.match(/\s*$/)[0]];
    const expr = [pre && str(pre), call(key), post && str(post)].filter(Boolean).join(' + ');
    edits.push({ start: f.node.range[0], end: f.node.range[1], text: f.kind === 'attr' ? `{${expr}}` : expr });
    moved++;
  }
  if (!edits.length) continue;

  // 3. the hooks and the import
  for (const [fn, { name, existing }] of hookOf) {
    if (existing) continue;
    const decl = `const ${name} = useT('${NS}');`;
    if (fn.body.type === 'BlockStatement') edits.push({ start: fn.body.range[0] + 1, end: fn.body.range[0] + 1, text: `\n  ${decl}` });
    else {
      let [a, b] = fn.body.range;
      const before = sourceCode.getTokenBefore(fn.body); const after = sourceCode.getTokenAfter(fn.body);
      if (before?.value === '(' && after?.value === ')') { a = before.range[0]; b = after.range[1]; }
      edits.push({ start: a, end: a, text: `{ ${decl} return ` });
      edits.push({ start: b, end: b, text: '; }' });
    }
  }
  const needHook = [...hookOf.values()].some((h) => !h.existing);
  const names = [needHook && 'useT', usesTranslate && 'translate'].filter(Boolean);
  if (names.length) {
    const rel = relative(dirname(file), I18N).replace(/\\/g, '/');
    const spec = rel.startsWith('.') ? rel : `./${rel}`;
    const imp = sourceCode.ast.body.find((n) => n.type === 'ImportDeclaration' && n.source.value === spec);
    if (imp) {
      const have = new Set(imp.specifiers.map((s) => s.local.name));
      const add = names.filter((n) => !have.has(n));
      const lastSpec = imp.specifiers.filter((s) => s.type === 'ImportSpecifier').at(-1);
      if (add.length && lastSpec) edits.push({ start: lastSpec.range[1], end: lastSpec.range[1], text: `, ${add.join(', ')}` });
      else if (add.length) edits.push({ start: imp.range[1], end: imp.range[1], text: `\nimport { ${add.join(', ')} } from '${spec}';` });
    } else {
      const imports = sourceCode.ast.body.filter((n) => n.type === 'ImportDeclaration');
      const at = imports.length ? imports.at(-1).range[1] : 0;
      edits.push({ start: at, end: at, text: `${at ? '\n' : ''}import { ${names.join(', ')} } from '${spec}';${at ? '' : '\n'}` });
    }
  }
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  for (let x = 1; x < edits.length; x++) if (edits[x].end > edits[x - 1].start && edits[x].start !== edits[x].end && edits[x - 1].start !== edits[x - 1].end) throw new Error(`${file}: overlapping edits at ${edits[x].start}`);
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!dry) writeFileSync(file, out);
}

void textToKey;
if (!dry) {
  writeArea('en', NS, en, `the ${NS} screens`);
  // Hindi in the order of the English
  hi.data = Object.fromEntries(Object.keys(en.data).filter((k) => hi.data[k] !== undefined).map((k) => [k, hi.data[k]]));
  writeArea('hi', NS, hi, `the ${NS} screens`);
  register(NS);
}
console.error(`${NS}: ${moved} texts moved, ${left} left for a person; ${Object.keys(todo).length} keys need Hindi`);
console.log(JSON.stringify(todo, null, 1));
