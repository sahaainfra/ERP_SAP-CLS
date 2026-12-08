import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CHANGE_TONE, CHANGE_TYPES, KINDS, REASONS, TYPES, bc, fetchBudFile, inr } from './api.js';
import { checkChange } from './checks.js';
import { BudHistory, ProjectSelect, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Change Request (part 12.02): a revision, transfer or contingency drawdown with its lines and the impact preview (total, share of the budget, margin, approval band), worked out by the server as it is typed; then its approval and the version it made.
// P360: read in India time with Refresh; the project of the link kept for a new request; the request checked before sending (the project, a title of 3 to 200, a justification of 10 to 4000, the risk of a
// drawdown, at least one line, a new line named, each change a number) in a summary linked to the field with the values kept (Save was greyed out without saying why); a request of another person's change
// refused, not overwritten; sending for approval and deleting asked first with the change and its total; withdrawing, cancelling and raising again ask why on the page (a dismissed browser prompt sent
// nothing and said nothing), the new request opened; the version made and the comparison linked; the history in India time (it was the server's UTC text); the change grid's inputs sized in CSS; print
// saying it is working and what went wrong; one action at a time; 44 px targets. The impact, the approval band, the stale flag, the version made and who may act stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'bc-project', changeType: 'bc-type', reasonCode: 'bc-reason', title: 'bc-title', riskId: 'bc-risk', justification: 'bc-justification', lines: 'bc-line-pick-0', variationRef: 'bc-title' };
const blank = () => ({ lineId: '', isNew: false, lineKind: 'DIRECT', wbsId: '', costCodeId: '', resourceType: 'MATERIAL', resourceName: '', uom: '', qtyDelta: '', amountDelta: '' });
const toLine = (l) => (l.isNew
  ? { lineKind: l.lineKind, wbsId: l.wbsId ? Number(l.wbsId) : null, costCodeId: l.costCodeId ? Number(l.costCodeId) : null, resourceType: l.resourceType, resourceName: l.resourceName.trim() || null, uom: l.uom.trim() || null, qtyDelta: Number(l.qtyDelta || 0), amountDelta: Number(l.amountDelta || 0) }
  : { lineId: Number(l.lineId) || null, qtyDelta: Number(l.qtyDelta || 0), amountDelta: Number(l.amountDelta || 0) });
function Impact({ impact, issues, t }) {
  if (!impact) return null;
  return (
    <div className="mdm-panel" data-testid="bc-impact" data-director={impact.directorRequired ? '1' : '0'}>
      <h2>{t('chg.impact')}</h2>
      <table className="data-table"><caption className="sr-only">{t('chg.impact')}</caption><tbody>
        {[['totalBefore', impact.totalBefore], ['totalAfter', impact.totalAfter], ['totalDelta', impact.totalDelta], ['moved', impact.moved], ['marginBefore', impact.marginBefore], ['marginAfter', impact.marginAfter], ['contingencyAfter', impact.contingencyAfter]].map(([k, v]) => <tr key={k}><th scope="row">{t(`chg.${k}`)}</th><td className="num" data-testid={`bc-i-${k}`}>₹ {inr(v)}</td></tr>)}
        <tr><th scope="row">{t('chg.pct')}</th><td className="num" data-testid="bc-i-pct">{impact.pctOfBudget} %</td></tr>
        <tr><th scope="row">{t('chg.chain')}</th><td data-testid="bc-i-chain">{impact.chain.join(' → ')}</td></tr>
      </tbody></table>
      {issues?.length > 0 && <ul className="field-error" role="alert" data-testid="bc-issues">{issues.map((i, n) => <li key={n}>{i.text ?? i.message}</li>)}</ul>}
    </div>
  );
}
function Editor({ initial, onSaved, t }) {
  const [f, setF] = useState(initial); const act = useAct('bud'); const { error, busy } = act;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const setLine = (i, k, v) => setF((x) => ({ ...x, lines: x.lines.map((l, n) => (n === i ? { ...l, [k]: v } : l)) }));
  const oq = useQuery({ queryKey: ['bud', 'change-options', f.projectId], queryFn: () => bc.options(f.projectId), enabled: Boolean(f.projectId), retry: false });
  const o = oq.data;
  const body = { projectId: Number(f.projectId), changeType: f.changeType, reasonCode: f.reasonCode, title: f.title.trim() || 'Preview', justification: f.justification, riskId: f.changeType === 'DRAWDOWN' && f.riskId ? Number(f.riskId) : null, lines: f.lines.filter((l) => l.isNew || l.lineId).map(toLine), ...(f.id ? { changeId: f.id } : {}) };
  const pq = useQuery({ queryKey: ['bud', 'change-preview', JSON.stringify(body)], queryFn: () => bc.preview(body), enabled: Boolean(f.projectId && o?.budget && body.lines.length), retry: false });
  useEffect(() => { if (!REASONS[f.changeType].includes(f.reasonCode)) set('reasonCode', REASONS[f.changeType][0]); }, [f.changeType]);
  const label = { projectId: t('f.project'), changeType: t('chg.type'), reasonCode: t('chg.reason'), title: t('chg.title'), riskId: t('chg.risk'), justification: t('chg.justification'), lines: t('chg.lines'), variationRef: t('chg.variation') };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkChange(f, !f.id); if (!bad.projectId && o && !o.budget) bad.projectId = 'noBudget';
    if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const r = await act.run('save', () => (f.id ? bc.update(f.id, { reasonCode: f.reasonCode, title: f.title.trim(), justification: f.justification.trim(), riskId: body.riskId, lines: body.lines, ...(f.rowVersion ? { rowVersion: f.rowVersion } : {}) }) : bc.create({ ...body, title: f.title.trim(), justification: f.justification.trim() })));
    if (r) onSaved(r);
  };
  return (
    <form className="mdm-panel" onSubmit={save} data-testid="bc-form" aria-label={f.id ? t('act.edit') : t('chg.newTitle')} noValidate>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'bc-title', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bc-error" />
      <div className="form-grid">
        {f.id ? null : <ProjectSelect value={f.projectId} onChange={(v) => setF({ ...f, projectId: v ? Number(v) : '', lines: [blank()], riskId: '' })} required testId="bc-project" id="bc-project" />}
        {f.id ? null : <Field label={t('chg.type')} name="changeType"><select id="bc-type" value={f.changeType} onChange={(e) => set('changeType', e.target.value)} data-testid="bc-type">{CHANGE_TYPES.map((k) => <option key={k} value={k}>{t(`ctype.${k}`)}</option>)}</select></Field>}
        <Field label={t('chg.reason')} name="reasonCode"><select id="bc-reason" value={f.reasonCode} onChange={(e) => set('reasonCode', e.target.value)} data-testid="bc-reason">{REASONS[f.changeType].map((k) => <option key={k} value={k}>{t(`reason.${k}`)}</option>)}</select></Field>
        <Field label={t('chg.title')} name="title"><input id="bc-title" value={f.title} onChange={(e) => set('title', e.target.value)} required maxLength={200} data-testid="bc-title" /></Field>
        {f.changeType === 'DRAWDOWN' && <Field label={t('chg.risk')} name="riskId"><select id="bc-risk" value={f.riskId} onChange={(e) => set('riskId', e.target.value)} required data-testid="bc-risk"><option value="">—</option>{(o?.risks ?? []).map((r) => <option key={r.id} value={r.id}>{r.docNo} {r.title}</option>)}</select></Field>}
        <Field label={t('chg.justification')} name="justification"><textarea id="bc-justification" value={f.justification} onChange={(e) => set('justification', e.target.value)} required maxLength={4000} rows={3} data-testid="bc-justification" /></Field>
      </div>
      {o && !o.budget && <p className="field-error" role="alert" data-testid="bc-nobudget">{t('chg.noBudget')}</p>}
      {o?.budget && <p className="muted" data-testid="bc-budget">{t('chg.against', { doc: o.budget.docNo, v: o.budget.versionNo, total: inr(o.budget.total) })}{f.changeType === 'DRAWDOWN' ? ` · ${t('chg.contAvail', { a: inr(o.budget.contingencyAvailable) })}` : ''}</p>}
      {f.changeType === 'DRAWDOWN' && <p className="muted">{t('chg.drawdownHelp')}</p>}
      <div className="table-scroll" role="region" aria-label={t('chg.lines')} tabIndex={0}><table className="data-table" data-testid="bc-lines-edit"><caption>{t('chg.lines')}</caption>
        <thead><tr><th scope="col">{t('chg.line')}</th><th scope="col" className="num">{t('chg.qtyDelta')}</th><th scope="col" className="num">{t('chg.amountDelta')}</th><th scope="col"><span className="sr-only">{t('lines.actions')}</span></th></tr></thead>
        <tbody>{f.lines.map((l, i) => (
          <tr key={i} data-testid="bc-line-edit">
            <td>
              <select value={l.isNew ? 'NEW' : l.lineId} onChange={(e) => (e.target.value === 'NEW' ? setLine(i, 'isNew', true) : setF((x) => ({ ...x, lines: x.lines.map((y, n) => (n === i ? { ...y, isNew: false, lineId: e.target.value } : y)) })))} id={`bc-line-pick-${i}`} aria-label={`${t('chg.line')} ${i + 1}`} data-testid="bc-line-pick">
                <option value="">—</option>
                {(o?.lines ?? []).filter((x) => !(f.changeType === 'DRAWDOWN' && x.lineKind === 'CONTINGENCY') && !(f.changeType === 'TRANSFER' && ['CONTINGENCY', 'RESERVE'].includes(x.lineKind))).map((x) => <option key={x.id} value={x.id}>{t(`kind.${x.lineKind}`)} · {x.wbsCode ?? '—'} · {x.resourceName} (₹ {inr(x.amount)})</option>)}
                <option value="NEW">{t('chg.newLine')}</option>
              </select>
              {l.isNew && (
                <div className="form-grid">
                  <Field label={t('f.kind')} name={`k${i}`}><select value={l.lineKind} onChange={(e) => setLine(i, 'lineKind', e.target.value)} data-testid="bc-new-kind">{KINDS.filter((k) => f.changeType !== 'DRAWDOWN' || k !== 'CONTINGENCY').map((k) => <option key={k} value={k}>{t(`kind.${k}`)}</option>)}</select></Field>
                  {l.lineKind === 'DIRECT' && <Field label={t('f.wbs')} name={`w${i}`}><select value={l.wbsId} onChange={(e) => setLine(i, 'wbsId', e.target.value)} data-testid="bc-new-wbs"><option value="">—</option>{(o?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}</select></Field>}
                  {['DIRECT', 'OVERHEAD'].includes(l.lineKind) && <Field label={t('f.costCode')} name={`c${i}`}><select value={l.costCodeId} onChange={(e) => setLine(i, 'costCodeId', e.target.value)} data-testid="bc-new-code"><option value="">—</option>{(o?.costCodes ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} {w.name}</option>)}</select></Field>}
                  <Field label={t('f.type')} name={`t${i}`}><select value={l.resourceType} onChange={(e) => setLine(i, 'resourceType', e.target.value)} data-testid="bc-new-type">{TYPES.map((k) => <option key={k} value={k}>{t(`type.${k}`)}</option>)}</select></Field>
                  <Field label={t('f.resource')} name={`n${i}`}><input value={l.resourceName} onChange={(e) => setLine(i, 'resourceName', e.target.value)} maxLength={200} data-testid="bc-new-name" /></Field>
                  <Field label={t('f.uom')} name={`u${i}`}><input value={l.uom} onChange={(e) => setLine(i, 'uom', e.target.value)} maxLength={20} data-testid="bc-new-uom" /></Field>
                </div>
              )}
            </td>
            <td className="num"><input type="number" step="0.001" value={l.qtyDelta} onChange={(e) => setLine(i, 'qtyDelta', e.target.value)} aria-label={`${t('chg.qtyDelta')} ${i + 1}`} className="bd-delta" data-testid="bc-line-qty" /></td>
            <td className="num"><input type="number" step="0.01" value={l.amountDelta} onChange={(e) => setLine(i, 'amountDelta', e.target.value)} aria-label={`${t('chg.amountDelta')} ${i + 1}`} className="bd-delta" data-testid="bc-line-amount" /></td>
            <td><button type="button" className="btn" onClick={() => setF((x) => ({ ...x, lines: x.lines.filter((_, n) => n !== i) }))} aria-label={`${t('act.delete')} ${i + 1}`} data-testid="bc-line-remove">{t('act.delete')}</button></td>
          </tr>))}</tbody></table></div>
      <div className="actions-row"><button type="button" className="btn" onClick={() => set('lines', [...f.lines, blank()])} data-testid="bc-line-add">{t('chg.addLine')}</button></div>
      {pq.data && <Impact impact={pq.data.impact} issues={[...pq.data.issues, ...pq.data.problems]} t={t} />}
      {pq.isFetching && <p className="muted" role="status" data-testid="bc-previewing">{t('chg.previewing')}</p>}
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="bc-save">{busy === 'save' ? t('cls.working') : t('chg.save')}</button></div>
    </form>
  );
}
export default function ChangePage() {
  const t = useT('bud');
  const params = useSearch(); const id = Number(params.get('id')) || null;
  const q = useQuery({ queryKey: ['bud', 'change', id], queryFn: () => bc.get(id), enabled: Boolean(id), retry: false });
  const hq = useQuery({ queryKey: ['bud', 'change-history', id], queryFn: () => bc.history(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [editing, setEditing] = useState(false);
  const act = useAct('bud'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.title}` : t('chg.newTitle'));
  if (!id) return (
    <section aria-labelledby="bc-h" data-testid="bc-new-page" className="hr-cls bd-pages">
      <PageHeader id="bc-h" title={t('chg.newTitle')} />
      <span className="hr-links no-print" data-testid="bc-new-links"><Link to="/bud/changes">{t('chg.listTitle')}</Link></span>
      <Editor t={t} initial={{ projectId: Number(params.get('projectId')) || '', changeType: 'REVISION', reasonCode: 'RATE_ESCALATION', title: '', justification: '', riskId: '', lines: [blank()] }} onSaved={(r) => navigateTo(`/bud/change?id=${r.id}`, { force: true })} />
    </section>
  );
  if (q.error?.status === 403) return <NoPermission what={t('chg.listTitle')} permission="bud.change.view" />;
  if (q.isPending) return <Skeleton label={t('chg.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data; const can = c.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('page.withdrawn')], cancel: [t('act.cancel'), t('page.cancelled')], amend: [t('chg.raiseAgain'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => bc.act(c.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id && x.id !== c.id) navigateTo(`/bud/change?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  return (
    <section aria-labelledby="bc-h" data-testid="bc-change" data-status={c.status} data-type={c.changeType} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="bc-h" title={<>{c.docNo} · {c.title} <StatusBadge status={CHANGE_TONE[c.status]} label={t(`cst.${c.status}`)} /></>} subtitle={<>{c.projectCode} {c.projectName} · {t(`ctype.${c.changeType}`)} · {t(`reason.${c.reasonCode}`)}{c.risk ? ` · ${t('chg.risk')} ${c.risk.docNo} ${c.risk.title}` : ''}{c.variationRef ? ` · ${t('chg.variation')} ${c.variationRef}` : ''}</>} meta={c.justification} />
        <AsOf query={q} t={t} testid="bc-asof" />
        <dl className="kv" data-testid="bc-figures">
          {[['budgetTotalBefore', c.budgetTotalBefore], ['totalDelta', c.totalDelta], ['moved', c.moved], ['marginBefore', c.marginBefore], ['marginAfter', c.marginAfter]].map(([k, v]) => <div key={k}><dt>{t(`chg.${k === 'budgetTotalBefore' ? 'totalBefore' : k}`)}</dt><dd>₹ {inr(v)}</dd></div>)}
          <div><dt>{t('chg.pct')}</dt><dd data-testid="bc-pct">{c.pctOfBudget} %</dd></div>
        </dl>
        {c.resultBudget && <p data-testid="bc-result">{t('chg.applied')} <Link to={`/bud/budget?id=${c.resultBudget.id}`}>{c.resultBudget.docNo} v{c.resultBudget.versionNo}</Link></p>}
        {c.stale && <p className="field-error" role="alert" data-testid="bc-stale">{t('chg.stale')}</p>}
        <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bc-act-error" />
        {note && <p className="mdm-banner" role="status" data-testid="bc-note">{note}</p>}
        <div className="actions-row no-print">
          {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={editing} onClick={() => setEditing(!editing)} data-testid="bc-edit">{t('act.edit')}</button>}
          {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('chg.sendAsk', { no: c.docNo, delta: inr(c.totalDelta) }))) act.run('submit', () => bc.act(c.id, 'submit'), t('page.sent')); }} data-testid="bc-submit">{w('submit', t('page.submit'))}</button>}
          {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="bc-withdraw">{t('act.withdraw')}</button>}
          {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="bc-cancel">{t('act.cancel')}</button>}
          {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="bc-amend">{t('chg.raiseAgain')}</button>}
          {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('chg.deleteAsk', { no: c.docNo, title: c.title })) && await act.run('delete', () => bc.remove(c.id))) navigateTo(`/bud/changes?filter[projectId]=${c.projectId}`, { force: true }); }} data-testid="bc-delete">{w('delete', t('act.delete'))}</button>}
          {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchBudFile(`/changes/${c.id}/print`, { open: true, name: `${c.docNo}.html`, t }), null)} data-testid="bc-print">{w('print', t('act.print'))}</button>}
          <span className="hr-links" data-testid="bc-links">
            {c.workflowInstanceId && <><Link to={`/workflow/instance?id=${c.workflowInstanceId}`}>{t('page.approval')}</Link> · </>}
            <Link to={`/bud/compare?projectId=${c.projectId}`}>{t('cmp.title')}</Link>
          </span>
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${c.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="bc-reason-panel" />}
      </header>
      {editing && can.edit && <Editor t={t} initial={{ id: c.id, rowVersion: c.rowVersion, projectId: c.projectId, changeType: c.changeType === 'VARIATION' ? 'REVISION' : c.changeType, reasonCode: c.reasonCode, title: c.title, justification: c.justification ?? '', riskId: c.riskId ?? '', lines: c.lines.filter((l) => !(c.changeType === 'DRAWDOWN' && l.lineKind === 'CONTINGENCY')).map((l) => (l.isNew ? { ...blank(), isNew: true, lineKind: l.lineKind, wbsId: l.wbsId ?? '', costCodeId: l.costCodeId ?? '', resourceType: l.resourceType, resourceName: l.resourceName, uom: l.uom ?? '', qtyDelta: String(l.qtyDelta), amountDelta: String(Number(l.amountDelta)) } : { ...blank(), lineId: String(l.lineId), qtyDelta: String(l.qtyDelta), amountDelta: String(Number(l.amountDelta)) })) }} onSaved={() => { setEditing(false); act.setNote(t('chg.saved')); }} />}
      {!editing && c.impact && <Impact impact={c.impact} issues={c.issues} t={t} />}
      <div className="table-scroll" role="region" aria-label={t('chg.lines')} tabIndex={0}><table className="data-table" data-testid="bc-lines"><caption>{t('chg.lines')}</caption>
        <thead><tr><th scope="col">{t('f.resource')}</th><th scope="col">{t('f.kind')}</th><th scope="col">{t('f.wbs')}</th><th scope="col">{t('f.costCode')}</th><th scope="col" className="num">{t('chg.before')}</th><th scope="col" className="num">{t('chg.amountDelta')}</th><th scope="col" className="num">{t('chg.after')}</th></tr></thead>
        <tbody>{c.lines.map((l) => <tr key={l.id} data-testid="bc-line"><th scope="row">{l.resourceName}</th><td>{t(`kind.${l.lineKind}`)}{l.isNew ? ` · ${t('chg.newLine')}` : ''}</td><td>{l.wbsCode ?? '—'}</td><td>{l.costCode ?? '—'}</td><td className="num">{inr(l.amountBefore)}</td><td className="num">{inr(l.amountDelta)}</td><td className="num">{inr(l.amountAfter)}</td></tr>)}</tbody></table></div>
      <h2>{t('page.history')}</h2>
      {hq.isPending ? <Skeleton label={t('page.history')} rows={2} /> : <BudHistory data={hq.data} testid="bc-history" t={t} />}
    </section>
  );
}
