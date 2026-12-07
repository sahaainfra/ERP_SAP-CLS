import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab } from '../bd/cls.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Tabs } from '../proj/parts.jsx';
import { DEPT_TONE, SPREADS, dp, fetchBudFile, inr } from './api.js';
import { checkDept, checkSpread } from './checks.js';
import { BudHistory, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Department Budget Workbench (part 12.04, FR-01, FR-02): the budget of a cost centre for a financial year by GL account and month. The twelve months are typed or spread from a yearly amount by the server; totals are worked out by the server when the
// budget is saved, and an approved budget is locked and changed by a new version that is compared with the one in force.
// P365: read in India time with Refresh; the tab in the address (a reload, a shared link and Back return to it); a link without a budget opens a new one with the list linked; the budget checked before
// sending (the year and cost centre of a new one, a name of 3 to 200, at least one account, every month in rupees with two decimals) and the yearly amount before it is spread, each in a summary linked to
// the field with the values kept (Save was greyed out without saying why); a change by another person refused and not overwritten (the version read is sent); sending for approval and deleting asked
// first with the budget and its total; withdrawing, cancelling and a new version or raising again ask why on the page (a dismissed browser prompt sent nothing and said nothing), the new one opened; the
// grid, lines and comparison labelled tables with the account as the row header and each cell named by account and month; the history in India time (it was the server's UTC text); print saying it is
// working and what went wrong; one action at a time; 44 px targets. The totals, the lock of an approved budget, the version in force and who may act (maker-checker) stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { fyId: 'dp-fy', costCentreId: 'dp-cc', name: 'dp-name', reason: 'dp-reason', lines: 'dp-account-0', total: 'dp-account-0' };
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const blank = () => ({ accountId: '', note: '', months: Array(12).fill('') });
const toBody = (rows) => rows.filter((r) => r.accountId).map((r) => ({ accountId: Number(r.accountId), note: r.note.trim() || null, months: r.months.map(num) }));
const sum = (xs) => xs.reduce((a, b) => a + num(b), 0);

function Grid({ rows, setRows, periods, accounts, t }) {
  const [spread, setSpread] = useState(null); const [err, setErr] = useState(null); const [spreading, setSpreading] = useState(false);
  const set = (i, k, v) => setRows((x) => x.map((r, n) => (n === i ? { ...r, [k]: v } : r)));
  const setMonth = (i, m, v) => setRows((x) => x.map((r, n) => (n === i ? { ...r, months: r.months.map((a, k) => (k === m ? v : a)) } : r)));
  const doSpread = async () => {
    if (spreading) return;
    const bad = checkSpread(spread.total); if (bad.total) { setErr({ form: t('cls.fixFirst'), fields: { total: t(`check.${bad.total}`) } }); return; }
    setErr(null); setSpreading(true);
    try { const out = await dp.spread({ total: num(spread.total), profile: spread.profile }); setRows((x) => x.map((r, n) => (n === spread.i ? { ...r, months: out.months } : r))); setSpread(null); } catch (x) { setErr(errorInfo(x)); } finally { setSpreading(false); }
  };
  const acct = (r) => accounts.find((a) => String(a.id) === String(r.accountId));
  const rowName = (r, i) => (acct(r) ? `${acct(r).code} ${acct(r).name}` : `${t('dp.account')} ${i + 1}`);
  return (
    <>
      <div className="table-scroll" role="region" aria-label={t('dp.lines')} tabIndex={0}><table className="data-table" data-testid="dp-grid"><caption>{t('dp.lines')}</caption>
        <thead><tr><th scope="col">{t('dp.account')}</th>{periods.map((p) => <th scope="col" key={p.id} className="num">{p.name.split(' ')[0]}</th>)}<th scope="col" className="num">{t('f.total')}</th><th scope="col"><span className="sr-only">{t('lines.actions')}</span></th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i} data-testid="dp-row">
            <th scope="row" className="bd-acct">
              <select id={`dp-account-${i}`} value={r.accountId} onChange={(e) => set(i, 'accountId', e.target.value)} aria-label={`${t('dp.account')} ${i + 1}`} data-testid="dp-account"><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id} disabled={rows.some((x, n) => n !== i && String(x.accountId) === String(a.id))}>{a.code} {a.name}</option>)}</select>
              <input value={r.note} onChange={(e) => set(i, 'note', e.target.value)} maxLength={300} placeholder={t('dp.note')} aria-label={`${t('dp.note')}: ${rowName(r, i)}`} />
            </th>
            {r.months.map((m, k) => <td key={k} className="num"><input type="number" inputMode="decimal" min="0" step="0.01" value={m} onChange={(e) => setMonth(i, k, e.target.value)} aria-label={`${rowName(r, i)}, ${periods[k]?.name ?? k + 1}`} data-testid="dp-cell" className="bd-cell" /></td>)}
            <td className="num" data-testid="dp-row-total">{inr(sum(r.months))}</td>
            <td><span className="bd-row-actions"><button type="button" className="btn" aria-expanded={spread?.i === i} aria-label={`${t('dp.spread')}: ${rowName(r, i)}`} onClick={() => { setErr(null); setSpread({ i, total: '', profile: 'LINEAR' }); }} data-testid="dp-spread-open">{t('dp.spread')}</button><button type="button" className="btn" aria-label={`${t('act.delete')}: ${rowName(r, i)}`} onClick={() => setRows((x) => x.filter((_, n) => n !== i))} data-testid="dp-row-remove">{t('act.delete')}</button></span></td>
          </tr>))}
          <tr><th scope="row">{t('f.total')}</th>{periods.map((p, k) => <td key={p.id} className="num">{inr(rows.reduce((a, r) => a + num(r.months[k]), 0))}</td>)}<td className="num" data-testid="dp-grid-total">{inr(rows.reduce((a, r) => a + sum(r.months), 0))}</td><td /></tr></tbody></table></div>
      <div className="actions-row"><button type="button" className="btn" onClick={() => setRows((x) => [...x, blank()])} data-testid="dp-row-add">{t('dp.addAccount')}</button></div>
      {spread && (
        <div className="mdm-panel" role="group" data-testid="dp-spread-form" aria-label={`${t('dp.spread')}: ${rowName(rows[spread.i] ?? {}, spread.i)}`}>
          <FormSummary title={err?.form ?? ''} items={Object.entries(err?.fields ?? {}).map(([k, m]) => [k === 'profile' ? 'dp-spread-profile' : 'dp-spread-total', k === 'profile' ? t('dp.profile') : t('dp.yearTotal'), m])} correlationId={err?.correlationId} correlationLabel={t('cls.correlationId')} testid="dp-spread-error" />
          <div className="form-grid">
            <Field label={t('dp.yearTotal')} name="total"><input id="dp-spread-total" type="number" inputMode="decimal" min="0" step="0.01" value={spread.total} onChange={(e) => setSpread({ ...spread, total: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); doSpread(); } }} data-testid="dp-spread-total" /></Field>
            <Field label={t('dp.profile')} name="profile"><select id="dp-spread-profile" value={spread.profile} onChange={(e) => setSpread({ ...spread, profile: e.target.value })} data-testid="dp-spread-profile">{SPREADS.map((k) => <option key={k} value={k}>{t(`dp.profile.${k}`)}</option>)}</select></Field>
          </div>
          <div className="actions"><button type="button" className="btn btn-primary" onClick={doSpread} disabled={spreading} aria-busy={spreading} data-testid="dp-spread-apply">{spreading ? t('cls.working') : t('dp.apply')}</button><button type="button" className="btn" onClick={() => setSpread(null)}>{t('act.close')}</button></div>
        </div>
      )}
    </>
  );
}
function Editor({ b, onSaved, t }) {
  const oq = useQuery({ queryKey: ['bud', 'dept-options'], queryFn: dp.options, retry: false }); const o = oq.data;
  const [f, setF] = useState({ fyId: b?.fyId ?? '', costCentreId: b?.costCentreId ?? '', name: b?.name ?? '', reason: b?.reason ?? '' });
  const [rows, setRows] = useState(b?.lines?.length ? b.lines.map((l) => ({ accountId: String(l.accountId), note: l.note ?? '', months: l.months })) : [blank()]);
  const act = useAct('bud'); const { error, busy } = act;
  const fy = o?.fys.find((x) => x.id === Number(f.fyId)); const periods = b ? b.periods : (fy?.periods ?? []);
  const label = { fyId: t('dp.fy'), costCentreId: t('dp.costCentre'), name: t('dp.name'), reason: t('f.reason'), lines: t('dp.lines'), total: t('f.total') };
  const save = async (e) => {
    e.preventDefault();
    const bad = checkDept(f, rows, !b); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const body = { name: f.name.trim() || undefined, reason: f.reason.trim() || null, lines: toBody(rows) };
    const r = await act.run('save', () => (b ? dp.update(b.id, { ...body, rowVersion: b.rowVersion }) : dp.create({ ...body, fyId: Number(f.fyId), costCentreId: Number(f.costCentreId) })), b ? t('dp.saved') : null);
    if (r) onSaved(r);
  };
  if (oq.isPending) return <Skeleton label={t('dp.title')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  return (
    <form className="mdm-panel" onSubmit={save} data-testid="dp-form" aria-label={b ? t('act.edit') : t('dp.newTitle')} noValidate>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'dp-name', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dp-error" />
      <div className="form-grid">
        {!b && <Field label={t('dp.fy')} name="fyId"><select id="dp-fy" value={f.fyId} onChange={(e) => setF({ ...f, fyId: e.target.value })} required data-testid="dp-fy"><option value="">—</option>{o.fys.filter((x) => x.status === 'Open').map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>}
        {!b && <Field label={t('dp.costCentre')} name="costCentreId"><select id="dp-cc" value={f.costCentreId} onChange={(e) => setF({ ...f, costCentreId: e.target.value })} required data-testid="dp-cc"><option value="">—</option>{o.costCentres.filter((c) => c.canPrepare).map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</select></Field>}
        <Field label={t('dp.name')} name="name"><input id="dp-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={200} data-testid="dp-name" /></Field>
        <Field label={t('f.reason')} name="reason"><input id="dp-reason" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={1000} data-testid="dp-reason" /></Field>
      </div>
      {periods.length === 0 ? <p className="muted" data-testid="dp-choose">{t('dp.chooseFy')}</p> : <Grid rows={rows} setRows={setRows} periods={periods} accounts={o.accounts} t={t} />}
      <p className="muted">{t('dp.serverTotals')}</p>
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="dp-save">{busy === 'save' ? t('cls.working') : t('dp.save')}</button></div>
    </form>
  );
}
function Compare({ id, t }) {
  const q = useQuery({ queryKey: ['bud', 'dept-compare', id], queryFn: () => dp.compare(id), retry: false });
  if (q.isPending) return <Skeleton label={t('dp.compare')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const c = q.data;
  return (
    <div data-testid="dp-compare">
      <p className="muted">{c.from ? t('dp.comparing', { from: c.from.docNo, v1: c.from.versionNo, to: c.to.docNo, v2: c.to.versionNo }) : t('dp.noParent')}</p>
      <dl className="kv"><div><dt>{t('dp.before')}</dt><dd>₹ {inr(c.totalBefore)}</dd></div><div><dt>{t('dp.after')}</dt><dd>₹ {inr(c.totalAfter)}</dd></div><div><dt>{t('dp.delta')}</dt><dd data-testid="dp-cmp-delta">₹ {inr(c.totalDelta)}</dd></div></dl>
      <div className="table-scroll" role="region" aria-label={t('dp.compare')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('dp.compare')}</caption>
        <thead><tr><th scope="col">{t('dp.account')}</th><th scope="col" className="num">{t('dp.before')}</th><th scope="col" className="num">{t('dp.after')}</th><th scope="col" className="num">{t('dp.delta')}</th></tr></thead>
        <tbody>{c.rows.map((r) => <tr key={r.accountId} data-testid="dp-cmp-row" data-changed={r.changed ? '1' : '0'}><th scope="row">{r.code} {r.name}</th><td className="num">{inr(r.before)}</td><td className="num">{inr(r.after)}</td><td className={`num${r.changed ? ' field-error' : ''}`}>{inr(r.delta)}</td></tr>)}</tbody></table></div>
    </div>
  );
}
const TABS = ['details', 'lines', 'attachments', 'approvals', 'timeline', 'discussion', 'related'];
export default function DeptBudgetPage() {
  const t = useT('bud');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['bud', 'dept', id], queryFn: () => dp.get(id), enabled: Boolean(id), retry: false });
  const hq = useQuery({ queryKey: ['bud', 'dept-history', id], queryFn: () => dp.history(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const rq = useQuery({ queryKey: ['bud', 'dept-related', id], queryFn: async () => (await api.get(`/ui/objects/bud_dept_budget/${id}/related`)).data ?? [], enabled: Boolean(id) && q.isSuccess, retry: false });
  const [tab0, setTab] = useAddressTab('details'); const [editing, setEditing] = useState(false); const [uploaded, setUploaded] = useState(0);
  const act = useAct('bud'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.name}` : t('dp.newTitle'));
  if (!id) {
    return (
      <section aria-labelledby="dp-h" data-testid="dp-new-page" className="hr-cls bd-pages">
        <PageHeader id="dp-h" title={t('dp.newTitle')} />
        <span className="hr-links no-print" data-testid="dp-new-links"><Link to="/bud/dept-budgets">{t('dp.listTitle')}</Link></span>
        <Editor t={t} onSaved={(r) => navigateTo(`/bud/dept-budget?id=${r.id}`, { force: true })} />
      </section>
    );
  }
  if (q.error?.status === 403) return <NoPermission what={t('dp.listTitle')} permission="bud.dept_budget.view" />;
  if (q.isPending) return <Skeleton label={t('dp.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const b = q.data; const can = b.can; const tabs = b.parent ? [...TABS, 'compare'] : TABS; const tab = tabs.includes(tab0) ? tab0 : 'details';
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('page.withdrawn')], cancel: [t('act.cancel'), t('page.cancelled')], amend: [b.status === 'APPROVED' ? t('dp.newVersion') : t('dp.raiseAgain'), null] }[act.asking];
  const askSend = async (reason) => {
    const x = await act.run(act.asking, () => dp.act(b.id, act.asking, { reason }), asked[1], act.setAskError);
    if (x && act.asking === 'amend' && x.id && x.id !== b.id) navigateTo(`/bud/dept-budget?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  return (
    <section aria-labelledby="dp-h" data-testid="dept-budget" data-status={b.status} data-number={b.docNo} data-version={b.versionNo} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="dp-h" title={<>{b.docNo} · {b.name} <StatusBadge status={DEPT_TONE[b.status]} label={t(`dst.${b.status}`)} /></>} subtitle={<>{b.costCentreCode} {b.costCentreName}{b.department ? ` · ${b.department}` : ''} · {t('dp.fy')} {b.fy} · {t('f.version')} {b.versionNo} ({t(`dvt.${b.vtype}`)}){b.lockedAt ? ` · ${t('page.locked')}` : ''}</>} />
        <AsOf query={q} t={t} testid="dp-asof" />
        <dl className="kv" data-testid="dp-figures">
          <div><dt>{t('f.total')}</dt><dd data-testid="dp-total">₹ {inr(b.total)}</dd></div>
          <div><dt>{t('dp.actualToDate')}</dt><dd data-testid="dp-actual">₹ {inr(b.actualToDate)}</dd></div>
          <div><dt>{t('dp.accounts')}</dt><dd>{b.linesCount}</dd></div>
          <div><dt>{t('dp.preparedBy')}</dt><dd>{b.requestedBy ?? '—'}</dd></div>
          {b.approvedBy && <div><dt>{t('dp.approvedBy')}</dt><dd>{b.approvedBy}</dd></div>}
        </dl>
        {b.openVersion && b.status === 'APPROVED' && <p className="mdm-banner" role="status" data-testid="dp-open-version">{t('dp.openVersion', { doc: b.openVersion })}</p>}
        <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dp-act-error" />
        {note && <p className="mdm-banner" role="status" data-testid="dp-note">{note}</p>}
        <div className="actions-row no-print">
          {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={editing} onClick={() => { setEditing(!editing); setTab('lines'); }} data-testid="dp-edit">{t('act.edit')}</button>}
          {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('dp.sendAsk', { no: b.docNo, total: inr(b.total) }))) act.run('submit', () => dp.act(b.id, 'submit'), t('page.sent')); }} data-testid="dp-submit">{w('submit', t('page.submit'))}</button>}
          {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="dp-withdraw">{t('act.withdraw')}</button>}
          {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="dp-cancel">{t('act.cancel')}</button>}
          {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="dp-amend">{b.status === 'APPROVED' ? t('dp.newVersion') : t('dp.raiseAgain')}</button>}
          {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('dp.deleteAsk', { no: b.docNo, name: b.name })) && await act.run('delete', () => dp.remove(b.id))) navigateTo('/bud/dept-budgets', { force: true }); }} data-testid="dp-delete">{w('delete', t('act.delete'))}</button>}
          {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchBudFile(`/dept-budgets/${b.id}/print`, { open: true, name: `${b.docNo}.html`, t }), null)} data-testid="dp-print">{w('print', t('act.print'))}</button>}
          <span className="hr-links" data-testid="dp-links">
            <Link to={`/bud/dept-report?fyId=${b.fyId}&costCentreId=${b.costCentreId}`} data-testid="dp-vs-actual">{t('dp.vsActual')}</Link>
            {b.workflowInstanceId && <> · <Link to={`/workflow/instance?id=${b.workflowInstanceId}`}>{t('page.approval')}</Link></>}
          </span>
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${b.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="dp-reason-panel" />}
      </header>
      <Tabs tabs={tabs} active={tab} onChange={setTab} label={t('page.tabs')} labelOf={(k) => t(`dtab.${k}`)} />
      <div role="tabpanel" aria-labelledby={`ptab-${tab}`}>
        {tab === 'details' && (
          <dl className="kv" data-testid="dp-details">
            <div><dt>{t('dp.costCentre')}</dt><dd>{b.costCentreCode} {b.costCentreName}</dd></div><div><dt>{t('dp.department')}</dt><dd>{b.department ?? t('dp.companyLevel')}</dd></div><div><dt>{t('dp.fy')}</dt><dd>{b.fy}</dd></div>
            <div><dt>{t('f.status')}</dt><dd>{t(`dst.${b.status}`)}</dd></div>{b.reason && <div><dt>{t('f.reason')}</dt><dd>{b.reason}</dd></div>}
            {b.parent && <div><dt>{t('dp.revises')}</dt><dd><Link to={`/bud/dept-budget?id=${b.parent.id}`}>{b.parent.docNo} v{b.parent.versionNo}</Link></dd></div>}
          </dl>
        )}
        {tab === 'lines' && (editing && can.edit ? <Editor t={t} b={b} onSaved={() => { setEditing(false); act.setNote(t('dp.saved')); }} /> : (
          b.lines.length === 0 ? <p className="muted" data-testid="dp-no-lines">{t('dp.noLines')}</p> : (
            <div className="table-scroll" role="region" aria-label={t('dp.lines')} tabIndex={0}><table className="data-table" data-testid="dp-lines"><caption className="sr-only">{t('dp.lines')}</caption>
              <thead><tr><th scope="col">{t('dp.account')}</th>{b.periods.map((p) => <th scope="col" key={p.id} className="num">{p.name.split(' ')[0]}</th>)}<th scope="col" className="num">{t('f.total')}</th></tr></thead>
              <tbody>{b.lines.map((l) => <tr key={l.accountId} data-testid="dp-line"><th scope="row">{l.accountCode} {l.accountName}{l.note ? <span className="muted"> · {l.note}</span> : null}</th>{l.months.map((m, k) => <td key={k} className="num">{inr(m)}</td>)}<td className="num">{inr(l.total)}</td></tr>)}
                <tr><th scope="row">{t('f.total')}</th>{b.monthTotals.map((m, k) => <td key={k} className="num">{inr(m)}</td>)}<td className="num" data-testid="dp-lines-total">{inr(b.total)}</td></tr></tbody></table></div>
          )))}
        {tab === 'attachments' && (
          <div data-testid="dp-attachments">
            {can.edit && <FileUploader entity="bud_dept_budget" entityId={b.id} onDone={() => setUploaded((n) => n + 1)} />}
            <AttachmentList key={uploaded} entity="bud_dept_budget" entityId={b.id} canEdit={can.edit} onReplace={() => {}} />
          </div>
        )}
        {tab === 'approvals' && (hq.isPending ? <Skeleton label={t('page.history')} rows={2} /> : <BudHistory data={hq.data} testid="dp-history" t={t} />)}
        {tab === 'timeline' && <TimelineTab entity="bud_dept_budget" id={b.id} />}
        {tab === 'discussion' && <DiscussionTab entity="bud_dept_budget" id={b.id} />}
        {tab === 'related' && (rq.isPending ? <Skeleton label={t('dtab.related')} rows={2} /> : (
          <ul className="mdm-list hr-links" data-testid="dp-related">{(rq.data ?? []).map((r, i) => <li key={i}><Link to={r.to}>{r.label}</Link></li>)}{(rq.data ?? []).length === 0 && <li className="muted">{t('dp.noRelated')}</li>}</ul>))}
        {tab === 'compare' && <Compare id={b.id} t={t} />}
      </div>
    </section>
  );
}
