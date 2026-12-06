import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DiscussionTab, TimelineTab } from '../../platform/collab/CollabTabs.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { api } from '../../platform/api/index.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CONSTITUTIONS, DOC_TYPES, PARTNER_ROLES, PARTNER_STATUS, partners } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import './PartnerPage.css';

// Partner 360 (Administration, part 06.04): one business partner. The header: code, status, roles, steward, payments (held or free, and why) and the actions the person may take on this status: send a prospect for
// approval or edit it, put on hold or release, make inactive, ask to blacklist or lift it, ask for a bank change. Tabs: Details · GST registrations (verify) · Bank accounts (masked; finance may show the full number,
// logged; a change is confirmed by the partner and approved) · Documents (expiry, verification by a second person) · Contacts and addresses · TDS · Activity (what other modules hold, history) · Approvals ·
// Timeline · Discussion.
// P170: the open tab is in the address (a reload, a link or Back opens the same tab); the figures that decide whether the partner can be paid and chosen (payments, documents, whether it can be chosen
// for an order) come first, each with what it counts, the time they were read, and a link to the tab whose rows make it up; a partner with no document on file says so rather than a zero; a reason is
// checked on the page with an error summary that links to it; 44 px targets.
const TAB_KEYS = ['details', 'gstins', 'banks', 'documents', 'contacts', 'tds', 'activity', 'approvals', 'timeline', 'discussion'];
/** The tab of the address; anything else opens Details. */
export const tabOf = (search) => { const k = new URLSearchParams(search).get('tab'); return TAB_KEYS.includes(k) ? k : 'details'; };
/** The figures of a partner from its own rows, so each one reconciles with the tab that lists them. `null` means there is nothing to count (no document on file). */
export function figuresOf(p) {
  const withExpiry = p.documents.filter((d) => d.validUntil);
  return { held: p.payment.held, expired: withExpiry.length ? p.documents.filter((d) => d.state === 'EXPIRED').length : null, due: withExpiry.length ? p.documents.filter((d) => d.state === 'DUE').length : null, documents: p.documents.length, gstins: p.gstins.length, banks: p.banks.filter((b) => b.status === 'ACTIVE').length };
}
/** The reason of a status action: at least 5 characters, 10 to ask for or lift a blacklist. */
export const reasonProblem = (mode, reason, t) => ((reason ?? '').trim().length < (mode === 'BLACKLIST' || mode === 'LIFT' ? 10 : 5) ? t(mode === 'BLACKLIST' || mode === 'LIFT' ? 'partner.err.reason10' : 'partner.err.reason5') : null);
const DOC_STATE = { EXPIRED: 'OVERDUE', DUE: 'AT_RISK', VALID: 'ACTIVE', NO_EXPIRY: 'ACTIVE' };
const roleLabel = (r) => PARTNER_ROLES.find(([k]) => k === r)?.[1] ?? r;
export default function PartnerPage() {
  const t = useT('mdm');
  const sp = new URLSearchParams(window.location.search);
  const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['mdm', 'partner', id], queryFn: () => partners.get(id), enabled: Boolean(id), retry: false });
  usePageTitle(q.data ? `${q.data.code} ${q.data.legalName}` : t('partner.partner360'));
  const [tab, setTab0] = useState(() => tabOf(window.location.search));
  // the tab follows into the address (replaceState: Back still leaves the partner); Back from another page brings the tab back
  const setTab = (k) => { setTab0(k); const u = new URLSearchParams(window.location.search); if (k === 'details') u.delete('tab'); else u.set('tab', k); window.history.replaceState(window.history.state, '', `${window.location.pathname}?${u}`); };
  useEffect(() => { const back = () => setTab0(tabOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const TABS = TAB_KEYS.map((k) => [k, t(`partner.tab.${k}`)]);
  if (!id) return <ErrorState title={t('partner.noPartnerChosen')} error={{ message: t('partner.openFromList') }} />;
  if (q.error?.status === 403) return <NoPermission what={t('partner.what')} permission="mdm.record.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('partner.loadingThePartner')} rows={6} />;
  const p = q.data;
  const fig = figuresOf(p);
  const go = (k) => (e) => { e.preventDefault(); setTab(k); document.getElementById(`pp-tab-${k}`)?.scrollIntoView({ block: 'nearest' }); };
  const onKey = (e) => { const i = TABS.findIndex(([k]) => k === tab); const n = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null; if (n) { e.preventDefault(); setTab(n[0]); document.getElementById(`pp-tab-${n[0]}`)?.focus(); } };
  return (
    <section aria-labelledby="pp-title" data-testid="partner-page" className="pp-page">
      <p className="pp-back"><Link to="/admin/partners">{t('partner.businessPartners')}</Link></p>
      {sp.get('sent') && <p className="mdm-banner" role="status" data-testid="pp-sent">{t('partner.sentForApprovalThe')}{' '}{p.stewardRole === 'PROCMGR' ? t('partner.procurement') : t('partner.commercial')}{' '}{t('partner.managerThenTheAccounts')}</p>}
      {sp.get('saved') && p.status === 'PROSPECT' && <p className="mdm-banner" role="status">{t('partner.savedAsAProspect')}</p>}
      <header className="op-header">
        <PageHeader id="pp-title" title={<>{p.code} · {p.legalName}</>} status={<StatusBadge status={PARTNER_STATUS[p.status][0]} label={PARTNER_STATUS[p.status][1]} />} />
        <dl className="op-figures pp-figures" data-testid="pp-figures">
          <div className="pp-decide"><dt>{t('partner.payments')}</dt><dd data-testid="pp-payment">{p.payment.held ? <StatusBadge status="ON_HOLD" label={p.payment.until ? t('partner.onHoldUntil', { date: formatDate(p.payment.until) }) : t('partner.onHold')} /> : t('partner.free')}{p.payment.held && <div className="muted small">{p.payment.reason}</div>}</dd></div>
          <div className="pp-decide"><dt>{t('partner.documents')}</dt><dd data-testid="pp-docs-figure"><a href={`?id=${p.id}&tab=documents`} onClick={go('documents')} data-testid="pp-docs-link">{fig.expired ? <StatusBadge status="OVERDUE" label={t('partner.nExpired', { n: fig.expired })} /> : fig.due ? <StatusBadge status="AT_RISK" label={t('partner.nExpiring', { n: fig.due })} /> : fig.documents ? t('partner.nOnFile', { n: fig.documents }) : t('partner.noDocumentOnFile')}</a></dd></div>
          {p.status === 'BLACKLISTED' && <div className="pp-decide"><dt>{t('partner.blacklisted')}</dt><dd>{p.blacklistReason}{p.blacklistUntil ? ` ${t('partner.untilDate', { date: formatDate(p.blacklistUntil) })}` : ''}</dd></div>}
          <div><dt>{t('partner.roles')}</dt><dd data-testid="pp-roles">{p.roles.map(roleLabel).join(', ')}</dd></div><div><dt>{t('partner.constitution')}</dt><dd>{CONSTITUTIONS.find(([k]) => k === p.constitution)?.[1]}</dd></div><div><dt>{t('partner.pan')}</dt><dd data-testid="pp-pan">{p.pan ?? '—'}</dd></div>
          <div><dt>{t('partner.steward')}</dt><dd>{p.stewardRole === 'PROCMGR' ? t('partner.procurement2') : t('partner.commercial2')}</dd></div>
        </dl>
        <p className="muted small" data-testid="pp-asof">{t('partner.asOf', { at: formatDateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
        <Actions p={p} />
      </header>
      <div role="tablist" aria-label={t('partner.partnerSections')} className="op-tabs" onKeyDown={onKey}>{TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`pp-tab-${k}`} aria-selected={tab === k} aria-controls={`pp-panel-${k}`} tabIndex={tab === k ? 0 : -1} className={`op-tab${tab === k ? ' is-active' : ''}`} onClick={() => setTab(k)} data-testid={`pp-tab-${k}`}>{l}</button>)}</div>
      <div role="tabpanel" id={`pp-panel-${tab}`} aria-labelledby={`pp-tab-${tab}`} className="op-panel" tabIndex={0}>
        {tab === 'details' && <dl className="kv-list">{[['legalName', p.legalName], ['tradeName', p.tradeName], ['constitution', CONSTITUTIONS.find(([k]) => k === p.constitution)?.[1]], ['pan', p.pan], ['msme', p.msmeNo ? `${p.msmeNo} · ${p.msmeCategory?.toLowerCase()}` : null], ['cin', p.cin], ['categories', p.categories.join(', ')], ['regions', p.regions.join(', ')], ['requestedBy', p.requestedBy], ['activeSince', p.activatedAt ? formatDateTime(p.activatedAt) : null], ['statusReason', p.statusReason]].map(([k, x]) => <div className="kv" key={k}><dt>{t(`partner.d.${k}`)}</dt><dd>{x || '—'}</dd></div>)}</dl>}
        {tab === 'gstins' && <Gstins p={p} />}
        {tab === 'banks' && <Banks p={p} />}
        {tab === 'documents' && <Documents p={p} />}
        {tab === 'contacts' && <><h3>{t('partner.contacts')}</h3><ul className="mdm-list">{p.contacts.map((c) => <li key={c.id}>{c.name}{c.designation ? `, ${c.designation}` : ''} · {c.mobile ?? '—'} · {c.email ?? '—'}{c.isPrimary ? " " + t('partner.primary') : ''}</li>)}</ul><h3>{t('partner.addresses')}</h3><ul className="mdm-list">{p.addresses.map((a) => <li key={a.id}><strong>{a.type.toLowerCase()}</strong>: {a.address}{a.city ? `, ${a.city}` : ''}, {a.state}{a.pin ? ` ${a.pin}` : ''}</li>)}</ul></>}
        {tab === 'tds' && <Tds p={p} />}
        {tab === 'activity' && <Activity p={p} fig={fig} go={go} />}
        {tab === 'approvals' && <Approvals p={p} />}
        {tab === 'timeline' && <TimelineTab entity="mdm_partner" id={p.id} />}
        {tab === 'discussion' && <DiscussionTab entity="mdm_partner" id={p.id} />}
      </div>
    </section>
  );
}

function useRun(p) {
  const qc = useQueryClient();
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const run = async (fn, done) => { setError(null); setNote(null); try { const out = await fn(); if (done) setNote(typeof done === 'function' ? done(out) : done); qc.invalidateQueries({ queryKey: ['mdm', 'partner', p.id] }); return out; } catch (e) { setError(errorInfo(e)); return null; } };
  return { run, error, note, setNote };
}

function Actions({ p }) {
  const t = useT('mdm');
  const { run, error, note } = useRun(p);
  const [mode, setMode] = useState(null);
  const [f, setF] = useState({});
  const [problem, setProblem] = useState(null);
  const st = (action) => run(() => partners.setStatus(p.id, { action, reason: f.reason.trim(), version: p.rowVersion }), t('partner.saved')).then((o) => o && setMode(null));
  const open = (m, more = {}) => { setProblem(null); setF({ reason: '', ...more }); setMode(m); };
  const send = (e) => {
    e.preventDefault();
    const wrong = reasonProblem(mode, f.reason, t);
    setProblem(wrong);
    if (wrong) { document.getElementById('f-reason')?.focus(); return; }
    if (mode === 'BLACKLIST' || mode === 'LIFT') run(() => partners.blacklist(p.id, { action: mode === 'LIFT' ? 'LIFT_BLACKLIST' : 'BLACKLIST', reason: f.reason.trim(), until: f.until || null }), t('partner.sentToDirector')).then((o) => o && setMode(null)); else st(mode);
  };
  const fields = { ...(mode ? error?.fields ?? {} : {}), ...(problem ? { reason: problem } : {}) };
  const formError = problem ? { form: t('partner.correct') } : mode && error ? { form: error.form, correlationId: error.correlationId } : null;
  return (
    <div data-testid="pp-actions">
      <div className="actions-row">
        {p.status === 'PROSPECT' && p.canEdit && <><button type="button" className="btn btn-primary" onClick={() => run(() => partners.submit(p.id), t('partner.sentForApprovalNote'))} data-testid="pp-submit">{t('partner.sendForApproval')}</button><button type="button" className="btn" onClick={() => navigateTo(`/admin/partners/new?id=${p.id}`)}>{t('partner.edit')}</button></>}
        {p.status === 'PENDING' && p.canEdit && <button type="button" className="btn" onClick={() => navigateTo(`/admin/partners/new?id=${p.id}`)}>{t('partner.correctIfReturned')}</button>}
        {p.canHold && p.status === 'ACTIVE' && <button type="button" className="btn" onClick={() => open('HOLD')} data-testid="pp-hold">{t('partner.putOnHold')}</button>}
        {p.canHold && p.status === 'ON_HOLD' && <button type="button" className="btn" onClick={() => open('RELEASE')} data-testid="pp-release">{t('partner.releaseTheHold')}</button>}
        {p.canEdit && p.status === 'ACTIVE' && <button type="button" className="btn" onClick={() => open('INACTIVATE')}>{t('partner.makeInactive')}</button>}
        {p.canEdit && p.status === 'INACTIVE' && <button type="button" className="btn" onClick={() => open('REACTIVATE')}>{t('partner.makeActiveAgain')}</button>}
        {p.canBlacklist && ['ACTIVE', 'ON_HOLD', 'INACTIVE'].includes(p.status) && <button type="button" className="btn" onClick={() => open('BLACKLIST', { until: '' })} data-testid="pp-blacklist">{t('partner.askToBlacklist')}</button>}
        {p.canBlacklist && p.status === 'BLACKLISTED' && <button type="button" className="btn" onClick={() => open('LIFT')}>{t('partner.askToLiftThe')}</button>}
      </div>
      {mode && <form className="mdm-panel" onSubmit={send} noValidate data-testid="pp-action-form">
        <ErrorSummary formError={formError} errors={fields} labelOf={(k) => (k === 'until' ? t('partner.untilEmptyNoEnd') : t('partner.reasonRequired'))} />
        <Field label={t('partner.reasonRequired')} name="reason" error={{ fields }} hint={t(mode === 'BLACKLIST' || mode === 'LIFT' ? 'partner.err.reason10' : 'partner.err.reason5')}><textarea id="f-reason" rows="2" required maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} data-testid="pp-reason" /></Field>
        {mode === 'BLACKLIST' && <Field label={t('partner.untilEmptyNoEnd')} name="until" error={{ fields }}><input id="f-until" type="date" value={f.until} onChange={(e) => setF({ ...f, until: e.target.value })} /></Field>}
        <div className="actions"><button type="button" className="btn" onClick={() => { setProblem(null); setMode(null); }}>{t('partner.cancel')}</button><button type="submit" className="btn btn-primary" data-testid="pp-action-go">{mode === 'BLACKLIST' || mode === 'LIFT' ? t('partner.sendForApproval') : t('partner.confirm')}</button></div></form>}
      {note && <p role="status" className="mdm-banner" data-testid="pp-note">{note}</p>}
      {error?.form && !mode && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Gstins({ p }) {
  const t = useT('mdm');
  const { run, error } = useRun(p);
  const [g, setG] = useState({ stateCode: '', gstin: '' });
  return (
    <div data-testid="pp-gstins">
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('partner.gstRegistrations')}><table className="grid"><thead><tr><th>{t('partner.state')}</th><th>{t('partner.gstin')}</th><th>{t('partner.status')}</th><th>{t('partner.verified')}</th><th><span className="sr-only">{t('partner.actions')}</span></th></tr></thead>
        <tbody>{p.gstins.map((x) => <tr key={x.id}><th scope="row" data-label="State">{x.state}</th><td data-label="GSTIN">{x.gstin}</td><td data-label="Status">{x.status.toLowerCase()}</td><td data-label="Verified">{x.verifySource === 'API' ? `on the portal by ${x.verifiedBy}, ${formatDate(x.verifiedAt)}` : t('partner.formatAndCheckCharacter')}</td>
          <td>{p.canVerify && x.verifySource !== 'API' && <button type="button" className="btn btn-small" onClick={() => { if (window.confirm(`Did you check ${x.gstin} on the GST portal and find it active?`)) run(() => partners.verifyGstin(p.id, { gstinId: x.id, checkedOnPortal: true })); }} data-testid="pp-gst-verify">{t('partner.verifiedOnThePortal')}</button>}</td></tr>)}</tbody></table></div>
      {p.gstins.length === 0 && <p className="muted">{t('partner.noGstRegistration')}</p>}
      {p.canEdit && ['ACTIVE', 'ON_HOLD'].includes(p.status) && <form className="actions-row" onSubmit={(e) => { e.preventDefault(); run(() => partners.addGstin(p.id, g)).then((o) => o && setG({ stateCode: '', gstin: '' })); }}><Field label={t('partner.stateCode')} name="stateCode" error={error}><input value={g.stateCode} maxLength={3} onChange={(e) => setG({ ...g, stateCode: e.target.value.toUpperCase() })} /></Field><Field label={t('partner.gstin')} name="gstin" error={error}><input value={g.gstin} maxLength={15} onChange={(e) => setG({ ...g, gstin: e.target.value.toUpperCase() })} /></Field><button type="submit" className="btn btn-small">{t('partner.add')}</button></form>}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
    </div>
  );
}

function Banks({ p }) {
  const t = useT('mdm');
  const { run, error, note } = useRun(p);
  const [shown, setShown] = useState({});
  const [req, setReq] = useState(null);
  const [conf, setConf] = useState({ code: '', spokeTo: '', number: '', note: '' });
  const pending = p.banks.find((b) => b.status === 'PENDING_CONFIRMATION');
  return (
    <div data-testid="pp-banks">
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('partner.bankAccounts')}><table className="grid"><thead><tr><th>{t('partner.account')}</th><th>{t('partner.ifscBank')}</th><th>{t('partner.name')}</th><th>{t('partner.status')}</th><th>{t('partner.verified')}</th><th><span className="sr-only">{t('partner.actions')}</span></th></tr></thead>
        <tbody>{p.banks.map((b) => <tr key={b.id} data-testid="pp-bank"><th scope="row" data-label="Account" className="num">{shown[b.id] ?? b.account}</th><td data-label="IFSC">{b.ifsc}{b.bankName ? <div className="muted small">{b.bankName}, {b.branch}</div> : null}</td><td data-label="Name">{b.accountName}</td>
          <td data-label="Status">{b.status.toLowerCase().replace(/_/g, ' ')}{b.coolingOffUntil && b.status === 'ACTIVE' && b.coolingOffUntil > new Date().toISOString() ? <div className="muted small">{t('partner.coolingOffUntil', { coolingOffUntil: formatDateTime(b.coolingOffUntil) })}</div> : null}</td>
          <td data-label="Verified">{b.verifyMethod ? `${b.verifyMethod.toLowerCase()}${b.verifyNote ? `: ${b.verifyNote}` : ''}` : b.verified.toLowerCase()}</td>
          <td>{p.canSeeBank && !shown[b.id] && <button type="button" className="btn btn-small" onClick={async () => { const o = await run(() => partners.revealBank(p.id, b.id)); if (o) setShown({ ...shown, [b.id]: o.accountNo }); }} data-testid="pp-bank-show">{t('partner.showLogged')}</button>}</td></tr>)}</tbody></table></div>
      {p.banks.length === 0 && <p className="muted">{t('partner.noBankAccount')}</p>}
      {pending && p.canRequestBank && <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); run(() => partners.confirmBank(p.id, pending.id, conf.code ? { code: conf.code } : { callback: { spokeTo: conf.spokeTo, number: conf.number, note: conf.note } }), 'Confirmed and sent to the accounts manager and the CFO.'); }} data-testid="pp-confirm">
        <h3>{t('partner.confirmTheChangeTo', { last4: pending.last4 ?? '' })}</h3>
        <p className="muted small">{t('partner.askThePartnerS')}</p>
        <Field label={t('partner.codeFromThePartner')} name="code" error={error}><input inputMode="numeric" maxLength={6} value={conf.code} onChange={(e) => setConf({ ...conf, code: e.target.value })} data-testid="pp-code" /></Field>
        <details><summary>{t('partner.noCodeNoteA')}</summary><Field label={t('partner.spokeTo')} name="spokeTo" error={error}><input value={conf.spokeTo} onChange={(e) => setConf({ ...conf, spokeTo: e.target.value })} /></Field><Field label={t('partner.registeredNumberCalled')} name="number" error={error}><input inputMode="tel" value={conf.number} onChange={(e) => setConf({ ...conf, number: e.target.value })} /></Field><Field label={t('partner.whatWasConfirmed')} name="note" error={error}><input value={conf.note} onChange={(e) => setConf({ ...conf, note: e.target.value })} /></Field></details>
        <button type="submit" className="btn btn-primary" data-testid="pp-confirm-go">{t('partner.confirm')}</button></form>}
      {p.canRequestBank && ['ACTIVE', 'ON_HOLD'].includes(p.status) && !p.banks.some((b) => ['PENDING_CONFIRMATION', 'PENDING_APPROVAL'].includes(b.status)) && (req ? <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); run(() => partners.requestBank(p.id, req), (o) => (o.confirmation.sent ? `Payments are on hold. A code was sent to ${o.confirmation.to}: enter it below.` : `Payments are on hold. ${o.confirmation.message}`)).then((o) => o && setReq(null)); }} data-testid="pp-bank-form">
        <Field label={t('partner.newAccountNumber')} name="accountNo" error={error}><input inputMode="numeric" autoComplete="off" value={req.accountNo} onChange={(e) => setReq({ ...req, accountNo: e.target.value })} data-testid="pp-new-acct" /></Field>
        <Field label={t('partner.ifsc')} name="ifsc" error={error}><input maxLength={11} value={req.ifsc} onChange={(e) => setReq({ ...req, ifsc: e.target.value.toUpperCase() })} data-testid="pp-new-ifsc" /></Field>
        <Field label={t('partner.nameOnTheAccount')} name="accountName" error={error}><input value={req.accountName} onChange={(e) => setReq({ ...req, accountName: e.target.value })} data-testid="pp-new-name" /></Field>
        <Field label={t('partner.whyRequired')} name="reason" error={error}><textarea rows="2" required minLength={10} value={req.reason} onChange={(e) => setReq({ ...req, reason: e.target.value })} data-testid="pp-new-why" /></Field>
        <p className="muted small">{t('partner.paymentsToThisPartner')}</p>
        <div className="actions"><button type="button" className="btn" onClick={() => setReq(null)}>{t('partner.cancel')}</button><button type="submit" className="btn btn-primary" data-testid="pp-new-go">{t('partner.askForTheChange')}</button></div></form>
        : <button type="button" className="btn" onClick={() => setReq({ accountNo: '', ifsc: '', accountName: p.legalName, reason: '' })} data-testid="pp-bank-change">{t('partner.askForABank')}</button>)}
      {note && <p role="status" className="mdm-banner" data-testid="pp-bank-note">{note}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="pp-bank-error">{error.form}</p>}
      <h3>{t('partner.cancelledChequeAndOther')}</h3>
      <AttachmentList entity="mdm_partner" entityId={p.id} canEdit={p.canEdit || p.canVerify} />{(p.canEdit || p.canRequestBank) && <FileUploader entity="mdm_partner" entityId={p.id} />}
    </div>
  );
}

