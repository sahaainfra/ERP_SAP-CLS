// P759–P761: what the change to the three pages a link opens before sign-in may not move, and the text it added.
// /accept-invite (AcceptInvitePage, part 02.03), /offer-response (OfferResponsePage, part 07.02), /approve-link (ApproveLinkPage, part 04.03).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import enIam from '../src/shared/i18n/locales/en/iam.js';
import hiIam from '../src/shared/i18n/locales/hi/iam.js';
import enHr from '../src/shared/i18n/locales/en/hr.js';
import hiHr from '../src/shared/i18n/locales/hi/hr.js';
import enEng from '../src/shared/i18n/locales/en/eng.js';
import hiEng from '../src/shared/i18n/locales/hi/eng.js';

const holes = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const read = (p) => readFileSync(p, 'utf8');
const invite = read('src/client/modules/iam/pages/AcceptInvitePage.jsx');
const offer = read('src/client/modules/hr/OfferResponsePage.jsx');
const link = read('src/client/modules/eng/ApproveLinkPage.jsx');

test('P759–P761 every key the three pages ask for is in English and Hindi, with the same blanks', () => {
  for (const [src, en, hi, area] of [[invite, enIam, hiIam, 'iam'], [offer, enHr, hiHr, 'hr'], [link, enEng, hiEng, 'eng']]) {
    const keys = [...new Set([...src.matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]))];
    assert.ok(keys.length > 10, area);
    for (const k of keys) {
      assert.ok(en[k], `en.${area}.${k}`);
      assert.ok(hi[k], `hi.${area}.${k}`);
      assert.deepEqual(holes(hi[k]), holes(en[k]), `${area}.${k}`);
    }
  }
  // the words the existing tests and people know are kept
  assert.equal(enIam['acceptInvite.notTheSame'], 'The two passwords are not the same.');
  assert.equal(enIam['acceptInvite.title'], 'Accept your invitation');
  assert.equal(enEng['approveLink.approved'], 'Approved. Thank you.');
  assert.equal(enEng['approveLink.rejected'], 'Rejected. The person who raised it has been told.');
});

test('P759–P761 the proof is still the link: the same public requests, from the same place, and nothing of an account in a refusal', () => {
  // the invitation: looked at, then accepted, through the client that sends no session
  assert.match(invite, /publicApi\.get\(`\/invitations\/\$\{encodeURIComponent\(token\)\}`\)/);
  assert.match(invite, /publicApi\.post\(`\/invitations\/\$\{encodeURIComponent\(token\)\}\/accept`, \{ password \}\)/);
  // the offer: read, answered, then the joining details
  for (const call of ['recruit.link(token)', 'recruit.respond(token, { action, comment: comment || undefined })', 'recruit.linkDetails(token, b)']) assert.ok(offer.includes(call), call);
  // the approval: looked at, decided from the link below the threshold, confirmed signed in above it
  for (const call of ['peekLink(token)', 'decideLink(token, { action, comment: comment || undefined })', 'confirmLink(token, { action, comment: comment || undefined })']) assert.ok(link.includes(call), call);
  assert.match(link, /if \(info\.reauthRequired\) await confirmLink/);
  assert.match(link, /e\.code === 'REAUTH_REQUIRED' \|\| e\.status === 401/);
  // the token's name in each address is unchanged
  assert.match(invite, /get\('token'\)/);
  assert.match(offer, /get\('token'\)/);
  assert.match(link, /get\('t'\)/);
  // a refusal of the link says nothing about the account behind it
  for (const k of ['acceptInvite.notValid', 'acceptInvite.unreachable', 'acceptInvite.alreadySet']) assert.doesNotMatch(enIam[k], /suspend|disabled|deactivat|locked|role/i, k);
});

test('P759–P761 a lost connection is not a bad link, the working button keeps the focus, and no form is left to the browser', () => {
  for (const src of [invite, offer, link]) {
    // a failure that says nothing about the link (no answer, a server fault, too many attempts) offers Try again instead of "not valid"
    assert.match(src, /const passing = \(err\) => !err\?\.status \|\| err\.status === 429 \|\| err\.status >= 500;/);
    // the working button is not disabled (it would drop the focus); a second press is ignored instead
    assert.match(src, /aria-busy=|'aria-busy'/);
    assert.doesNotMatch(src, /\sdisabled=\{/);
  }
  assert.equal((invite.match(/noValidate/g) ?? []).length, (invite.match(/<form /g) ?? []).length);
  // the App's special entry for the three addresses is unchanged: each is drawn before any sign-in, in either mode
  const app = read('src/client/App.jsx');
  for (const [path, page] of [['/accept-invite', 'AcceptInvitePage'], ['/offer-response', 'OfferResponsePage'], ['/approve-link', 'ApproveLinkPage']]) {
    assert.ok(app.includes(`if (window.location.pathname === '${path}') return <Suspense fallback={<Skeleton rows={6} />}><${page} /></Suspense>;`), path);
  }
});

test('P759–P761 the new layout rules are scoped to these pages and use tokens only', () => {
  const css = read('src/client/styles.css');
  const block = css.slice(css.indexOf('/* P759–P761'), css.indexOf('/* Protocol & Control Engine'));
  assert.ok(block.length > 100);
  for (const rule of block.split('\n').filter((l) => /\{/.test(l))) assert.match(rule.trim(), /^(\.offer-page|\.link-page|\.invite-state|\.link-state)/, rule);
  assert.doesNotMatch(block, /\d+px/);
});
