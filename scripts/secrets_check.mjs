#!/usr/bin/env node
// node scripts/secrets_check.mjs   (PACK-58; regression stage secrets-check)
// The secrets the application reads, the register (docs/erp/SECRETS.md), the rotation runbook (docs/erp/runbooks/rotate-secrets.md), the
// keys the hosts require from the secret store (infra/ansible/group_vars/all.yml) and the environment files must agree:
//  - every secret the configuration schema reads, and every key the hosts require, is in the register and has a rotation procedure;
//  - no environment file, nor .env.example, gives a secret a value (they come from the secret store only).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(p, 'utf8');
const SECRET = /(SECRET|_KEY|TOKEN|PASSWORD)$|^S3_ACCESS_KEY_ID$/;
const NOT_SECRET = new Set(['PUSH_VAPID_PUBLIC_KEY']); // the public half of the key pair is published to browsers

export function check(root = '.') {
  const problems = [];
  const config = read(join(root, 'src/server/platform/config/index.js'));
  const schema = config.slice(config.indexOf('z.object({'), config.indexOf('});', config.indexOf('z.object({')));
  const fromCode = [...schema.matchAll(/^\s+([A-Z0-9_]+):/gm)].map((m) => m[1]).filter((k) => SECRET.test(k) && !NOT_SECRET.has(k));
  const ansible = read(join(root, 'infra/ansible/group_vars/all.yml'));
  const required = (/erp_required_secrets:\s*\[([^\]]*)\]/.exec(ansible)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const register = read(join(root, 'docs/erp/SECRETS.md'));
  const runbook = read(join(root, 'docs/erp/runbooks/rotate-secrets.md'));
  const all = [...new Set([...fromCode, ...required])].sort();
  for (const k of all) {
    if (!register.includes(`\`${k}\``)) problems.push(`${k} is read by the application or required on the hosts but is not in docs/erp/SECRETS.md`);
    if (!runbook.includes(`\`${k}\``) && !register.match(new RegExp(`\\*\\*\`${k}\`\\*\\*`))) problems.push(`${k} has no rotation procedure (docs/erp/runbooks/rotate-secrets.md or the procedures of SECRETS.md)`);
  }
  const envFiles = [join(root, '.env.example'), ...readdirSync(join(root, 'infra/environments')).filter((f) => f.endsWith('.env')).map((f) => join(root, 'infra/environments', f))];
  for (const f of envFiles) {
    for (const [i, line] of read(f).split('\n').entries()) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (m && all.includes(m[1]) && m[2].trim() !== '') problems.push(`${f}:${i + 1} gives the secret ${m[1]} a value; secrets come from the secret store only`);
    }
  }
  return { secrets: all, problems };
}

if (process.argv[1] && process.argv[1].endsWith('secrets_check.mjs')) {
  const { secrets, problems } = check();
  for (const p of problems) console.error(`  ${p}`);
  if (problems.length) { console.error(`Secrets check FAILED: ${problems.length} problem(s).`); process.exit(1); }
  console.log(`Secrets check: ${secrets.length} secrets (${secrets.join(', ')}) registered, each with a rotation procedure; no environment file holds a value.`);
}