function Documents({ p }) {
  const { run, error } = useRun(p);
  const [d, setD] = useState(null);
  return (
    <div data-testid="pp-documents">
      <div className="table-wrap" tabIndex={0} role="region" aria-label={translate('mdm', 'partner.complianceDocuments')}><table className="grid"><thead><tr><th>{translate('mdm', 'partner.document')}</th><th>{translate('mdm', 'partner.number')}</th><th>{translate('mdm', 'partner.valid')}</th><th>{translate('mdm', 'partner.state')}</th><th>{translate('mdm', 'partner.verified')}</th><th><span className="sr-only">{translate('mdm', 'partner.actions')}</span></th></tr></thead>
        <tbody>{p.documents.map((x) => <tr key={x.id} className={x.state === 'EXPIRED' ? 'is-overdue' : x.state === 'DUE' ? 'is-soon' : ''} data-testid="pp-doc"><th scope="row" data-label="Document">{x.typeLabel}</th><td data-label="Number">{x.number ?? '—'}</td><td data-label="Valid">{x.validFrom ? formatDate(x.validFrom) : '—'}{' '}{translate('mdm', 'partner.to')}{' '}{x.validUntil ? formatDate(x.validUntil) : translate('mdm', 'partner.noExpiry')}</td>
          <td data-label="State"><StatusBadge status={DOC_STATE[x.state]} label={translate('mdm', `partner.docState.${x.state}`)} /></td><td data-label="Verified">{x.verifiedBy ? `${x.verifiedBy}, ${formatDate(x.verifiedAt)}` : '—'}</td>
          <td>{p.canVerify && !x.verifiedBy && <button type="button" className="btn btn-small" onClick={() => run(() => partners.verifyDocument(p.id, x.id))} data-testid="pp-doc-verify">{translate('mdm', 'partner.verify')}</button>}</td></tr>)}</tbody></table></div>
      {p.documents.length === 0 && <p className="muted">{translate('mdm', 'partner.noComplianceDocumentYet')}</p>}
      {(p.canEdit || p.canVerify) && (d ? <form className="mdm-panel mdm-fields" onSubmit={(e) => { e.preventDefault(); run(() => partners.addDocument(p.id, { docType: d.docType, docNo: d.docNo || null, validFrom: d.validFrom || null, validUntil: d.validUntil || null })).then((o) => o && setD(null)); }} data-testid="pp-doc-form">
        <Field label={translate('mdm', 'partner.document')} name="docType" error={error}><select value={d.docType} onChange={(e) => setD({ ...d, docType: e.target.value })} data-testid="pp-doc-type">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={translate('mdm', 'partner.number')} name="docNo" error={error}><input value={d.docNo} onChange={(e) => setD({ ...d, docNo: e.target.value })} /></Field>
        <Field label={translate('mdm', 'partner.validFrom')} name="validFrom" error={error}><input type="date" value={d.validFrom} onChange={(e) => setD({ ...d, validFrom: e.target.value })} /></Field>
        <Field label={translate('mdm', 'partner.validUntil')} name="validUntil" error={error}><input type="date" value={d.validUntil} onChange={(e) => setD({ ...d, validUntil: e.target.value })} data-testid="pp-doc-until" /></Field>
        <div className="actions"><button type="button" className="btn" onClick={() => setD(null)}>{translate('mdm', 'partner.cancel')}</button><button type="submit" className="btn btn-primary" data-testid="pp-doc-save">{translate('mdm', 'partner.add')}</button></div></form>
        : <button type="button" className="btn" onClick={() => setD({ docType: 'GST_CERTIFICATE', docNo: '', validFrom: '', validUntil: '' })} data-testid="pp-doc-add">{translate('mdm', 'partner.addADocument')}</button>)}
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      <p className="muted small">{translate('mdm', 'partner.attachTheScannedDocument')}</p>
    </div>
  );
}

