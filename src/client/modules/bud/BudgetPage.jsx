import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { Tabs } from '../proj/parts.jsx';
import { DIMENSIONS, KINDS, PROFILES, STATUS_TONE, TYPES, bd, fetchBudFile, inr } from './api.js';
import { checkAddLine, checkAdjust, checkPhasing } from './checks.js';
import { BudHistory, ShareBar, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Workbench (part 12.01): the lines of a budget (generated values beside the adjusted ones, every adjustment with its reason), the views by WBS, cost head, resource, work package and control account, the phasing chart, the margin against the contract value, and the versions and approval.
// P357: read in India time with Refresh; the tab and the view's dimension in the address (a reload, a shared link and Back return to them); a link without a budget says so and leads back to the list;
// sending for approval and deleting asked first with the budget and its total; withdrawing, cancelling, revising and removing a line ask why on the page (a dismissed browser prompt sent nothing and said
// nothing), a revision opened; adding and adjusting a line and the phasing months checked before sending (the resource, the quantity, the rate, the amount, the reason of 5, the first month not after the
// last) in a summary linked to the field with the values kept; the history in India time (it was the server's UTC text); the lines, views, phasing and versions labelled tables with row headers; print
// saying it is working and what went wrong; one action at a time; 44 px targets. The totals, the margin and its warning, the readiness, the lock of an approved budget and who may act stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const TABS = ['lines', 'views', 'phasing', 'margin', 'versions'];
const ADD = { lineKind: 'add-kind', wbsId: 'add-wbs', costCodeId: 'add-code', resourceType: 'add-type', resourceName: 'add-name', uom: 'add-uom', qty: 'add-qty', amount: 'add-amount', reason: 'add-reason' };
const ADJ = { qty: 'adj-qty', rate: 'adj-rate', reason: 'adj-reason' };
const PH = { profile: 'ph-profile', from: 'ph-from', to: 'ph-to', method: 'ph-profile' };
function Chart({ periods, label }) {
  const W = 640; const H = 220; const pad = 36; const n = Math.max(periods.length, 2);
  const x = (i) => pad + (i * (W - 2 * pad)) / (n - 1); const y = (v) => H - pad - (v * (H - 2 * pad)) / 100;
  const pts = periods.map((p, i) => `${x(i)},${y(p.cumulativePct)}`).join(' ');
  return (
    <figure data-testid="bd-chart" className="bd-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={pad} x2={W - pad} y1={y(v)} y2={y(v)} stroke="var(--erp-color-border-subtle)" /><text x={4} y={y(v) + 4} fontSize="10" fill="var(--erp-color-text-muted)">{v}%</text></g>)}
        {periods.length > 1 && <polyline points={pts} fill="none" stroke="var(--erp-color-status-info-solid)" strokeWidth="2.5" data-testid="bd-chart-line" />}
        {periods.map((p, i) => (i % Math.ceil(periods.length / 6) === 0 || i === periods.length - 1) ? <text key={p.period} x={x(i)} y={H - 10} fontSize="10" textAnchor="middle" fill="var(--erp-color-text-muted)">{p.period.slice(2)}</text> : null)}
      </svg>
    </figure>
  );
}
export default function BudgetPage() {
  const t = useT('bud');
  const sp = useSearch();
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['bud', 'budget', id], queryFn: () => bd.get(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('lines'); const tab = TABS.includes(tab0) ? tab0 : 'lines';
  const [by, setBy0] = useState(() => (DIMENSIONS.includes(sp.get('by')) ? sp.get('by') : 'wbs'));
  const setBy = (v) => { setBy0(v); writeParam('by', v, 'wbs'); };
  const act = useAct('bud'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [line, setLine] = useState(null);
  const [adj, setAdj] = useState(null); const [add, setAdd] = useState(null); const [ph, setPh] = useState({ profile: 'SCURVE', from: '', to: '' });
  const pid = q.data?.projectId;
  const vq = useQuery({ queryKey: ['bud', 'views', id, by], queryFn: () => bd.views(id, by), enabled: Boolean(id) && q.isSuccess && tab === 'views', retry: false });
  const pq = useQuery({ queryKey: ['bud', 'phasing', id], queryFn: () => bd.phasing(id), enabled: Boolean(id) && q.isSuccess && tab === 'phasing', retry: false });
  const hq = useQuery({ queryKey: ['bud', 'history', id], queryFn: () => bd.history(id), enabled: Boolean(id) && q.isSuccess && tab === 'versions', retry: false });
  const sq = useQuery({ queryKey: ['bud', 'structure', pid], queryFn: () => bd.wbs(pid), enabled: Boolean(pid) && Boolean(add), retry: false });
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.name}` : t('page.title'));
  if (!id) return <section aria-labelledby="bd-h" data-testid="bd-none" className="hr-cls bd-pages"><PageHeader id="bd-h" title={t('page.title')} subtitle={<>{t('page.noId')} <Link to="/bud/budgets">{t('nav.budgets')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.budgets')} permission="bud.budget.view" />;
  if (q.isPending) return <Skeleton label={t('page.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const b = q.data; const c = b.can; const m = b.margin;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const label = { lineKind: t('f.kind'), wbsId: t('f.wbs'), costCodeId: t('f.costCode'), resourceType: t('f.type'), resourceName: t('f.resource'), uom: t('f.uom'), qty: t('f.qty'), rate: t('f.rate'), amount: t('f.amount'), reason: t('f.reason'), profile: t('phasing.profile'), from: t('phasing.from'), to: t('phasing.to'), method: t('phasing.profile') };
  const items = (map, first) => Object.entries(error?.fields ?? {}).map(([k, v]) => [map[k.split('.')[0]] ?? first, label[k.split('.')[0]] ?? k, v]);
  const saveAdj = async (e) => {
    e.preventDefault(); setAt('adj');
    const bad = checkAdjust(adj); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('adj', () => bd.updateLine(adj.id, { qty: Number(adj.qty), rate: Number(adj.rate), reason: adj.reason.trim() }), t('lines.adjusted'), 'adj')) setAdj(null);
  };
  const saveAdd = async (e) => {
    e.preventDefault(); setAt('add');
    const bad = checkAddLine(add); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('add', () => bd.addLine(b.id, { lineKind: add.lineKind, wbsId: add.lineKind === 'DIRECT' && add.wbsId ? Number(add.wbsId) : null, costCodeId: add.costCodeId ? Number(add.costCodeId) : null, resourceType: add.resourceType, resourceName: add.resourceName.trim(), uom: add.uom.trim() || null, qty: add.qty === '' ? null : Number(add.qty), amount: add.amount === '' ? null : Number(add.amount), reason: add.reason.trim() }), t('lines.added'), 'add')) setAdd(null);
  };
  const phase = (e) => {
    e.preventDefault(); setAt('ph');
    const bad = checkPhasing(ph); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    run('ph', () => bd.phase(b.id, { method: 'SCURVE', profile: ph.profile, from: ph.from || null, to: ph.to || null }), t('phasing.done'), 'ph');
  };
  const asked = { withdraw: [t('act.withdraw'), t('page.withdrawn')], cancel: [t('act.cancel'), t('page.cancelled')], amend: [t('page.revise'), null], remove: [t('lines.removeLine'), t('lines.removed')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking;
    const x = await act.run(k, () => (k === 'remove' ? bd.removeLine(line.id, reason) : bd.act(b.id, k, { reason })), asked[1], act.setAskError);
    if (x && k === 'amend' && x.id && x.id !== b.id) navigateTo(`/bud/budget?id=${x.id}`, { force: true });
    return Boolean(x);
  };
  const why = (k, l = null) => { setAt(null); setLine(l); act.reason(k); };
  const lines = b.lines;
  return (
    <section aria-labelledby="bd-h" data-testid="budget" data-status={b.status} data-number={b.docNo} data-version={b.versionNo} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="bd-h" title={<>{b.docNo} · {b.name} <StatusBadge status={STATUS_TONE[b.status]} label={t(`st.${b.status}`)} /></>} subtitle={<>{b.projectCode} {b.projectName} · {t(`vtype.${b.vtype}`)} · {t('f.version')} {b.versionNo}{b.locked ? ` · ${t('page.locked')}` : ''}{b.pack ? ` · ${t('gen.pack')} ${b.pack.docNo}` : ''}{b.boqVersion ? ` · ${t('gen.boq')} ${b.boqVersion.docNo}` : ''}</>} />
        <AsOf query={q} t={t} testid="bd-asof" />
        <dl className="kv" data-testid="bd-totals">
          {[['direct', b.directTotal], ['overhead', b.overheadTotal], ['contingency', b.contingencyTotal], ['reserve', b.reserveTotal], ['total', b.totalAmount], ['contract', b.contractValue]].map(([k, v]) => <div key={k}><dt>{t(`gen.t.${k === 'contract' ? 'contractValue' : k}`)}</dt><dd data-testid={`bd-t-${k}`}>₹ {inr(v)}</dd></div>)}
        </dl>
        {m.warning && <p className="mdm-banner" role="alert" data-testid="bd-warning">{t('margin.warning', { over: inr(m.over), pct: m.targetMarginPct })}</p>}
        {!b.readiness.ok && c.submit && <details data-testid="bd-readiness"><summary>{t('page.notReady', { n: b.readiness.problems.length })}</summary><ul>{b.readiness.problems.map((p) => <li key={p.code}>{p.text}</li>)}</ul></details>}
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bd-act-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="bd-note">{note}</p>}
        <div className="actions-row no-print">
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-expanded={Boolean(add)} onClick={() => { setAt('add'); act.setError(null); setAdj(null); setAdd(add ? null : { lineKind: 'DIRECT', wbsId: '', costCodeId: '', resourceType: 'MATERIAL', resourceName: '', uom: '', qty: '', amount: '', reason: '' }); }} data-testid="bd-add">{t('lines.add')}</button>}
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('page.sendAsk', { no: b.docNo, total: inr(b.totalAmount) }))) run('submit', () => bd.act(b.id, 'submit'), t('page.sent')); }} data-testid="bd-submit">{w('submit', t('page.submit'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="bd-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="bd-cancel">{t('act.cancel')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="bd-amend">{t('page.revise')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('page.deleteAsk', { no: b.docNo })) && await run('delete', () => bd.remove(b.id))) navigateTo(`/bud/budgets?filter[projectId]=${b.projectId}`, { force: true }); }} data-testid="bd-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchBudFile(`/budgets/${b.id}/print`, { open: true, name: `${b.docNo}.html`, t }), null)} data-testid="bd-print">{w('print', t('act.print'))}</button>}
          <span className="hr-links" data-testid="bd-links">
            {b.workflowInstanceId && <><Link to={`/workflow/instance?id=${b.workflowInstanceId}`}>{t('page.approval')}</Link> · </>}
            <Link to={`/bud/compare?projectId=${b.projectId}`}>{t('cmp.title')}</Link> · <Link to={`/bud/ledger?projectId=${b.projectId}`}>{t('led.title')}</Link>
          </span>
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${line ? line.resourceName : b.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="bd-reason" />}
      </header>
      {add && (
        <form className="mdm-panel" aria-label={t('lines.add')} data-testid="bd-add-form" onSubmit={saveAdd} noValidate>
          <h2>{t('lines.add')}</h2>
          {at === 'add' && <FormSummary title={error?.form ?? ''} items={items(ADD, 'add-name')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="add-error" />}
          <div className="form-grid">
            <Field label={t('f.kind')} name="lineKind"><select id="add-kind" value={add.lineKind} onChange={(e) => setAdd({ ...add, lineKind: e.target.value })} data-testid="add-kind">{KINDS.map((k) => <option key={k} value={k}>{t(`kind.${k}`)}</option>)}</select></Field>
            {add.lineKind === 'DIRECT' && <Field label={t('f.wbs')} name="wbsId"><select id="add-wbs" value={add.wbsId} onChange={(e) => setAdd({ ...add, wbsId: e.target.value })} data-testid="add-wbs"><option value="">—</option>{(sq.data?.wbs ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>}
            {(add.lineKind === 'DIRECT' || add.lineKind === 'OVERHEAD') && <Field label={t('f.costCode')} name="costCodeId"><select id="add-code" value={add.costCodeId} onChange={(e) => setAdd({ ...add, costCodeId: e.target.value })} data-testid="add-code"><option value="">—</option>{(sq.data?.costCodes ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>}
            <Field label={t('f.type')} name="resourceType"><select id="add-type" value={add.resourceType} onChange={(e) => setAdd({ ...add, resourceType: e.target.value })} data-testid="add-type">{TYPES.map((k) => <option key={k} value={k}>{t(`type.${k}`)}</option>)}</select></Field>
            <Field label={t('f.resource')} name="resourceName"><input id="add-name" value={add.resourceName} onChange={(e) => setAdd({ ...add, resourceName: e.target.value })} required maxLength={200} data-testid="add-name" /></Field>
            <Field label={t('f.uom')} name="uom"><input id="add-uom" value={add.uom} onChange={(e) => setAdd({ ...add, uom: e.target.value })} maxLength={20} data-testid="add-uom" /></Field>
            <Field label={t('f.qty')} name="qty"><input id="add-qty" type="number" inputMode="decimal" min="0" step="0.001" value={add.qty} onChange={(e) => setAdd({ ...add, qty: e.target.value })} data-testid="add-qty" /></Field>
            <Field label={t('f.amount')} name="amount"><input id="add-amount" type="number" inputMode="decimal" min="0" step="0.01" value={add.amount} onChange={(e) => setAdd({ ...add, amount: e.target.value })} data-testid="add-amount" /></Field>
            <Field label={t('f.reason')} name="reason"><input id="add-reason" value={add.reason} onChange={(e) => setAdd({ ...add, reason: e.target.value })} required maxLength={1000} data-testid="add-reason" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setAdd(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'add'} data-testid="add-save">{w('add', t('act.save'))}</button></div>
        </form>
      )}
      {adj && (
        <form className="mdm-panel" aria-label={t('lines.adjust')} data-testid="bd-adj-form" onSubmit={saveAdj} noValidate>
          <h2>{t('lines.adjust')}: {adj.name}</h2>
          {at === 'adj' && <FormSummary title={error?.form ?? ''} items={items(ADJ, 'adj-qty')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="adj-error" />}
          <div className="form-grid">
            <Field label={t('f.qty')} name="qty"><input id="adj-qty" type="number" inputMode="decimal" min="0" step="0.001" value={adj.qty} onChange={(e) => setAdj({ ...adj, qty: e.target.value })} data-testid="adj-qty" /></Field>
            <Field label={t('f.rate')} name="rate"><input id="adj-rate" type="number" inputMode="decimal" min="0" step="0.0001" value={adj.rate} onChange={(e) => setAdj({ ...adj, rate: e.target.value })} data-testid="adj-rate" /></Field>
            <Field label={t('f.reason')} name="reason"><input id="adj-reason" value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} required maxLength={1000} data-testid="adj-reason" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setAdj(null); act.setError(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'adj'} data-testid="adj-save">{w('adj', t('act.save'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('page.tabs')} labelOf={(k) => t(`tab.${k}`)} />
      {tab === 'lines' && (
        <div className="table-scroll" data-testid="bd-lines" role="region" aria-label={t('tab.lines')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('tab.lines')}</caption>
          <thead><tr><th scope="col">{t('f.resource')}</th><th scope="col">{t('f.kind')}</th><th scope="col">{t('f.wbs')}</th><th scope="col">{t('f.costCode')}</th><th scope="col">{t('f.uom')}</th><th scope="col" className="num">{t('f.qty')}</th><th scope="col" className="num">{t('f.rate')}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('lines.generated')}</th>{c.edit && <th scope="col"><span className="sr-only">{t('lines.actions')}</span></th>}</tr></thead>
          <tbody>{lines.map((l) => (
            <tr key={l.id} data-testid="bd-line" data-adjusted={l.adjusted ? '1' : '0'} data-unrated={l.unrated ? '1' : '0'}>
              <th scope="row">{l.resourceName}{l.unrated ? ` (${t('lines.unrated')})` : ''}{l.origin === 'MANUAL' ? ` · ${t('lines.manual')}` : ''}</th><td>{t(`kind.${l.lineKind}`)}</td><td>{l.wbsCode ?? '—'}</td><td>{l.costCode ?? '—'}</td><td>{l.uom ?? ''}</td>
              <td className="num">{l.qty}</td><td className="num">{inr(l.rate)}</td><td className="num">{inr(l.amount)}</td>
              <td className="num muted">{l.genAmount != null ? inr(l.genAmount) : '—'}{l.adjustReason ? <span className="sr-only"> · {l.adjustReason}</span> : null}</td>
              {c.edit && <td><span className="bd-row-actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt('adj'); act.setError(null); setAdd(null); setAdj({ id: l.id, name: l.resourceName, qty: String(l.qty), rate: String(l.rate), reason: '' }); }} aria-label={`${t('lines.adjust')}: ${l.resourceName}`} data-testid="bd-line-adjust">{t('lines.adjust')}</button>
                <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('remove', { id: l.id, resourceName: l.resourceName })} aria-label={`${t('act.delete')}: ${l.resourceName}`} data-testid="bd-line-remove">{t('act.delete')}</button></span></td>}
            </tr>))}</tbody></table></div>
      )}
      {tab === 'views' && (
        <div data-testid="bd-views">
          <Field label={t('views.by')} name="by"><select id="bd-by" value={by} onChange={(e) => setBy(e.target.value)} data-testid="bd-by">{DIMENSIONS.map((k) => <option key={k} value={k}>{t(`dim.${k}`)}</option>)}</select></Field>
          {vq.isPending ? <Skeleton label={t('tab.views')} rows={3} /> : vq.isError ? <ErrorState error={vq.error} onRetry={vq.refetch} /> : (
            <div className="table-scroll" role="region" aria-label={t(`dim.${by}`)} tabIndex={0}><table className="data-table" data-reconciled={vq.data.reconciled ? '1' : '0'}><caption className="sr-only">{t(`dim.${by}`)}</caption>
              <thead><tr><th scope="col">{t(`dim.${by}`)}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('views.share')}</th><th scope="col">{t('views.bar')}</th></tr></thead>
              <tbody>{vq.data.rows.map((r) => <tr key={r.key} data-testid="bd-view-row"><th scope="row">{r.label}</th><td className="num">{inr(r.amount)}</td><td className="num">{r.share} %</td><td className="bd-bar-cell"><ShareBar pct={r.share} label={`${r.share} %`} /></td></tr>)}
                <tr><th scope="row">{t('gen.t.total')}</th><td className="num" data-testid="bd-view-total">{inr(vq.data.total)}</td><td /><td /></tr></tbody></table></div>
          )}
        </div>
      )}
      {tab === 'phasing' && (
        <div data-testid="bd-phasing">
          {c.edit && (
            <form className="mdm-panel" onSubmit={phase} data-testid="bd-phase-form" aria-label={t('phasing.generate')} noValidate>
              {at === 'ph' && <FormSummary title={error?.form ?? ''} items={items(PH, 'ph-from')} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ph-error" />}
              <div className="form-grid">
                <Field label={t('phasing.profile')} name="profile"><select id="ph-profile" value={ph.profile} onChange={(e) => setPh({ ...ph, profile: e.target.value })} data-testid="ph-profile">{PROFILES.map((k) => <option key={k} value={k}>{t(`profile.${k}`)}</option>)}</select></Field>
                <Field label={t('phasing.from')} name="from"><input id="ph-from" type="month" value={ph.from} onChange={(e) => setPh({ ...ph, from: e.target.value })} data-testid="ph-from" /></Field>
                <Field label={t('phasing.to')} name="to"><input id="ph-to" type="month" value={ph.to} onChange={(e) => setPh({ ...ph, to: e.target.value })} data-testid="ph-to" /></Field>
              </div>
              <p className="muted">{t('phasing.schedule')}</p>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'ph'} data-testid="ph-go">{w('ph', t('phasing.generate'))}</button></div>
            </form>
          )}
          {pq.isPending ? <Skeleton label={t('tab.phasing')} rows={3} /> : pq.isError ? <ErrorState error={pq.error} onRetry={pq.refetch} /> : (
            <>
              <p data-testid="ph-status" data-reconciled={pq.data.reconciled ? '1' : '0'}>{pq.data.methodLabel ?? t('phasing.none')} · ₹ {inr(pq.data.phasedTotal)} / ₹ {inr(pq.data.total)}{pq.data.reconciled ? ` · ${t('phasing.reconciled')}` : ` · ${t('phasing.unphased', { n: pq.data.unphasedLines })}`}</p>
              <Chart periods={pq.data.periods} label={t('phasing.chart')} />
              <div className="table-scroll" role="region" aria-label={t('phasing.table')} tabIndex={0}><table className="data-table" data-testid="ph-table"><caption className="sr-only">{t('phasing.table')}</caption><thead><tr><th scope="col">{t('phasing.month')}</th><th scope="col" className="num">{t('f.amount')}</th><th scope="col" className="num">{t('phasing.cumulative')}</th></tr></thead>
                <tbody>{pq.data.periods.map((p) => <tr key={p.period}><th scope="row">{p.period}</th><td className="num">{inr(p.amount)}</td><td className="num">{p.cumulativePct} %</td></tr>)}</tbody></table></div>
            </>
          )}
        </div>
      )}
      {tab === 'margin' && (
        <div data-testid="bd-margin" data-warning={m.warning ? '1' : '0'}>
          <table className="data-table"><caption className="sr-only">{t('tab.margin')}</caption><tbody>
            {[['contractValue', m.contractValue], ['directCost', m.directCost], ['overheads', m.overheads], ['contingency', m.contingency], ['costBasis', m.costBasis], ['limit', m.limit], ['margin', m.margin], ['reserve', m.reserve], ['marginAfterReserve', m.marginAfterReserve]].map(([k, v]) => <tr key={k}><th scope="row">{t(`margin.${k}`)}</th><td className="num" data-testid={`mg-${k}`}>₹ {inr(v)}</td></tr>)}
            <tr><th scope="row">{t('margin.marginPct')}</th><td className="num" data-testid="mg-pct">{m.marginPct ?? '—'} % ({t('margin.target')} {m.targetMarginPct} %)</td></tr>
          </tbody></table>
          <p className={m.warning ? 'field-error' : 'muted'} data-testid="mg-message">{m.message ?? t('margin.ok')}</p>
        </div>
      )}
      {tab === 'versions' && (
        <div data-testid="bd-versions">
          <div className="table-scroll" role="region" aria-label={t('tab.versions')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('tab.versions')}</caption><thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('f.version')}</th><th scope="col">{t('f.status')}</th><th scope="col" className="num">{t('f.total')}</th></tr></thead>
            <tbody>{b.versions.map((v) => <tr key={v.id} data-testid="bd-version" aria-current={v.id === b.id ? 'true' : undefined}><th scope="row"><Link to={`/bud/budget?id=${v.id}`}>{v.docNo}</Link></th><td>{v.versionNo} · {t(`vtype.${v.vtype}`)}</td><td>{t(`st.${v.status}`)}</td><td className="num">{inr(v.totalAmount)}</td></tr>)}</tbody></table></div>
          {b.reason && <p className="muted" data-testid="bd-reason-text">{t('page.reason')}: {b.reason}</p>}
          <h2>{t('page.history')}</h2>
          {hq.isPending ? <Skeleton label={t('page.history')} rows={2} /> : <BudHistory data={hq.data} testid="bd-history" t={t} />}
        </div>
      )}
    </section>
  );
}
