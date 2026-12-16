// Parts 26.01 and 26.02 (briefs P705–P708): the commissioning certificates, the handovers, a handover and the client asset register.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { H, noOverflow, open } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { SIGNED, hoWorld } from './ho-fixture.js';

// P705–P708 at desktop, tablet and phone on the fixture of e2e/ho-fixture.js (Tower A with systems FW-01, HV-01 and PS-01 whose MC certificates
// await the client, are issued and are in approval; the Tower A handover a draft with two assets, the Podium area handover issued, the Pump
// house B handover approved and ready with one asset). Each test reads a world of its own, since each changes it. Every form checks what the
// server checks before sending, in a summary that takes the focus and at the field, puts the server's refusals there (a second whole-project
// handover, an asset tag already listed, a checklist item changed by someone else) and keeps what was typed; the new handover form leaves no
// draft untouched and offers a typed one back; roles that only read are offered nothing to change and the server agrees; the register's rows,
// counts, pages and export follow the filters in the address, and Back from a record keeps them; nothing scrolls sideways (M-01).
const worlds = {};
const worldOf = (request, info, own) => { const k = `${info.project.name}${own}`; worlds[k] ??= hoWorld(request, `h${own}${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return worlds[k]; };
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, w.u(role), path);
const call = (request, w, role, method, path, data) => request[method](`/api/v1${path}`, { headers: H(role, w.c, w.u(role)), data });
const denied = async (browser, info, w, role, path) => { const { page, context } = await as(browser, info, w, role, path); await expect(page.getByTestId('no-permission')).toBeVisible(); const nav = await menu(page); await expect(nav.locator(`a[href="${path}"]`)).toHaveCount(0); await context.close(); };
const draftOf = async (request, w, role, code) => { const r = await call(request, w, role, 'get', `/ui/drafts/${code}`); return r.ok() ? (await r.json()).data ?? null : null; };
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${name}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`) });
const row = (page, testid, attr, value) => page.locator(`[data-testid="${testid}"][${attr}="${value}"]`);
const download = async (page, testid) => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]); return readFileSync(await d.path(), 'utf8'); };

