import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PACK_TONE, bl, dayIST, fetchProjFile, inr } from './api.js';
import { Clauses, clauseField } from './FromAwardPage.jsx';
import { Tabs, useSearch } from './parts.jsx';
import { checkClauses, checkMeeting } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Commercial Baseline Pack (part 10.02, FR-02 to FR-04): the frozen commercial baseline of a project as an object page: summary with the sources and the sign-off chain, the priced BOQ, the basis (indirects, priced risks, assumptions,
// exclusions, escalation, quoted rates, productivity), the key clauses, the handover meetings with their actions, the approvals and the superseding versions. Costs and margins appear only for those who hold the right. A signed-off pack is immutable:
// "Correct this baseline" starts a superseding pack with a reason and the same sign-off.
// P308: the tab in the address; read in India time with Refresh; one action at a time, each saying it is working; the reasons for correcting, withdrawing and cancelling asked on the page instead of a browser
// prompt; sending for sign-off, refreshing from the estimate, deleting the pack and deleting a meeting asked first with the pack named; print, PDF and Excel each saying it is working and what went wrong (a
// failure was silent); the key clauses and the handover meeting checked before sending (half a clause, a meeting without an attendee, an action without its owner or date) in a summary linked to the field, the
// values kept; sign-off, approvals and changes in India time; the BOQ a labelled scroll region; the tender and the estimate linked by right; 44 px targets. A signed-off pack stays immutable; every figure is
// the server's.
const TABS = ['summary', 'boq', 'basis', 'clauses', 'handover', 'approvals', 'related'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
export default function BaselinePackPage() {
  const t = useT('proj');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['proj', 'pack', id], queryFn: () => bl.get(id), enabled: Boolean(id), retry: false });
  const x = q.data;
  usePageTitle(x ? `${x.docNo} ${x.projectCode}` : t('bl.title'));
  const [tab0, setTab] = useAddressTab('summary'); const tab = TABS.includes(tab0) ? tab0 : 'summary';
  const [panel, setPanel] = useState(null);
  const act = useAct('proj');
  const [created] = useState(() => Boolean(sp.get('created')));
  if (!id) return <section aria-labelledby="bl-h" data-testid="pack-none" className="hr-cls bd-pages"><PageHeader id="bl-h" title={t('bl.title')} subtitle={<>{t('bl.noId')} <Link to="/proj/baseline-packs">{t('bl.listTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('bl.listTitle')} permission="proj.baseline_pack.view" />;
  if (q.isPending) return <Skeleton label={t('bl.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { busy, error } = act; const note = act.note ?? (created ? t('bl.created') : null);
  const c = x.can; const s = x.snapshot; const cm = s.commercials ?? {};
  const ASKED = {
    amend: ['bl.amend', async (r) => { const n = await bl.act(id, 'amend', { reason: r }); navigateTo(`/proj/baseline-pack?id=${n.id}`, { force: true }); return n; }, 'bl.correcting'],
    withdraw: ['act.withdraw', (r) => bl.act(id, 'withdraw', { reason: r }), 'bl.withdrawn'],
    cancel: ['bl.cancel', (r) => bl.act(id, 'cancel', { reason: r }), 'bl.cancelled'],
  };
  const asked = ASKED[act.asking];
  const doc = (format) => act.run(format, () => fetchProjFile(`/baseline-packs/${id}/document?format=${format}`, { open: format === 'html', name: `baseline-${x.docNo}.${format}`, t }), format === 'html' ? null : t('bl.downloaded'));
  const send = () => { if (act.ask(t('bl.sendAsk', { doc: x.docNo, steps: x.chain.length }))) act.run('submit', () => bl.act(id, 'submit'), t('bl.sent')); };
  const refresh = () => { if (act.ask(t('bl.refreshAsk', { doc: x.docNo }))) act.run('refresh', () => bl.act(id, 'refresh'), t('bl.refreshed')); };
  const remove = async () => { if (!act.ask(t('bl.deleteAsk', { doc: x.docNo }))) return; const r = await act.run('delete', () => bl.remove(id)); if (r) navigateTo('/proj/baseline-packs', { force: true }); };
  const w = (k, label) => (busy === k ? t('cls.working') : label);
  return (
    <section aria-labelledby="bl-h" data-testid="baseline-pack" data-status={x.status} data-pack={x.packNo} className="hr-cls bd-pages">
      <header>
        <PageHeader id="bl-h" title={<>{x.docNo} · {x.projectCode} {x.projectName} <StatusBadge status={PACK_TONE[x.status]} label={x.statusLabel} /></>} subtitle={<>{t('bl.packNo', { n: x.packNo })}{x.tender ? ` · ${t('bl.tender')} ${x.tender.docNo}` : ''}{x.estimate ? ` · ${t('bl.estimate')} ${x.estimate.ref}` : ''}{x.frozen ? ` · ${t('bl.frozen')}` : ` · ${t('bl.notFrozen')}`}</>} />
        <dl className="op-figures" data-testid="pack-figures">
          <div><dt>{t('f.contractValue')}</dt><dd data-testid="pack-value">{inr(x.contractValue)}</dd></div>
          <div><dt>{t('bl.sellingValue')}</dt><dd>{inr(cm.totalSelling)}</dd></div>
          {x.costsVisible && <div><dt>{t('bl.totalCost')}</dt><dd data-testid="pack-cost">{inr(cm.totalCost)}</dd></div>}
          {x.costsVisible && <div><dt>{t('bl.margin')}</dt><dd data-testid="pack-margin">{inr(cm.margin)} ({cm.marginPct}%)</dd></div>}
          <div><dt>{t('bl.boqItems')}</dt><dd>{(s.boq ?? []).length}</dd></div>
          {x.signedOffAt && <div><dt>{t('bl.signedOff')}</dt><dd data-testid="pack-signed">{whenIST(x.signedOffAt)} · {x.signedOffBy}</dd></div>}
        </dl>
        <AsOf query={q} t={t} testid="pack-asof" />
        <FormSummary title={panel || tab === 'handover' ? (error && !Object.keys(error.fields ?? {}).length ? error.form : '') : (error?.form ?? '')} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [...(clauseField(t, k) ?? [k, k]), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pack-error" />
        {note && <p className="mdm-banner" role="status" data-testid="pack-note">{note}</p>}
        {x.amendReason && <p className="mdm-banner" role="status">{t('bl.amendReason')}: {x.amendReason}</p>}
        <div className="actions-row no-print" data-testid="pack-actions">
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={send} data-testid="pack-submit">{w('submit', t('bl.send'))}</button>}
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'refresh'} onClick={refresh} data-testid="pack-refresh">{w('refresh', t('bl.refresh'))}</button>}
          {c.edit && <button type="button" className="btn" onClick={() => { setTab('clauses'); setPanel('clauses'); }} data-testid="pack-edit">{t('act.edit')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="pack-amend">{t('bl.amend')}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="pack-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="pack-cancel">{t('bl.cancel')}</button>}
          {c.remove && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={remove} data-testid="pack-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'html'} onClick={() => doc('html')} data-testid="pack-print">{w('html', t('act.print'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => doc('pdf')} data-testid="pack-pdf">{w('pdf', t('bl.pdf'))}</button>}
          {c.export && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'xlsx'} onClick={() => doc('xlsx')} data-testid="pack-xlsx">{w('xlsx', t('bl.xlsx'))}</button>}
        </div>
        {asked && <ReasonPanel title={`${t(asked[0])}: ${x.docNo}`} label={t('obj.reason')} short={t('check.reason5')} go={t(asked[0])} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (r) => Boolean(await act.run(act.asking, () => asked[1](r), t(asked[2]), act.setAskError))} onClose={act.stop} testid="pack-reason" />}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('bl.title')} />
      {tab === 'summary' && <Summary x={x} />}
      {tab === 'boq' && <Boq x={x} />}
      {tab === 'basis' && <Basis x={x} />}
      {tab === 'clauses' && <ClausesTab x={x} act={act} editing={panel === 'clauses' && c.edit} done={() => setPanel(null)} />}
      {tab === 'handover' && <Handover x={x} act={act} />}
      {tab === 'approvals' && <Approvals x={x} />}
      {tab === 'related' && <Related x={x} perms={perms} />}
      <p className="small hr-links" data-testid="pack-links"><Link to="/proj/baseline-packs">{t('bl.listTitle')}</Link> · <Link to={`/proj/baseline-compare?projectId=${x.projectId}`}>{t('cmp.title')}</Link></p>
    </section>
  );
}

function Summary({ x }) {
  const t = useT('proj'); const s = x.snapshot; const src = s.source ?? {}; const cm = s.commercials ?? {};
  return (
    <div data-testid="pack-summary">
      <h2>{t('bl.chain')}</h2>
      <ol className="mdm-list" data-testid="pack-chain">{x.chain.map((r) => <li key={r}>{t(`bl.step.${r}`)}</li>)}</ol>
      <p className="small muted">{x.directorRequired ? t('bl.directorYes') : t('bl.directorNo')}</p>
      <h2>{t('bl.sources')}</h2>
      <dl className="op-figures">
        <div><dt>{t('bl.tender')}</dt><dd>{src.tender ? `${src.tender.docNo} · ${src.tender.nameOfWork}` : '—'}</dd></div>
        <div><dt>{t('fa.award')}</dt><dd>{src.award ? `${src.award.docNo} · ${src.award.loaNo ?? ''} · ${inr(src.award.awardedValue)}` : '—'}</dd></div>
        <div><dt>{t('bl.estimate')}</dt><dd>{src.estimate ? `${src.estimate.docNo}/v${src.estimate.versionNo} · ${src.estimate.basisDate}` : '—'}</dd></div>
        {s.contract && <div><dt>{t('f.contractType')}</dt><dd>{s.contract.typeLabel} · {s.contract.no ?? '—'}</dd></div>}
        {s.contract && <div><dt>{t('wiz.period')}</dt><dd>{s.contract.startDate ?? '–'} → {s.contract.scheduledCompletion ?? '–'}</dd></div>}
      </dl>
      <h2>{t('bl.commercials')}</h2>
      <div className="table-wrap" role="region" aria-label={t('bl.commercials')} tabIndex={0}><table className="data-table" data-testid="pack-commercials"><caption className="sr-only">{t('bl.commercials')}</caption><tbody>
        {[['totalSelling', 'bl.sellingValue'], ['discount', 'bl.discount'], ['netPrice', 'bl.netPrice'], ['gst', 'bl.gst'], ['bidPrice', 'bl.bidPrice'], ...(x.costsVisible ? [['directCost', 'bl.directCost'], ['indirectCost', 'bl.indirectCost'], ['overhead', 'bl.overhead'], ['risk', 'bl.risk'], ['contingency', 'bl.contingency'], ['escalation', 'bl.escalation'], ['totalCost', 'bl.totalCost'], ['margin', 'bl.margin']] : [])].map(([k, l]) => <tr key={k}><th scope="row">{t(l)}</th><td className="num">{inr(cm[k])}</td></tr>)}
      </tbody></table></div>
      {x.status === 'APPROVED' && <Integrity id={x.id} />}
    </div>
  );
}
function Integrity({ id }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'verify', id], queryFn: () => bl.verify(id), retry: false });
  if (!q.data) return null;
  return <p className={q.data.intact ? 'muted' : 'field-error'} role={q.data.intact ? 'status' : 'alert'} data-testid="pack-integrity">{q.data.intact ? t('bl.intact') : t('bl.tampered')}</p>;
}
function Boq({ x }) {
  const t = useT('proj'); const rows = x.snapshot.boq ?? []; let sec = null;
  if (!rows.length) return <p className="muted" role="status">{t('bl.noBoq')}</p>;
  return (
    <div data-testid="pack-boq" className="table-wrap" role="region" aria-label={t('bl.boq')} tabIndex={0}>
      <table className="data-table"><caption className="sr-only">{t('bl.boq')}</caption>
        <thead><tr><th scope="col">{t('bl.item')}</th><th scope="col">{t('bl.description')}</th><th scope="col">{t('bl.uom')}</th><th scope="col" className="num">{t('bl.qty')}</th><th scope="col" className="num">{t('bl.rate')}</th><th scope="col" className="num">{t('bl.amount')}</th>{x.costsVisible && <th scope="col" className="num">{t('bl.costRate')}</th>}{x.costsVisible && <th scope="col" className="num">{t('bl.costAmount')}</th>}</tr></thead>
        <tbody>{rows.map((r) => { const head = r.sectionCode !== sec ? (sec = r.sectionCode, <tr key={`s${r.sectionCode}`}><th colSpan={x.costsVisible ? 8 : 6} scope="colgroup">{r.sectionCode} {r.sectionName}</th></tr>) : null; return [head, <tr key={r.itemId} data-testid="pack-boq-row"><td>{r.itemNo}</td><td>{r.description}</td><td>{r.uom}</td><td className="num">{r.qty}</td><td className="num">{r.sellingRate}</td><td className="num">{inr(r.amount)}</td>{x.costsVisible && <td className="num">{r.costRate}</td>}{x.costsVisible && <td className="num">{inr(r.costAmount)}</td>}</tr>]; })}</tbody>
        <tfoot><tr><th scope="row" colSpan={5}>{t('bl.boqTotal')}</th><td className="num">{inr(x.snapshot.boqTotal)}</td>{x.costsVisible && <td />}{x.costsVisible && <td className="num">{inr(x.snapshot.boqCost)}</td>}</tr></tfoot>
      </table>
    </div>
  );
}
function Basis({ x }) {
  const t = useT('proj'); const s = x.snapshot; const a = s.assumptions ?? {};
  const list = (k) => (a[k]?.length ? <ul className="mdm-list">{a[k].map((v, i) => <li key={i}>{v}</li>)}</ul> : <p className="muted">—</p>);
  return (
    <div data-testid="pack-basis">
      <h2>{t('bl.escalationBasis')}</h2><p data-testid="pack-escalation">{s.escalation?.note}</p>
      {x.costsVisible ? (
        <>
          <h2>{t('bl.indirects')}</h2>
          <ul className="mdm-list">{(s.indirects ?? []).map((i, k) => <li key={k}>{i.description} · {inr(i.amount)}</li>)}</ul>
          <h2>{t('bl.risks')}</h2>
          <ul className="mdm-list" data-testid="pack-risks">{(s.risks ?? []).map((r, k) => <li key={k}>{r.description} · {t('bl.exposure')} {inr(r.exposure)} ({r.probabilityPct}% × {inr(r.impact)})</li>)}</ul>
          <h2>{t('bl.quoted')}</h2>
          <ul className="mdm-list" data-testid="pack-quoted">{(s.quotedRates ?? []).map((r, k) => <li key={k}>{r.typeLabel} · {r.description} · {inr(r.rate)} / {r.uom}{r.quoted ? ` · ${t('bl.quotedFlag')}` : ''}</li>)}</ul>
          <h2>{t('bl.productivity')}</h2>
          <ul className="mdm-list" data-testid="pack-productivity">{(s.productivity ?? []).map((p, k) => <li key={k}>{p.itemNo} {p.description} ({p.basis}): {p.outputs.map((o) => `${o.description} ${o.qtyPer} ${o.uom}`).join('; ')}</li>)}</ul>
        </>
      ) : <p className="muted" data-testid="pack-masked">{t('bl.masked')}</p>}
      <h2>{t('bl.assumptions')}</h2>{list('ASSUMPTION')}<h2>{t('bl.inclusions')}</h2>{list('INCLUSION')}<h2>{t('bl.exclusions')}</h2>{list('EXCLUSION')}<h2>{t('bl.qualifications')}</h2>{list('QUALIFICATION')}
    </div>
  );
}
function ClausesTab({ x, act, editing, done }) {
  const t = useT('proj'); const [rows, setRows] = useState(x.clauses ?? []); const [mine, setMine] = useState(null); const error = mine ?? act.error;
  if (!editing) return <div data-testid="pack-clauses"><h2>{t('bl.clauses')}</h2>{(x.clauses ?? []).length === 0 ? <p className="muted">{t('bl.noClauses')}</p> : <ul className="mdm-list">{x.clauses.map((k, i) => <li key={i}><strong>{k.title}</strong>{k.ref ? ` (${k.ref})` : ''}: {k.summary}</li>)}</ul>}</div>;
  return (
    <form className="mdm-panel" noValidate aria-label={t('bl.clauses')} data-testid="pack-clauses-form" onSubmit={async (e) => { e.preventDefault(); const f = checkClauses(rows); if (Object.keys(f).length) { setMine(mineOf(t, f)); return; } setMine(null); const ok = await act.run('clauses', () => bl.update(x.id, { clauses: rows.filter((r) => r.title.trim() && r.summary.trim()).map((r) => ({ title: r.title.trim(), summary: r.summary.trim(), ref: r.ref?.trim() || null })), version: x.rowVersion }), t('bl.saved')); if (ok) done(); }}>
      <h2>{t('bl.clauses')}</h2>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [...(clauseField(t, k) ?? [k, k]), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pack-clauses-error" />
      <Clauses value={rows} onChange={setRows} error={error} />
      <div className="actions"><button type="button" className="btn" onClick={done}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'clauses'} data-testid="pack-clauses-save">{act.busy === 'clauses' ? t('cls.working') : t('bl.save')}</button></div>
    </form>
  );
}
const blankMeeting = () => ({ meetingDate: dayIST(), venue: '', minutes: '', attendees: [{ name: '', user: '', role: '', team: 'ESTIMATION' }, { name: '', user: '', role: '', team: 'EXECUTION' }], questions: [], actions: [] });
function Handover({ x, act }) {
  const t = useT('proj'); const [m, setM] = useState(null);
  const rows = x.meetings ?? [];
  return (
    <div data-testid="pack-handover">
      <h2>{t('bl.handover')}</h2>
      {rows.length === 0 && <p className="muted" role="status" data-testid="pack-no-meetings">{t('bl.noMeetings')}</p>}
      {rows.map((r) => (
        <article key={r.id} className="mdm-panel" data-testid="pack-meeting">
          <h3>{r.meetingDate}{r.venue ? ` · ${r.venue}` : ''}</h3>
          <p className="small">{t('bl.attendees')}: {r.attendees.map((a) => `${a.name}${a.role ? ` (${a.role})` : ''}`).join(', ')}</p>
          {r.questions.length > 0 && <ul className="mdm-list">{r.questions.map((q, i) => <li key={i}>{q.text}{q.answer ? ` — ${q.answer}` : ''}</li>)}</ul>}
          {r.minutes && <p>{r.minutes}</p>}
          {r.actions.length > 0 && <ul className="mdm-list" data-testid="pack-actions-list">{r.actions.map((a, i) => <li key={i}>{a.title} · {a.owner} · {a.dueDate} · {a.priority}{a.taskStatus ? ` · ${a.taskStatus}` : ''}</li>)}</ul>}
          {x.can.meetings && <button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === `mtg-${r.id}`} onClick={() => { if (act.ask(t('bl.meetingDeleteAsk', { date: r.meetingDate }))) act.run(`mtg-${r.id}`, () => bl.removeMeeting(r.id), t('bl.meetingDeleted')); }} aria-label={t('bl.meetingDelete', { date: r.meetingDate })} data-testid={`meeting-delete-${r.id}`}>{t('act.delete')}</button>}
        </article>
      ))}
      {x.can.meetings && !m && <button type="button" className="btn btn-primary" onClick={() => setM(blankMeeting())} data-testid="pack-add-meeting">{t('bl.addMeeting')}</button>}
      {m && <MeetingForm m={m} setM={setM} x={x} act={act} />}
    </div>
  );
}
function MeetingForm({ m, setM, x, act }) {
  const t = useT('proj'); const [mine, setMine] = useState(null); const error = mine ?? act.error; const set = (k, v) => setM((y) => ({ ...y, [k]: v }));
  const upd = (list, i, k, v) => setM((y) => ({ ...y, [list]: y[list].map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  const add = (list, row) => setM((y) => ({ ...y, [list]: [...y[list], row] })); const del = (list, i) => setM((y) => ({ ...y, [list]: y[list].filter((_, j) => j !== i) }));
  return (
    <form className="mdm-panel" noValidate aria-label={t('bl.addMeeting')} data-testid="meeting-form" onSubmit={async (e) => {
      e.preventDefault();
      const f = checkMeeting(m);
      if (Object.keys(f).length) { setMine(mineOf(t, f)); return; }
      setMine(null);
      const body = { meetingDate: m.meetingDate, venue: m.venue.trim() || null, minutes: m.minutes.trim() || null, attendees: m.attendees.filter((a) => a.name.trim()).map((a) => ({ name: a.name.trim(), user: a.user || null, role: a.role.trim() || null, team: a.team })), questions: m.questions.filter((q) => q.text.trim()).map((q) => ({ text: q.text.trim(), askedBy: q.askedBy?.trim() || null, answer: q.answer?.trim() || null })), actions: m.actions.filter((a) => a.title.trim() && a.owner && a.dueDate).map((a) => ({ title: a.title.trim(), owner: a.owner, dueDate: a.dueDate, priority: a.priority })) };
      if (await act.run('meeting', () => bl.addMeeting(x.id, body), t('bl.meetingSaved'))) setM(null);
    }}>
      <h3>{t('bl.addMeeting')}</h3>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, msg]) => [MEETING_ID(k), meetingLabel(t, k), msg])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="meeting-error" />
      <div className="form-grid">
        <Field label={t('bl.meetingDate')} name="meetingDate" error={error}><input id="meeting-date" type="date" max={dayIST()} value={m.meetingDate} onChange={(e) => set('meetingDate', e.target.value)} required data-testid="meeting-date" /></Field>
        <Field label={t('bl.venue')} name="venue" error={error}><input value={m.venue} onChange={(e) => set('venue', e.target.value)} maxLength={200} /></Field>
      </div>
      <h4>{t('bl.attendees')}</h4>
      {m.attendees.map((a, i) => (
        <div key={i} className="form-grid">
          <Field label={t('bl.attName')} name={`attendees.${i}.name`} error={error}><input id={`att-name-${i}`} value={a.name} onChange={(e) => upd('attendees', i, 'name', e.target.value)} maxLength={120} data-testid={`att-name-${i}`} /></Field>
          <Field label={t('bl.attRole')} name={`attendees.${i}.role`} error={error}><input value={a.role} onChange={(e) => upd('attendees', i, 'role', e.target.value)} maxLength={80} /></Field>
          <Field label={t('bl.attTeam')} name={`attendees.${i}.team`} error={error}><select value={a.team} onChange={(e) => upd('attendees', i, 'team', e.target.value)}>{['ESTIMATION', 'EXECUTION', 'COMMERCIAL', 'OTHER'].map((k) => <option key={k} value={k}>{t(`bl.team.${k}`)}</option>)}</select></Field>
          <button type="button" className="btn" onClick={() => del('attendees', i)}>{t('bl.removeRow')}</button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => add('attendees', { name: '', user: '', role: '', team: 'OTHER' })}>{t('bl.addAttendee')}</button>
      <h4>{t('bl.questions')}</h4>
      {m.questions.map((q, i) => (
        <div key={i} className="form-grid">
          <Field label={t('bl.question')} name={`questions.${i}.text`} error={error}><input value={q.text} onChange={(e) => upd('questions', i, 'text', e.target.value)} maxLength={1000} data-testid={`q-text-${i}`} /></Field>
          <Field label={t('bl.answer')} name={`questions.${i}.answer`} error={error}><input value={q.answer ?? ''} onChange={(e) => upd('questions', i, 'answer', e.target.value)} maxLength={2000} /></Field>
          <button type="button" className="btn" onClick={() => del('questions', i)}>{t('bl.removeRow')}</button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => add('questions', { text: '', askedBy: '', answer: '' })} data-testid="add-question">{t('bl.addQuestion')}</button>
      <Field label={t('bl.minutes')} name="minutes" error={error}><textarea rows={3} value={m.minutes} onChange={(e) => set('minutes', e.target.value)} maxLength={10000} data-testid="meeting-minutes" /></Field>
      <h4>{t('bl.actions')}</h4>
      {m.actions.map((a, i) => (
        <div key={i} className="form-grid">
          <Field label={t('bl.actionTitle')} name={`actions.${i}.title`} error={error}><input id={`act-title-${i}`} value={a.title} onChange={(e) => upd('actions', i, 'title', e.target.value)} maxLength={200} data-testid={`act-title-${i}`} /></Field>
          <LookupField id={`act-owner-${i}`} label={t('bl.owner')} lookup="proj/people" valueKey="code" value={a.owner} onChange={(v) => upd('actions', i, 'owner', v)} />
          <Field label={t('bl.due')} name={`actions.${i}.dueDate`} error={error}><input id={`act-due-${i}`} type="date" value={a.dueDate} onChange={(e) => upd('actions', i, 'dueDate', e.target.value)} data-testid={`act-due-${i}`} /></Field>
          <Field label={t('bl.priority')} name={`actions.${i}.priority`} error={error}><select value={a.priority} onChange={(e) => upd('actions', i, 'priority', e.target.value)}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
          <button type="button" className="btn" onClick={() => del('actions', i)}>{t('bl.removeRow')}</button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => add('actions', { title: '', owner: '', dueDate: dayIST(7), priority: 'MEDIUM' })} data-testid="add-action">{t('bl.addAction')}</button>
      <div className="actions"><button type="button" className="btn" onClick={() => setM(null)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'meeting'} data-testid="meeting-save">{act.busy === 'meeting' ? t('cls.working') : t('bl.save')}</button></div>
    </form>
  );
}
const MEETING_ID = (k) => { const m = /^(attendees|actions|questions)\.(\d+)\.(\w+)$/.exec(k); if (!m) return k === 'meetingDate' ? 'meeting-date' : 'att-name-0'; return m[1] === 'attendees' ? `att-name-${m[2]}` : m[1] === 'questions' ? `q-text-${m[2]}` : m[3] === 'owner' ? `act-owner-${m[2]}` : m[3] === 'dueDate' ? `act-due-${m[2]}` : `act-title-${m[2]}`; };
function meetingLabel(t, k) {
  const m = /^(attendees|actions|questions)\.(\d+)\.(\w+)$/.exec(k);
  if (!m) return t(k === 'meetingDate' ? 'bl.meetingDate' : 'bl.attendees');
  const n = Number(m[2]) + 1;
  return m[1] === 'attendees' ? t('bl.attendeeN', { n }) : m[1] === 'questions' ? t('bl.questionN', { n }) : t('bl.actionN', { n, field: t({ title: 'bl.actionTitle', owner: 'bl.owner', dueDate: 'bl.due' }[m[3]] ?? 'bl.actionTitle') });
}
function Approvals({ x }) {
  const t = useT('proj'); const q = useQuery({ queryKey: ['proj', 'pack-history', x.id, x.rowVersion], queryFn: () => bl.history(x.id), retry: false });
  const cq = useQuery({ queryKey: ['proj', 'pack-compare', x.id, x.rowVersion], queryFn: () => bl.compare(x.id), enabled: Boolean(x.supersedesId), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.approvals')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <div data-testid="pack-approvals">
      <h2>{t('tab.approvals')}</h2>
      {q.data.approvals.length === 0 ? <p className="muted">{t('obj.noApprovals')}</p> : <ul className="mdm-list">{q.data.approvals.map((a, i) => <li key={i}><strong>{a.event}</strong> · {a.actor}{a.step_code ? ` · ${a.step_code}` : ''} · <span className="muted small">{whenIST(a.at)}</span>{a.comment ? ` · ${a.comment}` : ''}</li>)}</ul>}
      <h2>{t('bl.versions')}</h2>
      <ul className="mdm-list" data-testid="pack-versions">{q.data.versions.map((v) => <li key={v.id}><Link to={`/proj/baseline-pack?id=${v.id}`}>{v.docNo}</Link> · {t('bl.packNo', { n: v.packNo })} · {v.statusLabel}{v.reason ? ` · ${v.reason}` : ''}</li>)}</ul>
      {cq.data && (
        <>
          <h2>{t('bl.compare', { a: cq.data.previous.docNo })}</h2>
          <div className="table-wrap" role="region" aria-label={t('bl.compare', { a: cq.data.previous.docNo })} tabIndex={0}><table className="data-table" data-testid="pack-compare"><caption className="sr-only">{t('bl.compare', { a: cq.data.previous.docNo })}</caption><tbody>{cq.data.totals.filter((r) => r.changed).map((r) => <tr key={r.key}><th scope="row">{r.key}</th><td className="num">{inr(r.before)}</td><td className="num">{inr(r.after)}</td></tr>)}{cq.data.lines.map((l) => <tr key={l.key}><th scope="row">{l.key}</th><td>{l.change}</td><td>{l.after?.amount ?? l.after ?? ''}</td></tr>)}</tbody></table></div>
        </>
      )}
      <h2>{t('obj.changes')}</h2>
      <ul className="mdm-list">{q.data.audit.map((a, i) => <li key={i}>{a.action} · {a.actor} · <span className="muted small">{whenIST(a.at)}</span>{a.reason ? ` · ${a.reason}` : ''}</li>)}</ul>
    </div>
  );
}
function Related({ x, perms }) {
  const t = useT('proj');
  return (
    <div data-testid="pack-related">
      <h2>{t('bl.related')}</h2>
      <ul className="mdm-list">
        <li><Link to={`/proj/projects`}>{x.projectCode} {x.projectName}</Link>{x.projectState ? ` · ${x.projectState}` : ''}</li>
        {x.tender && <li>{t('bl.tender')}: {perms.includes('bd.tender.view') ? <Link to={`/bd/tender?id=${x.tender.id}`}>{x.tender.docNo}</Link> : x.tender.docNo}</li>}
        {x.award && <li>{t('fa.award')}: {x.award.docNo}{x.award.loaNo ? ` · ${x.award.loaNo}` : ''}</li>}
        {x.estimate && <li>{t('bl.estimate')}: {perms.includes('est.estimate.view') ? <Link to={`/est/estimate?id=${x.estimate.id}`}>{x.estimate.ref}</Link> : x.estimate.ref} · {x.estimate.status}</li>}
        <li><Link to={`/proj/baseline-compare?projectId=${x.projectId}`}>{t('cmp.title')}</Link></li>
      </ul>
      <h2>{t('tab.files')}</h2>
      <AttachmentList entity="proj_project" entityId={x.projectId} canEdit={x.can.edit} />{x.can.edit && <FileUploader entity="proj_project" entityId={x.projectId} />}
    </div>
  );
}
