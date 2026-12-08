import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLang, useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { fetchFileUrl, fetchPhotoUrl, useSession } from '../core/api/index.js';
import { useLowBandwidthSaves } from '../../platform/device/lowBandwidth.js';
import { DPR_TONE, fetchSiteFile, fmtDate, fmtQty, sharePdf, shareText, st } from './api.js';
import { checkDecision } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import './site-cls.css';
import { useFlagOn } from '../../platform/shell/api.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// DPR Register and the DPR itself (part 14.02, FR-03, FR-05, FR-06): the register with the missing and late days highlighted; one report with its sections, the labour against the attendance, the photos
// with their position and markups, the approval (the construction manager or the project manager decides from here or from the inbox), the amendment of an approved report and the PDF.
// P390: the register in the address with the missing days first; one report read in India time with Refresh; submit and delete asked first, withdraw, cancel and amend with their reason in a panel
// on the page (they were browser prompts), each with a working label; the decision checked for a reason of 5 or more when returning or rejecting, in a summary linked to the comment, approving asked
// first; the print, PDF and shares say what went wrong instead of failing silently; a photo's markup added with a small form (the place from a tap on the photo or typed as a share of its width and
// height, the words typed; it was a browser prompt reached only by a mouse); the tables with row headers in labelled regions; times in India time. The approval, the flags and who may act stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const pct = (v) => { const n = Number(v); return v !== '' && Number.isInteger(n) && n >= 0 && n <= 100; };