test('P705 certificates: filters in the address, the signature offered only to the project manager, checked in a summary, a future day refused, a valid one issues it (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'c');
  // the auditor reads: no signature offered, told who signs, and the server agrees
  { const { page, context } = await as(browser, info, w, 'AUD', '/close/certificates');
    await expect(page.getByTestId('ce-row')).toHaveCount(3); await expect(page.locator('[data-testid^="ce-sign-"]')).toHaveCount(0);
    await expect(page.getByTestId('ce-scope')).toContainText('3 certificate(s) shown, 1 awaiting the client'); await expect(page.getByTestId('ce-scope')).toContainText('The project manager records');
    await context.close(); }
  expect((await call(request, w, 'AUD', 'post', `/close/commissioning/certificates/${w.certs['FW-01']}/client-sign`, { signatory: 'Asha Menon', signedOn: SIGNED, fileId: 1 })).status()).toBe(403);
  const { page, context } = await as(browser, info, w, 'PM', '/close/certificates');
  await expect(page.getByTestId('ce-row')).toHaveCount(3);
  // filters: in the address, Back restores them; a filter with no result offers to clear it
  await page.getByTestId('ce-status').selectOption('APPROVED');
  await expect(page.getByTestId('ce-row')).toHaveCount(1); expect(new URL(page.url()).searchParams.get('status')).toBe('APPROVED');
  await page.getByTestId('ce-kind').selectOption('RFC'); await expect(page.getByTestId('empty-state')).toContainText('No certificates match');
  await page.getByTestId('ce-clear-empty').click(); await expect(page.getByTestId('ce-row')).toHaveCount(3);
  await page.goBack(); await expect(page.getByTestId('empty-state')).toBeVisible(); await page.goBack(); await expect(page.getByTestId('ce-row')).toHaveCount(1);
  await page.goto('/close/certificates'); await expect(page.getByTestId('ce-row')).toHaveCount(3);
  // the signature: nothing typed, the three fields in the summary that takes the focus and at their fields
  const sign = page.getByTestId(`ce-sign-${w.certs['FW-01']}`);
  await sign.click(); await expect(sign).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('ce-sign-save').click();
  const errors = page.getByTestId('ce-sign-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Enter who signed for the client'); await expect(errors).toContainText('Enter the day the client signed'); await expect(errors).toContainText('Choose the signed copy');
  await expect(page.getByTestId('ce-signatory')).toHaveAttribute('aria-invalid', 'true');
  // a day after today: said at the date; what was typed is kept
  await page.getByTestId('ce-signatory').fill('Ravi Kumar'); await page.getByTestId('ce-date').fill('2999-01-01'); await page.getByTestId('ce-file').setInputFiles(pdf('fw-signed.pdf'));
  await page.getByTestId('ce-sign-save').click();
  await expect(errors).toContainText('cannot have signed after today'); await expect(page.getByTestId('ce-date')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('ce-signatory')).toHaveValue('Ravi Kumar');
  // valid: the certificate is issued and says so
  await page.getByTestId('ce-date').fill(SIGNED); await page.getByTestId('ce-sign-save').click();
  await expect(page.getByTestId('ce-done')).toContainText('is issued with the client'); await expect(page.getByTestId('ce-done')).toContainText('FW-01');
  await expect(row(page, 'ce-row', 'data-status', 'ISSUED')).toHaveCount(2); await expect(page.getByTestId('ce-sign-form')).toHaveCount(0);
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/close/certificates"]')).toHaveCount(1); await context.close();
  // the document controller and the client hold no tnc.view: neither the menu nor the direct link
  for (const role of ['DOC', 'X-CLI']) await denied(browser, info, w, role, '/close/certificates');
});

