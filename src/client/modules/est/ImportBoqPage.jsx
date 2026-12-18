import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { est, parsePasted, qty } from './api.js';
import { EstimatePicker, useParam } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlag } from '../../platform/shell/api.js';
import { useLongFormDraft } from '../../platform/forms/useLongFormDraft.js';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import AsOf from '../hr/AsOf.jsx';
import FormSummary from '../hr/FormSummary.jsx';
import useAct from '../hr/useAct.js';
import '../hr/hr-pages.css';

// Import Client BOQ (part 09.01, FR-02): the rows of the client's bill of quantities pasted from Excel (section, section name, item number, description, unit, quantity, the client's rate) are checked by the server
// (missing fields, item numbers twice or already in the estimate) and shown before anything is added; then they become unpriced items of the draft. A workbook can also go through the Import Center (type EST_BOQ).
// P291: the estimate in the address (a reload and a link from the estimate keep it); what is missing (the estimate, the rows) said in a summary linked to the field before anything is sent; the server's problems
// listed by row in the same summary, the pasted text kept; adding (and replacing the items) asks first, with the counts; one check or add at a time, a changed paste asks for a new check; the estimate read in
// India time; no draft said as such, with New estimate to those who may; the Import Center and estimate links by right; the preview a labelled scroll region; 44 px targets.
export default function ImportBoqPage() {
  const t = useT('est');
  usePageTitle(t('imp.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [id, setId0] = useParam('id');
  const [text, setText] = useState(''); const [replace, setReplace] = useState(false); const [res, setRes] = useState(null);
  const { busy, run, ask, error, setError } = useAct('est');
  const lq = useQuery({ queryKey: ['est', 'drafts'], queryFn: () => est.list({ 'filter[status]': 'DRAFT', pageSize: 100 }), retry: false });
  const eq = useQuery({ queryKey: ['est', 'estimate', id], queryFn: () => est.get(id), enabled: Boolean(id), retry: false });
  const rows = parsePasted(text);
  // PACK-09: the pasted rows are kept as a draft on the server, and leaving with rows not yet added asks first
  const { on: pack09, known: draftModeKnown } = useFlag('ff.forms.pack09');
  const ld = useLongFormDraft({ formCode: 'est.boq_import', values: { id, text, replace }, enabled: pack09, title: eq.data?.ref ?? '' });
  const setId = (v) => { setId0(v); setRes(null); setError(null); };
  const send = async (commit) => {
    const local = {};
    if (!id) local.id = t('check.estimate');
    if (!rows.length) local.rows = t('check.rows');
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: local }); return; }
    if (commit && !ask(replace ? t('imp.replaceAsk', { n: rows.length, ref: eq.data?.ref ?? '', m: eq.data?.items.length ?? 0 }) : t('imp.commitAsk', { n: rows.length, ref: eq.data?.ref ?? '' }))) return;
    setRes(null);
    const r = await run(commit ? 'commit' : 'check', () => est.boq(id, { rows, commit, replace, version: eq.data.rowVersion }));
    if (r && r !== true) { setRes(r); if (r.committed) { setText(''); if (pack09) await ld.done().catch(() => null); } }
  };
  // A paste made before the draft flag resolves would become the initial, unchanged value.
  if (lq.isPending || !draftModeKnown) return <Skeleton label={t('imp.title')} rows={3} />;
  if (lq.isError) return <ErrorState error={lq.error} onRetry={lq.refetch} />;
  const drafts = (lq.data?.data ?? []).filter((r) => ['DRAFT', 'RETURNED'].includes(r.status));
  const problems = res && !res.committed ? res.problems : [];
  const said = error?.form ? error : problems.length ? { form: t('imp.problems', { n: problems.length }), fields: Object.fromEntries(problems.map((p, i) => [`p${i}`, p.message])) } : null;
  const LABEL = { id: t('imp.estimate'), rows: t('imp.paste') };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  return (
    <section aria-labelledby="imp-h" data-testid="boq-import" className="hr-cls bd-pages">
      <PageHeader id="imp-h" title={t('imp.title')} subtitle={t('imp.help')} />
      {pack09 && <DraftBanner draft={ld.draft} onResume={() => { const p = ld.resume(); if (p) { setId(p.id ?? null); setText(p.text ?? ''); setReplace(Boolean(p.replace)); } }} onDiscard={ld.discard} />}
      {drafts.length === 0 && <p className="muted" role="status" data-testid="imp-no-drafts">{t('imp.noDrafts')} {perms.includes('est.estimate.create') && <Link to="/est/estimate/new">{t('new.title')}</Link>}</p>}
      <form className="mdm-panel mdm-fields" noValidate onSubmit={(e) => { e.preventDefault(); send(false); }} onBlur={pack09 ? ld.onBlur : undefined} aria-label={t('imp.title')}>
        <div className="hr-full"><FormSummary title={said?.form ?? ''} items={Object.entries(said?.fields ?? {}).map(([k, m]) => [k === 'id' ? 'imp-estimate' : 'imp-rows', LABEL[k] ?? t('imp.row'), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="imp-error" /></div>
        <EstimatePicker id="imp-estimate" value={id} onChange={setId} rows={drafts.some((d) => d.id === id) || !id ? drafts : [...drafts, { id, ref: eq.data?.ref ?? `#${id}`, title: eq.data?.title ?? '', statusLabel: eq.data?.statusLabel ?? '' }]} label={t('imp.estimate')} />
        {eq.data && <p className="small" data-testid="imp-has">{t('imp.has', { n: eq.data.items.length })} <Link to={`/est/estimate?id=${id}`}>{eq.data.ref}</Link></p>}
        {eq.data && <AsOf query={eq} t={t} testid="imp-asof" />}
        {eq.isError && <ErrorState error={eq.error} onRetry={eq.refetch} />}
        <Field label={t('imp.paste')} name="rows" error={error} hint={t('imp.columns')}><textarea id="imp-rows" rows={10} value={text} onChange={(e) => { setText(e.target.value); setRes(null); }} spellCheck={false} data-testid="imp-text" /></Field>
        <label className="check hr-wide"><input type="checkbox" checked={replace} onChange={(e) => { setReplace(e.target.checked); setRes(null); }} data-testid="imp-replace" /> {t('imp.replace')}</label>
        <p className="small hr-wide" role="status" data-testid="imp-count">{t('imp.count', { n: rows.length })}</p>
        <div className="actions hr-full"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'check'} data-testid="imp-check">{working('check', t('imp.check'))}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy) || !res || res.committed || res.problems.length > 0} aria-busy={busy === 'commit'} onClick={() => send(true)} data-testid="imp-commit">{working('commit', t('imp.commit'))}</button></div>
        {!res && rows.length > 0 && <p className="small muted hr-wide" data-testid="imp-check-first">{t('imp.checkFirst')}</p>}
      </form>
      {res && (
        <div className="mdm-panel" data-testid="imp-result">
          {res.committed ? <p className="mdm-banner" role="status" data-testid="imp-done">{t('imp.done', { n: res.rows })} <button type="button" className="btn btn-small" onClick={() => navigateTo(`/est/estimate?id=${id}`)} data-testid="imp-open">{t('imp.open')}</button></p>
            : res.problems.length ? null
              : <p role="status" data-testid="imp-ok">{t('imp.ok', { n: res.rows, s: res.sections })}</p>}
          {!res.committed && res.preview?.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('imp.preview')} tabIndex={0}><table className="data-table" data-testid="imp-preview"><caption className="sr-only">{t('imp.preview')}</caption><thead><tr><th scope="col">{t('items.section')}</th><th scope="col">{t('items.no')}</th><th scope="col">{t('items.description')}</th><th scope="col">{t('items.uom')}</th><th scope="col">{t('items.qty')}</th><th scope="col">{t('imp.clientRate')}</th></tr></thead>
              <tbody>{res.preview.map((r, i) => <tr key={i}><td data-label={t('items.section')}>{r.sectionCode}</td><th scope="row" data-label={t('items.no')}>{r.itemNo}</th><td data-label={t('items.description')}>{r.description}</td><td data-label={t('items.uom')}>{r.uom}</td><td data-label={t('items.qty')}>{qty(r.qty)}</td><td data-label={t('imp.clientRate')}>{r.clientRate ?? '—'}</td></tr>)}</tbody></table></div>)}
        </div>)}
      <p className="small hr-links" data-testid="imp-links"><Link to="/est/estimates">{t('list.title')}</Link>{id && <> · <Link to={`/est/estimate?id=${id}`}>{eq.data?.ref ?? t('obj.title')}</Link></>}{perms.includes('xl.import.use') && <> · <Link to="/import">{t('imp.center')}</Link></>}</p>
    </section>
  );
}
