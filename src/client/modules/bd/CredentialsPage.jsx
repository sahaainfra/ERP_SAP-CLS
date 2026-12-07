import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CRED_TYPES, SECTORS, aw, inr } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkCredential } from './checks.js';
import { AsOf, FormSummary, writeParam } from './cls.js';

// Credentials Library (business development, part 08.03, FR-01): the work orders, completion certificates, audited financials, machinery and CVs of key people the company qualifies with, kept once with their files and linked to every tender that uses them.
// A credential past its validity is not linked until it is renewed.
// P280: each row opens its credential (before, the table gave no way to open one on a computer: only the phone's cards did); the list's search, sort, page and filters and the credential shown (`cred=`) are in the address (a reload, a shared link and Back show the same); what is wrong with a new credential (a
// title of at least 3 characters, a value from 0, valid until not before its completion, at most 20 tags of 40 characters) is said in a summary before anything is sent, each line moving to its
// field, with the server's refusals, and what was typed stays; one save at a time, the button saying it is working; "Read on …" (India time); the tenders' links only for a person who may open
// them; 44 px targets.
const blank = { type: 'COMPLETION_CERTIFICATE', title: '', clientName: '', sector: '', value: '', completionDate: '', validUntil: '', tags: '' };
const IDS = { type: 'cr-f-type', title: 'cr-f-title', clientName: 'cr-f-client', sector: 'cr-f-sector', value: 'cr-f-value', completionDate: 'cr-f-completed', validUntil: 'cr-f-valid', tags: 'cr-f-tags' };
const credOf = () => Number(new URLSearchParams(window.location.search).get('cred')) || null;
export default function CredentialsPage() {
  const t = useT('bd');
  usePageTitle(t('cr.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const can = perms.includes('bd.credential.manage');
  const [adding, setAdding] = useState(false); const [v, setV] = useState(blank); const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [open, setOpen0] = useState(credOf);
  const [busy, setBusy] = useState(false); const busyRef = useRef(false);
  useEffect(() => { const back = () => setOpen0(credOf()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setOpen = (id) => { setOpen0(id); writeParam('cred', id ? String(id) : ''); };
  const q = useQuery({ queryKey: ['bd', 'credential', open], queryFn: () => aw.credential(open), enabled: Boolean(open), retry: false });
  const labels = { type: t('cr.type'), title: t('dc.title'), clientName: t('lead.client'), sector: t('lead.sector'), value: t('cr.value'), completionDate: t('cr.completed'), validUntil: t('cr.validUntil'), tags: t('cr.tags') };
  const save = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    setNote(null);
    const local = checkCredential(v);
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    busyRef.current = true; setBusy(true); setError(null);
    try {
      const r = await aw.createCredential({ type: v.type, title: v.title.trim(), clientName: v.clientName.trim() || null, sector: v.sector || null, value: v.value === '' ? null : Number(v.value), completionDate: v.completionDate || null, validUntil: v.validUntil || null, tags: v.tags.split(',').map((x) => x.trim()).filter(Boolean) });
      setNote(t('cr.added', { no: r.docNo })); setV(blank); setAdding(false); setOpen(r.id); qc.invalidateQueries({ queryKey: ['ui', 'list'] });
    } catch (x) { setError(errorInfo(x)); } finally { busyRef.current = false; setBusy(false); }
  };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.title, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="cr-error" />;
  const links = [['bd.tender.view', '/bd/tenders', t('tenders.title')], ['bd.emd.view', '/bd/emd', t('emd.register')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="cr-title" data-testid="credentials" className="hr-cls bd-pages">
      <PageHeader id="cr-title" srOnly title={t('cr.title')} />
      {!adding && summary}
      {note && <p className="mdm-banner" role="status" data-testid="cr-note">{note}</p>}
      <ListReport listCode="bd.credentials" endpoint="/bd/credentials" title={t('cr.title')} session={session.data} address rowHref={(r) => `/bd/credentials?cred=${r.id}`} onOpen={(r) => setOpen(r.id)} cardFields={['title', 'type', 'client', 'validUntil']}
        newAction={can ? { label: t('cr.new'), onClick: () => { setError(null); setNote(null); setAdding(true); } } : undefined} empty={{ title: t('cr.emptyTitle'), text: t('cr.emptyText') }} />
      {adding && (
        <form className="mdm-panel mdm-fields" noValidate onSubmit={save} data-testid="cr-form" aria-label={t('cr.new')}>
          <h2 className="hr-wide">{t('cr.new')}</h2>
          <div className="hr-full">{summary}</div>
          <Field label={labels.type} name="type" error={error}><select id={IDS.type} value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })} data-testid="cr-type">{CRED_TYPES.map((k) => <option key={k} value={k}>{t(`ctype.${k}`)}</option>)}</select></Field>
          <Field label={labels.title} name="title" error={error}><input id={IDS.title} value={v.title} maxLength={200} onChange={(e) => setV({ ...v, title: e.target.value })} required data-testid="cr-name" /></Field>
          <Field label={labels.clientName} name="clientName" error={error}><input id={IDS.clientName} value={v.clientName} maxLength={160} onChange={(e) => setV({ ...v, clientName: e.target.value })} data-testid="cr-client" /></Field>
          <Field label={labels.sector} name="sector" error={error}><select id={IDS.sector} value={v.sector} onChange={(e) => setV({ ...v, sector: e.target.value })} data-testid="cr-sector"><option value="">–</option>{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></Field>
          <Field label={labels.value} name="value" error={error}><input id={IDS.value} type="number" min="0" step="0.01" inputMode="decimal" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} data-testid="cr-value" /></Field>
          <Field label={labels.completionDate} name="completionDate" error={error}><input id={IDS.completionDate} type="date" value={v.completionDate} onChange={(e) => setV({ ...v, completionDate: e.target.value })} data-testid="cr-completed" /></Field>
          <Field label={labels.validUntil} name="validUntil" error={error}><input id={IDS.validUntil} type="date" value={v.validUntil} min={v.completionDate || undefined} onChange={(e) => setV({ ...v, validUntil: e.target.value })} data-testid="cr-valid" /></Field>
          <Field label={labels.tags} name="tags" error={error} hint={t('int.participantsHint')}><input id={IDS.tags} value={v.tags} onChange={(e) => setV({ ...v, tags: e.target.value })} data-testid="cr-tags" /></Field>
          <div className="actions"><button type="button" className="btn" disabled={busy} onClick={() => { setAdding(false); setError(null); }} data-testid="cr-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="cr-save">{busy ? t('cls.working') : t('act.save')}</button></div>
        </form>)}
      {open && (q.isPending ? <Skeleton label={t('cr.title')} rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <div className="mdm-panel" data-testid="cr-detail" data-id={q.data.id}>
          <h2>{q.data.docNo} · {q.data.title}</h2>
          <AsOf query={q} t={t} testid="cr-asof" />
          <p className="muted">{q.data.typeLabel}{q.data.clientName ? ` · ${q.data.clientName}` : ''}{q.data.value != null ? ` · ${inr(q.data.value)}` : ''}{q.data.completionDate ? ` · ${t('cr.completedOn', { date: q.data.completionDate })}` : ''}{q.data.validUntil ? ` · ${t('cr.validUntil')}: ${q.data.validUntil}` : ''}{q.data.expired ? ` · ${t('cr.expired')}` : ''}</p>
          <p className="small hr-links" data-testid="cr-used">{t('cr.usedIn', { n: q.data.tenders.length })} {q.data.tenders.map((x) => (perms.includes('bd.tender.view') ? <Link key={x.id} to={`/bd/tender?id=${x.id}`}>{x.docNo}</Link> : <span key={x.id}>{x.docNo}</span>))}</p>
          <AttachmentList entity="tdr_credential" entityId={q.data.id} canEdit={can} />
          {can && <FileUploader entity="tdr_credential" entityId={q.data.id} />}
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(null)} data-testid="cr-detail-close">{t('act.close')}</button></div>
        </div>))}
      {links.length > 0 && <p className="small hr-links" data-testid="cr-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
