// UI v3 parts ported from the closed PR #8: the text size of a device (text-size.css, appearance.js) and the labels of the phone cards
// of tables (tableLabels.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { columnNames, labelTable } from '../src/client/platform/design/tableLabels.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('the text sizes scale every type token of the generated scale, with the same base size, weight and line height', () => {
  const tokens = Object.fromEntries([...read('src/client/design-tokens.css').matchAll(/^\s*(--erp-(?:type|font-size)-[a-z-]+): (.+);$/gm)].map((m) => [m[1], m[2]]));
  const block = read('src/client/text-size.css').split(":root:is([data-text-size='s'], [data-text-size='l'], [data-text-size='xl']) {")[1].split('}')[0];
  const scaled = Object.fromEntries([...block.matchAll(/^\s*(--erp-[a-z-]+): (.+);$/gm)].map((m) => [m[1], m[2]]));
  // the table text of the default density scales with them, and each density that differs has its own line
  const density = Object.fromEntries([...read('src/client/design-tokens.css').matchAll(/^(:root|\[data-density="(\w+)"\]) \{[^}]*?--erp-density-font-size: (\d+px);/gms)].map((m) => [m[2] ?? 'base', m[3]]));
  assert.equal(scaled['--erp-density-font-size'], `calc(${density.base} * var(--erp-text-scale))`);
  delete scaled['--erp-density-font-size'];
  for (const [name, size] of Object.entries(density)) if (name !== 'base' && size !== density.base) assert.ok(read('src/client/text-size.css').includes(`:root[data-density='${name}']:is([data-text-size='s'], [data-text-size='l'], [data-text-size='xl']) {\n  --erp-density-font-size: calc(${size} * var(--erp-text-scale));\n}`), name);
  assert.deepEqual(Object.keys(scaled).sort(), Object.keys(tokens).sort(), 'every type token is scaled, and no other');
  for (const [name, value] of Object.entries(tokens)) {
    const m = /^(\d+) (clamp\(.*\)|\d+px)\/([\d.]+) (.+)$/.exec(value);
    const want = m ? `${m[1]} calc(${m[2]} * var(--erp-text-scale))/${m[3]} ${m[4]}` : `calc(${value} * var(--erp-text-scale))`;
    assert.equal(scaled[name], want, `${name} follows design-tokens.css`);
  }
  const css = read('src/client/text-size.css');
  for (const [size, factor] of [['s', '0.9'], ['l', '1.125'], ['xl', '1.25']]) assert.ok(css.includes(`:root[data-text-size='${size}'] { --erp-text-scale: ${factor}; }`), size);
  assert.ok(!css.includes("data-text-size='m'"), 'normal leaves the tokens as generated');
  assert.ok(read('src/client/main.jsx').indexOf("'./text-size.css'") > read('src/client/main.jsx').indexOf("'./ui-v3.css'"), 'loaded after the layers');
});

// a table as the DOM gives it, enough for the label code
const cell = (tagName, text, { label, colSpan = 1 } = {}) => {
  const attrs = new Map(label == null ? [] : [['data-label', label]]);
  return { tagName, textContent: text, colSpan, getAttribute: (k) => attrs.get(k) ?? null, hasAttribute: (k) => attrs.has(k), setAttribute: (k, v) => attrs.set(k, v), attrs };
};
const table = (head, rows, { noCards = false, headRows = 1 } = {}) => ({
  closest: (sel) => (noCards && sel === '[data-no-cards]' ? {} : null),
  tHead: { rows: Array.from({ length: headRows }, () => ({ cells: head })) },
  tBodies: [{ rows: rows.map((cells) => ({ cells })) }],
});

test('a cell without data-label takes its column name; a label the page wrote, a row header and a spanning cell are left alone', () => {
  const written = cell('TD', '12', { label: 'Qty' });
  const blank = cell('TD', '₹ 450.00');
  const rowHead = cell('TH', 'CEM-00001');
  const spanned = cell('TD', 'Total', { colSpan: 2 });
  const after = cell('TD', '900');
  const t = table([cell('TH', 'Item'), cell('TH', 'Quantity'), cell('TH', 'Rate (₹)'), cell('TH', 'Amount')], [[rowHead, written, blank, cell('TD', '5,400')], [spanned, cell('TD', ''), after]]);
  assert.deepEqual(columnNames(t), ['Item', 'Quantity', 'Rate (₹)', 'Amount']);
  assert.equal(labelTable(t), 4);
  assert.equal(written.getAttribute('data-label'), 'Qty');
  assert.equal(blank.getAttribute('data-label'), 'Rate (₹)');
  assert.equal(rowHead.hasAttribute('data-label'), false);
  assert.equal(spanned.hasAttribute('data-label'), false);
  assert.equal(after.getAttribute('data-label'), 'Amount', 'columns after a spanning cell keep their place');
  assert.equal(labelTable(t), 0, 'a second pass changes nothing');
});

test('a header spanning columns names each of them; an opted-out table and one with two header rows are left alone', () => {
  const a = cell('TD', '1'); const b = cell('TD', '2');
  assert.equal(labelTable(table([cell('TH', 'Planned', { colSpan: 2 })], [[a, b]])), 2);
  assert.equal(b.getAttribute('data-label'), 'Planned');
  const c = cell('TD', '3');
  assert.equal(labelTable(table([cell('TH', 'X')], [[c]], { noCards: true })), 0);
  assert.equal(labelTable(table([cell('TH', 'X')], [[c]], { headRows: 2 })), 0);
  assert.equal(c.hasAttribute('data-label'), false);
});
