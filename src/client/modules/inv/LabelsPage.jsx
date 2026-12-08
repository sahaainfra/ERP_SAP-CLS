import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { mineOf } from '../site/records-parts.jsx';
import { ro } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkLabels } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Print Labels (part 16.07, FR-04): QR labels for items, bins and batches, on a thermal roll (50 x 25 mm) or an A4 sheet; every print is logged. The store screens scan the same code.
// P474: the kind of label, the format and the store are kept in the address. What is asked is checked before it is sent (at least one chosen, at most 200, copies a whole number 1 to 100), said in one summary
// linked to the field, and the choices stay when the server refuses or the connection drops; making the labels goes once however often it is pressed and says how many were made. The sheet is drawn by tokens.
export default function LabelsPage() {
  const t = useT('inv'); usePageTitle(t('lb.title')); const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ type: 'ITEM', format: 'THERMAL', store: '' });
  const type = ['ITEM', 'BIN', 'BATCH'].includes(p.type) ? p.type : 'ITEM'; const format = p.format === 'A4' ? 'A4' : 'THERMAL'; const storeId = p.store;
  const [copies, setCopies] = useState('1'); const [q, setQ] = useState(''); const [picked, setPicked] = useState([]); const [out, setOut] = useState(null); const act = useInvAct();
  const tq = useQuery({ queryKey: ['inv', 'label-targets', q, storeId], queryFn: () => ro.targets({ q, storeId }), retry: false });
  if (tq.error?.status === 403 || (session.isSuccess && !perms.includes('inv.label.print'))) return <NoPermission what={t('lb.title')} permission="inv.label.print" />;
  const d = tq.data; const key = (r) => JSON.stringify(r);
  const choices = !d ? [] : type === 'ITEM' ? d.items.map((i) => ({ k: key({ itemId: i.id }), ref: { itemId: i.id }, label: `${i.code} · ${i.name}` })) : type === 'BIN' ? d.bins.map((b) => ({ k: key({ binId: b.id }), ref: { binId: b.id }, label: `${b.code}${b.zone ? ` · ${b.zone}` : ''}` })) : d.batches.map((b) => ({ k: key({ itemId: b.itemId, batchNo: b.batchNo }), ref: { itemId: b.itemId, batchNo: b.batchNo }, label: `${b.code} · ${b.batchNo}` }));
  const toggle = (k) => setPicked((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));
  const go = async () => {
    const found = checkLabels({ picked, copies }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const refs = choices.filter((c) => picked.includes(c.k)).map((c) => c.ref);
    const r = await act.run('make', () => ro.print({ type, format, copies: Number(copies), ...(storeId ? { storeId: Number(storeId) } : {}), refs })); if (r) { setOut(r); act.setNote(t('lb.made', { n: r.labels.length * r.copies })); }
  };
  const fieldOf = { picked: [choices.length ? 'lb-pick-0-i' : 'lb-type-i', t('lb.pick')], copies: ['lb-copies-i', t('lb.copies')], type: ['lb-type-i', t('lb.type')], format: ['lb-format-i', t('lb.format')], storeId: ['lb-store-i', t('tr.store')] };
  const thermal = out?.format === 'THERMAL';
  return (
    <section className="hr-cls bd-pages" aria-labelledby="lb-h" data-testid="labels"><PageHeader id="lb-h" className="no-print" title={t('lb.title')} subtitle={t('lb.intro')} />
      <style>{`@media print { .no-print { display: none !important; } ${thermal ? '@page { size: 50mm 25mm; margin: 1mm; }' : '@page { size: A4; margin: 8mm; }'} }`}</style>
      <div className="no-print"><Related t={t} links={[{ to: '/inv/reorder-params', text: t('ro.title'), testid: 'lb-reorder' }, { to: '/inv/transfer-new', text: t('tr.newTitle'), testid: 'lb-transfer' }]} /></div>
      <form className="mdm-panel pr-form no-print" onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate><Said t={t} act={act} fieldOf={fieldOf} fallback="lb-h" testid="lb" />
        <div className="form-grid">
          <Field label={t('lb.type')} name="type" error={act.error}><select id="lb-type-i" value={type} onChange={(ev) => { setP('type', ev.target.value); setPicked([]); setOut(null); }} data-testid="lb-type">{['ITEM', 'BIN', 'BATCH'].map((x) => <option key={x} value={x}>{t(`lb.t.${x}`)}</option>)}</select></Field>
          <Field label={t('lb.format')} name="format" error={act.error}><select id="lb-format-i" value={format} onChange={(ev) => setP('format', ev.target.value)} data-testid="lb-format"><option value="THERMAL">{t('lb.f.THERMAL')}</option><option value="A4">{t('lb.f.A4')}</option></select></Field>
          {type !== 'ITEM' && <Field label={t('tr.store')} name="storeId" error={act.error}><select id="lb-store-i" value={storeId} onChange={(ev) => { setP('store', ev.target.value); setPicked([]); }} data-testid="lb-store"><option value="">{t('choose')}</option>{(d?.stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
          {type !== 'BIN' && <Field label={t('lb.search')} name="q" error={null}><input id="lb-search-i" type="search" value={q} onChange={(ev) => setQ(ev.target.value)} data-testid="lb-search" /></Field>}
          <Field label={t('lb.copies')} name="copies" error={act.error}><input id="lb-copies-i" type="number" inputMode="numeric" min="1" max="100" step="1" value={copies} onChange={(ev) => setCopies(ev.target.value)} data-testid="lb-copies" /></Field></div>
        {tq.isPending ? <Skeleton label={t('lb.title')} rows={2} /> : tq.isError ? <ErrorState error={tq.error} onRetry={tq.refetch} /> : choices.length === 0 ? <p className="muted" data-testid="lb-empty">{type === 'ITEM' ? t('lb.noItems') : t('lb.pickStore')}</p>
          : <fieldset className="iv-fieldset"><legend>{t('lb.pick')} <span className="muted" data-testid="lb-picked">{t('i.filledOf', { n: picked.length, of: choices.length })}</span></legend><ul className="iv-rows">{choices.map((c, i) => <li key={c.k}><label className="check"><input id={`lb-pick-${i}-i`} type="checkbox" checked={picked.includes(c.k)} onChange={() => toggle(c.k)} data-testid={`lb-pick-${i}`} /> {c.label}</label></li>)}</ul></fieldset>}
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={Boolean(act.busy)} aria-busy={act.busy === 'make'} data-testid="lb-make">{act.busy === 'make' ? t('cls.working') : t('lb.make', { n: picked.length })}</button>{out && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => window.print()} testid="lb-print" />}</div></form>
      {out && <div className={`iv-sheet${out.format === 'A4' ? ' iv-sheet-a4' : ''}`} data-testid="lb-sheet" aria-label={t('lb.title')}>{out.labels.flatMap((l, n) => Array.from({ length: out.copies }, (_, c) => (
        <div key={`${n}-${c}`} className={`label-card mdm-panel iv-label ${thermal ? 'iv-label-thermal' : 'iv-label-a4'}`} data-testid={`lb-card-${n}-${c}`}>
          <span className="iv-label-code" dangerouslySetInnerHTML={{ __html: l.svg }} /><span className="iv-label-text"><strong>{l.title}</strong>{l.lines.map((x) => <span key={x}>{x}</span>)}<span className="iv-label-mono">{l.code}</span></span></div>)))}</div>}
    </section>
  );
}
