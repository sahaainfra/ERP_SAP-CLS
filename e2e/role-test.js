import { test as base } from '@playwright/test';
export { expect } from '@playwright/test';

// Role helpers call browser.newContext() directly, outside Playwright's built-in page fixture.
// The browser is shared by the worker. Only close contexts created during this case.
export const test = base.extend({
  roleContexts: [async ({ browser }, use) => {
    const existing = new Set(browser.contexts());
    try {
      await use();
    } finally {
      const owned = browser.contexts().filter((context) => !existing.has(context));
      await Promise.all(owned.map((context) => context.close()));
    }
  }, { auto: true }],
});
