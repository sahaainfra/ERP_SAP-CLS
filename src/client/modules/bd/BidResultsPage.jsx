import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { aw, dayIST, inr, rankPreview } from './api.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, FormSummary, useAct } from './cls.js';
import { checkResults } from './checks.js';

// Bid Opening Results (business development, part 08.03, FR-04, T-01): every bidder read out at the opening with its price; the server ranks the qualified prices (L1 the lowest, equal prices share the rank) and works out how far each is from L1.
// The bidders other than us become the competitor database of the analysis.
// P284: the lines checked first (opened today or earlier, each bidder named once, exactly one line ours, a qualified bidder's price) in a summary linked to the field, what was typed kept; removing a line names the bidder;
// one save at a time; read in India time; read only without the right to enter results; the award and competitor links by right; 44 px targets.
const blankRow = (isUs = false) => ({ name: '', isUs, qualified: true, quoted: '', note: '' });
const fieldId = (k) => { const m = /^bidders\.(\d+)\.(name|quoted)$/.exec(k); return m ? `res-f-${m[2]}-${m[1]}` : k === 'openedOn' ? 'res-f-opened' : 'res-f-name-0'; };
export default function BidResultsPage() {
  const t = useT('bd');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const act = useAct('bd'); const { busy, run, error, setError, note } = act;
  const tenderId = Number(useSearch().get('tenderId')) || null;
  const q = useQuery({ queryKey: ['bd', 'results', tenderId], queryFn: () => aw.results(tenderId), enabled: Boolean(tenderId), retry: false });
  usePageTitle(t('res.title'));
  const [rows, setRows] = useState([]); const [openedOn, setOpenedOn] = useState(dayIST(0));
  useEffect(() => {
    if (!q.data) return;
    setRows(q.data.rows.length ? q.data.rows.map((r) => ({ name: r.bidder, isUs: r.isUs, qualified: r.qualified, quoted: r.quoted ?? '', note: r.note ?? '', partnerId: r.partnerId })) : q.data.canEdit ? [{ ...blankRow(true), name: t('res.us') }, blankRow(), blankRow()] : []);
    if (q.data.rows[0]?.openedOn) setOpenedOn(q.data.rows[0].openedOn);
  }, [q.data]);
  if (!tenderId) return <ErrorState error={new Error(t('bid.noTender'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('res.title')} permission="bd.award.view" />;
  if (q.isPending) return <Skeleton label={t('res.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const ranks = rankPreview(rows); const edit = r.canEdit;
  const set = (i, patch) => setRows(rows.map((x, k) => (k === i ? { ...x, ...patch } : patch.isUs ? { ...x, isUs: false } : x)));
  const labelOf = (k) => { const m = /^bidders\.(\d+)\.(name|quoted)$/.exec(k); return m ? `${t(m[2] === 'name' ? 'res.bidder' : 'res.quoted')} (${rows[Number(m[1])]?.name || Number(m[1]) + 1})` : k === 'openedOn' ? t('res.openedOn') : t('res.bidders'); };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), labelOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="res-error" />;
  const save = (e) => {
    e.preventDefault();
    const local = checkResults(rows, openedOn, { today: dayIST(0) });
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => { const i = /^bidders\.(\d+)\./.exec(k)?.[1]; return [k, t(`check.${m}`, { name: i != null ? rows[Number(i)].name : '' })]; })) }); return; }
    run('save', () => aw.saveResults(tenderId, { openedOn, bidders: rows.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), isUs: x.isUs, qualified: x.qualified, quoted: x.quoted === '' ? null : Number(x.quoted), note: x.note.trim() || null, ...(x.partnerId ? { partnerId: x.partnerId } : {}) })) }), t('res.saved'));
  };
  const links = [[perms.includes('bd.award.view') && r.stage === 'SUBMITTED', `/bd/award?tenderId=${tenderId}`, t('aw.record')], [perms.includes('bd.competitor.view'), '/bd/competitors', t('comp.title')], [perms.includes('bd.tender.view'), `/bd/tender?id=${tenderId}`, r.tenderNo]].filter(([ok]) => ok);
  return (
    <section aria-labelledby="res-title" data-testid="bid-results" className="hr-cls bd-pages">
      <PageHeader id="res-title" title={t('res.title')} subtitle={<>{perms.includes('bd.tender.view') ? <Link to={`/bd/tender?id=${tenderId}`}>{r.tenderNo}</Link> : r.tenderNo}{r.ourRank ? <> · <strong data-testid="res-our-rank">{t('res.ourRank', { rank: `L${r.ourRank}`, pct: r.ourDiffPct ?? 0 })}</strong></> : null}{r.l1 != null ? <span data-testid="res-l1"> · L1 {inr(r.l1)}</span> : ''}</>} />
      <AsOf query={q} t={t} testid="res-asof" />
      {summary}{note && <p className="mdm-banner" role="status" data-testid="res-note">{note}</p>}
      {!edit && rows.length === 0 && <p className="muted" data-testid="res-none">{t('res.none')}</p>}
      {(edit || rows.length > 0) && <form noValidate onSubmit={save} aria-label={t('res.title')} data-testid="res-form">
        <Field label={t('res.openedOn')} name="openedOn" error={error}><input id="res-f-opened" type="date" value={openedOn} onChange={(e) => setOpenedOn(e.target.value)} disabled={!edit} data-testid="res-opened" /></Field>
        <div className="table-wrap" role="region" aria-label={t('res.bidders')} tabIndex={0}>
          <table className="data-table" data-testid="res-table">
            <thead><tr><th scope="col">{t('res.rank')}</th><th scope="col">{t('res.bidder')}</th><th scope="col">{t('res.usCol')}</th><th scope="col">{t('res.qualified')}</th><th scope="col">{t('res.quoted')}</th><th scope="col">{t('res.diff')}</th><th scope="col">{t('comp.note')}</th>{edit && <th scope="col"><span className="sr-only">{t('act.remove')}</span></th>}</tr></thead>
            <tbody>{rows.map((x, i) => (
              <tr key={i} data-testid={`res-row-${i}`} className={x.isUs ? 'row-highlight' : ''}>
                <td data-label={t('res.rank')} data-testid={`res-rank-${i}`}>{ranks[i].rank ? `L${ranks[i].rank}` : '—'}</td>
                <td data-label={t('res.bidder')}><input id={`res-f-name-${i}`} value={x.name} maxLength={160} onChange={(e) => set(i, { name: e.target.value })} disabled={!edit} aria-label={t('res.bidderN', { n: i + 1 })} data-testid={`res-name-${i}`} /></td>
                <td data-label={t('res.usCol')}><input type="radio" name="isUs" checked={x.isUs} onChange={() => set(i, { isUs: true })} disabled={!edit} aria-label={t('res.usOf', { name: x.name || i + 1 })} data-testid={`res-us-${i}`} /></td>
                <td data-label={t('res.qualified')}><input type="checkbox" checked={x.qualified} onChange={(e) => set(i, { qualified: e.target.checked })} disabled={!edit} aria-label={t('res.qualifiedOf', { name: x.name || i + 1 })} data-testid={`res-qualified-${i}`} /></td>
                <td data-label={t('res.quoted')}><input id={`res-f-quoted-${i}`} type="number" min="0" step="0.01" inputMode="decimal" value={x.quoted} onChange={(e) => set(i, { quoted: e.target.value })} disabled={!edit} aria-label={t('res.quotedOf', { name: x.name || i + 1 })} data-testid={`res-quoted-${i}`} /></td>
                <td data-label={t('res.diff')} data-testid={`res-diff-${i}`}>{ranks[i].diff == null ? '—' : `${ranks[i].diff}%`}</td>
                <td data-label={t('comp.note')}><input value={x.note} maxLength={300} onChange={(e) => set(i, { note: e.target.value })} disabled={!edit} aria-label={t('res.noteOf', { name: x.name || i + 1 })} /></td>
                {edit && <td><button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => setRows(rows.filter((_, k) => k !== i))} aria-label={t('res.removeRow', { name: x.name || i + 1 })} data-testid={`res-remove-${i}`}>✕</button></td>}
              </tr>))}</tbody>
          </table>
        </div>
        {edit && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setRows([...rows, blankRow()])} data-testid="res-add">{t('res.add')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="res-save">{busy === 'save' ? t('cls.working') : t('act.save')}</button></div>}
      </form>}
      {links.length > 0 && <p className="small hr-links" data-testid="res-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
