import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { api, authHeaders } from '../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { REQ_STATUS, SKILL_LABELS, lab } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';
import { focusField, readAt, shownTab, useAddressTab, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Worker (HR, part 07.08): the profile of a contract worker: details (the ID and bank account masked), clearance (induction and medical, the PPE issued), deployments, attendance, the wage that applies, approvals and history, with
// the actions the person may take: send, withdraw, cancel, amend, add the photo, record clearance and PPE (safety and HR), blacklist and lift it, print the card. Incidents come from the HSE module (19.01) when it is installed.
// P223: the tab is in the address (`tab=`), so a reload, a shared link or Back opens the same tab; the time the worker was read is shown; a reason shorter than 5 characters is said at the reason and
// nothing is sent; deleting a draft asks first; an action shows it is working and cannot be pressed twice; "Sent for approval" is said once and leaves the address; 44 px targets; the texts in en, hi and te.
const transport = browserTransport(authHeaders);
/** The time of a punch in India time (HH:MM). */
const istTime = (iso) => new Date(Date.parse(iso) + 19_800_000).toISOString().slice(11, 16);
const TABS = ['details', 'clearance', 'deployments', 'attendance', 'wages', 'history'].map((k) => [k]);
export default function WorkerPage() {
  const t = useT('hr');
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  usePageTitle(t('worker.worker'));
  const qc = useQueryClient();
  const [tab0, setTab] = useAddressTab('details');
  const tab = shownTab(tab0, TABS);
  const q = useQuery({ queryKey: ['lab', 'worker', id], queryFn: () => lab.workers.get(id), enabled: Boolean(id), retry: false });
  if (!id) return <ErrorState error={new Error('No worker was named.')} />;
  if (q.error?.status === 403) return <NoPermission what={t('printCards.workers')} permission="hr.worker.view" />;
  if (q.isPending) return <Skeleton label={t('worker.loadingTheWorker')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const w = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['lab'] });
  return (
    <section aria-labelledby="wp-title" data-testid="worker" className="hr-cls hr-workspace">
      <p className="hr-back"><Link to="/labour/workers"><Truncate text={t('worker.workersRegister')} /></Link></p>
      <header>
        <PageHeader id="wp-title" title={<>{w.name} <span className="muted small">{w.workerCode}</span></>} meta={<><StatusBadge status={(REQ_STATUS[w.status] ?? [w.status])[0]} label={w.statusLabel} /> {w.workerStatus === 'BLACKLISTED' && <StatusBadge status="OVERDUE" label={t('worker.blacklisted2')} />} {w.cleared ? <StatusBadge status="ACTIVE" label={t('worker.clearedForWork')} /> : <StatusBadge status="AT_RISK" label={t('worker.notCleared')} />} <span className="muted small" data-testid="wp-contractor">{w.contractor} · {w.tradeCode.replace(/_/g, ' ').toLowerCase()} · {w.skillLabel}</span></>} />
      </header>
      <p className="muted small hr-asof" data-testid="wp-asof">{t('worker.readAt', readAt(q.dataUpdatedAt))}</p>
      <Actions w={w} refresh={refresh} />
      <div role="tablist" className="op-tabs" aria-label={t('worker.worker')}>{TABS.map(([k]) => <button key={k} role="tab" type="button" aria-selected={tab === k} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(k)} data-testid={`wp-tab-${k}`}><Truncate text={t(`worker.tab.${k}`)} /></button>)}</div>
      {tab === 'details' && <Details w={w} refresh={refresh} />}
      {tab === 'clearance' && <Clearance w={w} refresh={refresh} />}
      {tab === 'deployments' && (w.deployments.length === 0 ? <div data-testid="wp-no-dep"><EmptyState compact title={t('worker.notDeployedYetA')} /></div> : <ul className="mdm-list" data-testid="wp-deployments">{w.deployments.map((d) => <li key={d.id}>{d.docNo}: {d.site ?? t('worker.site')}{' '}{t('worker.from', { fromDate: d.fromDate ?? '' })}{d.toDate ? ` ${t('worker.toDate', { toDate: d.toDate })}` : ''} ({t(`worker.dep.${d.status}`)})</li>)}</ul>)}
      {tab === 'attendance' && (w.punches.length === 0 ? <p className="muted">{t('worker.noPunchYet')}</p> : <ul className="mdm-list" data-testid="wp-punches">{w.punches.map((p, i) => <li key={i}>{t('worker.punchLine', { date: p.workDate, type: p.type === 'IN' ? t('worker.in') : t('worker.out'), time: istTime(p.at), result: t(`worker.result.${p.result}`) })}</li>)}</ul>)}
      {tab === 'wages' && (w.wage?.rate ? <p data-testid="wp-wage">{t('worker.theRateToPay')}{' '}<strong>{w.wage.rate.rate}</strong>{' '}{t('worker.aDay')}{w.wage.rate.source === 'CONTRACT' ? t('worker.contracted', { docNo: w.wage.rate.docNo }) : t('worker.theMinimumWage')}){w.wage.minimum ? `; ${t('worker.minimumIs', { rate: w.wage.minimum.rate })}` : ''}. <Link to="/labour/wages"><Truncate text={t('worker.wageRatesMinimumWages')} /></Link></p> : <p className="muted" data-testid="wp-wage">{t('worker.noWageRateIs')}{' '}<Link to="/labour/wages"><Truncate text={t('worker.wageRatesMinimumWages')} /></Link></p>)}
      {tab === 'history' && (
        <div data-testid="wp-history">
          <ul className="mdm-list">{w.history.approvals.map((h, i) => <li key={`a${i}`}>{h.at?.slice(0, 10)} {h.step_code ?? ''} {h.event}{h.comment ? `: ${h.comment}` : ''} ({h.actor})</li>)}{w.history.audit.map((h, i) => <li key={`u${i}`}>{h.at?.slice(0, 10)} {h.action}{h.reason ? `: ${h.reason}` : ''} ({h.by})</li>)}</ul>
          <p className="muted small">{t('worker.incidentsOfThisWorker')}</p>
        </div>
      )}
    </section>
  );
}