function Tds({ p }) {
  const tt = useT('mdm');
  const { run, error, note } = useRun(p);
  const [rows, setRows] = useState(p.tds.map((t) => ({ section: t.section, ldcNo: t.ldcNo ?? '', ldcRate: t.ldcRate ?? '', ldcLimit: t.ldcLimit ?? '', validFrom: t.validFrom ?? '', validUntil: t.validUntil ?? '' })));
  return (
    <div data-testid="pp-tds">
      <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('partner.tds')}><table className="grid"><thead><tr><th>{tt('partner.section')}</th><th>{tt('partner.lowerDeductionCertificate')}</th><th className="num">{tt('partner.rate')}</th><th className="num">{tt('partner.limit')}</th><th>{tt('partner.valid')}</th></tr></thead>
        <tbody>{rows.map((t, i) => <tr key={i}><th scope="row" data-label="Section">{p.canVerify ? <input aria-label={tt('partner.section')} value={t.section} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, section: e.target.value } : x)))} /> : t.section}</th>
          <td data-label="Certificate">{p.canVerify ? <input aria-label={tt('partner.certificateNumber')} value={t.ldcNo} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ldcNo: e.target.value } : x)))} /> : t.ldcNo || '—'}</td>
          <td className="num" data-label="Rate">{p.canVerify ? <input aria-label={tt('partner.rate2')} inputMode="decimal" value={t.ldcRate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ldcRate: e.target.value } : x)))} /> : t.ldcRate || '—'}</td>
          <td className="num" data-label="Limit">{p.canVerify ? <input aria-label={tt('partner.limit2')} inputMode="decimal" value={t.ldcLimit} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, ldcLimit: e.target.value } : x)))} /> : t.ldcLimit || '—'}</td>
          <td data-label="Valid">{p.canVerify ? <><input aria-label={tt('partner.validFrom')} type="date" value={t.validFrom} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, validFrom: e.target.value } : x)))} /><input aria-label={tt('partner.validUntil')} type="date" value={t.validUntil} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, validUntil: e.target.value } : x)))} /></> : `${t.validFrom || '—'} to ${t.validUntil || '—'}`}</td></tr>)}</tbody></table></div>
      {p.canVerify && <div className="actions-row"><button type="button" className="btn btn-small" onClick={() => setRows([...rows, { section: '', ldcNo: '', ldcRate: '', ldcLimit: '', validFrom: '', validUntil: '' }])}>{tt('partner.addASection')}</button><button type="button" className="btn btn-primary btn-small" onClick={() => run(() => partners.setTds(p.id, { tds: rows.filter((t) => t.section).map((t) => ({ section: t.section, ldcNo: t.ldcNo || null, ldcRate: t.ldcRate || null, ldcLimit: t.ldcLimit || null, validFrom: t.validFrom || null, validUntil: t.validUntil || null })) }), 'Saved.')} data-testid="pp-tds-save">{tt('partner.saveTds')}</button></div>}
      {note && <p role="status">{note}</p>}{error?.form && <p className="field-error" role="alert">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
    </div>
  );
}

