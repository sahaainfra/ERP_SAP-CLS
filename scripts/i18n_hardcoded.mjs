#!/usr/bin/env node
// node scripts/i18n_hardcoded.mjs [--write] [--check]   (PACK-59; regression stage i18n-hardcoded)
// User-visible English written in the client's plain .js files (the .jsx screens are clean: the rule text/no-hardcoded-text is an error there
// since AUD-DEF-016, but it reads JSX only). Here a rule of its own finds English in the properties people read (label, title, message, ...) and in
// alert/confirm/toast, and the count per module is a ratchet (docs/erp/i18n/hardcoded-baseline.json):
// a module may only go down, so new code moves its text to the catalogue (scripts/i18n_move.mjs) and the old is moved module by module.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { ESLint } from 'eslint';

// user-visible English in plain .js: the string value of a property people read, and the text given to alert/confirm/toast
const SHOWN = new Set(['label', 'title', 'placeholder', 'message', 'description', 'heading', 'help', 'hint', 'tooltip', 'empty', 'emptyText', 'caption', 'subtitle', 'confirm', 'confirmText', 'ariaLabel', 'text', 'summary', 'success', 'error']);
const looksLikeText = (s) => typeof s === 'string' && /[A-Za-z]{2,}/.test(s) && /[A-Za-z]{3,}\s|^[A-Z][a-z]{2,}/.test(s) && !/^[a-z0-9_.:-]+$/.test(s) && !/^(https?:|\/|#|[a-z]+\.[a-z_.]+$)/.test(s);
const shownText = {
  meta: { type: /** @type {const} */ ('problem'), schema: [] },
  create(context) {
    const report = (node) => context.report({ node, message: 'User-visible text belongs in the catalogue' });
    return {
      Property(node) {
        const k = node.key?.name ?? node.key?.value;
        if (SHOWN.has(k) && node.value?.type === 'Literal' && looksLikeText(node.value.value)) report(node.value);
        if (SHOWN.has(k) && node.value?.type === 'TemplateLiteral' && node.value.quasis.some((q) => looksLikeText(q.value.cooked))) report(node.value);
      },
      CallExpression(node) {
        const n = node.callee?.name ?? node.callee?.property?.name;
        if (['alert', 'confirm', 'toast', 'notify', 'showToast'].includes(n) && node.arguments[0]?.type === 'Literal' && looksLikeText(node.arguments[0].value)) report(node.arguments[0]);
      },
    };
  },
};

const BASELINE = 'docs/erp/i18n/hardcoded-baseline.json';
const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [{ files: ['**/*.js'], languageOptions: { ecmaVersion: 2025, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } }, plugins: { text: { rules: { 'shown-text': shownText } } }, rules: { 'text/shown-text': 'error' } }],
});
const results = await eslint.lintFiles(['src/client/**/*.js']);
const byModule = {}; const byFile = {}; let total = 0;
for (const r of results) {
  const n = r.messages.filter((m) => m.ruleId === 'text/shown-text').length;
  if (!n) continue;
  const rel = r.filePath.slice(r.filePath.indexOf('src/client/'));
  const mod = /src\/client\/modules\/([^/]+)/.exec(rel)?.[1] ?? `platform:${rel.split('/')[2]}`;
  byModule[mod] = (byModule[mod] ?? 0) + n; byFile[rel] = n; total += n;
}
const args = process.argv.slice(2);
if (args.includes('--write')) { mkdirSync('docs/erp/i18n', { recursive: true }); writeFileSync(BASELINE, `${JSON.stringify({ total, byModule }, null, 1)}\n`); console.log(`Wrote ${BASELINE}: ${total} texts in ${Object.keys(byModule).length} modules.`); }
if (args.includes('--check')) {
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
  const grew = Object.entries(byModule).filter(([m, n]) => n > (base.byModule[m] ?? 0)).map(([m, n]) => `${m}: ${n} (recorded ${base.byModule[m] ?? 0})`);
  if (grew.length) { console.error(`Hard-coded text grew in ${grew.join('; ')}. Move the new text to the catalogue (scripts/i18n_move.mjs).`); process.exit(1); }
  console.log(`Hard-coded text in client .js: ${total} (recorded ${base.total}); no module grew.`);
}
if (!args.includes('--write') && !args.includes('--check')) { console.log(total, JSON.stringify(Object.entries(byModule).sort((a, b) => b[1] - a[1]).slice(0, 20))); for (const [f, n] of Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log(`  ${n} ${f}`); }