test('P706 handovers: new handover only for who may start one, checked in a summary, a second whole-project handover refused at the scope, drafts, filters in the address (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'h');
  { const { page, context } = await as(browser, info, w, 'AUD', '/close/handovers');
    await expect(page.getByTestId('ho-row')).toHaveCount(3); await expect(page.getByTestId('ho-add')).toHaveCount(0);
    await context.close(); }
  expect((await call(request, w, 'AUD', 'post', '/close/handovers', { projectId: w.projectA, title: 'Not allowed', scopeType: 'AREA', areaLabel: 'Roof' })).status()).toBe(403);
  const { page, context } = await as(browser, info, w, 'PM', '/close/handovers');
  await expect(page.getByTestId('ho-scope')).toContainText('3 handover(s) · Project: All projects');
  // filters: project and status in the address
  await page.getByTestId('ho-project').selectOption(String(w.projectB));
  await expect(page.getByTestId('ho-row')).toHaveCount(1); await expect(page.getByTestId('ho-scope')).toContainText('Pump house B');
  await page.getByTestId('ho-project').selectOption(String(w.projectA)); await page.getByTestId('ho-status').selectOption('ISSUED');
  await expect(page.getByTestId('ho-row')).toHaveCount(1); await expect(page.getByTestId('ho-row')).toContainText('Podium');
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ projectId: String(w.projectA), status: 'ISSUED' });
  await page.getByTestId('ho-status').selectOption('CANCELLED'); await expect(page.getByTestId('empty-state')).toContainText('No handovers match');
  await page.getByTestId('ho-clear-empty').click(); await expect(page.getByTestId('ho-row')).toHaveCount(3);
  // the form: untouched, no draft
  const add = page.getByTestId('ho-add'); await add.click(); await expect(add).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId('nh-project').focus(); await page.getByTestId('nh-title').focus(); await page.getByTestId('nh-dlp').focus();
  await page.waitForTimeout(2_000); expect(await draftOf(request, w, 'PM', 'close.new_handover')).toBeNull();
  // nothing typed: project and title in the summary that takes the focus and at their fields
  await page.getByTestId('nh-save').click();
  const errors = page.getByTestId('nh-errors'); await expect(errors).toBeFocused();
  await expect(errors).toContainText('Project: Choose the project'); await expect(errors).toContainText('Title: Enter a title of 3 to 200 characters');
  await expect(page.getByTestId('nh-title')).toHaveAttribute('aria-invalid', 'true');
  await errors.getByRole('link', { name: /Title/ }).click(); await expect(page.getByTestId('nh-title')).toBeFocused();
  // an area without its name and months out of range
  await page.getByTestId('nh-project').selectOption(String(w.projectA)); await page.getByTestId('nh-title').fill('Second Tower A handover');
  await page.getByTestId('nh-scope').selectOption('AREA'); await page.getByTestId('nh-dlp').fill('200'); await page.getByTestId('nh-save').click();
  await expect(errors).toContainText('Area: Name the area handed over'); await expect(errors).toContainText('Enter whole months from 0 to 120');
  // a second whole-project handover: the server's 409 at the scope; what was typed is kept
  await page.getByTestId('nh-scope').selectOption('PROJECT'); await page.getByTestId('nh-dlp').fill('12'); await page.getByTestId('nh-save').click();
  await expect(errors).toContainText('already has a whole-project handover'); await expect(page.getByTestId('nh-scope')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('nh-title')).toHaveValue('Second Tower A handover');
  // typed: kept as a draft and offered back after a reload
  await page.getByTestId('nh-scope').selectOption('AREA'); await page.getByTestId('nh-area').fill('Basement'); await page.getByTestId('nh-dlp').fill('6'); await page.getByTestId('nh-title').focus();
  await expect.poll(() => draftOf(request, w, 'PM', 'close.new_handover').then((d) => d?.payload?.areaLabel ?? null), { timeout: 10_000 }).toBe('Basement');
  await page.reload(); await page.getByTestId('ho-add').click(); await expect(page.getByTestId('draft-banner')).toBeVisible();
  await page.getByTestId('draft-banner').getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByTestId('nh-area')).toHaveValue('Basement'); await expect(page.getByTestId('nh-title')).toHaveValue('Second Tower A handover');
  // valid: the new handover opens as a draft; the draft is gone
  await page.getByTestId('nh-save').click();
  await expect(page.getByTestId('close-handover')).toHaveAttribute('data-status', 'DRAFT'); await expect(page.locator('#hd-h')).toContainText('Second Tower A handover');
  await expect.poll(() => draftOf(request, w, 'PM', 'close.new_handover')).toBeNull();
  await openSecondaryActions(page);
  await page.getByTestId('hd-back').first().click(); await expect(page.getByTestId('ho-row')).toHaveCount(3); // the back link keeps the project
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/close/handovers"]')).toHaveCount(1); await context.close();
  await denied(browser, info, w, 'X-CLI', '/close/handovers');
});

