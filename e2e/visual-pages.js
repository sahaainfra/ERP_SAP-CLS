// Playwright workers receive the resolved snapshot mode through TestInfo.
// They do not inherit the CLI arguments from the test runner.
export function selectVisualPages(registry, only, updateSnapshots, hasBaseline) {
  const candidates = registry.filter(page => !page.onboardingOnly && (!only || only.has(page.route)));
  if (only) {
    const available = new Set(candidates.map(page => page.route));
    const unknown = [...only].filter(route => !available.has(route));
    if (unknown.length) throw new Error(`Unknown or ineligible visual routes: ${unknown.join(', ')}`);
  }
  const updating = ['all', 'changed', 'missing'].includes(updateSnapshots);
  const pages = [];
  const withoutBaseline = [];
  for (const page of candidates) {
    if (updating || hasBaseline(page.route)) pages.push(page);
    else withoutBaseline.push(page.route);
  }
  if (!pages.length) throw new Error('No visual pages selected. Check VISUAL_ROUTES_FILE and reviewed desktop references (D-914).');
  return { pages, withoutBaseline };
}
