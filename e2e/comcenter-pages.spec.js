import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { api, company, everySize, open, people, sql, watch } from './cls-page-helpers.js';

// Development-header mode (port 3100). P128 Communication Center, P129 Pending Acknowledgements and P130 Instruction Register (part 05.04): figures that are the server's for the person, their time and a failed
// refresh that keeps them, acknowledgements one by one and together, the register's filters, pages, totals and export in step with the server, Back after an instruction, and access for two members and a non-member.
// Each scenario checks desktop, tablet and phone itself.
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const flagOff = (request, c, why) => api(request, c, 'SYSADM', 'cls-admin', 'patch', '/core/feature-flags/ff.msg.p0504', { scope: { level: 'company', companyId: c }, enabled: false, reason: why });
const instruct = async (request, c, roles, user, conv, body, priority, dueAt = '2027-01-15') => {
  const m = await api(request, c, roles, user, 'post', `/msg/conversations/${conv}/messages`, { body });
  return api(request, c, roles, user, 'post', `/msg/messages/${m.id}/instruction`, { priority, dueAt });
};
/** Rows of a CSV file (quoted fields may hold commas and line breaks). */
const csvRows = (text) => {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch; continue; }
    if (ch === '"') quoted = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some(Boolean));
};
const todayIST = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const tomorrowIST = () => new Date(Date.now() + 29.5 * 3_600_000).toISOString().slice(0, 10);

test('FR-02 FR-06 P128 Communication Center figures, time, refresh offline, acknowledge, resolve an escalation and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P128');
  const [pm, s1, s2] = ['p128-pm', 'p128-se', 'p128-se2'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [s1, ['SE'], 'Sanjay Engineer'], [s2, ['SE'], 'Sunil Engineer'], ['p128-out', ['EMP'], 'Ojas Outsider']]);
  const conv = (await api(request, c, 'PM', pm, 'post', '/msg/conversations', { type: 'GROUP', title: 'Pier 4 crew', members: [s1, s2] })).id;
  await instruct(request, c, 'PM', pm, conv, 'Stop all concreting on pier 4 until the pump is re-calibrated', 'HIGH');
  await instruct(request, c, 'PM', pm, conv, 'Send the cube register by Friday', 'NORMAL');
  await api(request, c, 'SE', s1, 'post', `/msg/conversations/${conv}/escalate`, { reason: 'Pump calibration certificate still missing', afterHours: 24 });
  const server = await api(request, c, 'SE', s1, 'get', '/msg/center/summary');
  expect(server.tiles.pendingAcknowledgements.pending).toBe(2);

  const { page, context } = await open(browser, info, c, 'SE', s1, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/center"]').first().click();
  const root = page.getByTestId('comm-center');
  await expect(root.getByRole('heading', { name: 'Communication Center', level: 1 })).toBeVisible();
  // the figures are the server's for this person, with the time they were read
  await expect(page.getByTestId('tile-acks')).toContainText(`${server.tiles.pendingAcknowledgements.pending}Pending acknowledgements`);
  await expect(page.getByTestId('tile-important')).toContainText(`${server.tiles.importantInstructions.open}Important instructions`);
  await expect(page.getByTestId('tile-chats')).toContainText(`${server.tiles.myChats.total}My chats`);
  await expect(page.getByTestId('cc-status')).toHaveText(/^Your conversations and instructions only\. Figures as of \d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2} \(India time\)/);
  await expect(page.getByTestId('cc-pending-row')).toHaveCount(2);
  await everySize(page, root, 'p128-after');

  // no connection: Refresh says the figures are from before, the page stays, and an acknowledgement says it was not sent
  await context.setOffline(true);
  await page.getByTestId('cc-refresh').click();
  await expect(page.getByTestId('cc-status')).toContainText('No connection: the figures are from');
  await expect(page.getByTestId('tile-acks')).toBeVisible();
  await page.getByRole('button', { name: 'Acknowledge Send the cube register by Friday' }).click();
  await expect(page.getByTestId('cc-error')).toHaveText('It could not be sent. Check the connection and try again.');
  await context.setOffline(false);
  await page.getByRole('button', { name: 'Acknowledge Send the cube register by Friday' }).click();
  await expect(page.getByTestId('cc-notice')).toHaveText('"Send the cube register by Friday" acknowledged.');
  await expect(page.getByTestId('cc-notice')).toBeFocused();
  await expect(page.getByTestId('tile-acks')).toContainText('1Pending acknowledgements');
  expect((await api(request, c, 'SE', s1, 'get', '/msg/acknowledgements/pending')).counts.pending).toBe(1);

  // resolving an escalation asks how on the page; too short is refused before sending
  await page.getByRole('button', { name: 'Resolve the escalation of Pier 4 crew' }).click();
  await page.getByTestId('cc-resolve-how').fill('ok');
  await page.getByTestId('cc-resolve-send').click();
  await expect(page.getByTestId('cc-esc-error')).toHaveText('Say how it was resolved (at least 3 characters).');
  await page.getByTestId('cc-resolve-how').fill('Certificate received from the supplier');
  await page.getByTestId('cc-resolve-send').click();
  await expect(page.getByTestId('cc-esc-row')).toHaveCount(0);
  expect((await api(request, c, 'SE', s1, 'get', '/msg/escalations?view=mine')).rows[0].status).toBe('RESOLVED');
  expect(errors).toEqual([]);

  // the second member sees their own two; a person outside the conversation sees none of it (the route has no permission: everyone has a Center of their own)
  const two = await open(browser, info, c, 'SE', s2, '/collab/center');
  await expect(two.page.getByTestId('tile-acks')).toContainText('2Pending acknowledgements');
  const out = await open(browser, info, c, 'EMP', 'p128-out', '/');
  await (await menu(out.page)).locator('a[href="/collab/center"]').first().click();
  await expect(out.page.getByTestId('tile-acks')).toContainText('0Pending acknowledgements');
  await expect(out.page.getByTestId('cc-pending-row')).toHaveCount(0);
  await expect(out.page.getByText('Stop all concreting')).toHaveCount(0);

  await flagOff(request, c, 'Verify Communication Center access');
  await page.goto('/collab/center');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/center"]')).toHaveCount(0);
});

