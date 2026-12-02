// PACK-73 (ADR-826): generate the Android project of the field app as a Trusted Web Activity of the PWA, from the PWA's own web manifest,
// with Google's Bubblewrap library. Generation only: building needs the Android SDK and Google's Maven (dl.google.com), and publishing is
// the owner's. Usage:
//   node generate.mjs --manifest-url https://erp-staging.example.in/manifest.webmanifest [--host erp-staging.example.in] [--out project]
// The manifest URL must be reachable (the icons are downloaded from it). The package name and host are placeholders for the owner to set.
import { TwaGenerator, TwaManifest } from '@bubblewrap/core';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const arg = (name, fallback = null) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : fallback; };
const manifestUrl = arg('--manifest-url');
if (!manifestUrl) { console.error('Give --manifest-url'); process.exit(2); }
const host = arg('--host', 'erp-staging.example.in');
const out = resolve(arg('--out', 'project'));

const webManifest = await (await fetch(manifestUrl)).json();
const twa = TwaManifest.fromWebManifestJson(new URL(manifestUrl), webManifest);
// the field app: its own package and name, opening on Field Home of the site; the URL bar hidden once assetlinks.json matches the key
Object.assign(twa, {
  packageId: 'in.example.erp.field',
  host,
  name: 'ERP Field',
  launcherName: 'ERP Field',
  startUrl: '/field?source=twa',
  enableNotifications: true,
  fallbackType: 'customtabs',
  orientation: 'portrait',
  display: 'standalone',
  isChromeOSOnly: false,
  appVersionName: '0.1.0-prototype',
  appVersionCode: 1,
  signingKey: { path: './android.keystore', alias: 'erp-field-upload' },
  // the PWA's location, camera and push all work in a TWA through Chrome; Play billing, contacts and background location do not
  features: {},
});
const problems = twa.validate?.();
if (problems) { console.error(problems); process.exit(1); }
mkdirSync(out, { recursive: true });
await new TwaGenerator().createTwaProject(out, twa, { log: console.log, info: console.log, warn: console.warn, error: console.error, debug: () => {}, verbose: false });
await twa.saveToFile(resolve(out, 'twa-manifest.json'));
console.log(`Generated the TWA project in ${out} for ${twa.packageId} on https://${twa.host}${twa.startUrl}`);
