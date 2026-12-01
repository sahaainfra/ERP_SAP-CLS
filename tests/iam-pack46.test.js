import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { createLogger } from '../src/server/platform/http/logger.js';
import { MANDATORY_MFA_ROLES, identityOf, rolesFingerprint } from '../src/server/platform/identity/index.js';
import { createUserStore } from '../src/server/modules/iam/users.js';
import { startApi } from './helpers.js';

// PACK-46 (ff.iam.pack46): the finance and administration roles always need a second factor, whatever the company policy says; a session
// remembers the roles it was opened with, and a grant or removal ends it on the next request or refresh.
const C = '/api/v1/iam';
const PW = 'Tr0ub4dor&3-Excavator';
const quiet = () => createLogger({ write: () => {} });

async function boot({ flag }) {
  const clock = { t: Date.parse('2026-10-30T10:00:00.000Z') };
  const api = await startApi({ AUTH_MODE: 'iam' }, { logger: quiet(), identityOptions: { passwordCost: { memory: 8, passes: 1 }, now: () => clock.t } });
  const users = createUserStore({ db: api.db, identity: identityOf(api.db) });
  if (flag) api.db.prepare("INSERT INTO core_feature_flags (key, description, default_enabled, enabled, company_id, created_by, source_type) VALUES ('ff.iam.pack46', 'test', 0, 1, 1, 't', 'test')").run();
  const http = async (method, path, { token, body } = {}) => {
    const res = await fetch(api.base + path, { method, headers: { 'content-type': 'application/json', 'x-token-delivery': 'body', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  const login = (username) => http('POST', `${C}/auth/login`, { body: { username, password: PW, deviceId: 'device-aaaaaaaa', deviceName: 'Site laptop' } });
  const mk = (username, roles) => users.create({ companyId: 1, username, email: `${username}@example.com`, displayName: username, roles, password: PW });
  // the company policy asks for MFA from nobody: the mandatory list must still hold
  api.db.prepare("INSERT INTO iam_auth_policy (company_id, settings_json, is_active, created_by) VALUES (1, ?, 1, 't')").run(JSON.stringify({ mfa: { enforced: false, requiredRoles: [] } }));
  return { api, clock, http, login, mk, close: () => api.close() };
}

test('PACK-46 the accounts roles need a second factor even when the company policy asks for none; with the flag off the policy decides', async () => {
  assert.ok(['CFO', 'ACCMGR', 'FINEX', 'PAY', 'SYSADM', 'ITADM', 'SUPADM', 'DIR'].every((r) => MANDATORY_MFA_ROLES.includes(r)));
  for (const flag of [true, false]) {
    const app = await boot({ flag });
    for (const [u, r] of [['acc1', 'ACCMGR'], ['fin1', 'FINEX'], ['pay1', 'PAY'], ['adm1', 'ITADM']]) {
      await app.mk(u, [r]);
      assert.equal((await app.login(u)).json.data.status, flag ? 'mfa_enrolment_required' : 'ok', `${r} flag ${flag}`);
    }
    await app.mk('pm1', ['PM']);
    assert.equal((await app.login('pm1')).json.data.status, 'ok', 'a project role is not forced');
    await app.close();
  }
});

test('PACK-46 a role granted or taken away ends the session on its next request and refresh; with the flag off the session lives on', async () => {
  assert.equal(rolesFingerprint('["SE","PM","PM"]'), rolesFingerprint('["PM","SE"]'), 'order and repeats do not count as a change');
  for (const flag of [true, false]) {
    const app = await boot({ flag });
    await app.mk('pm1', ['PM']);
    const s = (await app.login('pm1')).json.data;
    assert.equal((await app.http('GET', '/api/v1/core/session', { token: s.accessToken })).status, 200);
    // the role change can come from any path (approval, removal, access review): the session notices it from the user row
    app.api.db.prepare("UPDATE iam_users SET roles_json = '[\"PM\",\"CFO\"]' WHERE username = 'pm1'").run();
    const after = await app.http('GET', '/api/v1/core/session', { token: s.accessToken });
    const refresh = await app.http('POST', `${C}/auth/refresh`, { body: { refreshToken: s.refreshToken } });
    const row = app.api.db.prepare('SELECT s.revoked_reason, r.roles_fingerprint FROM iam_sessions s LEFT JOIN iam_session_roles r ON r.session_id = s.id WHERE s.public_id = ?').get(s.session.id);
    if (flag) {
      assert.equal(after.status, 401); assert.match(after.json.error.message, /roles were changed/);
      assert.equal(refresh.status, 401, 'the refresh token of the session is dead too');
      assert.equal(row.revoked_reason, 'roles_changed');
      // signing in again now asks for the second factor the new role needs
      assert.equal((await app.login('pm1')).json.data.status, 'mfa_enrolment_required');
    } else {
      assert.equal(after.status, 200); assert.equal(refresh.status, 200);
      assert.equal(row.revoked_reason, null); assert.equal(row.roles_fingerprint, null);
    }
    await app.close();
  }
});

test('PACK-46 the same roles in another order keep the session', async () => {
  const app = await boot({ flag: true });
  await app.mk('se1', ['SE', 'PM']);
  const s = (await app.login('se1')).json.data;
  app.api.db.prepare("UPDATE iam_users SET roles_json = '[\"PM\",\"SE\"]' WHERE username = 'se1'").run();
  assert.equal((await app.http('GET', '/api/v1/core/session', { token: s.accessToken })).status, 200);
  await app.close();
});