test('FR-03 P129 Pending Acknowledgements order, totals, together and one by one, offline answer kept and scope', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(150_000);
  const c = await company(request, 'P129');
  const [pm, s1, s2] = ['p129-pm', 'p129-se', 'p129-se2'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [s1, ['SE'], 'Sanjay Engineer'], [s2, ['SE'], 'Sunil Engineer'], ['p129-out', ['EMP'], 'Ojas Outsider']]);
  const conv = (await api(request, c, 'PM', pm, 'post', '/msg/conversations', { type: 'GROUP', title: 'Pier 4 crew', members: [s1, s2] })).id;
  const urgent = await instruct(request, c, 'PM', pm, conv, 'Evacuate the pier 4 deck before the crane lift', 'URGENT');
  const late = await instruct(request, c, 'PM', pm, conv, 'Send the cube register', 'NORMAL');
  await instruct(request, c, 'PM', pm, conv, 'Update the shuttering checklist', 'LOW');
  // one instruction is past its due time (placed directly, so the run does not have to wait for it)
  sql('UPDATE msg_instructions SET due_at = ? WHERE id = ?', '2026-01-10T18:29:59.999Z', late.id);
  const server = await api(request, c, 'SE', s1, 'get', '/msg/acknowledgements/pending');
  expect(server.counts).toEqual({ pending: 3, overdue: 1, urgent: 1 });

  const { page, context } = await open(browser, info, c, 'SE', s1, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/acknowledgements"]').first().click();
  const root = page.getByTestId('pending-acks');
  await expect(root.getByRole('heading', { name: 'Pending Acknowledgements', level: 1 })).toBeVisible();
  await expect(page.getByTestId('pa-count-pending')).toHaveText('3');
  await expect(page.getByTestId('pa-count-overdue')).toHaveText('1');
  await expect(page.getByTestId('pa-count-urgent')).toHaveText('1');
  await expect(page.getByTestId('pa-status')).toHaveText(/^As of \d{2}-[A-Z][a-z]{2}-\d{4} \d{2}:\d{2} \(India time\)/);
  // overdue first, then by priority: the server's order
  await expect(page.getByTestId('pa-row').locator('th')).toHaveText(server.rows.map((r) => new RegExp(r.title)));
  await expect(page.getByTestId('pa-row').first()).toContainText('10-Jan-2026 23:59 · overdue');
  await everySize(page, root, 'p129-after');

  // a high or urgent one cannot go in a bulk acknowledgement
  await page.getByRole('checkbox', { name: 'Select Evacuate the pier 4 deck before the crane lift' }).check();
  await expect(page.getByTestId('pa-bulk')).toBeDisabled();
  await expect(root).toContainText('acknowledged one by one');
  await page.getByRole('checkbox', { name: 'Select Evacuate the pier 4 deck before the crane lift' }).uncheck();
  // the two that may go together
  await page.getByTestId('pa-pick-all').click();
  await expect(page.getByTestId('pa-bulk')).toHaveText('Acknowledge the selected (2)');
  await page.getByTestId('pa-bulk').click();
  await expect(page.getByTestId('pa-notice')).toHaveText('2 acknowledged.');
  await expect(page.getByTestId('pa-notice')).toBeFocused();
  await expect(page.getByTestId('pa-row')).toHaveCount(1);
  await expect(page.getByTestId('pa-count-pending')).toHaveText('1');

  // no connection: the acknowledgement says it was not sent and the answer stays; once back, it is sent with the answer
  await page.getByTestId('pa-answer').fill('Deck cleared at 10:40');
  await context.setOffline(true);
  await page.getByTestId('pa-ack').click();
  await expect(page.getByTestId('pa-error')).toHaveText('It could not be sent. Check the connection and try again; your answer is kept.');
  await expect(page.getByTestId('pa-answer')).toHaveValue('Deck cleared at 10:40');
  await context.setOffline(false);
  await page.getByTestId('pa-ack').click();
  await expect(page.getByTestId('pa-notice')).toHaveText('"Evacuate the pier 4 deck before the crane lift" acknowledged.');
  await expect(root.getByText('Nothing to acknowledge')).toBeVisible();
  const detail = await api(request, c, 'PM', pm, 'get', `/msg/instructions/${urgent.id}`);
  expect(detail.recipients.find((r) => r.username === s1).response).toBe('Deck cleared at 10:40');
  expect(errors).toEqual([]);

  // the second member still has all three; a person outside the conversation has nothing to acknowledge
  const two = await open(browser, info, c, 'SE', s2, '/collab/acknowledgements');
  await expect(two.page.getByTestId('pa-row')).toHaveCount(3);
  const out = await open(browser, info, c, 'EMP', 'p129-out', '/');
  await (await menu(out.page)).locator('a[href="/collab/acknowledgements"]').first().click();
  await expect(out.page.getByText('Nothing to acknowledge')).toBeVisible();
  await expect(out.page.getByTestId('pa-count-pending')).toHaveText('0');

  await flagOff(request, c, 'Verify Pending Acknowledgements access');
  await page.goto('/collab/acknowledgements');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/acknowledgements"]')).toHaveCount(0);
});

