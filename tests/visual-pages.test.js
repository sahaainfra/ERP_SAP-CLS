import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectVisualPages } from '../e2e/visual-pages.js';

// Part 03.10, FR-05 and T-01. These are the route selection rules for the visual baseline in e2e/a0-visual.spec.js.
const registry = [
  { route: '/first', onboardingOnly: true },
  { route: '/existing' }, { route: '/new' }, { route: '/outside' },
];
const scope = new Set(['/new', '/existing']);
const recorded = route => route === '/existing';

test('FR-05 D-914 visual comparison preserves the approved desktop selection and reports uncovered routes', () => {
  for (const mode of ['default', 'none', undefined]) {
    assert.deepEqual(selectVisualPages(registry, scope, mode, recorded), {
      pages: [registry[1]], withoutBaseline: ['/new'],
    });
  }
});

test('T-01 D-914 explicit Playwright snapshot modes include unrecorded pages without broadening the route file', () => {
  for (const mode of ['changed', 'all', 'missing']) {
    assert.deepEqual(selectVisualPages(registry, scope, mode, recorded), {
      pages: [registry[1], registry[2]], withoutBaseline: [],
    });
  }
  assert.deepEqual(selectVisualPages(registry, null, 'changed', recorded).pages, registry.slice(1));
});

test('T-01 a visual check cannot silently pass with an empty, misspelled or wholly unrecorded selection', () => {
  assert.throws(() => selectVisualPages(registry, new Set(), 'changed', recorded), /No visual pages/);
  assert.throws(() => selectVisualPages(registry, new Set(['/bad', '/existing']), 'none', recorded), /\/bad/);
  assert.throws(() => selectVisualPages(registry, new Set(['/new']), 'default', recorded), /D-914/);
});
