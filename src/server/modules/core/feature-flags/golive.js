import { readFileSync } from 'node:fs';
import { assertPermission } from '../../../platform/auth/index.js';
import { notFound } from '../../../platform/http/errors.js';
import { createFlagRepository } from './repository.js';
import { resolveWith } from './service.js';

/**
 * PACK-70 (ADR-824, ff.core.pack70): the go-live enablement matrix of a company. For every flag of the catalogue
 * (catalogue.json, built by scripts/flag_catalogue.mjs) it says what the flag should be at go-live, what it is for the company in this
 * environment, whether a flag it depends on is off, and the gap: ENABLE (should be on, is off), DISABLE (should be off, is on),
 * DEPENDENCY (on, but something it needs is off). PILOT flags are the company's choice: no gap either way.
 * It also lists the flags to make into code: ON at go-live, on for every company of the installation, unchanged for more than 60 days
 * (scope 2 of PACK-70). It reads only; a flag is still changed through the flag page and its maker-checker.
 */
export const GO_LIVE_FLAG = 'ff.core.pack70';
export const RETIRE_AFTER_DAYS = 60;
const CATALOGUE = JSON.parse(readFileSync(new URL('./catalogue.json', import.meta.url), 'utf8')).flags;

export function createGoLiveMatrix({ db, environment, now = () => new Date() }) {
  const repo = createFlagRepository(db);
  const on = (key, companyId) => resolveWith(repo, key, { environment, companyId, projectId: null }).enabled;
  return {
    /** @param {any} actor @param {{ companyId?: number }} [q] */
    matrix(actor, { companyId } = {}) {
      assertPermission(actor, 'core.flag.view');
      if (!on(GO_LIVE_FLAG, actor.companyId)) throw notFound(`The go-live matrix is not enabled for your company yet (feature flag ${GO_LIVE_FLAG} is OFF).`);
      if (companyId != null && companyId !== actor.companyId) throw notFound('That company does not exist.');
      const company = actor.companyId; const companies = repo.activeCompanyIds(); const cutoff = now().getTime() - RETIRE_AFTER_DAYS * 86_400_000;
      const current = new Map(Object.keys(CATALOGUE).map((k) => [k, on(k, company)]));
      const rows = []; const retire = [];
      for (const [key, e] of Object.entries(CATALOGUE)) {
        if (e.removable) continue;
        const isOn = current.get(key); const depsOff = e.dependsOn.filter((d) => !current.get(d));
        const gap = e.goLive === 'ON' && !isOn ? 'ENABLE' : e.goLive === 'OFF' && isOn ? 'DISABLE' : isOn && depsOff.length ? 'DEPENDENCY' : null;
        rows.push({ key, part: e.part, title: e.title, description: e.description, goLive: e.goLive, decision: e.decision, dependsOn: e.dependsOn, enabled: isOn, dependenciesOff: depsOff, gap });
        if (e.goLive === 'ON' && companies.length && companies.every((c) => on(key, c))) {
          const at = repo.lastChangedAt(key); const t = at ? Date.parse(at) : Number.NaN;
          if (Number.isFinite(t) && t <= cutoff) retire.push({ key, part: e.part, onSince: at.slice(0, 10), companies: companies.length });
        }
      }
      const count = (f) => rows.filter(f).length;
      return {
        companyId: company, environment, retireAfterDays: RETIRE_AFTER_DAYS,
        summary: { flags: rows.length, on: count((r) => r.enabled), toEnable: count((r) => r.gap === 'ENABLE'), toDisable: count((r) => r.gap === 'DISABLE'), dependencyGaps: count((r) => r.gap === 'DEPENDENCY'), approved: count((r) => r.decision === 'APPROVED'), ready: count((r) => r.gap == null) === rows.length },
        rows, retireCandidates: retire,
      };
    },
  };
}
