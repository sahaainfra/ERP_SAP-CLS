import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { REV_TONE, STATUS_CODES, TX_TONE, eg, fetchEnggFile } from './api.js';
import { checkDistribute, checkDrawingEdit, checkRevision } from './checks.js';
import { Tabs } from '../proj/parts.jsx';
import { FileView, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, eventWords, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Drawing (part 11.01, FR-01 to FR-05): the drawing with its revisions, the comparison viewer, the transmittals it is on, its links, its controlled copies and its RFIs. A superseded revision is marked and its file is closed to the site.
// P336: read in India time with Refresh; the tab and the compared revisions in the address (a reload, a shared link and Back return to the same view); the details, a new revision (its label and what
// changed) and controlled copies (the revision and the holders) checked before sending in a summary linked to the field, the values kept (Make the revision and Issue copies were greyed out without saying
// why); a change by another person refused and not overwritten (the version read is sent); sending a revision and deleting a draft asked first with the revision named; withdrawing and cancelling a
// revision and cancelling the drawing ask why on the page (a dismissed browser prompt sent nothing and said nothing); one action at a time, each saying it is working; print saying what went wrong (it
// closed silently); the history and acknowledgements in India time; tables labelled scroll regions; 44 px targets. Revisions, supersession, the approval trail and who may act stay the server's (`can`).
const TABS = ['revisions', 'compare', 'transmittals', 'links', 'copies', 'rfis'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const EDIT_ID = { title: 'dwg-f-title', packageName: 'dwg-f-package', scale: 'dwg-f-scale', originator: 'dwg-f-originator', plannedReceipt: 'dwg-f-planned', rowVersion: 'dwg-f-title' };
const REV_ID = { label: 'rev-f-label', statusCode: 'rev-f-code', changeNote: 'rev-f-note', cloudSummary: 'rev-f-cloud' };
const DIST_ID = { revisionId: 'dist-revision', holders: 'dist-users' };
export default function DrawingPage() {
  const t = useT('engg');
  const qc = useQueryClient();
  const params = useSearch(); const revisionParam = Number(params.get('revision')) || null; const idParam = Number(params.get('id')) || null;
  const rq = useQuery({ queryKey: ['engg', 'revision', revisionParam], queryFn: () => eg.revision(revisionParam), enabled: Boolean(revisionParam && !idParam), retry: false });
  const id = idParam ?? rq.data?.drawingId ?? null;
  const q = useQuery({ queryKey: ['engg', 'drawing', id], queryFn: () => eg.drawing(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['engg', 'drawing-history', id], queryFn: () => eg.drawingHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [tab0, setTab] = useAddressTab('revisions'); const tab = TABS.includes(tab0) ? tab0 : 'revisions';
  const act = useAct('engg'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); // which form the summary belongs to: 'edit', 'amend', 'dist' or null (the page)
  const [form, setForm] = useState(null);
  const [cmp, setCmp0] = useState(() => ({ from: params.get('from') ?? '', to: params.get('to') ?? '' }));
  const setCmp = (v) => { setCmp0(v); const p = new URLSearchParams(window.location.search); for (const k of ['from', 'to']) { if (v[k]) p.set(k, v[k]); else p.delete(k); } window.history.replaceState(window.history.state, '', `${window.location.pathname}?${p}`); };
  const [amend, setAmend] = useState({ label: '', statusCode: 'IFC', changeNote: '', cloudSummary: '' }); const [dist, setDist] = useState({ revisionId: '', users: '' });
  usePageTitle(q.data ? `${q.data.drawingNo} ${q.data.title}` : t('dwg.title'));
  const compare = useQuery({ queryKey: ['engg', 'compare', cmp.from, cmp.to], queryFn: () => eg.compare(cmp.from, cmp.to), enabled: Boolean(cmp.from && cmp.to && cmp.from !== cmp.to), retry: false });
  if (!id && !revisionParam) return <section aria-labelledby="dwg-h" data-testid="dwg-none" className="hr-cls bd-pages"><PageHeader id="dwg-h" title={t('dwg.title')} subtitle={<>{t('dwg.noId')} <Link to="/engg/drawings">{t('nav.drawings')}</Link></>} /></section>;
  if (q.error?.status === 403 || rq.error?.status === 403) return <NoPermission what={t('nav.drawings')} permission="engg.drawing.view" />;
  if (q.isPending || (revisionParam && !id && rq.isPending)) return <Skeleton label={t('dwg.title')} rows={5} />;
  if (q.isError || rq.isError) return <ErrorState error={q.error ?? rq.error} onRetry={q.refetch} />;
  const d = q.data; const c = d.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const revs = d.revisions; const drafts = revs.some((r) => ['DRAFT', 'RETURNED', 'SUBMITTED'].includes(r.status));
  const startEdit = () => { setAt(null); act.setError(null); setForm({ title: d.title, packageName: d.packageName ?? '', scale: d.scale ?? '', plannedReceipt: d.plannedReceipt ?? '', originator: d.originator ?? '' }); };
  const save = async (e) => {
    e.preventDefault(); setAt('edit');
    const bad = checkDrawingEdit(form); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('save', () => eg.updateDrawing(d.id, { title: form.title.trim(), packageName: form.packageName.trim() || null, scale: form.scale.trim() || null, plannedReceipt: form.plannedReceipt || null, originator: form.originator.trim() || null, rowVersion: d.rowVersion }), t('dwg.saved'), 'edit')) setForm(null);
  };
  const makeRevision = async (e) => {
    e.preventDefault(); setAt('amend');
    const bad = checkRevision(amend); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('amend', () => eg.drawingAct(d.id, 'amend', { label: amend.label.trim(), statusCode: amend.statusCode, changeNote: amend.changeNote.trim(), cloudSummary: amend.cloudSummary.trim() || null }), t('dwg.revisionMade'), 'amend')) setAmend({ label: '', statusCode: 'IFC', changeNote: '', cloudSummary: '' });
  };
  const distribute = async (e) => {
    e.preventDefault(); setAt('dist');
    const bad = checkDistribute(dist); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const users = dist.users.split(/[,\s]+/).filter(Boolean);
    if (await run('dist', () => eg.drawingAct(d.id, 'distribute', { revisionId: Number(dist.revisionId), holders: users.map((u) => ({ user: u })) }), t('dwg.distributed'), 'dist')) setDist({ revisionId: '', users: '' });
  };
  const issued = revs.filter((r) => r.status === 'ISSUED');
  const summary = (where, ids, labels, testid) => (at === where ? <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [ids[k.split('.')[0]] ?? Object.values(ids)[0], labels[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /> : null);
  // the reason panel: `asking` is "drawing:cancel" or "rev:<action>:<id>"
  const [askKind, askAction, askId] = String(act.asking ?? '').split(':');
  const askRev = askKind === 'rev' ? revs.find((r) => String(r.id) === askId) : null;
  const asked = askKind === 'drawing' ? [t('act.cancelDrawing'), d.drawingNo, t('dwg.cancelledNote'), (x) => eg.drawingAct(d.id, 'cancel', { reason: x })]
    : askRev ? [askAction === 'withdraw' ? t('act.withdraw') : t('act.cancel'), `${d.drawingNo} ${t('f.revision')} ${askRev.label}`, askAction === 'withdraw' ? t('rev.withdrawn') : t('rev.cancelled'), (x) => eg.revisionAct(askRev.id, askAction, { reason: x })] : null;
  return (
    <section aria-labelledby="dwg-h" data-testid="drawing" data-status={d.registerStatus} data-usable={d.usable ? '1' : '0'} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="dwg-h" title={<>{d.drawingNo} · {d.title} {d.registerStatus === 'CANCELLED' ? <StatusBadge status="CANCELLED" label={t('dwg.cancelled')} /> : d.usable ? <StatusBadge status="APPROVED" label={t('dwg.currentIfc')} /> : <StatusBadge status="DRAFT" label={t('dwg.noIfc')} />}</>} subtitle={<>{d.projectCode} · {t(`disc.${d.discipline}`)}{d.packageName ? ` · ${d.packageName}` : ''}{d.scale ? ` · ${d.scale}` : ''}{d.sheetSize ? ` · ${d.sheetSize}` : ''} · {t(`orig.${d.originatorType}`)}{d.originator ? ` (${d.originator})` : ''}</>} />
        <AsOf query={q} t={t} testid="dwg-asof" />
        <p data-testid="dwg-current">{t('dwg.current')}: <strong>{d.currentRevision ?? '—'}</strong> {d.currentStatusCode ? t(`code.${d.currentStatusCode}`) : ''}{d.responseCode ? ` · ${t('dwg.response')}: ${d.responseLabel}` : ''}{d.overdue ? ` · ${t('dwg.overdue')}` : ''}</p>
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dwg-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="dwg-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        <div className="actions-row no-print">
          {c.edit && <button type="button" className="btn" disabled={Boolean(busy)} onClick={startEdit} aria-expanded={Boolean(form)} data-testid="dwg-edit">{t('act.edit')}</button>}
          {c.cancel && !drafts && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason('drawing:cancel'); }} data-testid="dwg-cancel">{t('act.cancelDrawing')}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/drawings/${d.id}/print`, { open: true, name: `${d.drawingNo}.html`, t }), null)} data-testid="dwg-print">{w('print', t('act.print'))}</button>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${asked[1]}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await act.run(act.asking, () => asked[3](x), asked[2], act.setAskError))} onClose={act.stop} testid="dwg-reason" />}
      </header>
      {form && (
        <form className="mdm-panel" aria-label={t('act.edit')} data-testid="dwg-edit-form" onSubmit={save} noValidate>
          {summary('edit', EDIT_ID, { title: t('col.title'), packageName: t('col.package'), scale: t('f.scale'), originator: t('f.originator'), plannedReceipt: t('col.planned'), rowVersion: t('col.title') }, 'dwg-edit-error')}
          <div className="form-grid">
            <Field label={t('col.title')} name="title"><input id="dwg-f-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={200} data-testid="dwg-f-title" /></Field>
            <Field label={t('col.package')} name="packageName"><input id="dwg-f-package" value={form.packageName} onChange={(e) => setForm({ ...form, packageName: e.target.value })} maxLength={80} /></Field>
            <Field label={t('f.scale')} name="scale"><input id="dwg-f-scale" value={form.scale} onChange={(e) => setForm({ ...form, scale: e.target.value })} maxLength={20} /></Field>
            <Field label={t('f.originator')} name="originator"><input id="dwg-f-originator" value={form.originator} onChange={(e) => setForm({ ...form, originator: e.target.value })} maxLength={120} /></Field>
            <Field label={t('col.planned')} name="plannedReceipt"><input id="dwg-f-planned" type="date" value={form.plannedReceipt} onChange={(e) => setForm({ ...form, plannedReceipt: e.target.value })} data-testid="dwg-f-planned" /></Field>
          </div>
          <div className="actions"><button type="button" className="btn" onClick={() => { setForm(null); act.setError(null); }} data-testid="dwg-edit-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="dwg-save">{w('save', t('act.save'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('dwg.title')} labelOf={(k) => t(`tab.${k}`)} />
      {tab === 'revisions' && (
        <div data-testid="dwg-revisions" role="tabpanel" aria-labelledby="ptab-revisions">
          {c.amend && !drafts && (
            <form className="mdm-panel" aria-label={t('rev.new')} data-testid="dwg-amend-form" onSubmit={makeRevision} noValidate>
              <h2>{t('rev.new')}</h2>
              {summary('amend', REV_ID, { label: t('f.revision'), statusCode: t('f.statusCode'), changeNote: t('f.changeNote'), cloudSummary: t('f.cloud') }, 'rev-error')}
              <div className="form-grid">
                <Field label={t('f.revision')} name="label" hint={t('rev.labelHint')}><input id="rev-f-label" value={amend.label} onChange={(e) => setAmend({ ...amend, label: e.target.value })} required maxLength={10} data-testid="rev-f-label" /></Field>
                <Field label={t('f.statusCode')} name="statusCode"><select id="rev-f-code" value={amend.statusCode} onChange={(e) => setAmend({ ...amend, statusCode: e.target.value })} data-testid="rev-f-code">{STATUS_CODES.map((k) => <option key={k} value={k}>{t(`code.${k}`)}</option>)}</select></Field>
                <Field label={t('f.changeNote')} name="changeNote"><input id="rev-f-note" value={amend.changeNote} onChange={(e) => setAmend({ ...amend, changeNote: e.target.value })} required maxLength={2000} data-testid="rev-f-note" /></Field>
                <Field label={t('f.cloud')} name="cloudSummary"><input id="rev-f-cloud" value={amend.cloudSummary} onChange={(e) => setAmend({ ...amend, cloudSummary: e.target.value })} maxLength={2000} data-testid="rev-f-cloud" /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'amend'} data-testid="rev-create">{w('amend', t('rev.create'))}</button></div>
            </form>
          )}
          {revs.map((r) => (
            <article key={r.id} className="mdm-panel" data-testid={`rev-${r.label}`} data-status={r.status} aria-labelledby={`rev-h-${r.id}`}>
              <h2 id={`rev-h-${r.id}`}>{t('f.revision')} {r.label} · {t(`code.${r.statusCode}`)} <StatusBadge status={REV_TONE[r.status]} label={r.statusLabel} /></h2>
              {r.banner && <p className="field-error" role="status" data-testid={`rev-banner-${r.label}`}><strong>{r.banner}</strong></p>}
              <p className="muted">{r.issuedOn ? `${t('rev.issuedOn')}: ${r.issuedOn}` : ''}{r.receivedOn ? ` · ${t('rev.receivedOn')}: ${r.receivedOn}` : ''}{r.requestedBy ? ` · ${t('rev.sentBy')}: ${r.requestedBy}` : ''}</p>
              <dl className="eg-dl"><div><dt>{t('f.changeNote')}</dt><dd>{r.changeNote || '—'}</dd></div><div><dt>{t('f.cloud')}</dt><dd>{r.cloudSummary || '—'}</dd></div></dl>
              {r.fileHidden ? <p className="muted" data-testid={`rev-hidden-${r.label}`}>{t('rev.fileClosed')}</p> : <FileView file={r.file} testId={`rev-file-${r.label}`} />}
              {r.can.edit && <FileUploader entity="engg_drawing_revision" entityId={r.id} onDone={() => qc.invalidateQueries({ queryKey: ['engg'] })} />}
              {(r.can.edit || r.file) && !r.fileHidden && r.status !== 'SUPERSEDED' && r.status !== 'ISSUED' && <AttachmentList entity="engg_drawing_revision" entityId={r.id} canEdit={r.can.edit} onReplace={() => {}} />}
              <div className="actions-row no-print">
                {r.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `submit-${r.id}`} onClick={() => { if (act.ask(t(r.needsApproval ? 'rev.submitAsk' : 'rev.issueAsk', { no: d.drawingNo, rev: r.label, code: t(`code.${r.statusCode}`) }))) run(`submit-${r.id}`, () => eg.revisionAct(r.id, 'submit'), r.needsApproval ? t('rev.sentForApproval') : t('rev.issued')); }} data-testid={`rev-submit-${r.label}`}>{w(`submit-${r.id}`, r.needsApproval ? t('rev.submitIfc') : t('rev.issue'))}</button>}
                {r.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason(`rev:withdraw:${r.id}`); }} data-testid={`rev-withdraw-${r.label}`}>{t('act.withdraw')}</button>}
                {r.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason(`rev:cancel:${r.id}`); }} data-testid={`rev-cancel-${r.label}`}>{t('act.cancel')}</button>}
                {r.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `delete-${r.id}`} onClick={() => { if (act.ask(t('rev.deleteAsk', { no: d.drawingNo, rev: r.label }))) run(`delete-${r.id}`, () => eg.removeRevision(r.id), t('rev.deleted')); }} data-testid={`rev-delete-${r.label}`}>{w(`delete-${r.id}`, t('act.delete'))}</button>}
                {r.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${r.workflowInstanceId}`}>{t('rev.approval')}</Link></span>}
              </div>
            </article>
          ))}
          <div className="mdm-panel" data-testid="dwg-history"><h2>{t('dwg.history')}</h2>
            <ol className="mdm-list">{(h.data?.audit ?? []).map((a, n) => <li key={n}><span className="muted small">{whenIST(a.at)}</span> · {a.actor} · {eventWords(a.action)}{a.reason ? ` — ${a.reason}` : ''}</li>)}</ol></div>
        </div>
      )}
      {tab === 'compare' && (
        <div className="mdm-panel" data-testid="dwg-compare" role="tabpanel" aria-labelledby="ptab-compare">
          <h2>{t('tab.compare')}</h2>
          <div className="form-grid">
            {['from', 'to'].map((k) => <Field key={k} label={t(`cmp.${k}`)} name={k}><select value={cmp[k]} onChange={(e) => setCmp({ ...cmp, [k]: e.target.value })} data-testid={`cmp-${k}`}><option value="">—</option>{revs.map((r) => <option key={r.id} value={r.id}>{r.label} · {t(`code.${r.statusCode}`)}</option>)}</select></Field>)}
          </div>
          {cmp.from && cmp.from === cmp.to && <p className="muted" data-testid="cmp-same">{t('cmp.same')}</p>}
          {compare.isError && <p className="field-error" role="alert">{compare.error?.message}</p>}
          {compare.data && (
            <>
              <div className="table-wrap" role="region" aria-label={t('tab.compare')} tabIndex={0}>
                <table data-testid="cmp-diff"><thead><tr><th scope="col">{t('cmp.field')}</th><th scope="col">{compare.data.from.label}</th><th scope="col">{compare.data.to.label}</th></tr></thead>
                  <tbody>{compare.data.differences.map((x) => <tr key={x.field}><th scope="row">{t(`cmp.f.${x.field}`)}</th><td>{String(x.from ?? '—')}</td><td>{String(x.to ?? '—')}</td></tr>)}</tbody></table>
              </div>
              <div className="eg-side">
                <div data-testid="cmp-left"><h3>{compare.data.from.label}</h3>{compare.data.from.banner && <p className="field-error"><strong>{compare.data.from.banner}</strong></p>}{compare.data.from.fileHidden ? <p className="muted">{t('rev.fileClosed')}</p> : <FileView file={compare.data.from.file} testId="cmp-file-left" />}</div>
                <div data-testid="cmp-right"><h3>{compare.data.to.label}</h3>{compare.data.to.banner && <p className="field-error"><strong>{compare.data.to.banner}</strong></p>}{compare.data.to.fileHidden ? <p className="muted">{t('rev.fileClosed')}</p> : <FileView file={compare.data.to.file} testId="cmp-file-right" />}</div>
              </div>
            </>
          )}
          {revs.length < 2 && <p className="muted">{t('cmp.needTwo')}</p>}
        </div>
      )}
      {tab === 'transmittals' && (
        <div className="mdm-panel" data-testid="dwg-transmittals" role="tabpanel" aria-labelledby="ptab-transmittals"><h2 id="dwg-tx-h">{t('tab.transmittals')}</h2>
          {d.transmittals.length === 0 ? <p className="muted">{t('dwg.noTransmittals')}</p> : (
            <div className="table-wrap" role="region" aria-labelledby="dwg-tx-h" tabIndex={0}>
              <table><thead><tr><th scope="col">{t('col.docNo')}</th><th scope="col">{t('tx.direction')}</th><th scope="col">{t('tx.purpose')}</th><th scope="col">{t('f.revision')}</th><th scope="col">{t('col.status')}</th><th scope="col">{t('tx.response')}</th></tr></thead>
                <tbody>{d.transmittals.map((x) => <tr key={x.id}><th scope="row"><Link to={`/engg/transmittal?id=${x.id}`}>{x.docNo}</Link></th><td>{t(`dir.${x.direction}`)}</td><td>{t(`purpose.${x.purpose}`)}</td><td>{x.revision}</td><td><StatusBadge status={TX_TONE[x.status]} label={t(`txs.${x.status}`)} /></td><td>{x.responseCode ?? '—'}</td></tr>)}</tbody></table>
            </div>
          )}</div>
      )}
      {tab === 'links' && (
        <div className="mdm-panel" data-testid="dwg-links" role="tabpanel" aria-labelledby="ptab-links"><h2>{t('tab.links')}</h2>
          {d.links.length === 0 ? <p className="muted">{t('dwg.noLinks')}</p> : <ul>{d.links.map((l) => <li key={l.id}>{t(`link.${l.type}`)}: {l.ref}</li>)}</ul>}</div>
      )}
      {tab === 'copies' && (
        <div className="mdm-panel" data-testid="dwg-copies" role="tabpanel" aria-labelledby="ptab-copies"><h2 id="dwg-copies-h">{t('tab.copies')}</h2>
          {c.distribute && issued.length > 0 && (
            <form aria-label={t('copy.distribute')} data-testid="dwg-dist-form" onSubmit={distribute} noValidate>
              {summary('dist', DIST_ID, { revisionId: t('f.revision'), holders: t('copy.holders') }, 'dist-error')}
              <div className="form-grid">
                <Field label={t('f.revision')} name="revisionId"><select id="dist-revision" value={dist.revisionId} onChange={(e) => setDist({ ...dist, revisionId: e.target.value })} required data-testid="dist-revision"><option value="">—</option>{issued.map((r) => <option key={r.id} value={r.id}>{r.label} · {t(`code.${r.statusCode}`)}</option>)}</select></Field>
                <Field label={t('copy.holders')} name="holders" hint={t('drawing.user1User2')}><input id="dist-users" value={dist.users} onChange={(e) => setDist({ ...dist, users: e.target.value })} required data-testid="dist-users" /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'dist'} data-testid="dist-send">{w('dist', t('copy.distribute'))}</button></div>
            </form>
          )}
          {d.copies.length === 0 ? <p className="muted">{t('copy.none')}</p> : (
            <div className="table-wrap" role="region" aria-labelledby="dwg-copies-h" tabIndex={0}>
              <table><thead><tr><th scope="col">{t('f.revision')}</th><th scope="col">{t('copy.holder')}</th><th scope="col">{t('col.status')}</th><th scope="col">{t('copy.ack')}</th></tr></thead>
                <tbody>{d.copies.map((x) => <tr key={x.id} data-status={x.status}><th scope="row">{x.revision}</th><td>{x.holder}</td><td>{x.banner ? <strong>{x.banner}</strong> : x.statusLabel}</td><td>{x.acknowledgedAt ? whenIST(x.acknowledgedAt) : '—'}</td></tr>)}</tbody></table>
            </div>
          )}</div>
      )}
      {tab === 'rfis' && <div className="mdm-panel" data-testid="dwg-rfis" role="tabpanel" aria-labelledby="ptab-rfis"><h2>{t('tab.rfis')}</h2>{d.rfis.length === 0 ? <p className="muted">{t('dwg.noRfis')}</p> : <ul className="mdm-list">{d.rfis.map((x) => <li key={x.id}><Link to={`/engg/rfi?id=${x.id}`}>{x.rfiNo}</Link> · {x.subject} · {t(`rfis.${x.status}`)}</li>)}</ul>}</div>}
      <p className="no-print hr-links" data-testid="dwg-links-foot"><Link to={`/engg/drawings?filter[projectId]=${d.projectId}`}>{t('nav.drawings')}</Link> · <Link to={`/engg/transmittals?filter[projectId]=${d.projectId}`} data-testid="dwg-to-tx">{t('nav.transmittals')}</Link> · <Link to={`/engg/dashboard?projectId=${d.projectId}`}>{t('dash.title')}</Link></p>
    </section>
  );
}
