// Part 03.03 — shared table controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectRows, tableColumns, tableWindow } from '../src/client/platform/list/useTableControls.js';
import { setRange } from '../src/client/platform/list/state.js';

const rows = [
  { id: 1, name: 'Zinc', cost: '10.01', day: '2026-12-31', count: 3, phase: 'New', paid: false },
  { id: 2, name: 'apple', cost: '2.3', day: '2026-01-01', count: 0, phase: 'Done', paid: true },
  { id: 3, name: 'Apple', cost: null, day: '', count: 1, phase: 'New', paid: false },
  { id: 4, name: 'ईंट', cost: '0', day: '2026-01-01T19:00:00Z', count: 10, phase: 'Waiting', paid: true },
  { id: 5, name: 'अमर ఇటుక', cost: '', day: null, count: 2, phase: 'Done', paid: null },
];
const columns = tableColumns(rows, [
  { key: 'name' }, { key: 'cost', type: 'money' }, { key: 'day', type: 'date' },
  { key: 'count', type: 'number' }, { key: 'phase', type: 'status', order: ['New', 'Waiting', 'Done', 'Unused'] },
  { key: 'paid', type: 'yes/no' }, { key: 'id', type: 'number', sortable: false, filterable: false },
], k => k);
const ids = (state, lang = 'en') => selectRows(rows, columns, state, lang).map(r => r.id);
const range = (key, a, b) => ids({ filters: setRange([], key, a, b) });

test('FR-02 stable language order, status ranks, flags and untouched input', () => {
  assert.deepEqual(ids({ sort: 'name' }).slice(0, 3), [2, 3, 1]);
  assert.deepEqual(ids({ sort: 'name' }, 'hi').slice(0, 2), [5, 4]);
  assert.deepEqual(ids({ sort: 'phase' }), [1, 3, 4, 2, 5]);
  assert.deepEqual(columns[4].options.map(([v]) => v), ['New', 'Waiting', 'Done']);
  assert.deepEqual(ids({ sort: '-id', filters: [{ key: 'id', op: 'eq', value: '1' }] }), [1, 2, 3, 4, 5]);
  assert.deepEqual(rows.map(r => r.id), [1, 2, 3, 4, 5]);
});

test('FR-02 value order with empty values last in either direction', () => {
  assert.deepEqual(ids({ sort: 'cost' }), [4, 2, 1, 3, 5]);
  assert.deepEqual(ids({ sort: '-cost' }), [1, 2, 4, 3, 5]);
  assert.deepEqual(ids({ sort: '-count' }), [4, 1, 5, 3, 2]);
  assert.deepEqual(ids({ sort: 'day' }), [2, 4, 1, 3, 5]);
  assert.deepEqual(ids({ sort: '-day' }), [1, 4, 2, 3, 5]);
});

test('FR-02 search only text, including Hindi, Telugu and mixed case', () => {
  assert.deepEqual(ids({ q: ' APP ' }), [2, 3]);
  assert.deepEqual(ids({ q: 'ईंट' }, 'hi'), [4]);
  assert.deepEqual(ids({ q: 'ఇటుక' }, 'te'), [5]);
  assert.deepEqual(ids({ q: '10' }), []);
});

test('FR-02 inclusive ranges, business dates, yes/no, status and contains', () => {
  assert.deepEqual(range('cost', '0', '2.3'), [2, 4]);
  assert.deepEqual(range('count', '3', ''), [1, 4]);
  assert.deepEqual(range('day', '', '2026-01-01'), [2]);
  assert.deepEqual(range('day', '2026-01-02', '2026-01-02'), [4]);
  assert.deepEqual(ids({ filters: [{ key: 'paid', op: 'eq', value: 'false' }] }), [1, 3]);
  assert.deepEqual(ids({ filters: [{ key: 'phase', op: 'in', value: 'New,Done' }, { key: 'name', op: 'contains', value: 'pp' }] }), [2, 3]);
});

test('FR-02 show all through 300, then reveal batches after filtering and sorting', () => {
  const many = Array.from({ length: 301 }, (_, i) => i);
  assert.equal(tableWindow(many.slice(1), 300).rows.length, 300);
  assert.equal(tableWindow(many, 301).rows.length, 100);
  assert.equal(tableWindow(many, 301, 200).rows.at(-1), 199);
  assert.equal(tableWindow(many, 301, 400).hasMore, false);
  assert.equal(tableWindow(many.slice(0, 29), 301).total, 29);
});

test('FR-02 only distinct populated statuses count toward the quick chip limit', () => {
  const many = Array.from({ length: 13 }, (_, i) => ({ nested: { state: 'S' + i } }));
  const config = [{ key: 'code', type: 'status', value: row => row.nested?.state }];
  const [field] = tableColumns([...many.slice(1), many[2], {}], config);
  assert.equal(field.quick, true);
  assert.equal(field.options.length, 12);
  const [other] = tableColumns(many, config);
  assert.equal(other.quick, false);
  assert.equal(other.options.length, 13);
});
