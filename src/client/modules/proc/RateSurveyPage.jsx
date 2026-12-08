import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ri, today } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useAct } from '../bd/cls.js';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { checkRateIndex, checkSurvey, readIndexLines } from './proc-checks.js';
import { Act, Related, Said } from './proc-parts.jsx';

// Market survey entry and index upload (part 15.09, FR-01): a market rate for an item, region and date goes into the rate history; external price indices (cement, steel, bitumen, fuel) are entered by month or pasted as lines `group, region, month, value`.
// P439: the survey is checked before it is sent (the item, unit, a rate above zero with 2 decimals, the date not after today, lengths) with each problem linked to its field and the save button always
// pressable; what was typed is kept when the server refuses and it is sent once. An index is checked (group 2 to 40, the month not after this one, a value above zero) and the pasted lines are read
// first, the first wrong line named; an upload says how many values it replaces or adds and asks first, since a month entered again replaces the value. Outliers and the history stay the server's.
export default function RateSurveyPage() {
  const t = useT('proc'); usePageTitle(t('i.surveyTitle')); const [q, setQ] = useState(''); const iq = useQuery({ queryKey: ['proc', 'rate-items', q], queryFn: () => ri.items(q), retry: false, placeholderData: (x) => x });
  const [f, setF] = useState({ itemId: '', uom: '', region: '', spec: '', date: today(), rate: '', note: '' }); const [x, setX] = useState({ group: '', region: '', period: today().slice(0, 7), value: '', paste: '' });
  const [error, setError] = useState(null); const [busy, setBusy] = useState(false); const act = useAct('proc');
  if (iq.error?.status === 403) return <NoPermission what={t('i.surveyTitle')} permission="proc.rate_intel.survey" />;
  if (iq.isPending) return <Skeleton label={t('i.surveyTitle')} rows={3} />;
  if (iq.isError) return <ErrorState error={iq.error} onRetry={iq.refetch} />;
  const items = iq.data ?? []; const item = items.find((i) => String(i.id) === String(f.itemId)); const set = (k, v) => setF({ ...f, [k]: v });
  const save = async () => {
    if (busy) return;
    const found = checkSurvey({ ...f, uom: f.uom || item?.base_uom }, { today: today() }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(true);
    try { const o = await ri.survey({ itemId: Number(f.itemId), uom: f.uom || item?.base_uom, region: f.region || undefined, spec: f.spec || null, date: f.date, rate: Number(f.rate), note: f.note || null }); navigateTo(`/proc/rate-intelligence?obs=${o.id}`); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  const index = async () => {
    const found = checkRateIndex(x, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (await act.run('index', () => ri.indexSet({ group: x.group.trim(), region: x.region.trim() || undefined, period: x.period, value: Number(x.value) }), t('i.indexSaved'))) setX({ ...x, value: '' });
  };
  const paste = async () => {
    const read = readIndexLines(x.paste, { today: today() });
    if (read.line) { act.setError({ form: t('cls.fixFirst'), fields: { paste: t('check.pasteLine', { n: read.line }) } }); return; }
    if (Object.keys(read.found).length) { act.setError(mineOf(t, read.found)); return; }
    if (!act.ask(t('i.uploadAsk', { n: read.rows.length }))) return;
    if (await act.run('paste', () => ri.indexImport(read.rows), t('i.indexImported'))) setX({ ...x, paste: '' });
  };
  const fieldOf = { itemId: ['rs-item-i', t('i.item')], uom: ['rs-uom-i', t('i.unit')], rate: ['rs-rate-i', t('i.rateRs')], date: ['rs-date-i', t('i.date')], region: ['rs-region-i', t('i.region')], spec: ['rs-spec-i', t('i.spec')], note: ['rs-note-i', t('x.note')], vendorId: ['rs-item-i', t('x.vendor')] };
  const indexOf = { group: ['rs-group-i', t('i.group')], region: ['rs-index-region-i', t('i.region')], period: ['rs-period-i', t('i.month')], value: ['rs-value-i', t('i.value')], paste: ['rs-paste-i', t('i.pasteLines')], rows: ['rs-paste-i', t('i.pasteLines')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rs-h" data-testid="proc-rs"><PageHeader id="rs-h" title={t('i.surveyTitle')} subtitle={t('i.surveyIntro')} />
      <Related t={t} links={[{ to: '/proc/rate-intelligence', text: t('i.title'), testid: 'rs-intel' }, { to: '/proc/rate-exposure', text: t('i.exposureTitle'), testid: 'rs-exposure' }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="rs-survey-h" data-testid="rs-survey"><h2 id="rs-survey-h">{t('i.surveyEntry')}</h2>
        <div className="form-grid">
          <Field label={t('i.findItem')} name="q"><input id="rs-find-i" type="search" value={q} maxLength={60} onChange={(ev) => setQ(ev.target.value)} data-testid="rs-find" /></Field>
          <Field label={t('i.item')} name="itemId" error={error}><select id="rs-item-i" value={f.itemId} onChange={(ev) => { const it = items.find((i) => String(i.id) === ev.target.value); setF({ ...f, itemId: ev.target.value, uom: it?.base_uom ?? '' }); }} data-testid="rs-item"><option value="">{t('x.choose')}</option>{items.map((i) => <option key={i.id} value={i.id}>{i.code} · {i.name}</option>)}</select></Field>
          <Field label={t('i.unit')} name="uom" error={error}><input id="rs-uom-i" value={f.uom} maxLength={20} onChange={(ev) => set('uom', ev.target.value)} data-testid="rs-uom" /></Field>
          <Field label={t('i.rateRs')} name="rate" error={error}><input id="rs-rate-i" type="number" inputMode="decimal" min="0" step="0.01" value={f.rate} onChange={(ev) => set('rate', ev.target.value)} data-testid="rs-rate" /></Field>
          <Field label={t('i.date')} name="date" error={error}><input id="rs-date-i" type="date" max={today()} value={f.date} onChange={(ev) => set('date', ev.target.value)} data-testid="rs-date" /></Field>
          <Field label={t('i.region')} name="region" error={error}><input id="rs-region-i" value={f.region} maxLength={30} placeholder={t('i.regionHelp')} onChange={(ev) => set('region', ev.target.value)} data-testid="rs-region" /></Field>
          <Field label={t('i.spec')} name="spec" error={error}><input id="rs-spec-i" value={f.spec} maxLength={80} onChange={(ev) => set('spec', ev.target.value)} data-testid="rs-spec" /></Field>
          <Field label={t('x.note')} name="note" error={error}><input id="rs-note-i" value={f.note} maxLength={500} onChange={(ev) => set('note', ev.target.value)} data-testid="rs-note" /></Field></div>
        {items.length === 0 && <p className="muted" data-testid="rs-no-items">{t('i.noItems')}</p>}
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="rs-survey-h" testid="rs-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="rs-save">{busy ? t('cls.working') : t('x.save')}</button></div></form>
      <section className="mdm-panel pr-form" aria-labelledby="rs-index-h" data-testid="rs-index"><h2 id="rs-index-h">{t('i.indexEntry')}</h2>
        <Said t={t} act={act} fieldOf={indexOf} fallback="rs-index-h" testid="rs-index" />
        <div className="form-grid"><Field label={t('i.group')} name="group" error={act.error}><input id="rs-group-i" value={x.group} maxLength={40} placeholder={t('rateSurvey.cement')} onChange={(ev) => setX({ ...x, group: ev.target.value })} data-testid="rs-group" /></Field>
          <Field label={t('i.region')} name="region" error={act.error}><input id="rs-index-region-i" value={x.region} maxLength={30} onChange={(ev) => setX({ ...x, region: ev.target.value })} data-testid="rs-index-region" /></Field>
          <Field label={t('i.month')} name="period" error={act.error}><input id="rs-period-i" value={x.period} maxLength={7} placeholder="2026-09" onChange={(ev) => setX({ ...x, period: ev.target.value })} data-testid="rs-period" /></Field>
          <Field label={t('i.value')} name="value" error={act.error}><input id="rs-value-i" type="number" inputMode="decimal" min="0" step="0.01" value={x.value} onChange={(ev) => setX({ ...x, value: ev.target.value })} data-testid="rs-value" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="index" label={t('x.save')} onClick={index} testid="rs-index-save" /></div>
        <Field label={t('i.pasteLines')} name="paste" error={act.error}><textarea id="rs-paste-i" className="pr-wide-input" rows={4} value={x.paste} onChange={(ev) => setX({ ...x, paste: ev.target.value })} placeholder={t('rateSurvey.steelWest202609')} aria-describedby="rs-paste-help" data-testid="rs-paste" /></Field>
        <p className="muted" id="rs-paste-help">{t('i.pasteHelp')}</p>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="paste" label={t('i.upload')} onClick={paste} testid="rs-paste-go" /></div></section>
    </section>
  );
}
