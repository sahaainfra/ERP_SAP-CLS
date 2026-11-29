import { test, expect } from '@playwright/test';
import { company, db, jpeg, noOverflow, watch, world } from './hse-helpers.js';

// PACK-32 in the browser (ff.hse.pack32): a supervisor reports a near miss on a 360 px phone in Telugu, in under 60 seconds: the form takes the location of the
// phone as it opens, a photograph and a voice note go with the report, and the incident keeps all three. Run on the mobile project (360 x 740).
const OUT = 'test-results/pack32';
test('PACK-32 incident reported on a 360 px phone in Telugu with location, photo and voice note, in under 60 seconds', async ({ browser, request }, info) => {
  test.skip(info.project.name !== 'mobile', 'the phone report is measured at 360 px');
  test.setTimeout(120_000);
  const t = `q${Date.now().toString(36).slice(-5)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['cs', 'CSUP']]);
  const d = db(); d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.hse.pack32', ?, 'PACK-32 browser fixture', 0, 1)").run(c); d.close();
  const { baseURL } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport: { width: 360, height: 740 }, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: 17.385044, longitude: 78.486671, accuracy: 12 }, locale: 'te-IN' });
  const page = await context.newPage(); const errors = watch(page);
  await page.addInitScript(([v]) => { localStorage.setItem('erp.dev.identity', JSON.stringify(v)); localStorage.setItem('erp.appearance', JSON.stringify({ theme: 'light', density: 'comfortable', language: 'te' })); }, [{ user: s.u('cs'), roles: 'CSUP', company: String(c) }]);
  const started = Date.now();
  await page.goto('/hse/incident-report'); await expect(page.getByTestId('hse-incident-report')).toBeVisible();
  await expect(page.getByTestId('hse-inc-send')).toHaveText('నివేదిక పంపండి'); await expect(page.getByTestId('hse-inc-geo')).toHaveAttribute('data-state', 'ok');
  await page.getByTestId('hse-project').selectOption(String(s.A)); await page.getByTestId('hse-site').selectOption(String(s.site)); await page.getByTestId('hse-inc-type').selectOption('NEAR_MISS');
  await page.getByTestId('hse-inc-what').fill('స్కాఫోల్డ్ నుండి షీట్ హాయిస్ట్ దగ్గర పడింది; ఎవరికీ గాయం కాలేదు');
  await page.getByTestId('hse-inc-photo').setInputFiles({ name: 'scene.jpg', mimeType: 'image/jpeg', buffer: jpeg('scene') });
  await page.getByTestId('hse-inc-voice').setInputFiles({ name: 'note.webm', mimeType: 'audio/webm', buffer: Buffer.from('1a45dfa3', 'hex') }); await expect(page.getByTestId('hse-inc-voice-name')).not.toBeEmpty();
  await noOverflow(page); await page.screenshot({ path: `${OUT}/mobile-te-report.png`, fullPage: true });
  await page.getByTestId('hse-inc-send').click(); await expect(page.getByTestId('hse-incident-object')).toHaveAttribute('data-state', 'REPORTED');
  const seconds = (Date.now() - started) / 1000; expect(seconds, `reported in ${seconds} s`).toBeLessThan(60);
  const id = Number(new URL(page.url()).searchParams.get('id')); const q = db(); const cap = q.prepare('SELECT lat_e6, lng_e6, accuracy_m, voice_file_id FROM hse_incident_captures WHERE incident_id = ?').get(id); const photos = JSON.parse(q.prepare('SELECT photo_file_ids FROM hse_incidents WHERE id = ?').get(id).photo_file_ids || '[]'); q.close();
  expect([cap.lat_e6, cap.lng_e6, cap.accuracy_m]).toEqual([17385044, 78486671, 12]); expect(cap.voice_file_id).toBeGreaterThan(0); expect(photos.length).toBe(1);
  await noOverflow(page); await page.screenshot({ path: `${OUT}/mobile-te-reported.png`, fullPage: true });
  expect(errors, errors.join('\n')).toEqual([]); await context.close();
});