test('FR-03 P130 Instruction Register filters and pages in the address, server totals, IST dates, export scope, Back after an instruction, cancel and access', async ({ browser, request }, info) => {
  test.skip(info.project.name === 'mobile', 'This scenario covers three explicit viewports.');
  test.setTimeout(240_000);
  const c = await company(request, 'P130');
  const [pm, pd, s1, s2] = ['p130-pm', 'p130-pd', 'p130-se', 'p130-se2'];
  people(c, [[pm, ['PM'], 'Meera Manager'], [pd, ['PD'], 'Pooja Director'], [s1, ['SE'], 'Sanjay Engineer'], [s2, ['SE'], 'Sunil Engineer']]);
  const conv = (await api(request, c, 'PM', pm, 'post', '/msg/conversations', { type: 'GROUP', title: 'Pier 4 crew', members: [s1, s2] })).id;
  const PRI = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
  for (let i = 1; i <= 30; i += 1) await instruct(request, c, 'PM', pm, conv, `Instruction ${String(i).padStart(2, '0')} for pier 4`, PRI[i % 4]);
  const server = (f = {}) => api(request, c, 'PM', pm, 'get', `/msg/instructions?${new URLSearchParams({ limit: '200', ...f })}`);
  const whole = await server();
  expect(whole.total).toBe(30);

  const { page, context } = await open(browser, info, c, 'PM', pm, '/');
  const errors = watch(page);
  await (await menu(page)).locator('a[href="/collab/instructions"]').first().click();
  const root = page.getByTestId('instruction-register');
  await expect(root.getByRole('heading', { name: 'Instruction Register', level: 1 })).toBeVisible();
  await expect(root.getByText('Instructions you sent · all dates')).toBeVisible();
  await expect(page.getByTestId('ir-row')).toHaveCount(25);
  await expect(page.getByTestId('ir-status-line')).toHaveText('Showing 1–25 of 30 instructions, newest first.');
  await expect(page.getByTestId('ir-sum-instructions')).toContainText('30');
  await expect(page.getByTestId('ir-sum-open')).toContainText(String(whole.summary.open));
  await expect(page.getByTestId('ir-export')).toHaveText('Export CSV (30 rows)');
  await everySize(page, root, 'p130-after');

  // pages are the server's: page 2 starts where the server's offset 25 does, and survives a reload
  await page.getByTestId('ir-next').click();
  await expect(page).toHaveURL(/\/collab\/instructions\?page=2$/);
  await expect(page.getByTestId('ir-row')).toHaveCount(5);
  await expect(page.getByTestId('ir-row').first()).toContainText(whole.rows[25].title);
  await expect(page.locator('#ir-results')).toBeFocused();
  await page.reload();
  await expect(page.getByTestId('ir-status-line')).toHaveText('Showing 26–30 of 30 instructions, newest first.');

  // opening an instruction and pressing Back returns to the same page
  const row = whole.rows[27];
  await page.getByTestId('ir-open').filter({ hasText: row.title }).click();
  await expect(page).toHaveURL(new RegExp(`page=2&open=${row.id}$`));
  await expect(page.getByRole('heading', { name: row.title, level: 2 })).toBeFocused();
  await expect(page.getByTestId('ir-recipient')).toHaveCount(2);
  await page.goBack();
  await expect(page).toHaveURL(/\/collab\/instructions\?page=2$/);
  await expect(page.getByTestId('ir-detail')).toHaveCount(0);
  await expect(page.getByTestId('ir-row')).toHaveCount(5);

  // a filter goes to the server and into the address; totals and the export count follow
  await page.getByTestId('ir-priority').selectOption('HIGH');
  const high = await server({ priority: 'HIGH' });
  await expect(page).toHaveURL(/\?priority=HIGH$/);
  await expect(page.getByTestId('ir-row')).toHaveCount(high.total);
  await expect(page.getByTestId('ir-sum-instructions')).toContainText(String(high.total));
  await expect(page.getByTestId('ir-export')).toHaveText(`Export CSV (${high.total} rows)`);

  // the export: a failure says so and can be retried; the file holds exactly the filtered instructions
  await page.route('**/api/v1/msg/instructions/export*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { message: 'The export is not available right now.' } }) }), { times: 1 });
  await page.getByTestId('ir-export').click();
  await expect(page.getByTestId('ir-export-error')).toHaveText('The export is not available right now.');
  await expect(page.getByTestId('ir-export')).toHaveText('Try the export again');
  const asked = page.waitForRequest((r) => r.url().includes('/msg/instructions/export'));
  const download = page.waitForEvent('download');
  await page.getByTestId('ir-export').click();
  expect(new URL((await asked).url()).search).toBe('?view=sent&priority=HIGH');
  const file = await download;
  expect(file.suggestedFilename()).toBe('instruction-register.csv');
  const csv = csvRows(await readFile(await file.path(), 'utf8'));
  expect(csv.slice(1).map((r) => Number(r[0]))).toEqual(high.rows.map((r) => r.id));

  // dates are calendar days in India time: today holds all of them, tomorrow none; From after To sends nothing
  await page.getByTestId('ir-from').fill(todayIST());
  await page.getByTestId('ir-to').fill(todayIST());
  await expect(page.getByTestId('ir-row')).toHaveCount(high.total);
  expect((await server({ priority: 'HIGH', from: todayIST(), to: todayIST() })).total).toBe(high.total);
  await page.getByTestId('ir-from').fill(tomorrowIST());
  await expect(page.getByTestId('ir-range-error')).toHaveText('The From date is after the To date.');
  await expect(page.getByTestId('ir-export')).toBeDisabled();
  await page.getByTestId('ir-to').fill(tomorrowIST());
  await expect(root).toContainText('No instruction matches these filters.');
  await page.getByTestId('ir-clear-empty').click();
  await expect(page).toHaveURL(/\/collab\/instructions$/);
  await expect(page.getByTestId('ir-row')).toHaveCount(25);

  // no connection: a changed filter says the list is from before
  await context.setOffline(true);
  await page.getByTestId('ir-status').selectOption('COMPLETED');
  await expect(page.getByTestId('ir-status-line')).toContainText('No connection');
  await context.setOffline(false);
  await expect(root).toContainText('No instruction matches these filters.');
  await page.getByTestId('ir-clear-empty').click();

  // cancelling asks the reason on the page; too short is refused before sending
  const first = whole.rows[0];
  await page.getByTestId('ir-open').filter({ hasText: first.title }).click();
  await page.getByTestId('ir-cancel').click();
  await page.getByTestId('ir-cancel-reason').fill('no');
  await page.getByTestId('ir-cancel-confirm').click();
  await expect(page.getByTestId('ir-cancel-error')).toHaveText('Give the reason (at least 5 characters).');
  await page.getByTestId('ir-cancel-reason').fill('Pump re-calibrated, no longer needed');
  await page.getByTestId('ir-cancel-confirm').click();
  await expect(page.getByTestId('ir-notice')).toHaveText(`"${first.title}" was cancelled. The people it was for are no longer asked to acknowledge it.`);
  await expect(page.getByTestId('ir-detail')).toContainText('Cancelled: Pump re-calibrated, no longer needed');
  expect((await api(request, c, 'PM', pm, 'get', `/msg/instructions/${first.id}`)).status).toBe('CANCELLED');
  expect(errors).toEqual([]);

  // a second member who may send and see all (PD): their own register is empty, All shows the company's; a person without msg.instruction.send is refused and has no menu entry
  const d = await open(browser, info, c, 'PD', pd, '/collab/instructions');
  await expect(d.page.getByText('No instruction matches')).toBeVisible();
  await d.page.getByTestId('ir-view').selectOption('all');
  await expect(d.page).toHaveURL(/view=all/);
  await expect(d.page.getByTestId('ir-status-line')).toHaveText('Showing 1–25 of 30 instructions, newest first.');
  const se = await open(browser, info, c, 'SE', s1, '/collab/instructions');
  await expect(se.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(se.page)).locator('a[href="/collab/instructions"]')).toHaveCount(0);

  await flagOff(request, c, 'Verify Instruction Register access');
  await page.goto('/collab/instructions');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/collab/instructions"]')).toHaveCount(0);
});
