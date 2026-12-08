import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, lg, pl } from './api.js';
import { Act, Related, Said, Tabs, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Log verification (part 17.03, FR-02): the logs waiting for the person. The flags of each log are in front of the verifier; logs without flags can be approved together, a flagged one is opened, and anything is returned or rejected with a reason.
// P496: an exception list. The flagged logs come first and the view (all, flagged, clean) and the order are kept in the address; the counts of each say what is waiting. Clean logs are picked one by one
// or all at once and approved together after a question that names them; each is decided on its own, so when one was decided by someone else meanwhile (or the server refuses it) the others still go
// and the page says which did not and why. A return or a rejection says why on the page (never a browser prompt). The list says when it was read.
const VIEWS = ['all', 'flagged', 'clean']; const SORTS = ['date', 'asset'];
export default function LogVerificationPage() {
  const t = useT('plant'); usePageTitle(t('l.verifyTitle')); const [a, set] = useAddress({ view: 'all', sort: 'date' }); const view = VIEWS.includes(a.view) ? a.view : 'all'; const sort = SORTS.includes(a.sort) ? a.sort : 'date';
  const q = useQuery({ queryKey: ['plant', 'worklist'], queryFn: () => lg.worklist({ pageSize: 100 }), retry: false }); const act = usePlantAct(); const [sel, setSel] = useState(new Set());
  if (q.error?.status === 403) return <NoPermission what={t('l.verifyTitle')} permission="plant.log.approve" />; if (q.isPending) return <Skeleton label={t('l.verifyTitle')} rows={5} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const all = (q.data.data ?? []).filter((r) => r.taskId); const flagged = all.filter((r) => r.anomalies.length > 0); const clean = all.filter((r) => r.anomalies.length === 0);
  const order = (list) => [...list].sort((x, y) => (y.anomalies.length > 0) - (x.anomalies.length > 0) || (sort === 'asset' ? x.assetCode.localeCompare(y.assetCode) || x.date.localeCompare(y.date) : x.date.localeCompare(y.date) || x.assetCode.localeCompare(y.assetCode)));
  const rows = order(view === 'flagged' ? flagged : view === 'clean' ? clean : all); const picked = clean.filter((r) => sel.has(r.id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = async () => {
    if (picked.length === 0) { act.setError({ form: t('l.pickFirst') }); return; }
    if (!act.ask(t('l.bulkAsk', { n: picked.length, list: picked.map((r) => r.docNo).join(', ') }))) return;
    const failed = [];
    await act.run('bulk', async () => { for (const r of picked) { try { await pl.decide(r.taskId, 'approve'); } catch (e) { failed.push(`${r.docNo}: ${errorInfo(e).form}`); } } return true; }, null);
    const done = picked.length - failed.length; setSel(new Set());
    if (failed.length) act.setError({ form: `${t('l.bulkPartly', { n: done, of: picked.length })} ${failed.join('; ')}` }); else act.setNote(t('l.bulkDone', { n: done }));
  };
  const byKey = Object.fromEntries(all.flatMap((r) => [[`return:${r.id}`, r], [`reject:${r.id}`, r]]));
  const titles = Object.fromEntries(Object.entries(byKey).map(([k, r]) => [k, `${t(k.split(':')[0])} · ${r.docNo}`]));
  const send = async (k, text) => { const [action] = k.split(':'); const r = byKey[k]; const out = await pl.decide(r.taskId, action, text); act.setNote(t(`done.${action}`)); act.stop(); return out ?? true; };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="lv-h" data-testid="plant-verify"><PageHeader id="lv-h" title={t('l.verifyTitle')} subtitle={t('l.verifyIntro')} />
      <Related t={t} links={[{ to: '/plant/logs', text: t('l.logsTitle'), testid: 'lv-logs' }, { to: '/plant/utilisation', text: t('l.utilTitle'), testid: 'lv-util' }]} testid="lv-related" />
      <AsOf query={q} t={t} testid="lv-asof" />
      <Said t={t} act={act} fieldOf={{}} fallback="lv-h" testid="lv" />
      <Why t={t} act={act} titles={titles} send={send} testid="lv-why" />
      {all.length === 0 ? <div className="mdm-panel" data-testid="lv-empty"><h2>{t('l.verifyEmptyTitle')}</h2><p className="muted">{t('l.verifyEmptyBody')}</p><Link to="/plant/logs">{t('l.logsTitle')}</Link></div> : <>
        <p data-testid="lv-counts"><strong>{t('l.waitingN', { n: all.length })}</strong> · <span className={flagged.length ? 'field-error' : 'muted'}>{t('l.flaggedN', { n: flagged.length })}</span> · {t('l.cleanN', { n: clean.length })}</p>
        <Tabs tabs={VIEWS.map((k) => [k, `${t(`l.view.${k}`)} (${{ all: all.length, flagged: flagged.length, clean: clean.length }[k]})`])} value={view} onChange={(k) => set('view', k)} label={t('l.verifyTitle')} testid="lv-view" />
        <div className="form-grid no-print"><Field label={t('sortBy')} name="sort" error={null}><select id="lv-sort-i" value={sort} onChange={(ev) => set('sort', ev.target.value)} data-testid="lv-sort">{SORTS.map((s) => <option key={s} value={s}>{t(`l.sort.${s}`)}</option>)}</select></Field></div>
        <div className="pr-actions pr-big no-print"><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => setSel(new Set(picked.length === clean.length ? [] : clean.map((r) => r.id)))} data-testid="lv-all">{picked.length === clean.length && clean.length ? t('l.pickNone') : t('l.pickAllClean', { n: clean.length })}</button><Act t={t} act={act} k="bulk" primary label={t('l.approveSelected', { n: picked.length })} onClick={bulk} testid="lv-bulk" /></div>
        {rows.length === 0 ? <p className="muted" data-testid="lv-none">{t('l.noneInView')}</p> :
          <Region label={t('l.verifyTitle')} testid="lv-region"><table className="data-table" data-testid="lv-table"><caption>{t(`l.view.${view}`)} · {t(`l.sort.${sort}`)}</caption><thead><tr><th scope="col"><span className="sr-only">{t('l.select')}</span></th><th scope="col">{t('l.log')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('l.date')}</th><th scope="col" className="num">{t('l.working')}</th><th scope="col" className="num">{t('l.meterRunLabel')}</th><th scope="col">{t('l.flagged')}</th><th scope="col"><span className="sr-only">{t('decision')}</span></th></tr></thead>
            <tbody>{rows.map((r) => { const flags = r.anomalies.length; return (
              <tr key={r.id} data-testid="lv-row" data-flags={flags}><td>{flags === 0 ? <label className="pl-file"><input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`${t('l.select')} ${r.docNo}`} data-testid="lv-check" /></label> : <span className="sr-only">{t('l.openToDecide')}</span>}</td>
                <th scope="row" data-label={t('l.log')}><Link to={`/plant/logs?id=${r.id}`}>{r.docNo}</Link></th><td data-label={t('assetCode')}>{r.assetCode}</td><td data-label={t('l.date')}>{fmtDate(r.date)} · {r.shiftLabel}</td><td className="num" data-label={t('l.working')}>{fmtQty(r.workingHrs)}</td><td className="num" data-label={t('l.meterRunLabel')}>{fmtQty(r.meterRun)}</td>
                <td data-label={t('l.flagged')}>{flags === 0 ? t('l.noFlags') : <span className="field-error">{r.anomalies.map((x) => x.message).join('; ')}</span>}</td>
                <td><span className="pr-actions">{flags > 0 && <Link to={`/plant/logs?id=${r.id}`} className="btn btn-primary" data-testid="lv-open">{t('l.openToDecide')}</Link>}<button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`return:${r.id}`)} aria-label={`${t('return')} ${r.docNo}`} data-testid="lv-return">{t('return')}</button><button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`reject:${r.id}`)} aria-label={`${t('reject')} ${r.docNo}`} data-testid="lv-reject">{t('reject')}</button></span></td></tr>); })}</tbody></table></Region>}</>}
    </section>
  );
}