function Details({ w, refresh }) {
  const t = useT('hr');
  const input = useRef(null); const [state, setState] = useState(''); const [problem, setProblem] = useState('');
  const pick = async (file) => {
    if (!file) return; setProblem('');
    try {
      setState(t('worker.uploading'));
      const stored = await uploadFile(file, { transport, entity: 'lab_worker', entityId: w.rootId });
      let status = stored.scanStatus;
      for (let i = 0; i < 40 && status === 'PENDING'; i += 1) { await new Promise((r) => setTimeout(r, 500)); status = (await api.get(`/core/files/${stored.id}`)).data.scanStatus; }
      if (status !== 'CLEAN') throw new Error(t('worker.virusScan'));
      await lab.workers.photo(w.id, stored.id); setState(''); refresh();
    } catch (e) { setState(''); setProblem(e.message); }
    if (input.current) input.current.value = '';
  };
  const rows = [['name', w.name], ['contractor', w.contractor], ['trade', w.tradeCode], ['skill', SKILL_LABELS[w.skillCategory]], ['aadhaar', w.aadhaarMasked], ['mobile', w.mobile], ['age', t('worker.years', { n: w.age })], ['gender', t(`worker.gender.${w.gender}`)], ['homeState', w.homeState], ['bank', w.bankMasked ?? t('worker.none')], ['ifsc', w.ifsc], ['uan', w.uan], ['esic', w.esicIp], ['bocw', w.bocwNo], ['emergency', w.emergencyName ? `${w.emergencyName} ${w.emergencyMobile ?? ''}` : null]];
  return (
    <div data-testid="wp-details">
      <dl className="op-figures">{rows.filter(([, x]) => x != null && x !== '').map(([k, x]) => <div key={k}><dt><Truncate text={t(`worker.f.${k}`)} lines={2} /></dt><dd>{x}</dd></div>)}</dl>
      <p>{t('worker.photo')}{' '}{w.photoFileId ? <a href={`/api/v1/core/files/${w.photoFileId}/download`} target="_blank" rel="noreferrer" data-testid="wp-photo"><Truncate text={t('worker.open')} /></a> : t('worker.noneYet')}</p>
      {(w.can.edit || w.can.clear) && <div className="field"><label className="btn">{state || t('worker.addOrChangeThe')}<input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} data-testid="wp-photo-input" /></label>{problem && <p className="field-error" role="alert">{problem}</p>}</div>}
      {w.pendingRevision && <p className="mdm-banner">{t('worker.aChangeIs')}{' '}{w.pendingRevision.status === 'SUBMITTED' ? t('worker.inApproval') : t('worker.beingPrepared')}: <Link to={`/labour/workers/new?id=${w.pendingRevision.id}`}><Truncate text={t('worker.openIt')} /></Link>.</p>}
    </div>
  );
}

