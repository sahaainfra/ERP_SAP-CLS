import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { BASES, RULE_TONE, RUN_TONE, al, bd, dp, fetchBudFile, inr } from './api.js';
import { checkRule, checkRun } from './checks.js';
import { BudHistory } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Overhead Allocation Rules (part 12.04, FR-04, BR-01): how a pool of head-office cost (the approved budget or the actual cost of chosen cost centres and accounts) is shared over the projects: by revenue, by direct cost or by fixed percentages. One person
// drafts a rule, another puts it in force; a run shows its shares before it is posted, the shares add up to the pool exactly, and part 23.10 reads the posted runs.
// P367: read in India time with Refresh; the rule checked before sending (the year, a name of 3 to 120, at least one cost centre in the pool, why of at least 5, each fixed share a project above 0 to 100
// with at most four decimals, the projects a list of numbers) in a summary linked to the field with the values kept (Save was greyed out without saying why); the pool's cost centres and accounts 44 px
// pickers in labelled groups; putting a rule in force and posting a run asked first with the rule and the pool; cancelling a rule and reversing a run ask why on the page (a dismissed browser prompt sent
// nothing and said nothing); the run's months checked (the first not after the last) before the preview, a preview cleared when the run changes; the history opened in place in India time, saying when it
// fails (it failed silently); the rules, the preview and the runs labelled tables with row headers; the export saying it is working and what went wrong; one action at a time; 44 px targets. The pool, the
// shares adding up to it exactly, who drafts and who puts in force (maker-checker) and the posted runs stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { fyId: 'al-fy', name: 'al-name', basis: 'al-basis', reason: 'al-reason', pool: 'al-cc-0', costCentreIds: 'al-cc-0', accountIds: 'al-acc-0', projectIds: 'al-projects', fixed: 'al-fixed-project-0', ruleId: 'al-run-rule', fromPeriodNo: 'al-run-from', toPeriodNo: 'al-run-to', poolSource: 'al-run-source', expectedPool: 'al-run-rule' };
const emptyRule = (fyId = '') => ({ fyId, name: '', basis: 'REVENUE', costCentreIds: [], accountIds: [], projectIds: '', fixed: [{ projectId: '', pct: '' }], reason: '' });
export default function AllocPage() {
  const t = useT('bud');
  usePageTitle(t('al.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const oq = useQuery({ queryKey: ['bud', 'dept-options'], queryFn: dp.options, retry: false });
  const rq = useQuery({ queryKey: ['bud', 'alloc-rules'], queryFn: () => al.rules(), retry: false });
  const nq = useQuery({ queryKey: ['bud', 'alloc-runs'], queryFn: () => al.runs(), enabled: rq.isSuccess, retry: false });
  const pq = useQuery({ queryKey: ['bud', 'project-options'], queryFn: bd.projects, enabled: rq.isSuccess, retry: false });
  const [f, setF] = useState(null); const [run, setRun0] = useState({ ruleId: '', fromPeriodNo: 1, toPeriodNo: 12, poolSource: 'BUDGET' }); const [preview, setPreview] = useState(null);
  const act = useAct('bud'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [target, setTarget] = useState(null); const [hist, setHist] = useState(null);
  if (rq.error?.status === 403) return <NoPermission what={t('al.title')} permission="bud.alloc.view" />;
  if (rq.isPending || oq.isPending) return <Skeleton label={t('al.title')} rows={4} />;
  if (rq.isError) return <ErrorState error={rq.error} onRetry={rq.refetch} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const rules = rq.data.rows; const form = f ?? emptyRule(oq.data?.fys[0]?.id ?? ''); const active = rules.filter((r) => r.status === 'ACTIVE');
  const set = (k, v) => setF({ ...form, [k]: v });
  const toggle = (k, id) => set(k, form[k].includes(id) ? form[k].filter((x) => x !== id) : [...form[k], id]);
  const setRun = (r) => { setRun0(r); setPreview(null); };
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const label = { fyId: t('dp.fy'), name: t('al.name'), basis: t('al.basis'), reason: t('f.reason'), pool: t('al.poolCc'), costCentreIds: t('al.poolCc'), accountIds: t('al.poolAccounts'), projectIds: t('al.projectsOnly'), fixed: t('al.fixed'), ruleId: t('al.rule'), fromPeriodNo: t('al.from'), toPeriodNo: t('al.to'), poolSource: t('al.source'), expectedPool: t('al.rule') };
  const items = () => Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'al-name', label[k.split('.')[0]] ?? k, m]);
  const create = async (e) => {
    e.preventDefault(); setAt('rule');
    const bad = checkRule(form); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const ok = await act.run('rule', () => al.createRule({ fyId: Number(form.fyId), name: form.name.trim(), basis: form.basis, pool: { costCentreIds: form.costCentreIds, accountIds: form.accountIds }, reason: form.reason.trim(),
      projectIds: form.basis === 'FIXED_PCT' ? [] : form.projectIds.split(',').map((x) => Number(x.trim())).filter(Boolean), fixed: form.basis === 'FIXED_PCT' ? form.fixed.filter((x) => x.projectId).map((x) => ({ projectId: Number(x.projectId), pct: Number(x.pct) })) : [] }), t('al.drafted'));
    if (ok) setF(null);
  };
  const runBody = () => ({ ruleId: Number(run.ruleId), fromPeriodNo: Number(run.fromPeriodNo), toPeriodNo: Number(run.toPeriodNo), poolSource: run.poolSource });
  const doPreview = async (e) => {
    e.preventDefault(); setAt('run'); setPreview(null);
    const bad = checkRun(run); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const p = await act.run('preview', () => al.preview(runBody()), null);
    if (p && p !== true) setPreview(p);
  };
  const post = async () => {
    setAt('run');
    if (!act.ask(t('al.postAsk', { rule: preview.ruleDocNo, pool: inr(preview.pool), from: preview.from.name, to: preview.to.name, n: preview.lines.length }))) return;
    if (await act.run('post', () => al.post({ ...runBody(), expectedPool: Number(preview.pool) }), t('al.posted'))) setPreview(null);
  };
  const activate = (r) => { setAt(null); if (act.ask(t('al.activateAsk', { no: r.docNo, name: r.name }))) act.run(`activate-${r.id}`, () => al.activate(r.id), t('al.activated')); };
  const why = (k, x) => { setAt(null); setTarget(x); act.reason(k); };
  const asked = { cancel: [t('act.cancel'), t('page.cancelled')], reverse: [t('al.reverse'), t('al.reversed')] }[act.asking];
  const askSend = async (reason) => Boolean(await act.run(act.asking, () => (act.asking === 'cancel' ? al.cancelRule(target.id, reason) : al.reverse(target.id, reason)), asked[1], act.setAskError));
  const periods = oq.data?.fys.find((x) => x.id === rules.find((r) => r.id === Number(run.ruleId))?.fyId)?.periods ?? oq.data?.fys[0]?.periods ?? [];
  const show = async (r) => {
    if (hist?.r.id === r.id) { setHist(null); return; }
    setAt(null);
    const h = await act.run(`hist-${r.id}`, () => al.ruleHistory(r.id), null);
    if (h && h !== true) setHist({ r, h });
  };
  const fixedSum = form.fixed.reduce((a, x) => a + Number(x.pct || 0), 0);
  return (
    <section aria-labelledby="al-h" data-testid="bud-alloc" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="al-h" title={t('al.title')} subtitle={<>{t('al.intro')} <span data-testid="al-inforce">{t('al.inForce', { n: rq.data.inForce })}</span></>} />
      <AsOf query={rq} t={t} testid="al-asof" />
      {note && <p className="mdm-banner" role="status" data-testid="al-note">{note}</p>}
      {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="al-error" />}

      {perms.includes('bud.alloc.configure') && (
        <form className="mdm-panel bd-params" onSubmit={create} data-testid="al-form" aria-label={t('al.draft')} noValidate>
          <h2>{t('al.draft')}</h2>
          {at === 'rule' && <FormSummary title={error?.form ?? ''} items={items()} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="al-form-error" />}
          <div className="form-grid">
            <Field label={t('dp.fy')} name="fyId"><select id="al-fy" value={form.fyId} onChange={(e) => set('fyId', e.target.value)} required data-testid="al-fy">{oq.data.fys.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
            <Field label={t('al.name')} name="name"><input id="al-name" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={120} data-testid="al-name" /></Field>
            <Field label={t('al.basis')} name="basis"><select id="al-basis" value={form.basis} onChange={(e) => set('basis', e.target.value)} data-testid="al-basis">{BASES.map((k) => <option key={k} value={k}>{t(`al.basis.${k}`)}</option>)}</select></Field>
            <Field label={t('f.reason')} name="reason"><input id="al-reason" value={form.reason} onChange={(e) => set('reason', e.target.value)} required maxLength={1000} data-testid="al-reason" /></Field>
          </div>
          <fieldset className="bd-pick"><legend>{t('al.poolCc')}</legend>
            {oq.data.costCentres.map((c, i) => <label key={c.id}><input id={`al-cc-${i}`} type="checkbox" checked={form.costCentreIds.includes(c.id)} onChange={() => toggle('costCentreIds', c.id)} data-testid="al-cc" /> {c.code} · {c.name}</label>)}
          </fieldset>
          <fieldset className="bd-pick" aria-describedby="al-acc-help"><legend>{t('al.poolAccounts')}</legend>
            <p className="muted" id="al-acc-help">{t('al.poolAccountsHelp')}</p>
            {oq.data.accounts.map((a, i) => <label key={a.id}><input id={`al-acc-${i}`} type="checkbox" checked={form.accountIds.includes(a.id)} onChange={() => toggle('accountIds', a.id)} data-testid="al-acc" /> {a.code} {a.name}</label>)}
          </fieldset>
          {form.basis === 'FIXED_PCT' ? (
            <fieldset className="bd-pick"><legend>{t('al.fixed')}</legend>
              {form.fixed.map((x, i) => (
                <div className="form-grid" key={i} data-testid="al-fixed-row">
                  <Field label={`${t('f.project')} ${i + 1}`} name={`fixed${i}`}><select id={`al-fixed-project-${i}`} value={x.projectId} onChange={(e) => set('fixed', form.fixed.map((y, n) => (n === i ? { ...y, projectId: e.target.value } : y)))} data-testid="al-fixed-project"><option value="">—</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
                  <Field label={`${t('al.pct')} ${i + 1}`} name={`pct${i}`}><input id={`al-fixed-pct-${i}`} type="number" inputMode="decimal" min="0" max="100" step="0.0001" value={x.pct} onChange={(e) => set('fixed', form.fixed.map((y, n) => (n === i ? { ...y, pct: e.target.value } : y)))} data-testid="al-fixed-pct" /></Field>
                  <button type="button" className="btn" aria-label={`${t('act.delete')} ${i + 1}`} onClick={() => set('fixed', form.fixed.filter((_, n) => n !== i))}>{t('act.delete')}</button>
                </div>))}
              <p data-testid="al-fixed-sum" role="status">{t('al.sum', { n: fixedSum.toFixed(4) })}</p>
              <button type="button" className="btn" onClick={() => set('fixed', [...form.fixed, { projectId: '', pct: '' }])} data-testid="al-fixed-add">{t('al.addShare')}</button>
            </fieldset>
          ) : (
            <Field label={t('al.projectsOnly')} name="projectIds"><input id="al-projects" value={form.projectIds} onChange={(e) => set('projectIds', e.target.value)} placeholder={t('al.allActive')} inputMode="numeric" data-testid="al-projects" /></Field>
          )}
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'rule'} data-testid="al-save">{w('rule', t('al.saveDraft'))}</button></div>
        </form>
      )}

      <div className="actions-row no-print"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'export'} onClick={() => { setAt(null); act.run('export', () => fetchBudFile('/alloc-rules/export', { name: 'overhead-allocation-rules.csv', t }), null); }} data-testid="al-export">{w('export', t('cmp.export'))}</button></div>
      {asked && target && <ReasonPanel title={`${asked[0]}: ${target.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={askSend} onClose={act.stop} testid="al-reason-panel" />}
      {rules.length === 0 ? <p className="muted" data-testid="al-empty">{t('al.empty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('al.title')} tabIndex={0}><table className="data-table" data-testid="al-table"><caption className="sr-only">{t('al.title')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('al.name')}</th><th scope="col">{t('dp.fy')}</th><th scope="col">{t('al.basis')}</th><th scope="col">{t('al.pool')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('cfg.by')}</th><th scope="col"><span className="sr-only">{t('lines.actions')}</span></th></tr></thead>
          <tbody>{rules.map((r) => (
            <tr key={r.id} data-testid="al-rule" data-status={r.status}>
              <th scope="row">{r.docNo}</th><td>{r.name}</td><td>{r.fy}</td><td>{t(`al.basis.${r.basis}`)}{r.basis === 'FIXED_PCT' ? ` (${r.fixed.map((x) => `${x.project?.code} ${x.pct} %`).join(', ')})` : ''}</td>
              <td>{r.pool.costCentres.map((c) => c.code).join(', ')}{r.pool.accounts.length ? ` · ${r.pool.accounts.map((a) => a.code).join(', ')}` : ` · ${t('al.allAccounts')}`}</td>
              <td><StatusBadge status={RULE_TONE[r.status]} label={t(`rst.${r.status}`)} /></td><td>{r.requestedBy}{r.approvedBy ? ` → ${r.approvedBy}` : ''}</td>
              <td><span className="bd-row-actions">
                <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={hist?.r.id === r.id} aria-busy={busy === `hist-${r.id}`} aria-label={`${t('page.history')}: ${r.docNo}`} onClick={() => show(r)} data-testid="al-history">{w(`hist-${r.id}`, t('page.history'))}</button>
                {r.can.activate && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `activate-${r.id}`} aria-label={`${t('al.activate')}: ${r.docNo}`} onClick={() => activate(r)} data-testid="al-activate">{w(`activate-${r.id}`, t('al.activate'))}</button>}
                {r.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} aria-label={`${t('act.cancel')}: ${r.docNo}`} onClick={() => why('cancel', r)} data-testid="al-cancel">{t('act.cancel')}</button>}
              </span></td>
            </tr>))}</tbody></table></div>
      )}
      {hist && (
        <div className="mdm-panel" data-testid="al-hist"><h2>{hist.r.docNo} · {t('page.history')}</h2>
          <BudHistory data={hist.h} testid="al-hist-list" t={t} />
          <div className="actions"><button type="button" className="btn" onClick={() => setHist(null)}>{t('act.close')}</button></div>
        </div>
      )}

      <h2>{t('al.runTitle')}</h2>
      {active.length === 0 ? <p className="muted" data-testid="al-noactive">{t('al.noActive')}</p> : (
        <form className="mdm-panel bd-params" onSubmit={doPreview} data-testid="al-run-form" aria-label={t('al.runTitle')} noValidate>
          {at === 'run' && <FormSummary title={error?.form ?? ''} items={items()} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="al-run-error" />}
          <div className="form-grid">
            <Field label={t('al.rule')} name="ruleId"><select id="al-run-rule" value={run.ruleId} onChange={(e) => setRun({ ...run, ruleId: e.target.value })} required data-testid="al-run-rule"><option value="">—</option>{active.map((r) => <option key={r.id} value={r.id}>{r.docNo} · {r.name}</option>)}</select></Field>
            <Field label={t('al.from')} name="fromPeriodNo"><select id="al-run-from" value={run.fromPeriodNo} onChange={(e) => setRun({ ...run, fromPeriodNo: Number(e.target.value) })} data-testid="al-run-from">{periods.map((p) => <option key={p.id} value={p.periodNo}>{p.name}</option>)}</select></Field>
            <Field label={t('al.to')} name="toPeriodNo"><select id="al-run-to" value={run.toPeriodNo} onChange={(e) => setRun({ ...run, toPeriodNo: Number(e.target.value) })} data-testid="al-run-to">{periods.map((p) => <option key={p.id} value={p.periodNo}>{p.name}</option>)}</select></Field>
            <Field label={t('al.source')} name="poolSource"><select id="al-run-source" value={run.poolSource} onChange={(e) => setRun({ ...run, poolSource: e.target.value })} data-testid="al-run-source">{['BUDGET', 'ACTUAL'].map((k) => <option key={k} value={k}>{t(`al.source.${k}`)}</option>)}</select></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'preview'} data-testid="al-preview">{w('preview', t('al.preview'))}</button></div>
        </form>
      )}
      {preview && (
        <div className="mdm-panel" data-testid="al-preview-panel">
          <h3>{t('al.previewTitle', { rule: preview.ruleDocNo, from: preview.from.name, to: preview.to.name })}</h3>
          <p data-testid="al-pool">{t('al.poolIs', { pool: inr(preview.pool), source: preview.poolSourceLabel })} · {t('al.basisSource', { s: preview.basisSource.toLowerCase().replaceAll('_', ' ') })}</p>
          <ul className="muted">{preview.breakdown.map((b) => <li key={b.costCentreId}>{b.costCentre}: ₹ {inr(b.amount)}</li>)}</ul>
          <div className="table-scroll" role="region" aria-label={t('al.previewTitle', { rule: preview.ruleDocNo, from: preview.from.name, to: preview.to.name })} tabIndex={0}><table className="data-table" data-testid="al-lines"><caption className="sr-only">{t('al.previewTitle', { rule: preview.ruleDocNo, from: preview.from.name, to: preview.to.name })}</caption>
            <thead><tr><th scope="col">{t('f.project')}</th><th scope="col" className="num">{t('al.basisValue')}</th><th scope="col" className="num">{t('al.share')}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('al.residual')}</th></tr></thead>
            <tbody>{preview.lines.map((l) => <tr key={l.projectId} data-testid="al-line"><th scope="row">{l.project}</th><td className="num">{inr(l.basisValue)}</td><td className="num">{l.share} %</td><td className="num">{inr(l.amount)}</td><td className="num">{l.residual === '0.00' ? '—' : inr(l.residual)}</td></tr>)}
              <tr><th scope="row">{t('f.total')}</th><td /><td /><td className="num" data-testid="al-allocated">{inr(preview.allocated)}</td><td /></tr></tbody></table></div>
          <p className={preview.balanced ? '' : 'field-error'} id="al-balanced" data-testid="al-balanced">{preview.balanced ? t('al.balanced') : t('al.notBalanced')}</p>
          {perms.includes('bud.alloc.run') && <div className="actions"><button type="button" className="btn btn-primary" onClick={post} disabled={!preview.balanced || Boolean(busy)} aria-describedby="al-balanced" aria-busy={busy === 'post'} data-testid="al-post">{w('post', t('al.post'))}</button></div>}
        </div>
      )}

      <h2>{t('al.runs')}</h2>
      {nq.isPending ? <Skeleton label={t('al.runs')} rows={2} /> : nq.isError ? <ErrorState error={nq.error} onRetry={nq.refetch} /> : (nq.data?.rows ?? []).length === 0 ? <p className="muted" data-testid="al-noruns">{t('al.noRuns')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('al.runs')} tabIndex={0}><table className="data-table" data-testid="al-runs"><caption className="sr-only">{t('al.runs')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('al.rule')}</th><th scope="col">{t('al.period')}</th><th scope="col" className="num">{t('al.pool')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('al.runBy')}</th><th scope="col"><span className="sr-only">{t('lines.actions')}</span></th></tr></thead>
          <tbody>{nq.data.rows.map((r) => (
            <tr key={r.id} data-testid="al-run" data-status={r.status}>
              <th scope="row">{r.docNo}</th><td>{r.rule}</td><td>{r.from} – {r.to}</td><td className="num">{inr(r.pool)}</td><td><StatusBadge status={RUN_TONE[r.status]} label={t(`rnst.${r.status}`)} /></td><td>{r.runBy}</td>
              <td>{r.can.reverse && <button type="button" className="btn" disabled={Boolean(busy)} aria-label={`${t('al.reverse')}: ${r.docNo}`} onClick={() => why('reverse', r)} data-testid="al-reverse">{t('al.reverse')}</button>}</td>
            </tr>))}</tbody></table></div>
      )}
    </section>
  );
}
