// PACK-58: the checks that keep the hosting records honest (secrets register and rotation runbook, cost table).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { check } from '../scripts/secrets_check.mjs';

test('the secrets register, the rotation runbook and the environment files agree with what the code reads', () => {
  const r = check('.');
  assert.deepEqual(r.problems, []);
  for (const k of ['AUTH_SECRET', 'VAULT_KEY', 'FILE_URL_SECRET', 'BACKUP_KEY', 'REDIS_PASSWORD', 'S3_SECRET_ACCESS_KEY']) assert.ok(r.secrets.includes(k), k);
  assert.ok(!r.secrets.includes('PUSH_VAPID_PUBLIC_KEY'), 'the public half is not a secret');
});

test('a secret given a value in an environment file, or missing from the register, is caught', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sec-'));
  try {
    for (const p of ['src/server/platform/config/index.js', 'infra/ansible/group_vars/all.yml', 'docs/erp/SECRETS.md', 'docs/erp/runbooks/rotate-secrets.md', '.env.example', 'infra/environments']) cpSync(p, join(dir, p), { recursive: true });
    writeFileSync(join(dir, 'infra/environments/staging.env'), `${readFileSync(join(dir, 'infra/environments/staging.env'), 'utf8')}AUTH_SECRET=not-in-a-file-please-0123456789abcdef\n`);
    writeFileSync(join(dir, 'docs/erp/SECRETS.md'), readFileSync(join(dir, 'docs/erp/SECRETS.md'), 'utf8').replaceAll('`REDIS_PASSWORD`', 'REDIS'));
    const r = check(dir);
    assert.ok(r.problems.some((p) => /staging\.env:\d+ gives the secret AUTH_SECRET a value/.test(p)), r.problems.join('\n'));
    assert.ok(r.problems.some((p) => /REDIS_PASSWORD .* not in docs\/erp\/SECRETS\.md/.test(p)), r.problems.join('\n'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the cost table is current with the price snapshot, and every figure comes from it', () => {
  execFileSync(process.execPath, ['scripts/hosting_cost.mjs', '--check']);
  const prices = JSON.parse(readFileSync('infra/hosting/aws-prices-ap-south-1.json', 'utf8'));
  const md = readFileSync('docs/erp/hosting/COST.md', 'utf8');
  assert.match(md, /ap-south-1/);
  assert.match(md, /ap-south-2/);
  assert.ok(md.includes(String((prices.ec2PerHour['m7i.xlarge'].usd * 730).toFixed(2))), 'production VM line from the snapshot');
  assert.match(md, /GST 18 %/);
});
