import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { BOQ_TONE, MAP_TONE, bq, fetchProjFile, inr } from './api.js';
import { checkBoqLine, checkQty } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import { Tabs, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// BOQ (part 10.04, FR-01, FR-02, FR-06, FR-07): one BOQ version as a hierarchical grid (bill, section, item, sub-item) with quantity, rate, amount, mapping status, norms and the read-only quantity status columns of the other modules; add and edit lines
// while it is a draft; send a contract or revised version for the freeze (QS, the commercial manager, the project manager); after the freeze nothing changes except mapping and norms by an approved request. Rates are shown to those who may see them.
// P315: the tab in the address; read in India time with Refresh; one action at a time, each saying it is working; sending for the freeze, deleting the version and deleting a line asked first with what they
// touch; withdrawing and cancelling the version or a change ask why on the page (a dismissed prompt sent nothing and said nothing); a quantity is changed in the row, checked as a number and sent with the
// version of the line read (a change by another person is refused, not overwritten); a new line checked before sending (an item code, a description, a unit, numbers) in a summary linked to the field, the
// values kept; print, PDF and Excel saying they are working and what went wrong (a failure was silent); the freeze and the history in India time; the grid a labelled scroll region; 44 px targets.
const TABS = ['items', 'changes', 'approvals'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const LINE_FIELD = { kind: 'bl-kind', parentId: 'bl-parent', itemCode: 'bl-code', description: 'bl-desc', uom: 'bl-uom', qty: 'bl-qty', rate: 'bl-rate' };
const blank = { kind: 'ITEM', parentId: '', itemCode: '', description: '', uom: '', qty: '', rate: '', isExtra: false };
export default function BoqVersionPage() {
  const t = useT('proj');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['proj', 'boq', id], queryFn: () => bq.lines(id), enabled: Boolean(id), retry: false });
  const act = useAct('proj'); const { error, note, busy } = act;
  const [tab0, setTab] = useAddressTab('items'); const tab = TABS.includes(tab0) ? tab0 : 'items';
  const [panel, setPanel] = useState(null); const [unmapped, setUnmapped] = useState(false); const [qty, setQty] = useState(null);
  usePageTitle(q.data ? `${q.data.version.docNo} ${q.data.version.name}` : t('bq.title'));
  if (!id) return <section aria-labelledby="bq-h" data-testid="boq-none" className="hr-cls bd-pages"><PageHeader id="bq-h" title={t('bq.title')} subtitle={<>{t('bq.noId')} <Link to="/proj/versions">{t('bq.listTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('bq.listTitle')} permission="proj.version.view" />;
  if (q.isPending) return <Skeleton label={t('bq.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const v = q.data.version; const c = v.can; const lines = unmapped ? q.data.lines.filter((l) => l.leaf && ['UNMAPPED', 'PARTIAL'].includes(l.mapped)) : q.data.lines;
  const run = (fn, done, key = 'work') => act.run(key, fn, done);
  const doc = (format) => run(() => fetchProjFile(`/versions/${v.id}/document?format=${format}`, { open: format === 'html', name: `boq-${v.docNo ?? v.id}.${format}`, t }), format === 'html' ? null : t('bl.downloaded'), format);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), (r) => bq.act(v.id, 'withdraw', { reason: r }), t('bq.withdrawn')], cancel: [t('bl.cancel'), (r) => bq.act(v.id, 'cancel', { reason: r }), t('bq.cancelled')] }[act.asking];
  const saveQty = async (l) => {
    const bad = checkQty(qty.value); if (Object.keys(bad).length) { setQty({ ...qty, error: t('check.number') }); return; }
    if (await run(() => bq.updateLine(l.id, { qty: String(qty.value).trim(), version: l.rowVersion }), t('wbs.saved'), `qty-${l.id}`)) setQty(null);
  };
  const showQs = lines.some((l) => l.executed != null || l.certified != null);
  return (
    <section aria-labelledby="bq-h" data-testid="boq-version" data-status={v.status} data-type={v.type} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="bq-h" title={<>{v.docNo} · {v.projectCode} {v.name} <StatusBadge status={BOQ_TONE[v.status]} label={v.statusLabel} /></>} subtitle={<>{v.typeLabel} v{v.versionNo} · {v.projectName}{v.sourceRef ? ` · ${v.sourceRef}` : ''}{v.variationRef ? ` · ${t('bq.variation')} ${v.variationRef}` : ''}</>} />
        <AsOf query={q} t={t} testid="boq-asof" />
        <dl className="op-figures" data-testid="boq-figures">
          <div><dt>{t('bq.items')}</dt><dd data-testid="boq-items">{v.items}</dd></div>
          {v.ratesVisible ? <div><dt>{t('bq.total')}</dt><dd data-testid="boq-total">{inr(v.total)}</dd></div> : <div><dt>{t('bq.total')}</dt><dd className="muted">{t('bq.masked')}</dd></div>}
          <div><dt>{t('bq.unmapped')}</dt><dd data-testid="boq-unmapped">{q.data.version.stats?.unmapped ?? 0}</dd></div>
          <div><dt>{t('bq.withNorms')}</dt><dd>{q.data.version.stats?.withNorms ?? 0}</dd></div>
          {v.frozenAt && <div><dt>{t('bq.frozen')}</dt><dd data-testid="boq-frozen">{whenIST(v.frozenAt)} · {v.frozenBy}</dd></div>}
        </dl>
        {panel !== 'line' && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="boq-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="boq-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        {v.status === 'APPROVED' && <p className="mdm-banner" role="status" data-testid="boq-frozen-note">{t('bq.frozenNote')}</p>}
        {v.openChange && <p className="mdm-banner" role="status">{t('bq.openChange')}</p>}
        <div className="actions-row no-print" data-testid="boq-actions">
          {c.edit && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setPanel(panel === 'line' ? null : 'line'); }} aria-expanded={panel === 'line'} data-testid="boq-add-line">{t('bq.addLine')}</button>}
          {(c.import || c.map || c.amend) && <span className="hr-links">{c.import && <Link to={`/proj/boq-import?versionId=${v.id}&projectId=${v.projectId}`}>{t('bq.importMore')}</Link>}{c.import && (c.map || c.amend) && ' · '}{(c.map || c.amend) && <Link to={`/proj/boq-mapping?versionId=${v.id}`}>{t('bq.mapTool')}</Link>}</span>}
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('bq.freezeAsk', { doc: v.docNo, items: v.items, unmapped: v.stats?.unmapped ?? 0 }))) run(() => bq.act(v.id, 'submit'), t('bq.sent'), 'submit'); }} data-testid="boq-submit">{w('submit', t('bq.submit'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="boq-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="boq-cancel">{t('bl.cancel')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('bq.deleteAsk', { doc: v.docNo, items: v.items }))) { const r = await run(() => bq.remove(v.id), null, 'delete'); if (r) navigateTo('/proj/versions', { force: true }); } }} data-testid="boq-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'html'} onClick={() => doc('html')} data-testid="boq-print">{w('html', t('act.print'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => doc('pdf')} data-testid="boq-pdf">{w('pdf', t('bl.pdf'))}</button>}
          {c.export && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'xlsx'} onClick={() => doc('xlsx')} data-testid="boq-xlsx">{w('xlsx', t('bl.xlsx'))}</button>}
          <label className="small"><input type="checkbox" checked={unmapped} onChange={(e) => setUnmapped(e.target.checked)} data-testid="boq-unmapped-only" /> {t('bq.unmappedOnly')}</label>
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${v.docNo}`} label={t('obj.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (r) => Boolean(await act.run(act.asking, () => asked[1](r), asked[2], act.setAskError))} onClose={act.stop} testid="boq-reason" />}
        {panel === 'line' && c.edit && <LineForm lines={q.data.lines} act={act} versionId={v.id} error={error} done={() => { act.setError(null); setPanel(null); }} />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('bq.title')} />
      {tab === 'items' && (
        lines.length === 0 ? <div className="mdm-banner" data-testid="boq-empty"><strong>{t('bq.noLinesTitle')}</strong> {t('bq.noLinesText')}</div> : (
          <div className="table-wrap" role="region" aria-label={t('bq.title')} tabIndex={0} data-testid="boq-grid">
            <table className="data-table"><caption>{t('bq.gridCaption', { doc: v.docNo, n: lines.length })}</caption>
              <thead><tr><th scope="col">{t('bq.code')}</th><th scope="col">{t('bl.description')}</th><th scope="col">{t('bl.uom')}</th><th scope="col" className="num">{t('bl.qty')}</th>{v.ratesVisible && <th scope="col" className="num">{t('bl.rate')}</th>}{v.ratesVisible && <th scope="col" className="num">{t('bl.amount')}</th>}<th scope="col">{t('bq.mapping')}</th><th scope="col">{t('bq.norms')}</th>{showQs && ['executed', 'measured', 'certified', 'billed', 'balance'].map((k) => <th key={k} scope="col" className="num">{t(`bq.qs.${k}`)}</th>)}{c.edit && <th scope="col" className="no-print">{t('wbs.actions')}</th>}</tr></thead>
              <tbody>{lines.map((l) => (
                <tr key={l.id} data-testid="boq-row" data-code={l.code} data-kind={l.kind} className={l.leaf ? '' : 'muted'}>
                  <th scope="row"><span style={{ paddingInlineStart: `${l.depth * 16}px` }}>{l.code}</span></th><td>{l.leaf ? '' : <strong>{l.kindLabel}: </strong>}{l.description}{l.isExtra ? ` · ${t('bq.extra')}` : ''}</td><td>{l.uom ?? ''}</td><td className="num">{l.qty ?? ''}</td>
                  {v.ratesVisible && <td className="num">{l.rate ?? ''}</td>}{v.ratesVisible && <td className="num">{l.amount == null ? '' : inr(l.amount)}</td>}
                  <td>{l.leaf && l.mapped !== 'NONE' ? <StatusBadge status={MAP_TONE[l.mapped]} label={t(`bq.map.${l.mapped}`)} /> : ''}</td><td>{l.leaf ? l.norms || '—' : ''}</td>
                  {showQs && ['executed', 'measured', 'certified', 'billed', 'balance'].map((k) => <td key={k} className="num">{l[k] ?? '—'}</td>)}
                  {c.edit && <td className="no-print">
                    {l.leaf && qty?.id === l.id ? (
                      <form className="hr-inline" noValidate onSubmit={(e) => { e.preventDefault(); saveQty(l); }} aria-label={`${t('bq.changeQty')}: ${l.code}`} data-testid={`boq-qty-form-${l.code}`}>
                        <label htmlFor={`boq-qty-in-${l.id}`}>{t('bq.newQty')}</label>
                        <input id={`boq-qty-in-${l.id}`} inputMode="decimal" value={qty.value} onChange={(e) => setQty({ ...qty, value: e.target.value, error: null })} aria-invalid={Boolean(qty.error)} aria-describedby={qty.error ? `boq-qty-err-${l.id}` : undefined} data-testid={`boq-qty-input-${l.code}`} />
                        {qty.error && <span className="field-error" id={`boq-qty-err-${l.id}`} role="alert">{qty.error}</span>}
                        <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `qty-${l.id}`} data-testid={`boq-qty-save-${l.code}`}>{w(`qty-${l.id}`, t('bl.save'))}</button>
                        <button type="button" className="btn" onClick={() => setQty(null)}>{t('act.close')}</button>
                      </form>
                    ) : l.leaf && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setQty({ id: l.id, value: l.qty ?? '', error: null })} data-testid={`boq-qty-${l.code}`}>{t('bq.changeQty')}</button>}
                    <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `del-${l.id}`} onClick={() => { if (act.ask(t('bq.lineDeleteAsk', { code: l.code, description: l.description.slice(0, 60) }))) run(() => bq.removeLine(l.id), t('bq.lineDeleted', { code: l.code }), `del-${l.id}`); }} data-testid={`boq-del-${l.code}`}>{t('act.delete')}</button></td>}
                </tr>))}</tbody>
            </table>
          </div>
        )
      )}
      {tab === 'changes' && <Changes v={v} act={act} />}
      {tab === 'approvals' && <Approvals v={v} />}
      <p className="small hr-links"><Link to="/proj/versions">{t('bq.listTitle')}</Link> · <Link to={`/proj/boq-reports?versionId=${v.id}`}>{t('bq.reports')}</Link></p>
    </section>
  );
}
function LineForm({ lines, act, versionId, error, done }) {
  const t = useT('proj'); const [f, setF] = useState(blank); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const groups = lines.filter((l) => !l.leaf || l.kind === 'ITEM');
  const label = { kind: t('f.type'), parentId: t('wbs.under'), itemCode: t('bq.code'), description: t('bl.description'), uom: t('bl.uom'), qty: t('bl.qty'), rate: t('bl.rate') };
  const submit = async (e) => {
    e.preventDefault();
    const bad = checkBoqLine(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const leaf = ['ITEM', 'SUBITEM'].includes(f.kind);
    if (await act.run('line', () => bq.addLine(versionId, { kind: f.kind, parentId: f.parentId ? Number(f.parentId) : null, itemCode: f.itemCode.trim(), description: f.description.trim(), ...(leaf ? { uom: f.uom.trim(), qty: f.qty.trim() || '0', rate: f.rate.trim() || '0', isExtra: f.isExtra } : {}) }), t('bq.lineAdded'))) done();
  };
  return (
    <form className="mdm-panel" noValidate aria-label={t('bq.addLine')} data-testid="boq-line-form" onSubmit={submit}>
      <h2>{t('bq.addLine')}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [LINE_FIELD[k] ?? 'bl-code', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bl-error" />
      <div className="form-grid">
        <Field label={t('f.type')} name="kind" error={error}><select value={f.kind} onChange={(e) => set('kind', e.target.value)} id="bl-kind" data-testid="bl-kind">{['BILL', 'SECTION', 'ITEM', 'SUBITEM'].map((k) => <option key={k} value={k}>{t(`bq.kind.${k}`)}</option>)}</select></Field>
        <Field label={t('wbs.under')} name="parentId" error={error}><select value={f.parentId} onChange={(e) => set('parentId', e.target.value)} id="bl-parent" data-testid="bl-parent"><option value="">{t('wbs.topLevel')}</option>{groups.map((l) => <option key={l.id} value={l.id}>{l.code} {l.description.slice(0, 40)}</option>)}</select></Field>
        <Field label={t('bq.code')} name="itemCode" error={error}><input value={f.itemCode} onChange={(e) => set('itemCode', e.target.value)} maxLength={60} required id="bl-code" data-testid="bl-code" /></Field>
        <Field label={t('bl.description')} name="description" error={error}><input value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} required id="bl-desc" data-testid="bl-desc" /></Field>
        {['ITEM', 'SUBITEM'].includes(f.kind) && <>
          <Field label={t('bl.uom')} name="uom" error={error}><input value={f.uom} onChange={(e) => set('uom', e.target.value)} maxLength={20} id="bl-uom" data-testid="bl-uom" /></Field>
          <Field label={t('bl.qty')} name="qty" error={error}><input inputMode="decimal" value={f.qty} onChange={(e) => set('qty', e.target.value)} id="bl-qty" data-testid="bl-qty" /></Field>
          <Field label={t('bl.rate')} name="rate" error={error}><input inputMode="decimal" value={f.rate} onChange={(e) => set('rate', e.target.value)} id="bl-rate" data-testid="bl-rate" /></Field>
          <label><input type="checkbox" checked={f.isExtra} onChange={(e) => set('isExtra', e.target.checked)} /> {t('bq.extra')}</label></>}
      </div>
      <div className="actions"><button type="button" className="btn" onClick={done}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'line'} data-testid="bl-save">{act.busy === 'line' ? t('cls.working') : t('bl.save')}</button></div>
    </form>
  );
}
function Changes({ v, act }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'boq-changes', v.id], queryFn: () => bq.changes(v.id), retry: false });
  if (q.isPending) return <Skeleton label={t('bq.changes')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const m = /^chg-(\d+)$/.exec(act.asking ?? ''); const askedRow = m && q.data.find((c) => c.id === Number(m[1]));
  return (
    <div data-testid="boq-changes">
      <p className="muted small">{t('bq.changesHelp')}</p>
      {q.data.length === 0 ? <p className="muted" data-testid="boq-no-changes">{t('bq.noChanges')}</p> : <ul className="mdm-list">{q.data.map((c) => <li key={c.id} data-testid="boq-change" data-status={c.status}><strong>{c.statusLabel}</strong> · {c.requestedBy} · {c.reason}<ul className="mdm-list">{c.diff.map((d, i) => <li key={i}>{d.code} · {d.kind === 'MAPPING' ? t('bq.mapping') : t('bq.norms')}</li>)}</ul>{c.status === 'SUBMITTED' && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`chg-${c.id}`)} data-testid={`boq-change-withdraw-${c.id}`}>{t('act.withdraw')}</button>}</li>)}</ul>}
      {askedRow && <ReasonPanel title={`${t('act.withdraw')}: ${t('bq.changes')}`} label={t('obj.reason')} short={t('check.reason5')} go={t('act.withdraw')} working={t('cls.working')} close={t('act.close')} busy={Boolean(act.busy)} error={act.askError?.form}
        onSend={async (r) => Boolean(await act.run(act.asking, () => bq.actChange(askedRow.id, 'withdraw', { reason: r }), t('bq.withdrawn'), act.setAskError))} onClose={act.stop} testid="boq-change-reason" />}
    </div>
  );
}
function Approvals({ v }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'boq-history', v.id, v.rowVersion], queryFn: () => bq.history(v.id), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.approvals')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const li = (a, i) => <li key={i}><strong>{a.event}</strong> · {a.actor}{a.step_code ? ` · ${a.step_code}` : ''} · <span className="muted small">{whenIST(a.at)}</span>{a.comment ? ` · ${a.comment}` : ''}</li>;
  return (
    <div data-testid="boq-approvals"><h2>{t('tab.approvals')}</h2>
      {q.data.approvals.length === 0 ? <p className="muted">{t('obj.noApprovals')}</p> : <ul className="mdm-list">{q.data.approvals.map(li)}</ul>}
      {q.data.changes.length > 0 && <><h2>{t('bq.changes')}</h2><ul className="mdm-list">{q.data.changes.map(li)}</ul></>}
      <h2>{t('obj.changes')}</h2><ul className="mdm-list">{q.data.audit.map((a, i) => <li key={i}>{a.action} · {a.actor} · <span className="muted small">{whenIST(a.at)}</span>{a.reason ? ` · ${a.reason}` : ''}</li>)}</ul>
    </div>
  );
}
