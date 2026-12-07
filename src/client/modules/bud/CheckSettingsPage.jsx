import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CFG_TONE, STAGES, dayIST, fetchBudFile, lg } from './api.js';
import { checkConfig } from './checks.js';
import { BudHistory } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Check Settings (part 12.03, FR-01, AC-04): how strictly each stage is checked, per cost head, with a tolerance and a start date; a change is proposed by one person and decided by another, and the list keeps every setting with its history.
// P363: read in India time with Refresh; the proposal checked before sending (the tolerance 0 to 100, the start date, why of at least 5) in a summary linked to the field with the values kept (Send was
// greyed out without saying why) and asked first with what it sets; cancelling a pending setting asks why on the page (a dismissed browser prompt sent nothing and said nothing); the history opened in place
// in India time, saying when it fails (it failed silently); the settings a labelled table with the setting as its row header; the export saying it is working and what went wrong; one action at a time;
// 44 px targets. Who proposes and who decides (maker-checker), the setting in force and the thresholds stay the server's and the workflow inbox's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { costHeadId: 'cfg-head', stage: 'cfg-stage', mode: 'cfg-mode', tolerancePct: 'cfg-tol', effectiveFrom: 'cfg-from', reason: 'cfg-reason' };
export default function CheckSettingsPage() {
  const t = useT('bud');
  usePageTitle(t('cfg.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const q = useQuery({ queryKey: ['bud', 'check-config'], queryFn: lg.config, retry: false });
  const [f, setF] = useState({ costHeadId: '', stage: '', mode: 'WARN', tolerancePct: '0', effectiveFrom: dayIST(), reason: '' });
  const act = useAct('bud'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [row, setRow] = useState(null); const [hist, setHist] = useState(null);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  if (q.error?.status === 403) return <NoPermission what={t('cfg.title')} permission="bud.check.view" />;
  if (q.isPending) return <Skeleton label={t('cfg.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const label = { costHeadId: t('cfg.head'), stage: t('led.stage'), mode: t('cfg.mode'), tolerancePct: t('cfg.tolerance'), effectiveFrom: t('cfg.from'), reason: t('f.reason') };
  const headName = (hid) => { const h = d.heads.find((x) => String(x.id) === String(hid)); return h ? `${h.code} ${h.name}` : t('cfg.all'); };
  const propose = async (e) => {
    e.preventDefault(); setAt('form');
    const bad = checkConfig(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (!act.ask(t('cfg.ask', { head: headName(f.costHeadId), stage: f.stage ? t(`stage.${f.stage}`) : t('cfg.all'), mode: t(`mode.${f.mode}`), tol: Number(f.tolerancePct || 0), from: f.effectiveFrom }))) return;
    if (await act.run('propose', () => lg.propose({ costHeadId: f.costHeadId ? Number(f.costHeadId) : null, stage: f.stage || null, mode: f.mode, tolerancePct: Number(f.tolerancePct || 0), effectiveFrom: f.effectiveFrom, reason: f.reason.trim() }), t('cfg.proposed'))) set('reason', '');
  };
  const show = async (c) => {
    if (hist?.c.id === c.id) { setHist(null); return; }
    setAt(null);
    const h = await act.run(`hist-${c.id}`, () => lg.configHistory(c.id), null);
    if (h && h !== true) setHist({ c, h });
  };
  const cancelSend = async (reason) => Boolean(await act.run('cancel', () => lg.cancelConfig(row.id, reason), t('page.cancelled'), act.setAskError));
  return (
    <section aria-labelledby="cfg-h" data-testid="bud-settings" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="cfg-h" title={t('cfg.title')} subtitle={<>{t('cfg.intro')} <span data-testid="cfg-inforce">{t('cfg.inForce', { n: d.inForce })}</span></>} />
      <AsOf query={q} t={t} testid="cfg-asof" />
      {note && <p className="mdm-banner" role="status" data-testid="cfg-note">{note}</p>}
      {at !== 'form' && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="cfg-act-error" />}
      {perms.includes('bud.check.configure') && (
        <form className="mdm-panel bd-params" onSubmit={propose} data-testid="cfg-form" aria-label={t('cfg.propose')} noValidate>
          <h2>{t('cfg.propose')}</h2>
          {at === 'form' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'cfg-reason', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="cfg-error" />}
          <div className="form-grid">
            <Field label={t('cfg.head')} name="costHeadId"><select id="cfg-head" value={f.costHeadId} onChange={(e) => set('costHeadId', e.target.value)} data-testid="cfg-head"><option value="">{t('cfg.all')}</option>{d.heads.map((h) => <option key={h.id} value={h.id}>{h.code} {h.name}</option>)}</select></Field>
            <Field label={t('led.stage')} name="stage"><select id="cfg-stage" value={f.stage} onChange={(e) => set('stage', e.target.value)} data-testid="cfg-stage"><option value="">{t('cfg.all')}</option>{STAGES.map((k) => <option key={k} value={k}>{t(`stage.${k}`)}</option>)}</select></Field>
            <Field label={t('cfg.mode')} name="mode"><select id="cfg-mode" value={f.mode} onChange={(e) => set('mode', e.target.value)} data-testid="cfg-mode">{['OFF', 'WARN', 'BLOCK'].map((k) => <option key={k} value={k}>{t(`mode.${k}`)}</option>)}</select></Field>
            <Field label={t('cfg.tolerance')} name="tolerancePct"><input id="cfg-tol" type="number" inputMode="decimal" min="0" max="100" step="0.01" value={f.tolerancePct} onChange={(e) => set('tolerancePct', e.target.value)} data-testid="cfg-tol" /></Field>
            <Field label={t('cfg.from')} name="effectiveFrom"><input id="cfg-from" type="date" value={f.effectiveFrom} onChange={(e) => set('effectiveFrom', e.target.value)} required data-testid="cfg-from" /></Field>
            <Field label={t('f.reason')} name="reason"><input id="cfg-reason" value={f.reason} onChange={(e) => set('reason', e.target.value)} required maxLength={1000} data-testid="cfg-reason" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'propose'} data-testid="cfg-save">{busy === 'propose' ? t('cls.working') : t('cfg.send')}</button></div>
        </form>
      )}
      <div className="actions-row no-print"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'export'} onClick={() => { setAt(null); act.run('export', () => fetchBudFile('/check-config/export', { name: 'budget-check-settings.csv', t }), null); }} data-testid="cfg-export">{busy === 'export' ? t('cls.working') : t('cmp.export')}</button></div>
      {act.asking === 'cancel' && row && <ReasonPanel title={`${t('act.cancel')}: ${row.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={t('act.cancel')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={cancelSend} onClose={act.stop} testid="cfg-reason-panel" />}
      {d.rows.length === 0 ? <p className="muted" data-testid="cfg-empty">{t('cfg.empty')}</p> : (
        <div className="table-scroll" role="region" aria-label={t('cfg.title')} tabIndex={0}><table className="data-table" data-testid="cfg-table"><caption className="sr-only">{t('cfg.title')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('cfg.head')}</th><th scope="col">{t('led.stage')}</th><th scope="col">{t('cfg.mode')}</th><th scope="col" className="num">{t('cfg.tolerance')}</th><th scope="col">{t('cfg.from')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('cfg.by')}</th><th scope="col"><span className="sr-only">{t('lines.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((c) => (
            <tr key={c.id} data-testid="cfg-row" data-status={c.status}>
              <th scope="row">{c.docNo}</th><td>{c.costHead ?? t('cfg.all')}</td><td>{c.stage ? t(`stage.${c.stage}`) : t('cfg.all')}</td><td>{t(`mode.${c.mode}`)}</td><td className="num">{c.tolerancePct} %</td><td>{c.effectiveFrom}</td>
              <td><StatusBadge status={CFG_TONE[c.status]} label={t(`cfs.${c.status}`)} /></td><td>{c.requestedBy}{c.approvedBy ? ` → ${c.approvedBy}` : ''}</td>
              <td><span className="bd-row-actions">
                <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={hist?.c.id === c.id} aria-busy={busy === `hist-${c.id}`} aria-label={`${t('page.history')}: ${c.docNo}`} onClick={() => show(c)} data-testid="cfg-history">{busy === `hist-${c.id}` ? t('cls.working') : t('page.history')}</button>
                {c.canCancel && perms.includes('bud.check.configure') && <button type="button" className="btn" disabled={Boolean(busy)} aria-label={`${t('act.cancel')}: ${c.docNo}`} onClick={() => { setAt(null); setRow(c); act.reason('cancel'); }} data-testid="cfg-cancel">{t('act.cancel')}</button>}
                {c.workflowInstanceId && c.status === 'PENDING' && <span className="hr-links"><Link to={`/workflow/instance?id=${c.workflowInstanceId}`}>{t('page.approval')}</Link></span>}
              </span></td>
            </tr>))}</tbody></table></div>
      )}
      {hist && (
        <div className="mdm-panel" data-testid="cfg-hist"><h2>{hist.c.docNo} · {t('page.history')}</h2>
          <BudHistory data={hist.h} testid="cfg-hist-list" t={t} />
          <div className="actions"><button type="button" className="btn" onClick={() => setHist(null)}>{t('act.close')}</button></div>
        </div>
      )}
    </section>
  );
}
