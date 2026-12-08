import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { addDays, fmtDate, fmtQty, fmtRs, pc, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useAct } from '../bd/cls.js';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkRfq } from './proc-checks.js';
import { Related } from './proc-parts.jsx';

// Create an RFQ from approved purchase requisition lines (part 15.03, FR-01, FR-02): choose the project, the lines (from one or many requisitions) and how much of each, the terms and the due date, then the vendors from the active ones of the
// partner master (the list shows which match the category of the lines; a vendor on hold or blacklisted cannot be chosen). Fewer vendors than the minimum on a value above the threshold needs a written reason.
// P419: the form is checked first (a title of 3 or more, a due date not before today, validity of 1 to 365 days, at least one line, each asked for a quantity above zero and not above what is left to
// order on it, the justification of 20 or more) in a summary linked to the fields; what was typed is kept when the server refuses (a vendor no longer allowed, a line ordered meanwhile, an RFQ changed by
// someone else); saving has a working label and is never sent twice; every control reaches 44 px and the tables have row headers and scroll on a phone. The vendors allowed and the minimum stay the server's.
export default function RfqNewPage() {
  const t = useT('proc'); const sp = useSearch(); const editId = Number(sp.get('edit')) || null; usePageTitle(editId ? t('q.edit') : t('q.new'));
  const pq = useQuery({ queryKey: ['proc', 'projects'], queryFn: pc.projects, retry: false });
  const eq = useQuery({ queryKey: ['proc', 'rfq', editId], queryFn: () => pc.rfq(editId), enabled: Boolean(editId), retry: false });
  const [f, setF] = useState(null); const [pick, setPick] = useState(null); const [vend, setVend] = useState(null); const act = useAct('proc'); const { error } = act;
  const e = eq.data; const projects = pq.data ?? [];
  const form = f ?? { projectId: e ? String(e.projectId) : '', title: e?.title ?? '', dueDate: e?.dueDate ?? addDays(7), delivery: e?.terms?.delivery ?? '', payment: e?.terms?.payment ?? '', validityDays: e?.terms?.validityDays ? String(e.terms.validityDays) : '30', technicalSpecs: e?.terms?.technicalSpecs ?? '', approvedMakes: e?.terms?.approvedMakes ?? '', justification: e?.justification ?? '' };
  const projectId = form.projectId || (projects[0] ? String(projects[0].id) : '');
  const chosen = pick ?? (e ? Object.fromEntries(e.lines.map((l) => [l.prLineId, String(l.qty)])) : {});
  const ids = Object.keys(chosen).map(Number);
  const oq = useQuery({ queryKey: ['proc', 'rfq-options', projectId, ids.join(',')], queryFn: () => pc.rfqOptions(projectId, ids), enabled: Boolean(projectId), retry: false, placeholderData: (prev) => prev }); const o = oq.data;
  const vendors = vend ?? (e ? Object.fromEntries(e.vendors.map((v) => [v.vendorId, v.channel])) : {});
  const count = Object.keys(vendors).length;
  if (pq.error?.status === 403 || oq.error?.status === 403 || eq.error?.status === 403) return <NoPermission what={t('q.new')} permission="proc.rfq.create" />;
  if (pq.isPending || (editId && eq.isPending)) return <Skeleton label={t('q.new')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const set = (k, v) => setF({ ...form, [k]: v });
  const toggleLine = (l) => { const next = { ...chosen }; if (next[l.id]) delete next[l.id]; else next[l.id] = String(l.qty); setPick(next); };
  const toggleVendor = (v) => { const next = { ...vendors }; if (next[v.id]) delete next[v.id]; else next[v.id] = v.email ? 'EMAIL' : v.mobile ? 'WHATSAPP' : 'LINK'; setVend(next); };
  const balance = Object.fromEntries((o?.requisitionLines ?? []).map((l) => [l.id, l.qty]));
  const body = () => ({ title: form.title.trim(), dueDate: form.dueDate, justification: form.justification.trim() || null, terms: { delivery: form.delivery.trim() || null, payment: form.payment.trim() || null, validityDays: form.validityDays ? Number(form.validityDays) : null, technicalSpecs: form.technicalSpecs.trim() || null, approvedMakes: form.approvedMakes.trim() || null },
    lines: ids.map((id) => ({ prLineId: id, qty: Number(chosen[id]) })), vendors: Object.entries(vendors).map(([vendorId, channel]) => ({ vendorId: Number(vendorId), channel })) });
  const save = async () => {
    const found = checkRfq({ ...form, projectId }, chosen, { today: today(), balance: editId ? {} : balance, vendors: count });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const d = await act.run('save', () => (editId ? pc.rfqUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : pc.rfqCreate({ projectId: Number(projectId), ...body() })), null);
    if (d?.id) navigateTo(`/proc/rfqs?id=${d.id}`);
  };
  const lineOf = Object.fromEntries((o?.requisitionLines ?? []).map((l) => [l.id, `${l.prNo} #${l.lineNo}`]));
  const fieldOf = { projectId: ['rfn-project-i', t('q.project')], title: ['rfn-title-i', t('q.rfqTitle')], dueDate: ['rfn-due-i', t('q.dueDate')], 'terms.delivery': ['rfn-delivery-i', t('q.delivery')], 'terms.payment': ['rfn-payment-i', t('q.payment')], 'terms.validityDays': ['rfn-validity-i', t('q.validity')], 'terms.technicalSpecs': ['rfn-specs-i', t('q.techSpecs')], 'terms.approvedMakes': ['rfn-makes-i', t('q.makes')], justification: ['rfn-justification-i', t('q.justification')], lines: ['rfn-lines-h', t('q.pickLines')], vendors: ['rfn-vendors-h', t('q.pickVendors')] };
  ids.forEach((id, i) => { fieldOf[`lines.${id}.qty`] = [`rfn-qty-${id}`, `${t('q.rfqQty')} · ${lineOf[id] ?? id}`]; fieldOf[`lines.${i}.qty`] = [`rfn-qty-${id}`, `${t('q.rfqQty')} · ${lineOf[id] ?? id}`]; fieldOf[`lines.${i}.prLineId`] = [`rfn-qty-${id}`, lineOf[id] ?? String(id)]; });
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rfn-h" data-testid="proc-rfq-form">
      <PageHeader id="rfn-h" title={editId ? t('q.edit') : t('q.new')} subtitle={t('q.newHelp')} />
      <Related t={t} links={[{ to: editId ? `/proc/rfqs?id=${editId}` : '/proc/rfqs', text: t('q.back'), testid: 'rfn-back' }, { to: '/proc/requisitions', text: t('p.prTitle'), testid: 'rfn-prs' }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="rfn-h">
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="rfn-save" testid="rfn-error" />
        <div className="form-grid">
          <Field label={t('q.project')} name="projectId" error={error}><select id="rfn-project-i" value={projectId} disabled={Boolean(editId)} onChange={(ev) => { setF({ ...form, projectId: ev.target.value }); setPick({}); setVend({}); }} data-testid="rfn-project">{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
          <Field label={t('q.rfqTitle')} name="title" error={error}><input id="rfn-title-i" value={form.title} maxLength={200} onChange={(ev) => set('title', ev.target.value)} data-testid="rfn-title" /></Field>
          <Field label={t('q.dueDate')} name="dueDate" error={error}><input id="rfn-due-i" type="date" value={form.dueDate} min={today()} onChange={(ev) => set('dueDate', ev.target.value)} data-testid="rfn-due" /></Field>
          <Field label={t('q.delivery')} name="terms.delivery" error={error}><input id="rfn-delivery-i" value={form.delivery} maxLength={300} onChange={(ev) => set('delivery', ev.target.value)} data-testid="rfn-delivery" /></Field>
          <Field label={t('q.payment')} name="terms.payment" error={error}><input id="rfn-payment-i" value={form.payment} maxLength={300} onChange={(ev) => set('payment', ev.target.value)} data-testid="rfn-payment" /></Field>
          <Field label={t('q.validity')} name="terms.validityDays" error={error}><input id="rfn-validity-i" type="number" inputMode="numeric" min="1" max="365" value={form.validityDays} onChange={(ev) => set('validityDays', ev.target.value)} data-testid="rfn-validity" /></Field>
          <Field label={t('q.techSpecs')} name="terms.technicalSpecs" error={error}><input id="rfn-specs-i" value={form.technicalSpecs} maxLength={2000} onChange={(ev) => set('technicalSpecs', ev.target.value)} /></Field>
          <Field label={t('q.makes')} name="terms.approvedMakes" error={error}><input id="rfn-makes-i" value={form.approvedMakes} maxLength={500} onChange={(ev) => set('approvedMakes', ev.target.value)} /></Field>
        </div>
        <h2 id="rfn-lines-h" tabIndex={-1}>{t('q.pickLines')}</h2>
        {oq.isPending && projectId && <Skeleton label={t('q.pickLines')} rows={2} />}
        {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
        {o && o.requisitionLines.length === 0 && <p className="muted" data-testid="rfn-no-lines">{t('q.noLines')}</p>}
        {o && o.requisitionLines.length > 0 && (
          <Region label={t('q.pickLines')} testid="rfn-lines-region"><table className="data-table" data-testid="rfn-lines"><caption className="sr-only">{t('q.pickLines')}</caption><thead><tr><th scope="col"><span className="sr-only">{t('p.choose')}</span></th><th scope="col">{t('q.requisition')}</th><th scope="col">{t('q.item')}</th><th scope="col" className="num">{t('q.balance')}</th><th scope="col" className="num">{t('q.rfqQty')}</th><th scope="col">{t('q.requiredBy')}</th></tr></thead>
            <tbody>{o.requisitionLines.map((l) => <tr key={l.id} data-testid="rfn-line"><td><label className="pr-pick"><input type="checkbox" checked={Boolean(chosen[l.id])} onChange={() => toggleLine(l)} aria-label={`${l.prNo} #${l.lineNo}`} data-testid="rfn-line-check" /></label></td><th scope="row">{l.prNo} #{l.lineNo}{l.openRfqs > 0 && <div className="muted small">{t('q.onOpenRfq', { n: l.openRfqs })}</div>}</th><td>{l.itemCode ? `${l.itemCode} · ` : ''}{l.itemName}</td><td className="num">{fmtQty(l.qty)} {l.uom}</td>
              <td className="num">{chosen[l.id] != null ? <input id={`rfn-qty-${l.id}`} className="pr-cell" type="number" inputMode="decimal" min="0" step="0.001" max={l.qty} value={chosen[l.id]} onChange={(ev) => setPick({ ...chosen, [l.id]: ev.target.value })} aria-label={`${t('q.rfqQty')} · ${l.prNo} #${l.lineNo}`} aria-invalid={Boolean(error?.fields?.[`lines.${l.id}.qty`])} data-testid="rfn-line-qty" /> : '—'}</td><td>{fmtDate(l.requiredBy)}</td></tr>)}</tbody></table></Region>)}
        <h2 id="rfn-vendors-h" tabIndex={-1}>{t('q.pickVendors')}</h2><p className="muted">{t('q.vendorsHelp', { n: o?.minVendors ?? 3, v: fmtRs(o?.thresholdValue) })}</p>
        {o && (
          <Region label={t('q.pickVendors')} testid="rfn-vendors-region"><table className="data-table" data-testid="rfn-vendors"><caption className="sr-only">{t('q.pickVendors')}</caption><thead><tr><th scope="col"><span className="sr-only">{t('p.choose')}</span></th><th scope="col">{t('q.vendor')}</th><th scope="col">{t('q.match')}</th><th scope="col">{t('q.contact')}</th><th scope="col">{t('q.channel')}</th></tr></thead>
            <tbody>{o.vendors.map((v) => <tr key={v.id} data-testid="rfn-vendor" data-vendor={v.code} data-eligible={v.eligible ? '1' : '0'}><td><label className="pr-pick"><input type="checkbox" disabled={!v.eligible} checked={Boolean(vendors[v.id])} onChange={() => toggleVendor(v)} aria-label={v.name} data-testid="rfn-vendor-check" /></label></td><th scope="row">{v.name} <span className="muted small">{v.code}</span></th>
              <td>{v.eligible ? (v.match ? <StatusBadge status="APPROVED" label={t('q.matches')} /> : <span className="muted">—</span>) : <StatusBadge status="REJECTED" label={v.excludedReason} />}</td><td className="small">{v.email ?? ''} {v.mobile ?? ''}</td>
              <td>{vendors[v.id] ? <select className="pr-cell is-wide" value={vendors[v.id]} onChange={(ev) => setVend({ ...vendors, [v.id]: ev.target.value })} aria-label={`${t('q.channel')} · ${v.name}`} data-testid="rfn-vendor-channel">{['EMAIL', 'WHATSAPP', 'LINK'].map((c) => <option key={c} value={c}>{t(`q.ch.${c}`)}</option>)}</select> : ''}</td></tr>)}</tbody></table></Region>)}
        <p className="muted" role="status" data-testid="rfn-count">{t('rfn.chosen', { l: ids.length, v: count })}</p>
        {o && count < o.minVendors && count > 0 && <p className="mdm-banner" role="status" data-testid="rfn-few">{t('q.fewVendors', { n: o.minVendors })}</p>}
        {count > 0 && o && count < o.minVendors && <Field label={t('q.justification')} name="justification" error={error} hint={t('q.justHint')}><textarea id="rfn-justification-i" value={form.justification} maxLength={1000} rows={3} onChange={(ev) => set('justification', ev.target.value)} data-testid="rfn-justification" /></Field>}
        <div className="pr-actions pr-big"><button type="submit" id="rfn-save" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'save'} data-testid="rfn-save">{act.busy === 'save' ? t('cls.working') : t('q.saveDraft')}</button></div>
      </form>
    </section>
  );
}