function Activity({ p, fig, go }) {
  const t = useT('mdm');
  const q = useQuery({ queryKey: ['mdm', 'partner', p.id, 'summary'], queryFn: () => partners.summary(p.id), retry: false });
  if (q.isPending) return <Skeleton label={t('partner.loadingTheActivity')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const s = q.data;
  // the decision figures first: payments, then expired and expiring documents (each links to the rows it counts), then what is on file
  const tiles = [
    { key: 'payments', value: fig.held ? t('partner.onHold') : t('partner.free'), def: t('partner.def.payments') },
    { key: 'expired', value: fig.expired, def: t('partner.def.expired'), tab: 'documents' },
    { key: 'due', value: fig.due, def: t('partner.def.due'), tab: 'documents' },
    { key: 'banks', value: fig.banks, def: t('partner.def.banks'), tab: 'banks' },
    { key: 'gstins', value: fig.gstins, def: t('partner.def.gstins'), tab: 'gstins' },
  ];
  return (
    <div data-testid="pp-activity">
      <p className="muted small" data-testid="pp-activity-asof">{t('partner.asOf', { at: formatDateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p>
      <dl className="pp-tiles">{tiles.map((x) => <div key={x.key} className="pp-tile" data-testid={`pp-tile-${x.key}`}>
        <dt>{t(`partner.tile.${x.key}`)}</dt>
        <dd className="pp-tile-value num" data-testid={`pp-tile-${x.key}-value`}>{x.value == null ? <span className="muted">{t('partner.noDocumentOnFile')}</span> : x.value}</dd>
        <dd className="muted small">{x.def}{x.tab && <><br /><a href={`?id=${p.id}&tab=${x.tab}`} onClick={go(x.tab)} data-testid={`pp-tile-${x.key}-open`}>{t('partner.seeRows')}</a></>}</dd></div>)}</dl>
      <p data-testid="pp-selectable">{s.selectable.selectable ? t('partner.canBeChosenFor') : <strong>{t('partner.cannotBeChosenFor', { v: s.selectable.reasons.join('; ') })}.</strong>}</p>
      {s.modules.length ? <ul className="mdm-list">{s.modules.map((m) => <li key={`${m.source}${m.label}`}>{m.source}: {m.route ? <Link to={m.route}>{m.label}</Link> : m.label} {m.value}</li>)}</ul> : <p className="muted" data-testid="pp-modules-none">{t('partner.modulesNone')}</p>}
      <h3>{t('partner.history')}</h3>{s.history.length ? <ul className="mdm-list">{s.history.map((h, i) => <li key={i}>{formatDateTime(h.at)} · {h.action.replace(/_/g, ' ')} · {h.by}{h.reason ? `: ${h.reason}` : ''}</li>)}</ul> : <p className="muted">{t('partner.noHistory')}</p>}
    </div>
  );
}

function Approvals({ p }) {
  const t = useT('mdm');
  const ids = [p.instanceId, ...p.banks.map((b) => b.instanceId), ...p.statusRequests.map((s) => s.instanceId)].filter(Boolean);
  const q = useQuery({ queryKey: ['workflow', 'instances', ids], queryFn: async () => Promise.all(ids.map(async (i) => (await api.get(`/workflow/instances/${i}`)).data)), enabled: ids.length > 0, retry: false });
  if (!ids.length) return <p className="muted">{t('partner.nothingSentForApproval')}</p>;
  if (q.isPending) return <Skeleton label={t('partner.loadingTheApprovals')} rows={2} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return <ul className="mdm-list" data-testid="pp-approvals">{q.data.map((i) => <li key={i.id}><strong>{i.docTypeLabel ?? i.docType}</strong> · {String(i.status).toLowerCase()}{' '}{t('partner.sentBy', { submittedBy: i.submittedBy ?? '' })}{i.submittedAt ? ` on ${formatDateTime(i.submittedAt)}` : ''}{(i.history ?? []).length ? <ol>{i.history.map((h, k) => <li key={k}>{formatDateTime(h.at ?? h.createdAt)} · {String(h.event ?? h.action ?? '').toLowerCase().replace(/_/g, ' ')} · {h.actor ?? h.by ?? ''}{h.comment ? `: ${h.comment}` : ''}</li>)}</ol> : null}</li>)}<li><Link to="/approvals">{t('partner.openMyApprovals')}</Link></li></ul>;
}
