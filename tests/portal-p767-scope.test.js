// P767: the partner portal's alias `/portal/`. What the entry may not move, and the one thing it now does for the other addresses under `/portal/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portalLabel } from '../src/client/modules/portal/labels.js';

const main = readFileSync('src/client/main.jsx', 'utf8');
const portal = readFileSync('src/client/modules/portal/Portal.jsx', 'utf8');
const app = readFileSync('src/client/App.jsx', 'utf8');
const entry = main.slice(main.indexOf('if (/^\\/portal'), main.indexOf('} else {', main.indexOf('if (/^\\/portal')));

/** What main.jsx's entry decides for an address, worked out the same way as the page does. */
function decide(pathname, hash = '') {
  if (!/^\/portal(\/|$)/.test(pathname)) return { portal: false };
  const home = pathname === '/portal' ? pathname : '/portal/';
  const invitationToken = new URLSearchParams(hash.slice(1)).get('invite');
  const strayed = pathname !== home;
  return { portal: true, address: invitationToken || strayed ? home : pathname, invitationToken, strayed: strayed && !invitationToken };
}

test('P767 the entry is the one the page runs', () => {
  assert.match(entry, /^if \(\/\^\\\/portal\(\\\/\|\$\)\/\.test\(window\.location\.pathname\)\) \{/);
  assert.match(entry, /const home = opened === '\/portal' \? opened : '\/portal\/';/);
  assert.match(entry, /const invitationToken = new URLSearchParams\(window\.location\.hash\.slice\(1\)\)\.get\('invite'\);/);
  assert.match(entry, /const strayed = opened !== home;/);
  assert.match(entry, /if \(invitationToken \|\| strayed\) window\.history\.replaceState\(invitationToken \? \{ portalInvitation: true \} : null, '', home\);/);
  assert.match(entry, /<Portal invitationToken=\{invitationToken\} strayed=\{strayed && !invitationToken\} invitationLost=\{invitationLost\} \/>/);
  assert.doesNotMatch(entry, /pushState|location\.assign|location\.href\s*=/); // the address is replaced, never a new history entry
});

test('P767 `/portal` and `/portal/` open as before; the other addresses under `/portal/` open the portal at `/portal/`, with their invitation', () => {
  assert.deepEqual(decide('/portal'), { portal: true, address: '/portal', invitationToken: null, strayed: false });
  assert.deepEqual(decide('/portal/'), { portal: true, address: '/portal/', invitationToken: null, strayed: false });
  assert.deepEqual(decide('/portal/', '#invite=abc'), { portal: true, address: '/portal/', invitationToken: 'abc', strayed: false });
  assert.deepEqual(decide('/portal', '#invite=abc'), { portal: true, address: '/portal', invitationToken: 'abc', strayed: false });
  for (const path of ['/portal/documents', '/portal/messages', '/portal/profile/requests', '/portal/invitation', '/portal//', '/portal/index.html', '/portal/documents/1/content']) {
    assert.deepEqual(decide(path), { portal: true, address: '/portal/', invitationToken: null, strayed: true }, path);
  }
  assert.deepEqual(decide('/portal/documents', '#invite=abc'), { portal: true, address: '/portal/', invitationToken: 'abc', strayed: false });
  // not under /portal/: the application's own pages, the portal's internal admin pages among them
  for (const path of ['/portals', '/portal-users', '/admin/portal-users', '/admin/portal-invitations', '/home', '/', '/PORTAL/']) assert.equal(decide(path).portal, false, path);
});

test('P767 no page of the application lives under `/portal/`, so the entry takes nothing from it', () => {
  assert.doesNotMatch(app, /['"`]\/portal[/'"`]/);
});

test('P767 the note is said on the sign-in card only, in English, Hindi and Telugu, and goes once the person signs in or registers', () => {
  const label = 'The address you opened is not a page of the portal. Sign in to continue.';
  assert.match(portal, /export default function Portal\(\{ invitationToken, strayed: openedElsewhere = false, invitationLost = false \}\)/);
  assert.match(portal, /\{strayed && !ended && !completed && <p role="status" className="portal-note" data-testid="portal-strayed">\{t\('The address you opened is not a page of the portal\. Sign in to continue\.'\)\}<\/p>\}/);
  assert.equal((portal.match(/setStrayed\(false\)/g) ?? []).length, 2);
  assert.notEqual(portalLabel('hi', label), label);
  assert.notEqual(portalLabel('te', label), label);
});