function Photo({ t, dprId, p, canEdit }) {
  const saves = useLowBandwidthSaves(); // part 166.4, FR-03: the thumbnail in the list, the photo when it is opened
  const q = useQuery({ queryKey: ['site', 'dpr-photo', p.fileId, saves], queryFn: () => (saves ? fetchPhotoUrl(p.fileId) : fetchFileUrl(p.fileId)), staleTime: 240_000, retry: false });
  const [open, setOpen] = useState(false);
  const full = useQuery({ queryKey: ['site', 'dpr-photo', p.fileId, false], queryFn: () => fetchFileUrl(p.fileId), staleTime: 240_000, retry: false, enabled: open }); const [caption, setCaption] = useState(p.caption ?? ''); const [marks, setMarks] = useState(p.markup ?? []);
  const [mark, setMark] = useState({ x: '50', y: '50', text: '' }); const act = useAct('site'); const { error, busy, note } = act; const k = `mk-${p.fileId}`;
  const save = () => act.run('save', () => st.dprPhoto(dprId, p.fileId, { caption: caption.trim() || null, markup: marks }), t('dpr.photoSaved'));
  const place = (e) => { if (!canEdit) return; const r = e.currentTarget.getBoundingClientRect(); setMark((m) => ({ ...m, x: String(Math.round(((e.clientX - r.left) / r.width) * 100)), y: String(Math.round(((e.clientY - r.top) / r.height) * 100)) })); document.getElementById(`${k}-text`)?.focus(); };
  const addMark = (e) => {
    e.preventDefault();
    const b = {}; if (!pct(mark.x)) b.x = 'pct'; if (!pct(mark.y)) b.y = 'pct'; if (mark.text.trim().length < 1 || mark.text.trim().length > 120) b.text = 'text120';
    if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    act.setError(null); setMarks((m) => [...m, { x: Number(mark.x), y: Number(mark.y), text: mark.text.trim() }]); setMark({ ...mark, text: '' });
  };
  const fieldOf = { x: [`${k}-x`, t('dpr.markX')], y: [`${k}-y`, t('dpr.markY')], text: [`${k}-text`, t('dpr.markText')] };
  return (
    <li className="mdm-panel st-photo" data-testid="dpr-photo">
      <button type="button" className="btn st-thumb" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={t('dpr.photoOf', { n: p.caption ?? p.name })}>{q.data?.url ? <img src={q.data.url} alt="" width="160" height="120" /> : <span className="thumb thumb-empty">{p.name}</span>}</button>
      <div className="muted">{p.caption ?? p.name}<br />{p.takenAt ? whenIST(p.takenAt) : '—'}{p.lat != null ? ` · ${p.lat}, ${p.lng}` : ''}</div>
      {open && (
        <div data-testid="dpr-photo-open">
          <div className="st-marked" onClick={place} role="presentation">
            {full.data?.url && <img src={full.data.url} alt={p.caption ?? p.name} />}
            {marks.map((m, i) => <span key={i} data-testid="dpr-mark" className="st-mark" style={{ '--st-x': `${m.x}%`, '--st-y': `${m.y}%` }}>{m.text}</span>)}
          </div>
          {marks.length > 0 && <ul className="st-plain" aria-label={t('dpr.marks')}>{marks.map((m, i) => <li key={i}>{t('dpr.markAt', { x: m.x, y: m.y, text: m.text })} <button type="button" className="btn" onClick={() => setMarks((l) => l.filter((_, j) => j !== i))} aria-label={t('dpr.removeMark', { text: m.text })}>{t('act.remove')}</button></li>)}</ul>}
          {canEdit && (
            <>
              <p className="muted">{t('dpr.markHelp')}</p>
              <form className="st-inline st-params" onSubmit={addMark} aria-label={t('dpr.addMark')} noValidate>
                <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([f, m]) => [...(fieldOf[f] ?? [`${k}-text`, f]), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dpr-photo-error" />
                <Field label={t('dpr.markX')} name="x" error={error}><input id={`${k}-x`} className="st-num" type="number" min="0" max="100" step="1" value={mark.x} aria-invalid={Boolean(error?.fields?.x)} onChange={(e) => setMark({ ...mark, x: e.target.value })} /></Field>
                <Field label={t('dpr.markY')} name="y" error={error}><input id={`${k}-y`} className="st-num" type="number" min="0" max="100" step="1" value={mark.y} aria-invalid={Boolean(error?.fields?.y)} onChange={(e) => setMark({ ...mark, y: e.target.value })} /></Field>
                <Field label={t('dpr.markText')} name="text" error={error}><input id={`${k}-text`} value={mark.text} aria-invalid={Boolean(error?.fields?.text)} onChange={(e) => setMark({ ...mark, text: e.target.value })} maxLength={120} data-testid="dpr-mark-text" /></Field>
                <button type="submit" className="btn" data-testid="dpr-mark-add">{t('dpr.addMark')}</button>
              </form>
              <div className="st-inline st-params">
                <Field label={t('dpr.caption')} name="caption"><input id={`${k}-caption`} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={300} /></Field>
                <button type="button" className="btn" onClick={() => setMarks([])}>{t('dpr.clearMarks')}</button>
                <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={save} data-testid="dpr-photo-save">{busy === 'save' ? t('cls.working') : t('act.save')}</button>
              </div>
              {note && <p className="muted" role="status" data-testid="dpr-photo-note">{note}</p>}
            </>
          )}
        </div>
      )}
    </li>
  );
}

const Section = ({ title, empty, children, testId }) => <section className="mdm-panel" aria-label={title} data-testid={testId}><h2>{title}</h2>{empty ? <p className="muted">{empty}</p> : <div className="table-scroll" role="region" aria-label={title} tabIndex={0}>{children}</div>}</section>;

function Dpr({ t, id, onGone }) {
  const lang = useLang(); const shareOn = useFlagOn('ff.site.pack34'); const [shared, setShared] = useState(null); // PACK-34
  const q = useQuery({ queryKey: ['site', 'dpr', id], queryFn: () => st.dpr(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'dpr-history', id], queryFn: () => st.dprHistory(id), enabled: q.isSuccess, retry: false });
  const [talk, setTalk] = useState(false); const [up, setUp] = useState(0); const [comment, setComment] = useState('');
  const act = useAct('site'); const decideAct = useAct('site'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.docNo} · ${t('dpr.title')}` : t('dpr.title'));
  if (q.error?.status === 403) return <NoPermission what={t('dpr.title')} permission="site.dpr.view" />;
  if (q.isPending) return <Skeleton label={t('dpr.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const can = d.can; const slug = d.docNo.replace(/\W+/g, '-');
  const label = (key, text) => (busy === key ? t('cls.working') : text);
  const dLabel = (key, text) => (decideAct.busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('dpr.amend'), t('dpr.amended')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => st.dprAct(d.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/site/dpr-entry?id=${r.id}`);
    return Boolean(r);
  };
  const decide = async (action) => {
    const b = checkDecision(action, comment); if (Object.keys(b).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('dpr.approveAsk', { no: d.docNo }))) return;
    if (await decideAct.run(action, () => st.decide(d.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  const share = (key, fn) => { setShared(null); return act.run(key, async () => { const how = await fn(); setShared(how); return how; }, null).then((r) => { if (r == null) setShared('error'); }); };
  const f = d.flags ?? {};
  const history = hq.data ? [...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at))) : [];
  return (
    <div data-testid="dpr-object" data-status={d.status}>
      <PageHeader id="dpr-h" title={<>{d.docNo} · {fmtDate(d.dprDate)} <StatusBadge status={DPR_TONE[d.status]} label={t(`dst.${d.status}`)} />{d.late && <> <StatusBadge status="OVERDUE" label={t('dpr.late', { m: d.lateMinutes })} /></>}</>} meta={<><Link to="/site/dprs">{t('dpr.back')}</Link>{d.revisionNo > 1 && <> · {t('dpr.amendmentOf', { n: d.previous?.docNo ?? '' })}</>}</>} />
      <AsOf query={q} t={t} testid="dpr-asof" />
      <dl className="kv" data-testid="dpr-figures">
        <div><dt>{t('f.site')}</dt><dd>{d.projectCode} · {d.siteCode} {d.siteName}</dd></div><div><dt>{t('dpr.scope')}</dt><dd>{t(`dpr.scope.${d.scope}`)} · {d.supervisor}</dd></div><div><dt>{t('dpr.weather')}</dt><dd>{d.weather ? t(`dpr.w.${d.weatherCode}`) : '—'}{d.rainMm != null ? ` · ${d.rainMm} mm` : ''}</dd></div>
        <div><dt>{t('dpr.sentAt')}</dt><dd>{d.submittedAt ? `${whenIST(d.submittedAt)} · ${t(`dpr.via.${d.submittedVia}`)}` : '—'}</dd></div><div><dt>{t('dpr.cutoffAt')}</dt><dd>{d.cutoffAt ? whenIST(d.cutoffAt) : '—'}</dd></div><div><dt>{t('wa.raisedBy')}</dt><dd>{d.requestedBy}</dd></div>
        {d.approvedAt && <div><dt>{t('wa.approvedBy')}</dt><dd>{d.approvedBy} · {whenIST(d.approvedAt)}</dd></div>}
      </dl>
      {d.summary && <p>{d.summary}</p>}
      {(f.labourFlagged > 0 || f.overWa > 0 || f.labourUnreported > 0) && <p className="mdm-banner" role="status" data-testid="dpr-flags">{t('dpr.flags', { l: f.labourFlagged ?? 0, o: f.overWa ?? 0, u: f.labourUnreported ?? 0 })}</p>}
      {d.status === 'APPROVED' && <p className="muted" data-testid="dpr-locked">{t('dpr.locked')}</p>}
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k2, m]) => ['dpr-actions', k2, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dpr-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="dpr-obj-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="dpr-actions" tabIndex={-1}>
        {can.edit && <Link className="btn" to={`/site/dpr-entry?id=${d.id}`} data-testid="dpr-edit">{t('act.edit')}</Link>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('dpr.sendAsk', { s: d.siteCode, d: fmtDate(d.dprDate) }))) act.run('submit', () => st.dprAct(d.id, 'submit'), t('act.sent')); }} data-testid="dpr-submit-obj">{label('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="dpr-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="dpr-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('dpr.deleteAsk')) && await act.run('delete', () => st.removeDpr(d.id), null)) onGone(); }} data-testid="dpr-delete">{label('delete', t('act.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="dpr-amend">{t('dpr.amend')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchSiteFile(`/dprs/${d.id}/print`, { open: true, name: `${slug}.html`, t }), null)} data-testid="dpr-print">{label('print', t('act.print'))}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'pdf'} onClick={() => act.run('pdf', () => fetchSiteFile(`/dprs/${d.id}/pdf`, { name: `${slug}.pdf`, t }), t('dpr.downloaded'))} data-testid="dpr-pdf">{label('pdf', t('dprs.pdf'))}</button>}
        {shareOn && can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'share-pdf'} onClick={() => share('share-pdf', () => sharePdf(d.id, lang === 'hi' ? 'hi' : 'en', `${slug}.pdf`))} data-testid="dpr-share-pdf">{label('share-pdf', t('dpr.sharePdf'))}</button>}
        {shareOn && can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'share-text'} onClick={() => share('share-text', () => shareText(d.id, lang))} data-testid="dpr-share-text">{label('share-text', t('dpr.shareText'))}</button>}
        {shared && <span className="muted" role="status" data-testid="dpr-shared" data-how={shared}>{t(`dpr.shared.${shared}`)}</span>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="dpr-discuss">{t('act.discussion')}</button>
        {d.workflowInstanceId && <Link to={`/workflow/instance?id=${d.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${d.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="dpr-reason-panel" />}
      {d.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="dpr-decide-h" data-testid="dpr-decide"><h2 id="dpr-decide-h">{t('dpr.decide')}</h2>
          <FormSummary title={decideAct.error?.form ?? ''} items={Object.entries(decideAct.error?.fields ?? {}).map(([, m]) => ['dpr-comment', t('mb.comment'), m])} correlationId={decideAct.error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dpr-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="dpr-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="dpr-comment" value={comment} aria-invalid={Boolean(decideAct.error?.fields?.comment)} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="dpr-comment" /></Field>
          <div className="actions-row st-big">
            <button type="button" className="btn btn-primary" disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === 'approve'} onClick={() => decide('approve')} data-testid="dpr-approve">{dLabel('approve', t('mb.approve'))}</button>
            <button type="button" className="btn" disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === 'return'} onClick={() => decide('return')} data-testid="dpr-return">{dLabel('return', t('mb.return'))}</button>
            <button type="button" className="btn" disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === 'reject'} onClick={() => decide('reject')} data-testid="dpr-reject">{dLabel('reject', t('mb.reject'))}</button>
          </div>
        </section>
      )}
      {talk && <div className="mdm-panel" data-testid="dpr-discussion"><DiscussionTab entity="site_dpr" id={d.id} /></div>}

      <Section title={t('dpr.s.work')} empty={d.work.length === 0 ? t('dpr.noWork') : null} testId="dpr-sec-work">
        <table className="data-table"><caption className="sr-only">{t('dpr.s.work')}</caption><thead><tr><th scope="col">{t('wa.title')}</th><th scope="col">{t('wa.activity')}</th><th scope="col">{t('wa.location')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th><th scope="col" className="num">{t('dpr.pctWa')}</th><th scope="col">{t('dpr.reason')}</th></tr></thead>
          <tbody>{d.work.map((w) => <tr key={w.id} data-testid="dpr-work-row" data-over={w.overWa ? '1' : undefined}><th scope="row"><Link to={`/site/work-authorisations?id=${w.waId}`}>{w.waNo}</Link></th><td>{w.activity}</td><td>{w.location ?? '—'}</td><td className="num">{fmtQty(w.qty)} {w.uom ?? ''}</td><td className="num">{w.pctOfWa ?? '—'} %{w.overWa ? ` · ${t('dpr.overWa')}` : ''}</td><td>{w.reason ?? w.remarks ?? ''}</td></tr>)}</tbody></table>
      </Section>
      <Section title={t('dpr.s.labour')} empty={d.labour.length === 0 && d.unreported.length === 0 ? t('dpr.noLabour') : null} testId="dpr-sec-labour">
        <table className="data-table"><caption className="sr-only">{t('dpr.s.labour')}</caption><thead><tr><th scope="col">{t('dpr.trade')}</th><th scope="col">{t('dpr.category')}</th><th scope="col">{t('dpr.contractor')}</th><th scope="col" className="num">{t('dpr.headcount')}</th><th scope="col" className="num">{t('dpr.manDays')}</th><th scope="col" className="num">{t('dpr.attendance')}</th><th scope="col" className="num">{t('wa.variance')}</th><th scope="col">{t('dpr.reason')}</th></tr></thead>
          <tbody>{d.labour.map((l) => <tr key={l.id} data-testid="dpr-labour-row" data-flagged={l.flagged ? '1' : undefined}><th scope="row">{l.trade}</th><td>{l.categoryLabel}</td><td>{l.contractor ?? '—'}</td><td className="num">{l.headcount}</td><td className="num">{fmtQty(l.manDays)}</td><td className="num">{fmtQty(l.attManDays)}</td><td className="num">{l.variancePct == null ? '—' : `${l.variancePct} %`}{l.flagged ? ` · ${t('dpr.flagged')}` : ''}</td><td>{l.reason ?? ''}</td></tr>)}
            {d.unreported.map((l, i) => <tr key={`u${i}`} data-testid="dpr-unreported"><th scope="row">{l.trade}</th><td>{l.categoryLabel}</td><td>{l.contractor ?? '—'}</td><td className="num">—</td><td className="num">—</td><td className="num">{fmtQty(l.manDays)}</td><td colSpan={2}>{t('dpr.unreported')}</td></tr>)}</tbody></table>
      </Section>
      <Section title={t('dpr.s.materials')} empty={d.materials.length === 0 ? t('dpr.noMaterials') : null} testId="dpr-sec-materials">
        <table className="data-table"><caption className="sr-only">{t('dpr.s.materials')}</caption><thead><tr><th scope="col">{t('dpr.item')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th><th scope="col">{t('wa.title')}</th><th scope="col">{t('dpr.issueRef')}</th><th scope="col">{t('dpr.reason')}</th></tr></thead><tbody>{d.materials.map((m) => <tr key={m.id}><th scope="row">{m.item}</th><td className="num">{fmtQty(m.qty)} {m.uom ?? ''}</td><td>{m.waNo ?? '—'}</td><td>{m.issueRef ?? ''}</td><td>{m.reason ?? ''}</td></tr>)}</tbody></table>
      </Section>
      <Section title={t('dpr.s.equipment')} empty={d.equipment.length === 0 ? t('dpr.noEquipment') : null} testId="dpr-sec-equipment">
        <table className="data-table"><caption className="sr-only">{t('dpr.s.equipment')}</caption><thead><tr><th scope="col">{t('dpr.equipment')}</th><th scope="col" className="num">{t('dpr.hWorked')}</th><th scope="col" className="num">{t('dpr.hIdle')}</th><th scope="col" className="num">{t('dpr.hBreakdown')}</th><th scope="col">{t('dpr.logRef')}</th></tr></thead><tbody>{d.equipment.map((e) => <tr key={e.id}><th scope="row">{e.label}</th><td className="num">{fmtQty(e.hoursWorked)}</td><td className="num">{fmtQty(e.hoursIdle)}</td><td className="num">{fmtQty(e.hoursBreakdown)}</td><td>{e.logRef ?? ''}</td></tr>)}</tbody></table>
      </Section>
      <section className="mdm-panel" aria-labelledby="dpr-notes-h" data-testid="dpr-sec-notes"><h2 id="dpr-notes-h">{t('dpr.s.notes')}</h2>
        {d.notes.length === 0 ? <p className="muted">{t('dpr.noNotes')}</p> : <ul>{d.notes.map((n) => <li key={n.id} data-testid="dpr-note-row"><strong>{t(`dpr.n.${n.type}`)}</strong>: {n.text}</li>)}</ul>}
      </section>
      <section className="mdm-panel" aria-labelledby="dpr-gallery-h" data-testid="dpr-gallery"><h2 id="dpr-gallery-h">{t('dpr.s.photos')} ({d.photos.length})</h2>
        {d.photos.length === 0 ? <p className="muted">{t('dpr.noPhotos')}</p> : <ul className="st-gallery">{d.photos.map((p) => <Photo key={p.fileId} t={t} dprId={d.id} p={p} canEdit={can.edit} />)}</ul>}
        {can.edit && <FileUploader entity="site_dpr" entityId={d.id} onDone={() => { setUp((n) => n + 1); q.refetch(); }} />}
        <AttachmentList key={up} entity="site_dpr" entityId={d.id} canEdit={can.edit} />
      </section>
      {history.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('wa.history')} tabIndex={0}><table className="data-table" data-testid="dpr-history"><caption>{t('wa.history')}</caption><thead><tr><th scope="col">{t('wa.when')}</th><th scope="col">{t('wa.who')}</th><th scope="col">{t('wa.what')}</th><th scope="col">{t('wa.note')}</th></tr></thead>
          <tbody>{history.map((h, i) => <tr key={i}><th scope="row">{whenIST(h.at)}</th><td>{h.who}</td><td>{h.what}</td><td>{h.note ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

export default function DprsPage() {
  const t = useT('site'); usePageTitle(t('dpr.register'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const mq = useQuery({ queryKey: ['site', 'dpr-missing'], queryFn: () => st.dprMissing(), retry: false, enabled: perms.includes('site.dpr.report') });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="dpr-h" data-testid="site-dprs"><Dpr key={id} t={t} id={id} onGone={() => navigateTo('/site/dprs')} /></section>;
  const miss = mq.data?.rows ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="dpr-h" data-testid="site-dprs">
      <PageHeader id="dpr-h" srOnly title={t('dpr.register')} />
      <div className="actions-row no-print st-row-actions">
        {perms.includes('site.dpr.create') && <Link className="btn btn-primary" to="/site/dpr-entry" data-testid="dpr-new">{t('dpr.new')}</Link>}
        {perms.includes('site.dpr.report') && <><Link to="/site/dpr-report" data-testid="dpr-to-report">{t('dpr.reports')}</Link> <Link to="/site/dpr-compliance" data-testid="dpr-to-compliance">{t('dpr.compliance')}</Link></>}
      </div>
      {perms.includes('site.dpr.report') && mq.data && <AsOf query={mq} t={t} testid="dpr-missing-asof" />}
      {mq.isError && <ErrorState error={mq.error} onRetry={mq.refetch} />}
      {miss.length > 0 && (
        <section className="mdm-panel" aria-labelledby="dpr-missing-h" data-testid="dpr-missing"><h2 id="dpr-missing-h">{t('dpr.missing', { n: miss.length })}</h2>
          <ul>{miss.slice(0, 12).map((m) => <li key={`${m.siteId}-${m.date}`} data-testid="dpr-missing-row"><StatusBadge status="OVERDUE" label={t('dpr.missingShort')} /> {m.project} · {m.site} · {fmtDate(m.date)}{m.draft ? ` · ${t('dpr.draftWaiting')}` : ''} {perms.includes('site.dpr.create') && <Link to={m.draft ? `/site/dpr-entry?id=${m.dprId}` : `/site/dpr-entry?siteId=${m.siteId}&date=${m.date}`} aria-label={t(m.draft ? 'dpr.openOf' : 'dpr.startOf', { s: m.site, d: fmtDate(m.date) })}>{t(m.draft ? 'dpr.open' : 'dpr.start')}</Link>}</li>)}</ul>
          {miss.length > 12 && <p className="muted">{t('dpr.moreMissing', { n: miss.length - 12 })} <Link to="/site/dpr-compliance">{t('dpr.compliance')}</Link></p>}
        </section>
      )}
      <ListReport listCode="site.dprs" endpoint="/site/dprs" title={t('dpr.register')} session={session.data} address rowHref={(r) => `/site/dprs?id=${r.id}`} onOpen={(r) => navigateTo(`/site/dprs?id=${r.id}`)}
        cardFields={['docNo', 'dprDate', 'site', 'supervisor', 'late', 'status']} statusKey="status"
        empty={{ title: t('dpr.emptyTitle'), text: t('dpr.emptyBody') }} />
    </section>
  );
}
