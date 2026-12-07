import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { Tabs } from '../proj/parts.jsx';
import { RESPONSES, SUB_TONE, fetchEnggFile, sb } from './api.js';
import { checkResubmit, checkSubResponse } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, useAddressTab } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Submittal (part 11.03): the submittal with its revisions and the responses of the consultant, its documents and the approved make.
// P345: read in India time with Refresh; the tab in the address (a reload, a shared link and Back return to it); sending and deleting asked first with the submittal; withdrawing, cancelling and amending
// ask why on the page (a dismissed browser prompt sent nothing and said nothing); the consultant's response checked before it is recorded (B, C and D carry their comments) and the resubmission's change
// note checked (at least 5; the button was greyed out without saying why), each in a summary linked to the field with the values kept and what the server refuses said there; print saying what went wrong;
// one action at a time, each saying it is working; the revisions a labelled region with row headers; the details as labelled pairs; 44 px targets. The internal approval, the response codes, the approved
// make and who may act stay the server's (`can`).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const TABS = ['details', 'revisions', 'files'];
export default function SubmittalPage() {
  const t = useT('engg');
  const qc = useQueryClient();
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['engg', 'submittal', id], queryFn: () => sb.get(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('details'); const tab = TABS.includes(tab0) ? tab0 : 'details';
  const act = useAct('engg'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); const [uploaded, setUploaded] = useState(0); const [resp, setResp] = useState({ code: 'A', text: '' }); const [change, setChange] = useState('');
  usePageTitle(q.data ? `${q.data.submittalNo} ${q.data.title}` : t('sub.title'));
  if (!id) return <section aria-labelledby="sub-h" data-testid="sub-none" className="hr-cls bd-pages"><PageHeader id="sub-h" title={t('sub.title')} subtitle={<>{t('sub.noId')} <Link to="/engg/submittals">{t('nav.submittals')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('nav.submittals')} permission="engg.submittal.view" />;
  if (q.isPending) return <Skeleton label={t('sub.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const s = q.data; const c = s.can;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const run = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const record = async (e) => {
    e.preventDefault(); setAt('resp');
    const bad = checkSubResponse(resp); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('resp', () => sb.act(s.id, 'respond', { code: resp.code, text: resp.text.trim() || null }), t('sub.responded'), 'resp')) setResp({ code: 'A', text: '' });
  };
  const resubmit = async (e) => {
    e.preventDefault(); setAt('re');
    const bad = checkResubmit(change); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run('re', () => sb.act(s.id, 'resubmit', { changeNote: change.trim() }), t('sub.revisionMade'), 're')) setChange('');
  };
  const asked = { withdraw: [t('act.withdraw'), t('rev.withdrawn')], cancel: [t('act.cancel'), t('sub.cancelled')], amend: [t('act.amend'), t('sub.amended')] }[act.asking];
  const askSend = async (reason) => Boolean(await act.run(act.asking, () => sb.act(s.id, act.asking, { reason }), asked[1], act.setAskError));
  const why = (k) => { setAt(null); act.reason(k); };
  const dl = (rows) => <dl className="eg-dl">{rows.map(([k, v, tid]) => <div key={k}><dt>{k}</dt><dd data-testid={tid}>{v}</dd></div>)}</dl>;
  return (
    <section aria-labelledby="sub-h" data-testid="submittal" data-status={s.status} data-revision={s.revision} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="sub-h" title={<>{s.submittalNo} · {s.title} <StatusBadge status={SUB_TONE[s.status]} label={t(`subs.${s.status}`)} /></>} subtitle={<>{s.projectCode} · {t(`stype.${s.type}`)} · {t('f.revision')} {s.revision} · {t('rfi.requiredBy')} {s.requiredBy}{s.overdue ? ` · ${t('dwg.overdue')}` : ''}{s.responseCode ? ` · ${t('sub.response')}: ${s.responseLabel}` : ''}</>} />
        <AsOf query={q} t={t} testid="sub-asof" />
        {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sub-act-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="sub-note">{note}</p>}
        <div className="actions-row no-print">
          {c.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('sub.sendAsk', { no: s.submittalNo, title: s.title }))) run('submit', () => sb.act(s.id, 'submit'), t('sub.sent')); }} data-testid="sub-submit">{w('submit', t('sub.send'))}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('withdraw')} data-testid="sub-withdraw">{t('act.withdraw')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('cancel')} data-testid="sub-cancel">{t('act.cancel')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => why('amend')} data-testid="sub-amend">{t('act.amend')}</button>}
          {c.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('sub.deleteAsk', { no: s.submittalNo, title: s.title })) && await run('delete', () => sb.remove(s.id), null)) navigateTo('/engg/submittals', { force: true }); }} data-testid="sub-delete">{w('delete', t('act.delete'))}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run('print', () => fetchEnggFile(`/submittals/${s.id}/print`, { open: true, name: `${s.submittalNo}.html`, t }), null)} data-testid="sub-print">{w('print', t('act.print'))}</button>}
          {s.workflowInstanceId && <span className="hr-links"><Link to={`/workflow/instance?id=${s.workflowInstanceId}`}>{t('rev.approval')}</Link></span>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${s.submittalNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={askSend} onClose={act.stop} testid="sub-reason" />}
      </header>
      {c.respond && (
        <form className="mdm-panel" aria-label={t('sub.recordResponse')} data-testid="sub-response-form" onSubmit={record} noValidate>
          <h2>{t('sub.recordResponse')}</h2>
          {at === 'resp' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [k === 'code' ? 'sub-code' : 'sub-comment', k === 'code' ? t('sub.response') : t('tx.comments'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sub-resp-error" />}
          <div className="form-grid">
            <Field label={t('sub.response')} name="code"><select id="sub-code" value={resp.code} onChange={(e) => setResp({ ...resp, code: e.target.value })} data-testid="sub-code">{RESPONSES.map((k) => <option key={k} value={k}>{k} {t(`sresp.${k}`)}</option>)}</select></Field>
            <Field label={t('tx.comments')} name="text"><textarea id="sub-comment" value={resp.text} onChange={(e) => setResp({ ...resp, text: e.target.value })} rows={3} maxLength={2000} data-testid="sub-comment" /></Field>
          </div>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'resp'} data-testid="sub-record">{w('resp', t('sub.record'))}</button></div>
        </form>
      )}
      {c.resubmit && (
        <form className="mdm-panel" aria-label={t('sub.resubmit')} data-testid="sub-resubmit-form" onSubmit={resubmit} noValidate>
          <h2>{t('sub.resubmit')}</h2>
          {at === 're' && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([, m]) => ['sub-change', t('f.changeNote'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="sub-re-error" />}
          <Field label={t('f.changeNote')} name="changeNote"><input id="sub-change" value={change} onChange={(e) => setChange(e.target.value)} required maxLength={2000} data-testid="sub-change" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 're'} data-testid="sub-resubmit">{w('re', t('sub.makeRevision'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('sub.title')} labelOf={(k) => t(`subt.${k}`)} />
      {tab === 'details' && (
        <div className="mdm-panel" data-testid="sub-details">{dl([
          [t('sub.spec'), s.specSection || '—'], [t('f.activity'), s.activityRef || '—'], [t('sub.item'), s.itemCode ? `${s.itemCode} · ${s.itemName}` : s.materialRef || '—'], [t('sub.make'), [s.make, s.model].filter(Boolean).join(' ') || '—'], [t('sub.supplier'), s.supplier || '—'],
          [t('rfi.consultant'), s.consultant || '—'], [t('sub.hse'), s.hseRef || '—'], [t('rfi.drawing'), s.drawingId ? <Link to={`/engg/drawing?id=${s.drawingId}`}>{s.drawingNo}</Link> : '—'],
          [t('sub.needDate'), `${s.needDate || '—'} (${t('sub.leadTime')} ${s.leadTimeDays}, ${t('sub.reviewDays')} ${s.reviewDays})`], [t('sub.internalApprover'), t(`appr.${s.internalApprover}`)],
          ...(s.approvedMake ? [[t('sub.approvedMake'), `${s.approvedMake.make} ${s.approvedMake.model} · ${s.approvedMake.code} · ${s.approvedMake.status === 'ACTIVE' ? t('sub.makeActive') : t('sub.makeWithdrawn')}`, 'sub-make']] : []),
        ])}</div>
      )}
      {tab === 'revisions' && (
        <div className="mdm-panel" data-testid="sub-revisions"><h2 id="sub-revs-h">{t('subt.revisions')}</h2>
          <div className="table-wrap" role="region" aria-labelledby="sub-revs-h" tabIndex={0}><table><thead><tr><th scope="col">{t('f.revision')}</th><th scope="col">{t('sub.submittedOn')}</th><th scope="col">{t('sub.response')}</th><th scope="col">{t('tx.comments')}</th><th scope="col">{t('f.changeNote')}</th></tr></thead>
            <tbody>{s.revisions.map((v) => <tr key={v.id} data-testid={`sub-rev-${v.revNo}`}><th scope="row">{v.revNo}</th><td>{v.submittedOn ?? '—'}</td><td>{v.responseLabel ?? t('sub.waiting')}{v.responseOn ? ` (${v.responseOn})` : ''}</td><td>{v.responseText ?? '—'}</td><td>{v.changeNote ?? '—'}</td></tr>)}</tbody></table></div></div>
      )}
      {tab === 'files' && (
        <div className="mdm-panel" data-testid="sub-files"><h2>{t('rfit.files')}</h2>
          {(c.edit || c.respond) && <FileUploader entity="engg_submittal" entityId={s.id} onDone={() => { setUploaded((n) => n + 1); qc.invalidateQueries({ queryKey: ['engg'] }); }} />}
          <AttachmentList key={uploaded} entity="engg_submittal" entityId={s.id} canEdit={c.edit || c.respond} onReplace={() => {}} /></div>
      )}
      <p className="no-print hr-links"><Link to={`/engg/submittals?filter[projectId]=${s.projectId}`}>{t('nav.submittals')}</Link> · <Link to={`/engg/submittal-schedule?projectId=${s.projectId}`}>{t('sub.scheduleTitle')}</Link></p>
    </section>
  );
}
