import { routeLabel } from '../src/shared/i18n/routeLabel.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

// The pages of the application as the client registers them (src/client/modules/*/index.js), for the checks of part 03.10 that visit every page.
// D-914 / D-841 (PACK-52): the modules are every folder of src/client/modules with an index.js, not a list written by hand, which had
// left out `close` (14 pages) and `portal` (2 administration pages) of every crawl, sweep and audit.
const MODULE_DIR = new URL('../src/client/modules/', import.meta.url);
const MODULES = readdirSync(MODULE_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(new URL(`${d.name}/index.js`, MODULE_DIR))).map((d) => d.name).sort();
export function registeredPages(modules = MODULES) {
  const out = [];
  for (const module of modules) {
    const src = readFileSync(new URL(`../src/client/modules/${module}/index.js`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\{ path: '([^']+)', label: '([^']+)'([^}]*?)Page: /g)) {
      out.push({ module, route: m[1], label: routeLabel(m[2]), permission: /permission: '([^']+)'/.exec(m[3])?.[1] ?? null, onboardingOnly: /onboardingOnly: true/.test(m[3]) });
    }
  }
  return out;
}
/** The code of a page in the migration tracker: its route without the first slash, slashes as dots. */
export const pageCode = (route) => route.replace(/^\//, '').replace(/\//g, '.');

/** Every page of the registry including the portal administration pages (part 30.03: the route crawl covers 100 % of the registered routes). */
export const allRegisteredPages = () => registeredPages(MODULES);

/** PAGES_ROUTES_FILE (one route a line) limits the specs that visit every page to those routes, for checking the pages a change touched. */
export const onlyRoutes = () => (process.env.PAGES_ROUTES_FILE ? new Set(readFileSync(process.env.PAGES_ROUTES_FILE, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)) : null);
