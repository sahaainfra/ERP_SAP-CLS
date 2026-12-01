// PACK-44: runs pack-reports/tools/overflow-sweep.spec.js against the E2E throw-away servers (as playwright.clip.config.js does).
import { fileURLToPath } from 'node:url';
import base from '../../playwright.config.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const exe = process.env.PW_EXE;
export default { ...base, testDir: '.', testMatch: 'overflow-sweep.spec.js', projects: [{ name: 'sweep', use: { ...base.use, ...(exe ? { channel: undefined, launchOptions: { ...base.use.launchOptions, executablePath: exe } } : {}) } }], webServer: base.webServer.map((w) => ({ ...w, cwd: root })) };