function Clearance({ w, refresh }) {
  const t = useT('hr');
  const [f, setF] = useState({ inductionStatus: w.inductionStatus, inductionDate: w.inductionDate ?? '', medicalStatus: w.medicalStatus, medicalValidUntil: w.medicalValidUntil ?? '' });
  const [ppe, setPpe] = useState({ item: '', issuedOn: todayIst() });
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [busy, setBusy] = useState(false);
  const run = async (fn, done) => { if (busy) return; setBusy(true); setError(null); setNote(null); try { await fn(); setNote(done); refresh(); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); } };
  return (
    <div data-testid="wp-clearance">
      <p>{t('worker.induction')}{' '}<strong>{t(`worker.cl.${w.inductionStatus}`)}</strong>{w.inductionDate ? ` on ${w.inductionDate}` : ''}{' '}{t('worker.medical')}{' '}<strong>{t(`worker.cl.${w.medicalStatus}`)}</strong>{w.medicalValidUntil ? ` until ${w.medicalValidUntil}` : ''}</p>
      {error?.form && <p className="field-error" role="alert" data-testid="wp-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="wp-note">{note}</p>}
      {w.can.clear && (
        <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); run(() => lab.workers.clearance(w.id, { inductionStatus: f.inductionStatus, inductionDate: f.inductionDate || null, medicalStatus: f.medicalStatus, medicalValidUntil: f.medicalValidUntil || null }), t('worker.clearanceRecorded')); }}>
          <Field label={t('worker.induction2')} name="inductionStatus" error={error}><select value={f.inductionStatus} onChange={(e) => setF({ ...f, inductionStatus: e.target.value })} data-testid="cl-induction">{['PENDING', 'CLEARED', 'EXPIRED'].map((k) => <option key={k} value={k}>{t(`worker.cl.${k}`)}</option>)}</select></Field>
          <Field label={t('worker.inductionDoneOn')} name="inductionDate" error={error}><input type="date" value={f.inductionDate} onChange={(e) => setF({ ...f, inductionDate: e.target.value })} data-testid="cl-induction-date" /></Field>
          <Field label={t('worker.medicalFitness')} name="medicalStatus" error={error}><select value={f.medicalStatus} onChange={(e) => setF({ ...f, medicalStatus: e.target.value })} data-testid="cl-medical">{['PENDING', 'FIT', 'UNFIT', 'EXPIRED'].map((k) => <option key={k} value={k}>{t(`worker.cl.${k}`)}</option>)}</select></Field>
          <Field label={t('worker.medicalValidUntil')} name="medicalValidUntil" error={error}><input type="date" value={f.medicalValidUntil} onChange={(e) => setF({ ...f, medicalValidUntil: e.target.value })} data-testid="cl-medical-until" /></Field>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cl-save"><Truncate text={t('worker.recordClearance')} /></button></ActionBar>
        </form>
      )}
      <h2><Truncate text={t('worker.ppeIssued')} lines={2} /></h2>
      {w.ppe.length === 0 ? <p className="muted">{t('worker.noneRecorded')}</p> : <ul className="mdm-list" data-testid="wp-ppe">{w.ppe.map((p, i) => <li key={i}>{p.item}, {p.issuedOn} ({p.by})</li>)}</ul>}
      {w.can.clear && <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); run(() => lab.workers.ppe(w.id, { item: ppe.item.trim(), issuedOn: ppe.issuedOn }), t('worker.ppeRecorded')); }}><Field label={t('worker.item')} name="item" error={error}><input value={ppe.item} onChange={(e) => setPpe({ ...ppe, item: e.target.value })} data-testid="ppe-item" /></Field><Field label={t('worker.issuedOn')} name="issuedOn" error={error}><input type="date" value={ppe.issuedOn} onChange={(e) => setPpe({ ...ppe, issuedOn: e.target.value })} /></Field><ActionBar><button type="submit" className="btn" disabled={busy} data-testid="ppe-add"><Truncate text={t('worker.recordPpe')} /></button></ActionBar></form>}
    </div>
  );
}

