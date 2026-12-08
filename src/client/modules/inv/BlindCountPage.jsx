import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { cn } from './api.js';
import { ScanInput } from './ScanParts.jsx';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkCounts } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Blind Count (part 16.06, FR-02), made for the phone in the yard: the counter sees the item and the bin, never the book quantity; scanning or typing the item code finds the line; a difference beyond the tolerance comes back as a recount for another person.
// P468: the sheet names its store and plan with the time it was read, how many lines are left and how many wait for a recount; count or recount is a pair of buttons that says which is on, kept in the
// address. What was counted is checked before it is sent (zero or more, at least one line), each problem linked to its line, and what was typed stays when the server refuses or the connection drops;
// saving goes once with a working label. A search with no line says so. The book and the tolerance stay the server's.
function Sheet({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'sheet', id], queryFn: () => cn.sheet(id), retry: false }); const act = useInvAct(); const [vals, setVals] = useState({}); const [scan, setScan] = useState(''); const [p, setP] = useAddress({ mode: 'count' });
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('cn.blindTitle')} permission="inv.count_plan.count" />;
  if (q.isPending) return <Skeleton label={t('cn.blindTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const s = q.data; const recount = p.mode === 'recount'; const want = s.lines.filter((l) => (recount ? l.needsRecount && !l.recounted : !l.counted)); const needle = scan.trim().toLowerCase();
  const lines = want.filter((l) => !needle || l.itemCode.toLowerCase().includes(needle) || l.item.toLowerCase().includes(needle));
  const send = async () => { const found = checkCounts(lines, vals); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } const list = lines.filter((l) => String(vals[l.id] ?? '').trim() !== '').map((l) => ({ lineId: l.id, qty: Number(vals[l.id]) })); const r = await act.run('save', () => cn.counts(id, { lines: list, ...(recount ? { recount: true } : {}) }), t('cn.savedN', { n: list.length })); if (r) setVals({}); };
  const left = s.lines.filter((l) => !l.counted).length; const need = s.lines.filter((l) => l.needsRecount && !l.recounted).length; const typed = lines.filter((l) => String(vals[l.id] ?? '').trim() !== '').length;
  const fieldOf = { lines: [lines[0] ? `sheet-qty-${lines[0].lineNo}-i` : 'bc-h', t('r.lines')], ...Object.fromEntries(lines.map((l) => [`l.${l.id}`, [`sheet-qty-${l.lineNo}-i`, `${l.item} · ${l.bin}`]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="bc-h" data-testid="blind-sheet"><PageHeader id="bc-h" title={<>{s.docNo} · {s.store}</>} subtitle={t('cn.blindIntro')} meta={<><span data-testid="sheet-left">{t('cn.leftToCount', { n: left })}</span> · <span data-testid="sheet-recount">{t('cn.recountLines', { n: need })}</span></>} />
      <Related t={t} links={[{ to: `/inv/count-plans?id=${id}`, text: s.docNo, testid: 'sheet-plan' }, { to: '/inv/blind-count', text: t('cn.blindTitle'), testid: 'sheet-queue' }]} />
      <AsOf query={q} t={t} testid="sheet-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="bc-h" testid="sheet" />
      <div className="pr-actions pr-big" role="group" aria-label={t('cn.modeOf')}><button type="button" className={`btn${recount ? '' : ' btn-primary'}`} aria-pressed={!recount} onClick={() => { setP('mode', 'count'); setVals({}); }} data-testid="mode-count">{t('cn.count')}</button><button type="button" className={`btn${recount ? ' btn-primary' : ''}`} aria-pressed={recount} onClick={() => { setP('mode', 'recount'); setVals({}); }} data-testid="mode-recount">{t('cn.recount')} ({need})</button></div>
      <div className="pr-form"><Field label={t('cn.scanItem')} name="scan" error={null}><input id="sheet-scan-i" value={scan} onChange={(ev) => setScan(ev.target.value)} inputMode="search" autoComplete="off" data-testid="sheet-scan" /></Field></div>
      <ScanInput t={t} testId="sheet-qr" onResult={(r) => { if (r.code) setScan(r.code); }} />
      {lines.length === 0 ? <div className="mdm-panel" data-testid="sheet-empty"><h2>{needle && want.length ? t('cn.noMatch', { q: scan.trim() }) : t('cn.sheetEmptyTitle')}</h2><p>{needle && want.length ? t('cn.noMatchBody') : t('cn.sheetEmptyBody')}</p></div> : (
        <form className="pr-form" aria-labelledby="bc-h" onSubmit={(ev) => { ev.preventDefault(); send(); }} noValidate>
          <p className="muted" data-testid="sheet-typed">{t('cn.typedOf', { n: typed, of: lines.length })}</p>
          <ul className="iv-rows" data-testid="sheet-lines">{lines.map((l) => <li key={l.id} className="mdm-panel" data-testid={`sheet-line-${l.lineNo}`}><Field label={<><strong>{l.item}</strong> · {l.bin}{l.batchNo ? ` · ${l.batchNo}` : ''} · {t('cn.qtyFoundIn', { uom: l.uom })}</>} name={`l.${l.id}`} error={act.error}><input id={`sheet-qty-${l.lineNo}-i`} type="number" inputMode="decimal" min="0" step="any" value={vals[l.id] ?? ''} onChange={(ev) => setVals({ ...vals, [l.id]: ev.target.value })} className="iv-result" data-testid={`sheet-qty-${l.lineNo}`} /></Field></li>)}</ul>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary label={recount ? t('cn.saveRecounts') : t('cn.saveCounts')} onClick={send} testid="sheet-save" /></div></form>)}
    </section>
  );
}

export default function BlindCountPage() {
  const t = useT('inv'); usePageTitle(t('cn.blindTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const qq = useQuery({ queryKey: ['inv', 'count-queue'], queryFn: cn.queue, retry: false, enabled: !id });
  if (session.isSuccess && !perms.includes('inv.count_plan.count')) return <NoPermission what={t('cn.blindTitle')} permission="inv.count_plan.count" />;
  if (id) return <Sheet key={id} t={t} id={id} />;
  if (qq.isPending) return <Skeleton label={t('cn.blindTitle')} rows={3} />; if (qq.isError) return <ErrorState error={qq.error} onRetry={qq.refetch} />;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="bq-h" data-testid="blind-queue"><PageHeader id="bq-h" title={t('cn.blindTitle')} subtitle={t('cn.blindIntro')} />
      <Related t={t} links={[{ to: '/inv/count-plans', text: t('cn.title'), testid: 'bq-plans' }]} />
      <AsOf query={qq} t={t} testid="queue-asof" />
      {qq.data.length === 0 ? <div className="mdm-panel" data-testid="blind-empty"><h2>{t('cn.queueEmptyTitle')}</h2><p>{t('cn.queueEmptyBody')}</p></div> : (
        <ul className="iv-rows" aria-label={t('cn.queueOf', { n: qq.data.length })} data-testid="queue-list">{qq.data.map((p) => <li key={p.id} className="mdm-panel" data-testid={`queue-${p.id}`}><span><strong>{p.docNo}</strong> · {p.store}<br /><span className="muted">{t('cn.progressOf', { d: p.done, n: p.total })}</span></span><button type="button" className="btn btn-primary" aria-label={`${t('cn.countNow')} ${p.docNo}`} onClick={() => navigateTo(`/inv/blind-count?id=${p.id}`)} data-testid={`queue-open-${p.id}`}>{t('cn.countNow')}</button></li>)}</ul>)}
    </section>
  );
}
