#!/usr/bin/env node
// node scripts/remote_smoke.mjs --url https://staging.example.in --build <id> [--timeout 180]
// PACK-50: the smoke test of a deployed environment, from outside it: /api/health answers, /health/ready is not failing (HEALTH_TOKEN from
// the environment), and /api/v1/core/about reports the expected build (ERP_SMOKE_TOKEN, a sign-in token of an IT administrator).
// Exit 1 with the reasons. Used by .github/workflows/release.yml after each deploy and each rollback. --dev-headers (rehearsals on the
// test environment only, AUTH_MODE=dev-headers) asks /about with the development headers instead of a sign-in token.
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);

export async function remoteSmoke({ url, build, timeoutMs = 180_000, healthToken = process.env.HEALTH_TOKEN, smokeToken = process.env.ERP_SMOKE_TOKEN, devHeaders = false, fetchImpl = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const base = String(url).replace(/\/$/, ''); const problems = []; const until = Date.now() + timeoutMs;
  let healthy = false;
  while (Date.now() < until) { try { if ((await fetchImpl(`${base}/api/health`)).ok) { healthy = true; break; } } catch { /* starting */ } await sleep(3000); }
  if (!healthy) return { ok: false, problems: [`${base}/api/health did not answer in ${Math.round(timeoutMs / 1000)} s`] };
  if (healthToken) {
    const r = await fetchImpl(`${base}/health/ready`, { headers: { 'x-health-token': healthToken } }); const j = await r.json().catch(() => ({}));
    if (r.status !== 200 || j.status === 'fail') problems.push(`readiness ${r.status} ${j.status ?? ''}: ${JSON.stringify(j.checks ?? j).slice(0, 300)}`);
  } else problems.push('HEALTH_TOKEN is not set: readiness was not checked');
  if (smokeToken || devHeaders) {
    const r = await fetchImpl(`${base}/api/v1/core/about`, { headers: devHeaders ? { 'x-erp-user': 'smoke-test', 'x-erp-roles': 'ITADM', 'x-erp-company': '1' } : { authorization: `Bearer ${smokeToken}` } }); const j = await r.json().catch(() => ({}));
    if (r.status !== 200) problems.push(`about answered ${r.status}`);
    else if (build && j.data?.buildId !== build) problems.push(`running build ${j.data?.buildId}, expected ${build}`);
    else if (!j.data?.migrations?.length) problems.push('no migrations are applied');
  } else problems.push('ERP_SMOKE_TOKEN is not set: the running build was not confirmed');
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const url = opt('url'); if (!url) { console.error('Usage: remote_smoke.mjs --url <base url> --build <id>'); process.exit(2); }
  const r = await remoteSmoke({ url, build: opt('build'), timeoutMs: Number(opt('timeout', 180)) * 1000, devHeaders: args.includes('--dev-headers') });
  console.log(r.ok ? `Smoke test passed: ${url}` : `Smoke test FAILED: ${url}\n  - ${r.problems.join('\n  - ')}`);
  process.exit(r.ok ? 0 : 1);
}