test('P707 a handover: each item recorded with its evidence, a reason for not applicable, a change by someone else caught, assets checked, read-only roles, the signature, missing and none (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info, 'o'); const it = w.itemsA;
  const { page, context } = await as(browser, info, w, 'PM', `/close/handover?id=${w.hoA}`);
  await expect(page.getByTestId('close-handover')).toHaveAttribute('data-status', 'DRAFT');
  await expect(page.getByTestId('hd-ready')).toHaveAttribute('data-ready', 'no'); await expect(page.getByTestId('hd-request-later')).toBeVisible();
  // an item done without its evidence: said in the summary and at the field; with the file it is done
  const edit = page.getByTestId(`hi-edit-${it.OM_MANUAL}`); await edit.click(); await expect(edit).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId(`hi-note-${it.OM_MANUAL}`).fill('Volumes 1 to 3');
  await page.getByTestId(`hi-done-${it.OM_MANUAL}`).click();
  const errors = page.getByTestId('hi-errors'); await expect(errors).toBeFocused(); await expect(errors).toContainText('Choose the file that shows the item is done');
  await expect(page.getByTestId(`hi-note-${it.OM_MANUAL}`)).toHaveValue('Volumes 1 to 3');
  await page.getByTestId(`hi-file-${it.OM_MANUAL}`).setInputFiles(pdf('om-manuals.pdf')); await page.getByTestId(`hi-done-${it.OM_MANUAL}`).click();
  await expect(page.getByTestId('hi-recorded')).toContainText('Operation and maintenance manuals: Done'); await expect(row(page, 'hd-item', 'data-category', 'OM_MANUAL')).toHaveAttribute('data-status', 'DONE');
  // not applicable without a reason, then with one
  await page.getByTestId(`hi-edit-${it.SPARES}`).click(); await page.getByTestId(`hi-na-${it.SPARES}`).click();
  await expect(errors).toContainText('Say why the item does not apply'); await expect(page.getByTestId(`hi-note-${it.SPARES}`)).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId(`hi-note-${it.SPARES}`).fill('Not in the contract'); await page.getByTestId(`hi-na-${it.SPARES}`).click();
  await expect(row(page, 'hd-item', 'data-category', 'SPARES')).toHaveAttribute('data-status', 'NOT_APPLICABLE');
  // commissioning: done with the issued certificate of HV-01
  await page.getByTestId(`hi-edit-${it.COMMISSIONING}`).click(); await page.getByTestId(`hi-done-${it.COMMISSIONING}`).click();
  await expect(errors).toContainText('Choose the issued commissioning certificate');
  await page.getByTestId(`hi-cert-${it.COMMISSIONING}`).selectOption(String(w.certs['HV-01'])); await page.getByTestId(`hi-done-${it.COMMISSIONING}`).click();
  await expect(row(page, 'hd-item', 'data-category', 'COMMISSIONING')).toHaveAttribute('data-status', 'DONE');
  // someone else records the warranty while it is open here: the server's 409 with the way to reload
  await page.getByTestId(`hi-edit-${it.WARRANTY}`).click(); await page.getByTestId(`hi-file-${it.WARRANTY}`).setInputFiles(pdf('warranty.pdf'));
  expect((await call(request, w, 'PM', 'post', `/close/handover-items/${it.WARRANTY}/record`, { status: 'DONE', fileId: w.signedCopy })).status()).toBe(200);
  await page.getByTestId(`hi-done-${it.WARRANTY}`).click();
  await expect(errors).toContainText('changed since you opened it'); await page.getByTestId('hi-reload').click();
  await expect(row(page, 'hd-item', 'data-category', 'WARRANTY')).toHaveAttribute('data-status', 'DONE'); await expect(page.getByTestId('hi-form')).toHaveCount(0);
  // assets: nothing typed, then a tag already listed (409 at the tag, what was typed kept), then a valid one
  await page.getByTestId('as-add').click();
  const asErr = page.getByTestId('as-errors'); await expect(asErr).toBeFocused(); await expect(asErr).toContainText('Enter the tag'); await expect(asErr).toContainText('Describe the asset');
  await page.getByTestId('as-tagNo').fill('DG-01'); await page.getByTestId('as-description').fill('Second generator'); await page.getByTestId('as-add').click();
  await expect(asErr).toContainText('already lists DG-01'); await expect(page.getByTestId('as-tagNo')).toHaveAttribute('aria-invalid', 'true'); await expect(page.getByTestId('as-description')).toHaveValue('Second generator');
  await page.getByTestId('as-tagNo').fill('DG-02'); await page.getByTestId('as-add').click();
  await expect(page.getByTestId('as-added')).toContainText('DG-02 was added'); await expect(page.getByTestId('hd-assets').getByTestId('ca-row')).toHaveCount(3);
  await expect(page.getByTestId('hd-assets').getByRole('region')).toHaveAttribute('aria-label', 'Client Asset Register');
  // the dossier index: its scope stated, downloaded, and said so
  await expect(page.getByTestId('hd-dossier-scope')).toContainText('10 checklist item(s)');
  await openSecondaryActions(page);
  expect(await download(page, 'hd-dossier-csv')).toContain('OM_MANUAL'); await expect(page.getByTestId('hd-exported')).toContainText('10 item(s)');
  await noOverflow(page);
  // the page is reached from the handovers, not the menu
  await expect((await menu(page)).locator('a[href="/close/handover"]')).toHaveCount(0); await context.close();
  // the auditor and the QA/QC engineer read: nothing to record, said so; only the auditor exports; the server agrees
  for (const role of ['AUD', 'QCE']) {
    const r = await as(browser, info, w, role, `/close/handover?id=${w.hoA}`);
    await expect(r.page.getByTestId('hd-readonly')).toBeVisible(); await expect(r.page.locator('[data-testid^="hi-edit-"]')).toHaveCount(0); await expect(r.page.getByTestId('hd-asset-form')).toHaveCount(0);
    await expect(r.page.getByTestId('hd-dossier-csv')).toHaveCount(role === 'AUD' ? 1 : 0);
    await r.context.close();
  }
  expect((await call(request, w, 'AUD', 'post', `/close/handover-items/${it.KEYS}/record`, { status: 'DONE', note: 'Not allowed' })).status()).toBe(403);
  // the approved handover: the auditor is told who signs; the project manager's signature, checked, then valid, issues it
  { const r = await as(browser, info, w, 'AUD', `/close/handover?id=${w.hoB}`);
    await expect(r.page.getByTestId('hd-who-signs')).toBeVisible(); await expect(r.page.getByTestId('hd-sign-form')).toHaveCount(0); await r.context.close(); }
  { const r = await as(browser, info, w, 'PM', `/close/handover?id=${w.hoB}`); const p = r.page;
    await p.getByTestId('hd-sign').click();
    const sErr = p.getByTestId('hd-sign-errors'); await expect(sErr).toBeFocused(); await expect(sErr).toContainText('Choose the signed copy');
    await p.getByTestId('hd-signatory').fill('Asha Menon'); await p.getByTestId('hd-date').fill(SIGNED); await p.getByTestId('hd-file').setInputFiles(pdf('handover-signed.pdf'));
    await p.getByTestId('hd-sign').click();
    await expect(p.getByTestId('close-handover')).toHaveAttribute('data-status', 'ISSUED'); await expect(p.getByTestId('hd-issued')).toContainText('Signed by Asha Menon on 2026-11-20');
    await expect(p.getByTestId('hd-locked')).toBeVisible(); await r.context.close(); }
  // none chosen and one that does not exist: said, with the way back
  { const r = await as(browser, info, w, 'PM', '/close/handover');
    await expect(r.page.getByTestId('close-handover')).toHaveAttribute('data-state', 'none'); await expect(r.page.getByTestId('hd-back')).toHaveAttribute('href', '/close/handovers');
    await r.page.goto('/close/handover?id=999999'); await expect(r.page.getByTestId('ho-missing')).toBeVisible(); await expect(r.page.getByTestId('error-state')).toHaveCount(0);
    await r.context.close(); }
  await denied(browser, info, w, 'X-CLI', `/close/handover?id=${w.hoA}`);
});

