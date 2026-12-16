// Briefs P759–P761: the three pages a link opens before anybody is signed in, at desktop, tablet and phone (playwright.ctr.config.js).
// - P759 `/accept-invite` (AcceptInvitePage, part 02.03) on the sign-in server (port 3101); the invitation is sent by HR (HRMGR holds iam.user.manage).
// - P760 `/offer-response` (OfferResponsePage, part 07.02) and P761 `/approve-link` (ApproveLinkPage, part 04.03) on the development-header
//   server (port 3100), each size in its own company. Synthetic data from e2e/p759-fixture.js.
import { test, expect } from '@playwright/test';
import { api } from './cls-page-helpers.js';
import { DEV, IAM, approvalLink, identify, invitation, lapseInvitation, lapseLink, lapseOffer, linkCompany, offer, offerCompany, revokeInvitation } from './p759-fixture.js';

const PW = 'Culvert-Pour-47-Slab';
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return errors;
};
const sent = (page, pattern) => { const list = []; page.on('request', (r) => { if (pattern.test(r.url()) && r.method() !== 'GET') list.push(r.url()); }); return list; };
const asked = (page, pattern) => { const list = []; page.on('request', (r) => { if (pattern.test(r.url())) list.push(`${r.method()} ${r.url()}`); }); return list; };
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (locator) => { const b = await locator.boundingBox(); expect(b, 'drawn').not.toBeNull(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const focusedText = (page) => page.evaluate(() => (document.activeElement && document.activeElement !== document.body ? `${document.activeElement.tagName.toLowerCase()} ${(document.activeElement.textContent ?? '').trim()}` : 'none'));
const focusedName = (page) => page.evaluate(() => document.activeElement?.getAttribute('name') ?? document.activeElement?.tagName.toLowerCase());
const slow = (ms) => async (r) => { await new Promise((res) => { setTimeout(res, ms); }); await r.continue().catch(() => {}); };
async function fresh(browser, info, server, setup) {
  const context = await browser.newContext({ baseURL: server, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
  if (setup) await setup(context);
  const page = await context.newPage();
  return { context, page, errors: watch(page) };
}

test('FR-02 P759 an invitation: checked fields, the refusal of a weak password, working, done, the used link and the way to the sign-in screen, onboarding only', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const inv = await invitation(request, info, 'spec');
  const { page, errors, context } = await fresh(browser, info, IAM);
  const accepts = sent(page, /\/iam\/invitations\/[^/]+\/accept$/);
  await page.goto(inv.path);
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to the ERP' })).toBeVisible();
  await expect(page).toHaveTitle('Accept your invitation - ERP');
  await expect(page.getByText(inv.username)).toBeVisible(); // the username the person signs in with, and nothing else of the account
  for (const target of [page.getByLabel('New password'), page.getByLabel('Type it again'), page.getByRole('button', { name: 'Set my password' })]) await tall(target);

  // nothing typed, too short, typed differently: named, marked and focused, and nothing is sent
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.getByText('New password is needed.')).toBeVisible();
  await expect(page.getByLabel('New password')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('New password')).toHaveAttribute('aria-describedby', 'pw-hint invite-password-error');
  expect(await focusedName(page)).toBe('password');
  await page.getByLabel('New password').fill('short');
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.getByText(/^New password needs at least \d+ characters\.$/)).toBeVisible();
  await page.getByLabel('New password').fill(PW);
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.getByText('Type the password again.')).toBeVisible();
  expect(await focusedName(page)).toBe('again');
  await page.getByLabel('Type it again').fill(`${PW}x`);
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.getByText('The two passwords are not the same.')).toBeVisible();
  await expect(page.getByLabel('Type it again')).toHaveAttribute('aria-invalid', 'true');
  expect(await focusedName(page)).toBe('again');
  expect(accepts).toEqual([]);

  // the server refuses a common password: the field is marked and focused, the summary is read out
  await page.getByLabel('New password').fill('password123');
  await page.getByLabel('Type it again').fill('password123');
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.getByRole('alert')).toContainText('Please correct the highlighted fields');
  await expect(page.getByLabel('New password')).toHaveAttribute('aria-invalid', 'true');
  expect(await focusedName(page)).toBe('password');

  // the connection lost while sending: said, and focused; the form is kept
  await page.route('**/api/v1/iam/invitations/*/accept', (r) => r.abort('internetdisconnected'));
  await page.getByLabel('New password').fill(PW);
  await page.getByLabel('Type it again').fill(PW);
  await page.getByRole('button', { name: 'Set my password' }).click();
  await expect(page.locator('#invite-error')).toContainText('Cannot reach the server');
  await expect(page.locator('#invite-error')).toBeFocused();
  await page.unroute('**/api/v1/iam/invitations/*/accept');

  // working: the button says so, keeps the focus and sends once for two presses
  await page.route('**/api/v1/iam/invitations/*/accept', slow(1500));
  const before = accepts.length;
  await page.getByRole('button', { name: 'Set my password' }).click();
  const button = page.locator('form button[type=submit]');
  await expect(button).toHaveText('Saving...');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter'); // a second press while it works (Playwright will not click an aria-disabled button)
  await expect(page.getByTestId('invite-done')).toContainText(inv.username, { timeout: 20_000 });
  expect(accepts.length).toBe(before + 1);
  await expect(page).toHaveTitle('Your password is set - ERP');
  expect(await focusedText(page)).toMatch(/^p Your password is set/);
  await tall(page.getByRole('link', { name: 'Go to sign-in' }));
  await noOverflow(page);

  // refresh: the link is used up; said, focused, and the sign-in screen is offered
  await page.reload();
  await expect(page.getByTestId('invite-gone')).toContainText(/already used|expired/);
  await expect(page.getByTestId('invite-gone')).toBeFocused();
  await expect(page).toHaveTitle('Invitation link cannot be used - ERP');
  await tall(page.getByTestId('invite-sign-in'));
  await page.getByTestId('invite-sign-in').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  // Back: the used link again, never the form
  await page.goBack();
  await expect(page.getByTestId('invite-gone')).toBeVisible();
  await expect(page.locator('form input[type=password]')).toHaveCount(0);
  await page.goForward();

  // the new password signs in, to the onboarding welcome only (no role was approved)
  await page.getByLabel(/^Username, email or mobile/).fill(inv.username);
  await page.getByLabel('Password', { exact: true }).fill(PW);
  await page.locator('.login-page button[type=submit]').click();
  await expect(page.getByTestId('welcome-card')).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-02 P759 a link that cannot be used: lapsed, taken back, not valid, incomplete; the server out of reach, then Try again', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const lapsed = await invitation(request, info, 'lapsed'); lapseInvitation(lapsed.username);
  const taken = await invitation(request, info, 'revoked'); await revokeInvitation(request, info, taken.id);
  const { page, errors, context } = await fresh(browser, info, IAM);
  for (const path of [lapsed.path, taken.path, `/accept-invite?token=${'Q'.repeat(43)}`]) {
    await page.goto(path);
    await expect(page.getByTestId('invite-gone')).toContainText('Ask your administrator to send a new invitation.');
    await expect(page.getByTestId('invite-gone')).toBeFocused();
    await expect(page.getByTestId('invite-gone')).not.toContainText(/Meera|p759\./); // nothing of the account
    await expect(page.locator('form')).toHaveCount(0);
  }
  const calls = asked(page, /\/iam\/invitations\//);
  await page.goto('/accept-invite');
  await expect(page.getByTestId('invite-gone')).toContainText('This invitation link is not valid.');
  expect(calls).toEqual([]); // a link without its token is not sent to the server

  const good = await invitation(request, info, 'later');
  await page.route('**/api/v1/iam/invitations/*', (r) => r.abort('internetdisconnected'));
  await page.goto(good.path);
  await expect(page.getByTestId('invite-unreachable')).toContainText('The link may still be good');
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await tall(page.getByRole('button', { name: 'Try again' }));
  await page.unroute('**/api/v1/iam/invitations/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('New password')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to the ERP' })).toBeFocused();
  await expect(page).toHaveTitle('Accept your invitation - ERP');
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-04 FR-05 P760 an offer: working, the answer focused, answered elsewhere, declined, lapsed, unreachable, incomplete', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await offerCompany(request, info, `SP${info.project.name[0].toUpperCase()}`);
  const [one, two, three, four, five] = [await offer(request, h), await offer(request, h, { name: 'Prakash Nair' }), await offer(request, h, { name: 'Vikram Joshi' }), await offer(request, h, { name: 'Anil Deshmukh' }), await offer(request, h, { name: 'Joseph Mathew' })];
  lapseOffer(four.offer);
  const { page, errors, context } = await fresh(browser, info, DEV);
  const answers = sent(page, /\/hr\/offer-link\/[^/]+\/respond$/);

  await page.goto(one.path);
  await expect(page.getByRole('heading', { level: 1, name: 'Your offer' })).toBeVisible();
  await expect(page).toHaveTitle('Your offer - ERP');
  await expect(page.getByTestId('or-summary')).toContainText(/Site Engineer \(grade G3\), joining on \d{2}-[A-Z][a-z]{2}-\d{4}, at ₹8,00,000 a year\./);
  for (const target of [page.getByRole('button', { name: 'Decline' }), page.getByRole('button', { name: 'Accept the offer' }), page.getByLabel('A note (optional)')]) await tall(target);
  await noOverflow(page);

  // working: Accept says so and keeps the focus; neither button sends again meanwhile
  await page.route('**/api/v1/hr/offer-link/*/respond', slow(1500));
  await page.getByRole('button', { name: 'Accept the offer' }).click();
  await expect(page.getByTestId('or-accept')).toHaveText('Accepting…');
  await expect(page.getByTestId('or-accept')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('or-accept')).toBeFocused();
  await page.keyboard.press('Enter'); // Accept pressed again while it works
  await page.getByTestId('or-decline').dispatchEvent('click'); // and Decline
  await expect(page.getByTestId('or-accepted')).toBeFocused({ timeout: 20_000 });
  expect(answers.length).toBe(1);
  await page.unroute('**/api/v1/hr/offer-link/*/respond');
  // the joining details follow; their buttons are 44 px here
  await expect(page.getByTestId('prejoining-form')).toBeVisible();
  for (const name of ['Add emergency contact', 'Add family member', 'Add nominee', 'Save the details']) await tall(page.getByRole('button', { name }));
  await page.reload();
  await expect(page.getByTestId('or-accepted')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept the offer' })).toHaveCount(0);

  // answered elsewhere meanwhile (HR recorded an acceptance): the refusal is said by the buttons, and the page shows what holds now
  await page.goto(two.path);
  await expect(page.getByRole('button', { name: 'Decline' })).toBeVisible();
  await api(request, h.c, 'HRMGR', h.u.hr, 'post', `/hr/offers/${two.offer}/accept`, { note: 'Signed letter received by post' });
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByTestId('or-accepted')).toBeVisible();
  await expect(page.locator('#or-answer-error')).toHaveText('This offer has been answered already.');
  await expect(page.locator('#or-answer-error')).toBeFocused();
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${two.offer}`)).response).toBe('ACCEPTED');

  // the connection lost while answering: said by the buttons and focused; the second press works
  await page.goto(three.path);
  await page.getByLabel('A note (optional)').fill('I have taken another job, thank you.');
  await page.route('**/api/v1/hr/offer-link/*/respond', (r) => r.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.locator('#or-answer-error')).toContainText('Cannot reach the server');
  await expect(page.locator('#or-answer-error')).toBeFocused();
  await page.unroute('**/api/v1/hr/offer-link/*/respond');
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByTestId('or-declined')).toBeFocused();
  expect((await api(request, h.c, 'HRMGR', h.u.hr, 'get', `/hr/offers/${three.offer}`)).response).toBe('DECLINED');
  await page.reload(); // a refused offer's link is used up (unchanged)
  await expect(page.getByTestId('or-error')).toHaveText('This offer link is not valid any more. Ask the HR team for a new one.');
  await expect(page.getByTestId('or-error')).toBeFocused();
  await expect(page).toHaveTitle('Offer link not valid - ERP');

  // lapsed: said, nothing to press
  await page.goto(four.path);
  await expect(page.getByText('This offer has lapsed. Ask the HR team for a new one.')).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);

  // out of reach, then Try again
  await page.route('**/api/v1/hr/offer-link/*', (r) => r.abort('internetdisconnected'));
  await page.goto(five.path);
  await expect(page.getByTestId('or-unreachable')).toContainText('The link may still be good');
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await tall(page.getByRole('button', { name: 'Try again' }));
  await page.unroute('**/api/v1/hr/offer-link/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('or-summary')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Your offer' })).toBeFocused();

  // a link without its token is not sent to the server
  const calls = asked(page, /\/hr\/offer-link\//);
  await page.goto('/offer-response');
  await expect(page.getByTestId('or-error')).toContainText('This offer link is not complete.');
  expect(calls).toEqual([]);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-06 P761 an approval link: reject with its reason, used once, working, a retry after a lost connection, unreachable, incomplete, lapsed', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await linkCompany(request, info, `SL${info.project.name[0].toUpperCase()}`);
  const small = await approvalLink(request, h, 'Shuttering oil', '6000.00');
  const quick = await approvalLink(request, h, 'Cover blocks', '5000.00');
  const lapsed = await approvalLink(request, h, 'Tie rods', '4000.00'); lapseLink(lapsed.token);
  const later = await approvalLink(request, h, 'Binding wire', '8000.00');
  const { page, errors, context } = await fresh(browser, info, DEV);
  const decisions = sent(page, /\/workflow\/links\/[^/]+\/(decide|confirm)$/);

  await page.goto(small.path);
  await expect(page.getByRole('heading', { level: 1, name: 'Approval' })).toBeVisible();
  await expect(page).toHaveTitle('Approval - ERP');
  await expect(page.getByTestId('approve-link')).toContainText('Shuttering oil');
  for (const name of ['Approve', 'Reject']) await tall(page.getByRole('button', { name, exact: true }));
  // Reject moves to its reason; a reason too short is named, marked and focused, and nothing is sent
  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.getByLabel('Why are you rejecting it? (needed)')).toBeFocused();
  await page.getByLabel('Why are you rejecting it? (needed)').fill('no');
  await page.getByRole('button', { name: 'Reject now' }).click();
  await expect(page.getByText('Give a reason of at least 5 characters.')).toBeVisible();
  await expect(page.getByLabel('Why are you rejecting it? (needed)')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Why are you rejecting it? (needed)')).toBeFocused();
  expect(decisions).toEqual([]);
  await page.getByLabel('Why are you rejecting it? (needed)').fill('Ordered last week already');
  await page.getByRole('button', { name: 'Reject now' }).click();
  await expect(page.getByTestId('link-done')).toHaveText('Rejected. The person who raised it has been told.');
  await expect(page.getByTestId('link-done')).toBeFocused();
  await expect(page).toHaveTitle('Rejected - ERP');
  const rejected = await api(request, h.c, 'PD', h.u.maker, 'get', `/workflow/instances/${small.instance}`);
  expect(rejected.status).toBe('REJECTED');
  // used once: a refresh (or Back) finds it gone, with the way to My Approvals
  await page.reload();
  await expect(page.getByTestId('link-gone')).toBeFocused();
  await expect(page).toHaveTitle('Link cannot be used - ERP');
  await tall(page.getByRole('link', { name: 'Open My Approvals' }));

  // working: Approve says so and keeps the focus; a second press sends nothing more
  await page.route('**/api/v1/workflow/links/*/decide', slow(1500));
  await page.goto(quick.path);
  const sentBefore = decisions.length;
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  const approve = page.getByTestId('approve-link').getByRole('button', { name: 'Approving…', exact: true });
  await expect(approve).toHaveText('Approving…');
  await expect(approve).toHaveAttribute('aria-disabled', 'true');
  await expect(approve).toBeFocused();
  await page.keyboard.press('Enter'); // a second press while it works
  await expect(page.getByTestId('link-done')).toHaveText('Approved. Thank you.', { timeout: 20_000 });
  expect(decisions.length).toBe(sentBefore + 1);
  await page.unroute('**/api/v1/workflow/links/*/decide');

  // the connection lost while deciding: said and focused; the retry decides once
  await page.goto(later.path);
  await page.route('**/api/v1/workflow/links/*/decide', (r) => r.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('link-refused')).toContainText('Cannot reach the server');
  await expect(page.getByTestId('link-refused')).toBeFocused();
  await page.unroute('**/api/v1/workflow/links/*/decide');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('link-done')).toBeFocused();
  const moved = await api(request, h.c, 'PD', h.u.maker, 'get', `/workflow/instances/${later.instance}`);
  expect(moved.currentStep).toBe('FINANCE');
  expect(moved.tasks.filter((x) => x.step === 'MANAGER' && x.action === 'approve')).toHaveLength(1); // one decision for the two presses

  // lapsed
  await page.goto(lapsed.path);
  await expect(page.getByTestId('link-gone')).toBeFocused();

  // out of reach, then Try again
  const again = await approvalLink(request, h, 'Curing compound', '9000.00');
  await page.route('**/api/v1/workflow/links/*', (r) => r.abort('internetdisconnected'));
  await page.goto(again.path);
  await expect(page.getByTestId('link-unreachable')).toContainText('It may still be good');
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await tall(page.getByRole('button', { name: 'Try again' }));
  await page.unroute('**/api/v1/workflow/links/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('approve-link')).toContainText('Curing compound');
  await expect(page.getByRole('heading', { level: 1, name: 'Approval' })).toBeFocused();

  // a link without its token is not sent to the server
  const calls = asked(page, /\/workflow\/links\//);
  await page.goto('/approve-link');
  await expect(page.getByTestId('link-gone')).toHaveText('This link has expired, was already used, or is not valid.');
  expect(calls).toEqual([]);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-06 BR-03 P761 above the threshold: the unrelated requester and the maker are refused, nobody signed in is asked to sign in, the approver decides', async ({ browser, request }, info) => {
  test.setTimeout(150_000);
  const h = await linkCompany(request, info, `SB${info.project.name[0].toUpperCase()}`);
  const big = await approvalLink(request, h, 'Crane hire', '40000.00');
  expect(big.reauthRequired).toBe(true);
  const still = async () => expect((await api(request, h.c, 'PD', h.u.maker, 'get', `/workflow/instances/${big.instance}`)).currentStep).toBe('MANAGER');

  for (const [who, roles] of [[h.u.other, 'PD'], [h.u.maker, 'PD']]) {
    const { page, errors, context } = await fresh(browser, info, DEV, (c) => identify(c, h, who, roles));
    await page.goto(big.path);
    await expect(page.getByRole('note')).toHaveText('The amount is high, so you must be signed in as yourself to decide.');
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByTestId('link-refused')).toHaveText('This link was made for another person.');
    await expect(page.getByTestId('link-refused')).toBeFocused();
    await still();
    expect(errors).toEqual([]);
    await context.close();
  }

  // nobody signed in on this device: in sign-in mode the confirmation is refused (401) and the refresh fails
  {
    const { page, errors, context } = await fresh(browser, info, DEV);
    await page.route('**/api/v1/workflow/links/*/confirm', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }) }));
    await page.goto(big.path);
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.getByTestId('link-signin')).toHaveText('This amount needs you to be signed in as yourself. Sign in, then open this link again.');
    await expect(page.getByTestId('link-signin')).toBeFocused();
    await expect(page).toHaveTitle('Sign in to decide - ERP');
    const signIn = page.getByRole('link', { name: 'Sign in', exact: true });
    await tall(signIn);
    await expect(signIn).toHaveAttribute('href', '/approvals');
    await still();
    await noOverflow(page);
    expect(errors).toEqual([]);
    await context.close();
  }

  // the approver, signed in as themselves, decides; the link is then used up
  const { page, errors, context } = await fresh(browser, info, DEV, (c) => identify(c, h, h.u.approver, 'PM'));
  await page.goto(big.path);
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('link-done')).toBeFocused();
  expect((await api(request, h.c, 'PD', h.u.maker, 'get', `/workflow/instances/${big.instance}`)).currentStep).toBe('FINANCE');
  await page.reload();
  await expect(page.getByTestId('link-gone')).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

