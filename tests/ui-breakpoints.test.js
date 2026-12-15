import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSharedWidths, widthViolations } from '../scripts/ui_breakpoints.mjs';
import { PHONE, labelTable } from '../src/client/platform/list/tableCardLabels.js';

test('Shared styles use the light theme breakpoints and phone table labels stop before 600 px', () => {
  assert.equal(PHONE, '(max-width: 599.98px)');
  assert.deepEqual(checkSharedWidths(), []);
});

test('The width check covers compound media queries and ignores comments and other features', () => {
  const css = `
    /* @media (max-width: 320px) {} */
    @media (min-width: 600px) and (max-width: 1199.98px) {}
    @media (min-width: 1200px), (min-width: 1600px) {}
    @media (prefers-reduced-motion: reduce) { .item { width: 900px; } }
    @media (max-width: 599.98px), (pointer: coarse) {}
    @media (min-width: 600px) and (max-width: 767px) {}
    @media screen and (40em < width < 64em) {}
    @media (pointer: coarse), (min-width: 37.5rem) {}
    @media (width <= 599.98px), (width >= 600px) {}
    @media (width <= 640px) {}
  `;
  const violations = widthViolations(css, 'sample.css');
  assert.equal(violations.length, 4);
  assert.match(violations[0], /sample.css:7 .*767px/);
  assert.match(violations[1], /40em/);
  assert.match(violations[2], /37.5rem/);
  assert.match(violations[3], /640px/);
});

test('U-06 phone cards use the last header row and preserve supplied labels', () => {
  const cell = (tagName, textContent, colSpan = 1) => {
    const attrs = new Map();
    return { tagName, textContent, colSpan, getAttribute: (k) => attrs.get(k), hasAttribute: (k) => attrs.has(k), setAttribute: (k, v) => attrs.set(k, v) };
  };
  const cells = [cell('TH', 'Line 1'), cell('TD', '15'), cell('TD', '20')];
  cells[2].setAttribute('data-label', 'Custom');
  const table = {
    tHead: { rows: [{ cells: [cell('TH', 'Items', 3)] }, { cells: [cell('TH', 'Line'), cell('TH', 'Total   quantity', 2)] }] },
    tBodies: [{ rows: [{ cells }] }],
  };
  assert.equal(labelTable(table), 2);
  assert.deepEqual(cells.map((c) => c.getAttribute('data-label')), ['Line', 'Total quantity', 'Custom']);
  assert.equal(labelTable(table), 0);
});
