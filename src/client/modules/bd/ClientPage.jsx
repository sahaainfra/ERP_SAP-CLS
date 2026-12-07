import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { INFLUENCE_ROLES, STANCES, bd, inr, inrShort } from './api.js';
import { InteractionsPanel, Tabs, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { checkContact } from './checks.js';
import { AsOf, FormSummary, useAddressTab } from './cls.js';

// Client 360 (business development, part 08.01, FR-02): the client from the partner master with its opportunities and leads (those the person may see), the contacts with the influence map (who decides, who is for and against us, who reports to whom),
// the interactions of every lead and opportunity of the client, and the places where tenders, projects and receivables will appear when those parts exist.
// P272: the tab is in the address (`tab=`, kept on reload, Back and a shared link); "Read on …" (India time) with Refresh; each figure with its exact value on hover and a zero said as 0; a new
// contact is checked before it is sent (a name of at least 2 characters, a mobile of digits, a valid e-mail, the influence from 1 to 5), each line of the summary moving to its field, with the
// server's refusals, and what was typed stays; a stance change and a removal ask first; one action at a time, the control saying it is working; the partner record at its registered address and
// the opportunity, lead and list links only for a person who may open them; 44 px targets.
const blank = { name: '', designation: '', email: '', mobile: '', influenceRole: 'INFLUENCER', influenceLevel: 3, stance: 'NEUTRAL', reportsToId: '' };
const IDS = { name: 'ct-f-name', designation: 'ct-f-designation', mobile: 'ct-f-mobile', email: 'ct-f-email', influenceRole: 'ct-f-role', influenceLevel: 'ct-f-level', stance: 'ct-f-stance', reportsToId: 'ct-f-reports' };
const TABS = ['overview', 'contacts', 'interactions', 'related'];
export default function ClientPage() {
  const t = useT('bd');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['bd', 'client', id], queryFn: () => bd.client(id), enabled: Boolean(id), retry: false });
  const [tab0, setTab] = useAddressTab('overview'); const tab = TABS.includes(tab0) ? tab0 : 'overview';
  const [v, setV] = useState(blank); const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const c = q.data;
  usePageTitle(c ? c.legalName : t('client.title'));
  if (!id) return <ErrorState error={new Error(t('client.noId'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('client.title')} permission="bd.client.view" />;
  if (q.isPending) return <Skeleton label={t('client.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  /** One action at a time; its result said above the tabs. Resolves true when the server took it. */
  const run = async (key, fn, done) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setError(null); setNote(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['bd'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const labels = { name: t('contact.name'), designation: t('contact.designation'), mobile: t('lead.phone'), email: t('lead.email'), influenceRole: t('contact.role'), influenceLevel: t('contact.levelLabel'), stance: t('contact.stance'), reportsToId: t('contact.reportsToLabel') };
  const add = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    const local = checkContact(v);
    if (Object.keys(local).length) { setNote(null); setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)])) }); return; }
    if (await run('add', () => bd.addContact(id, { name: v.name.trim(), designation: v.designation.trim() || null, email: v.email.trim() || null, mobile: v.mobile.trim() || null, influenceRole: v.influenceRole, influenceLevel: Number(v.influenceLevel), stance: v.stance, reportsToId: v.reportsToId ? Number(v.reportsToId) : null }), t('contact.added'))) setV(blank);
  };
  const stance = (p, to) => {
    if (busyRef.current || to === p.stance) return;
    if (!window.confirm(t('contact.stanceAsk', { name: p.name, from: t(`stance.${p.stance}`), to: t(`stance.${to}`) }))) return; // a controlled select: the stance shown stays the one read
    run(`stance-${p.id}`, () => bd.updateContact(p.id, { stance: to, version: p.rowVersion }), t('contact.updated'));
  };
  const remove = (p) => { if (busyRef.current || !window.confirm(t('contact.removeAsk', { name: p.name }))) return; run(`remove-${p.id}`, () => bd.removeContact(p.id), t('contact.removed')); };
  const canOpp = perms.includes('bd.opportunity.view'); const canLead = perms.includes('bd.lead.view');
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.name, labels[k] ?? k, m]);
  const fig = (label, value, exact, testid) => <div><dt>{label}</dt><dd data-testid={testid} title={exact}>{value}</dd></div>;
  const links = [['bd.client.view', '/bd/clients', t('clients.title')], ['bd.forecast.view', '/bd', t('dash.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="c360-title" data-testid="client360" className="hr-cls bd-pages">
      <header>
        <PageHeader id="c360-title" title={<>{c.legalName} <StatusBadge status={c.status === 'ACTIVE' ? 'ACTIVE' : 'IN_REVIEW'} label={c.statusLabel} /></>} subtitle={<>{c.code}{c.tradeName ? ` · ${c.tradeName}` : ''}{perms.includes('mdm.record.view') && <> · <Link to={`/admin/partners/partner?id=${c.id}`}>{t('client.partnerRecord')}</Link></>}</>} />
        <dl className="op-figures" data-testid="c360-figures">
          {fig(t('dash.open'), c.stats.open, String(c.stats.open), 'c360-open')}
          {fig(t('dash.pipeline'), inrShort(c.stats.pipeline), inr(c.stats.pipeline), 'c360-pipeline')}
          {fig(t('dash.weighted'), inrShort(c.stats.weighted), inr(c.stats.weighted), 'c360-weighted')}
          {fig(t('client.won'), `${c.stats.won} · ${inrShort(c.stats.wonValue)}`, inr(c.stats.wonValue), 'c360-won')}
          {fig(t('client.lost'), c.stats.lost, String(c.stats.lost), 'c360-lost')}
        </dl>
        <AsOf query={q} t={t} testid="c360-asof" />
        {tab !== 'contacts' && <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="c360-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="c360-note">{note}</p>}
      </header>
      <Tabs tabs={TABS} active={tab} onChange={(k) => { setError(null); setNote(null); setTab(k); }} label={t('client.title')} />
      {tab === 'overview' && (
        <div>
          <h2>{t('client.opportunities')}</h2>
          {c.opportunities.length === 0 ? <p className="muted" data-testid="c360-no-opps">{t('client.noOpps')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('client.opportunities')}>
              <table className="grid" data-testid="c360-opps"><thead><tr><th>{t('opp.title')}</th><th>{t('opp.stage')}</th><th>{t('lead.estValue')}</th><th>{t('opp.probability')}</th><th>{t('opp.weighted')}</th><th>{t('lead.owner')}</th></tr></thead>
                <tbody>{c.opportunities.map((o) => <tr key={o.id} data-testid="c360-opp"><th scope="row" data-label={t('opp.title')}>{canOpp ? <Link to={`/bd/opportunity?id=${o.id}`}>{o.name}</Link> : o.name} <span className="muted small">{o.docNo}</span></th><td data-label={t('opp.stage')}>{o.stageLabel}</td><td data-label={t('lead.estValue')}>{inr(o.estValue)}</td><td data-label={t('opp.probability')}>{o.probability}%</td><td data-label={t('opp.weighted')}>{inr(o.weighted)}</td><td data-label={t('lead.owner')}>{o.owner}</td></tr>)}</tbody></table>
            </div>)}
          <h2>{t('leads.title')}</h2>
          {c.leads.length === 0 ? <p className="muted">{t('client.noLeads')}</p> : <ul className="mdm-list" data-testid="c360-leads">{c.leads.map((l) => <li key={l.id}>{canLead ? <Link to={`/bd/lead?id=${l.id}`}>{l.title}</Link> : l.title} · {l.docNo} · {l.status} · {inr(l.estValue)}</li>)}</ul>}
        </div>)}
      {tab === 'contacts' && (
        <div data-testid="contacts">
          {c.map.warnings.length > 0 && <ul className="mdm-list" data-testid="map-warnings">{c.map.warnings.map((w) => <li key={w}><StatusBadge status="AT_RISK" label={w} /></li>)}</ul>}
          {c.contacts.length === 0 ? <p className="muted">{t('contact.none')}</p> : (
            <ul className="bd-map" aria-label={t('contact.map')} data-testid="map">{c.contacts.map((p) => (
              <li key={p.id} data-testid="contact" data-id={p.id} data-stance={p.stance}>
                <strong>{p.name}</strong> <span className="muted small">{p.designation}</span>
                <div>{t(`influence.${p.influenceRole}`)} · {t('contact.level', { n: p.influenceLevel })} · {t(`stance.${p.stance}`)}</div>
                {p.reportsToId && <div className="muted small">{t('contact.reportsTo', { name: c.contacts.find((x) => x.id === p.reportsToId)?.name ?? '—' })}</div>}
                <div className="muted small">{[p.mobile, p.email].filter(Boolean).join(' · ')}</div>
                {c.canManageContacts && (
                  <div className="actions no-print">
                    <select aria-label={`${t('contact.stance')} ${p.name}`} value={p.stance} disabled={Boolean(busy)} aria-busy={busy === `stance-${p.id}`} onChange={(e) => stance(p, e.target.value)} data-testid="contact-stance">{STANCES.map((k) => <option key={k} value={k}>{t(`stance.${k}`)}</option>)}</select>
                    <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === `remove-${p.id}`} onClick={() => remove(p)} data-testid="contact-remove">{busy === `remove-${p.id}` ? t('cls.working') : t('act.remove')}</button>
                  </div>)}
              </li>))}</ul>)}
          {c.canManageContacts ? (
            <form className="mdm-panel mdm-fields no-print" noValidate onSubmit={add} data-testid="contact-form" aria-label={t('contact.add')}>
              <h2 className="hr-wide">{t('contact.add')}</h2>
              <div className="hr-full"><FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="ct-error" /></div>
              <Field label={labels.name} name="name" error={error}><input id={IDS.name} value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} required data-testid="ct-name" /></Field>
              <Field label={labels.designation} name="designation" error={error}><input id={IDS.designation} value={v.designation} maxLength={80} onChange={(e) => setV({ ...v, designation: e.target.value })} data-testid="ct-designation" /></Field>
              <Field label={labels.mobile} name="mobile" error={error}><input id={IDS.mobile} value={v.mobile} inputMode="tel" onChange={(e) => setV({ ...v, mobile: e.target.value })} data-testid="ct-mobile" /></Field>
              <Field label={labels.email} name="email" error={error}><input id={IDS.email} value={v.email} type="email" onChange={(e) => setV({ ...v, email: e.target.value })} data-testid="ct-email" /></Field>
              <Field label={labels.influenceRole} name="influenceRole" error={error}><select id={IDS.influenceRole} value={v.influenceRole} onChange={(e) => setV({ ...v, influenceRole: e.target.value })} data-testid="ct-role">{INFLUENCE_ROLES.map((k) => <option key={k} value={k}>{t(`influence.${k}`)}</option>)}</select></Field>
              <Field label={labels.influenceLevel} name="influenceLevel" error={error}><input id={IDS.influenceLevel} type="number" min="1" max="5" step="1" inputMode="numeric" value={v.influenceLevel} onChange={(e) => setV({ ...v, influenceLevel: e.target.value })} data-testid="ct-level" /></Field>
              <Field label={labels.stance} name="stance" error={error}><select id={IDS.stance} value={v.stance} onChange={(e) => setV({ ...v, stance: e.target.value })} data-testid="ct-stance">{STANCES.map((k) => <option key={k} value={k}>{t(`stance.${k}`)}</option>)}</select></Field>
              <Field label={labels.reportsToId} name="reportsToId" error={error}><select id={IDS.reportsToId} value={v.reportsToId} onChange={(e) => setV({ ...v, reportsToId: e.target.value })} data-testid="ct-reports"><option value="">–</option>{c.contacts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'add'} data-testid="ct-save">{busy === 'add' ? t('cls.working') : t('act.save')}</button></div>
            </form>) : <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="c360-error" />}
        </div>)}
      {tab === 'interactions' && <InteractionsPanel entity="CLIENT" entityId={id} canLog />}
      {tab === 'related' && (
        <ul className="mdm-list" data-testid="related">{c.later.map((l) => <li key={l.section}>{l.section}: <span className="muted">{t('client.comesWith', { part: l.part })}</span></li>)}</ul>)}
      {links.length > 0 && <p className="small hr-links" data-testid="c360-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