test('P708 client asset register: server filters, counts, pages and the export in the address; Back from a record keeps the view; export only with ho.export; a filter sheet on a phone (M-01)', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const w = await worldOf(request, info, 'a'); const phone = info.project.name === 'mobile';
  const { page, context } = await as(browser, info, w, 'PM', '/close/client-assets');
  const rows = page.getByTestId('ca-row');
  await expect(rows).toHaveCount(3); await expect(page.getByTestId('ca-scope')).toContainText('3 asset(s) · Project: All projects · Handover: All handovers');
  await expect(page.getByTestId('ca-export-scope')).toContainText('the 3 asset(s) of these filters');
  await expect(page.getByTestId('ca-list').getByRole('region')).toHaveAttribute('aria-label', 'Client Asset Register');
  // the project filter: on a phone from the sheet, elsewhere in the row; the server's rows, the count and the export follow it
  if (phone) {
    await expect(page.getByTestId('ca-project')).toBeHidden(); await page.getByTestId('ca-filters').click();
    await page.getByTestId('cas-project').selectOption(String(w.projectB)); await expect(page.getByTestId('ca-sheet-done')).toContainText('Show 1 asset(s)'); await page.getByTestId('ca-sheet-done').click();
  } else { await expect(page.getByTestId('ca-filters')).toBeHidden(); await page.getByTestId('ca-project').selectOption(String(w.projectB)); }
  await expect(rows).toHaveCount(1); await expect(rows).toContainText('PMP-01'); expect(new URL(page.url()).searchParams.get('projectId')).toBe(String(w.projectB));
  await expect(page.getByTestId('ca-scope')).toContainText('1 asset(s) · Project: '); await expect(page.getByTestId('ca-scope')).toContainText('Pump house B');
  await openSecondaryActions(page);
  const csv = await download(page, 'ca-export'); expect(csv).toContain('PMP-01'); expect(csv).not.toContain('DG-01');
  await expect(page.getByTestId('ca-exported')).toContainText('1 asset(s) were exported');
  // open the record and come back: the filter and its rows are kept
  await rows.getByRole('link').click(); await expect(page.getByTestId('close-handover')).toHaveAttribute('data-status', 'APPROVED');
  await page.goBack(); await expect(rows).toHaveCount(1); expect(new URL(page.url()).searchParams.get('projectId')).toBe(String(w.projectB));
  // pages of 25: 27 assets of the Tower A handover
  for (let i = 1; i <= 25; i += 1) await w.as('PM', 'post', `/close/handovers/${w.hoA}/assets`, { tagNo: `FCU-${String(i).padStart(2, '0')}`, description: `Fan coil unit ${i}` });
  await page.goto(`/close/client-assets?handoverId=${w.hoA}`);
  await expect(rows).toHaveCount(25); await expect(page.getByTestId('ca-scope')).toContainText('27 asset(s)'); await expect(page.getByTestId('ca-scope')).toContainText('Showing 1 to 25');
  await expect(page.locator('.pager')).toContainText('27 assets, page 1 of 2');
  await page.locator('.pager').getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(2); expect(new URL(page.url()).searchParams.get('page')).toBe('2'); await expect(page.getByTestId('ca-scope')).toContainText('Showing 26 to 27');
  await expect(page.getByTestId('ca-export-scope')).toContainText('the 27 asset(s) of these filters, every page');
  await page.goBack(); await expect(rows).toHaveCount(25);
  // a page past the end shows the last one
  await page.goto(`/close/client-assets?handoverId=${w.hoA}&page=9`); await expect(rows).toHaveCount(2);
  // no match: said, with the way to clear
  await page.goto(`/close/client-assets?handoverId=${w.hoArea}`); await expect(page.getByTestId('empty-state')).toContainText('No assets match');
  await page.getByTestId('ca-clear-empty').click(); await expect(rows).toHaveCount(25);
  await noOverflow(page);
  await expect((await menu(page)).locator('a[href="/close/client-assets"]')).toHaveCount(1); await context.close();
  // the QA/QC engineer reads the register without the export, and the server agrees
  { const r = await as(browser, info, w, 'QCE', '/close/client-assets');
    await expect(r.page.getByTestId('ca-scope')).toContainText('28 asset(s)'); await openSecondaryActions(r.page); await expect(r.page.getByTestId('ca-export')).toHaveCount(0); await r.context.close(); }
  expect((await call(request, w, 'QCE', 'get', '/close/client-assets/export')).status()).toBe(403);
  await denied(browser, info, w, 'X-CLI', '/close/client-assets');
});
