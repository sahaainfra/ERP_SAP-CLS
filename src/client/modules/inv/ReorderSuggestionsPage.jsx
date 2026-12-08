import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, ro, saveCsv } from './api.js';
import { Act, Related, Said, Why, useAddress, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Reorder Suggestions (part 16.07, FR-02, BR-01): a worklist, urgent first. A person turns suggestions into DRAFT material requests (one per store) and sends them; nothing is ordered automatically.
// P472: the status shown is kept in the address (a reload or Back shows the same list), named with the time the figures were read. Turning suggestions into requests says what to choose first instead of a
// greyed button, and goes once however often it is pressed; a dismissal asks the reason on the page. The table foot adds the suggested quantity up when every line has the same unit. The CSV names the filter.
const tone = { OPEN: 'IN_REVIEW', CONVERTED: 'APPROVED', DISMISSED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
export default function ReorderSuggestionsPage() {
  const t = useT('inv'); usePageTitle(t('rs.title')); const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ status: 'OPEN' }); const status = p.status === 'ALL' ? '' : p.status; const [picked, setPicked] = useState([]); const act = useInvAct();
  const lq = useQuery({ queryKey: ['inv', 'suggestions', status], queryFn: () => ro.suggestions(status), retry: false }); const sq = useQuery({ queryKey: ['inv', 'suggestion-summary'], queryFn: ro.summary, retry: false });
  if (lq.error?.status === 403) return <NoPermission what={t('rs.title')} permission="inv.reorder.view" />;
  const rows = [...(Array.isArray(lq.data) ? lq.data : lq.data?.rows ?? [])].sort((a, b) => (a.priority === b.priority ? a.requiredBy.localeCompare(b.requiredBy) : a.priority === 'URGENT' ? -1 : 1)); const can = perms.includes('inv.reorder.suggest'); const k = sq.data;
  const toggle = (id) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const convert = async () => {
    if (picked.length === 0 || picked.length > 200) { act.setError({ form: t('cls.fixFirst'), fields: { picked: t(picked.length ? 'check.lines200' : 'check.pickSuggestion') } }); return; }
    const r = await act.run('convert', () => ro.convert(picked), t('rs.converted')); if (r) setPicked([]);
  };
  const csv = () => act.run('csv', async () => saveCsv(`reorder-suggestions-${status || 'all'}.csv`, [[t('rs.suggestion'), t('tr.store'), t('item'), t('rs.projected'), t('ro.reorderLevel'), t('rs.suggested'), t('uom'), t('rs.neededBy'), t('rs.priority'), t('tr.status')], ...rows.map((s) => [s.docNo, s.store, s.item, s.projectedQty, s.reorderLevel, s.suggestedQty, s.uom, s.requiredBy, s.priority, s.status])]), t('cls.fileReady'));
  const units = new Set(rows.map((s) => s.uom)); const firstPick = rows.find((s) => s.can?.convert);
  const dismissing = rows.find((s) => `dismiss:${s.id}` === act.asking);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rs-h" data-testid="reorder-suggestions"><PageHeader id="rs-h" title={t('rs.title')} subtitle={t('rs.intro')} />
      <Related t={t} links={[{ to: '/inv/reorder-params', text: t('ro.title'), testid: 'rs-params' }, { to: '/proc/material-requests', text: t('rs.requests'), testid: 'rs-requests' }]} />
      {k && <ul className="kpi-row iv-rows-reset" aria-label={t('rs.title')} data-testid="rs-kpis">{['open', 'urgent', 'converted'].map((key) => <li key={key}><div className="kpi-tile" data-testid={`rs-kpi-${key}`}><span className="kpi-value">{k[key]}</span><span className="kpi-label">{t(`rs.kpi.${key}`)}</span></div></li>)}</ul>}
      <div className="mdm-panel pr-form no-print"><Said t={t} act={act} fieldOf={{ picked: [firstPick ? `rs-pick-${firstPick.id}-i` : 'rs-status-i', t('rs.pick')] }} fallback="rs-h" testid="rs" />
        <div className="form-grid"><Field label={t('tr.status')} name="status" error={null}><select id="rs-status-i" value={status} onChange={(ev) => { setP('status', ev.target.value || 'ALL'); setPicked([]); }} data-testid="rs-status"><option value="OPEN">{t('rs.s.OPEN')}</option><option value="">{t('rs.all')}</option></select></Field></div>
        <div className="pr-actions pr-big">{can && <Act t={t} act={act} k="run" label={t('rs.run')} onClick={() => act.run('run', () => ro.run(), t('rs.checked'))} testid="rs-run" />}
          {can && <Act t={t} act={act} k="convert" primary label={t('rs.convert', { n: picked.length })} onClick={convert} testid="rs-convert" />}
          {rows.length > 0 && perms.includes('inv.reorder.export') && <Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="rs-export" />}</div></div>
      <AsOf query={lq} t={t} testid="rs-asof" />
      <Why t={t} act={act} titles={dismissing ? { [act.asking]: `${t('rs.dismiss')} · ${dismissing.docNo}` } : {}} send={(key, reason) => ro.dismiss(Number(key.split(':')[1]), reason).then((r) => { act.setNote(t('rs.dismissed')); return r; })} testid="rs-why" />
      {lq.isPending ? <Skeleton label={t('rs.title')} rows={3} /> : lq.isError ? <ErrorState error={lq.error} onRetry={lq.refetch} /> : rows.length === 0 ? <div className="mdm-panel" data-testid="rs-empty"><h2>{t('rs.emptyTitle')}</h2><p>{t('rs.emptyBody')}</p></div> : (
        <Region label={t('rs.title')} testid="rs-table-region"><table className="data-table" data-testid="rs-table"><caption>{t('rs.title')} <span className="muted">({rows.length}){can ? ` · ${t('rs.pickedOf', { n: picked.length })}` : ''}</span></caption><thead><tr>{can && <th scope="col"><span className="sr-only">{t('rs.pick')}</span></th>}<th scope="col">{t('rs.priority')}</th><th scope="col">{t('rs.suggestion')}</th><th scope="col">{t('tr.store')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('rs.projected')}</th><th scope="col" className="num">{t('ro.reorderLevel')}</th><th scope="col" className="num">{t('rs.suggested')}</th><th scope="col">{t('rs.neededBy')}</th><th scope="col">{t('tr.status')}</th><th scope="col"><span className="sr-only">{t('rs.dismiss')}</span></th></tr></thead>
          <tbody>{rows.map((s) => <tr key={s.id} className={s.priority === 'URGENT' && s.status === 'OPEN' ? 'is-warn' : ''} data-testid={`rs-row-${s.id}`}>{can && <td>{s.can.convert && <label className="check"><input id={`rs-pick-${s.id}-i`} type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} data-testid={`rs-pick-${s.id}`} /> <span className="sr-only">{t('rs.pick')} {s.docNo}</span></label>}</td>}
            <td data-label={t('rs.priority')}>{t(`rs.p.${s.priority}`)}</td><th scope="row" data-label={t('rs.suggestion')}>{s.docNo}</th><td data-label={t('tr.store')}>{s.store}</td><td data-label={t('item')}>{s.item}</td><td className="num" data-label={t('rs.projected')}>{fmtQty(s.projectedQty)}</td><td className="num" data-label={t('ro.reorderLevel')}>{fmtQty(s.reorderLevel)}</td><td className="num" data-label={t('rs.suggested')}>{fmtQty(s.suggestedQty)} {s.uom}</td><td data-label={t('rs.neededBy')}>{fmtDate(s.requiredBy)}</td>
            <td data-label={t('tr.status')}><StatusBadge status={tone[s.status]} label={t(`rs.s.${s.status}`)} />{s.mr && <> <span data-testid={`rs-mr-${s.id}`}><Link to={`/proc/material-requests?id=${s.mr.id}`}>{s.mr.docNo}</Link></span></>}</td>
            <td>{s.can.dismiss && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`dismiss:${s.id}`)} data-testid={`rs-dismiss-${s.id}`}>{t('rs.dismiss')}</button>}</td></tr>)}</tbody>
          {units.size === 1 && rows.length > 1 && <tfoot><tr data-testid="rs-total"><th scope="row" colSpan={can ? 7 : 6}>{t('total')}</th><td className="num">{fmtQty(rows.reduce((a, s) => a + Number(s.suggestedQty || 0), 0))} {[...units][0]}</td><td colSpan={3} /></tr></tfoot>}</table></Region>)}
    </section>
  );
}