function Actions({ w, refresh }) {
  const t = useT('hr');
  const [mode, setMode0] = useState(null); const [reason, setReason] = useState(''); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(() => (new URLSearchParams(window.location.search).get('sent') ? t('worker.sentForApproval2') : null));
  useEffect(() => { writeParam('sent', ''); }, []);
  const setMode = (m) => { setMode0(m); setError(null); if (m) setTimeout(() => focusField('wp-f-reason'), 0); };
  const run = async (fn, done) => { if (busy) return null; setBusy(true); setError(null); setNote(null); try { const out = await fn(); setNote(done); setMode0(null); setReason(''); refresh(); return out; } catch (e) { setError(errorInfo(e)); return null; } finally { setBusy(false); } };
  const c = w.can;
  const go = () => {
    if (reason.trim().length < 5) { setError({ form: t('worker.reasonFirst'), fields: { reason: t('worker.reasonShort') } }); focusField('wp-f-reason'); return null; }
    if (mode === 'amend') return run(() => lab.workers.amend(w.id, reason.trim()), t('worker.amendDone')).then((o) => o && navigateTo(`/labour/workers/new?id=${o.id}`));
    const fn = { withdraw: () => lab.workers.withdraw(w.id, reason.trim()), cancel: () => lab.workers.cancel(w.id, reason.trim()), blacklist: () => lab.workers.blacklist(w.id, reason.trim()), unblacklist: () => lab.workers.unblacklist(w.id, reason.trim()) }[mode];
    return run(fn, t(`worker.done.${mode}`));
  };
  const remove = () => { if (!window.confirm(t('worker.deleteConfirm', { code: w.workerCode }))) return; run(() => lab.workers.remove(w.id), t('worker.deleted')).then((o) => o !== null && navigateTo('/labour/workers')); };
  return (
    <div data-testid="wp-actions">
      <div className="actions-row">
        {c.submit && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => lab.workers.submit(w.id), t('worker.sentForApproval2'))} data-testid="wp-submit"><Truncate text={t('worker.sendForApproval')} /></button>}
        {c.edit && <button type="button" className="btn" onClick={() => navigateTo(`/labour/workers/new?id=${w.id}`)} data-testid="wp-edit"><Truncate text={w.status === 'RETURNED' ? t('worker.correct') : t('worker.edit')} /></button>}
        {c.withdraw && <button type="button" className="btn" onClick={() => setMode('withdraw')} data-testid="wp-withdraw"><Truncate text={t('worker.withdraw')} /></button>}
        {c.cancel && <button type="button" className="btn" onClick={() => setMode('cancel')} data-testid="wp-cancel"><Truncate text={t('worker.cancel')} /></button>}
        {c.delete && <button type="button" className="btn" disabled={busy} onClick={remove} data-testid="wp-delete"><Truncate text={t('worker.deleteDraft')} /></button>}
        {c.amend && <button type="button" className="btn" onClick={() => setMode('amend')} data-testid="wp-amend"><Truncate text={t('worker.amend')} /></button>}
        {c.blacklist && w.workerStatus === 'ACTIVE' && <button type="button" className="btn" onClick={() => setMode('blacklist')} data-testid="wp-blacklist"><Truncate text={t('worker.blacklist')} /></button>}
        {c.blacklist && w.workerStatus === 'BLACKLISTED' && <button type="button" className="btn" onClick={() => setMode('unblacklist')} data-testid="wp-unblacklist"><Truncate text={t('worker.liftTheBlacklisting')} /></button>}
        {c.print && w.status === 'APPROVED' && w.workerStatus === 'ACTIVE' && <button type="button" className="btn" onClick={() => navigateTo(`/labour/cards?ids=${w.id}`)} data-testid="wp-card"><Truncate text={t('worker.labourIdCard')} /></button>}
        {c.print && <a className="btn" href={`/api/v1/hr/workers/${w.id}/print`} target="_blank" rel="noreferrer" data-testid="wp-print"><Truncate text={t('worker.print')} /></a>}
      </div>
      {w.blacklistReason && <p className="field-error" data-testid="wp-blacklisted">{t('worker.blacklisted', { blacklistReason: w.blacklistReason ?? '' })}</p>}
      {mode && <form className="mdm-panel" noValidate aria-label={t(`worker.mode.${mode}`)} onSubmit={(e) => { e.preventDefault(); go(); }} data-testid="wp-reason-form"><p><strong>{t(`worker.mode.${mode}`)}</strong></p>{error?.form && <p className="field-error" role="alert" data-testid="wp-reason-error">{error.form}</p>}<Field label={t('worker.reasonRequired')} name="reason" error={error}><textarea id="wp-f-reason" rows="2" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="wp-reason" /></Field><ActionBar><button type="button" className="btn" onClick={() => setMode(null)}><Truncate text={t('worker.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="wp-reason-go"><Truncate text={busy ? t('worker.working') : t('worker.confirm')} /></button></ActionBar></form>}
      {note && <p role="status" className="mdm-banner" data-testid="wp-note-top">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}
