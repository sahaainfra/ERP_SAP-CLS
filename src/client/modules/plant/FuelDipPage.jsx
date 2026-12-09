import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from '../inv/GateParts.jsx';
import { mineOf } from '../site/records-parts.jsx';
import { fmtDate, fmtQty, fu } from './api.js';
import { Act, Related, Said, usePlantAct } from './plant-cls.jsx';
import { checkDip } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Tank dip entry (part 17.04, FR-02, FR-03, mobile): the dip reading of a tank at the end of the day. The server sets it against the book (opening + receipts - issues) and says at once whether the difference is within the tolerance; a dip is also the starting point of the next day.
// P499: saving is never greyed out. The tank, a day that has come and the litres (3 decimals) are checked first and said in a summary linked to each field, with every value kept; without a signal the
// page says so. Recording the dip is asked first, and says that a dip already recorded for that tank and day is replaced (the server keeps one a day and its history). The book, the difference and
// the tolerance are the server's; a difference beyond the tolerance is said as an alert and opens the fuel reports, where the anomaly is explained. The photograph of the dip stick is filed after.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const BLANK = () => ({ tankId: '', dipDate: today(), dipLitres: '', note: '' });
const fieldOf = (t) => ({ tankId: ['fd-tank-i', t('f.tank')], dipDate: ['fd-date-i', t('date')], dipLitres: ['fd-litres-i', t('f.dipLitres')], note: ['fd-note-i', t('comment')] });
export default function FuelDipPage() {
  const t = useT('plant'); usePageTitle(t('f.dipTitle')); const online = useOnline(); const [f, setF] = useState(BLANK); const [res, setRes] = useState(null); const act = usePlantAct(); const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const oq = useQuery({ queryKey: ['plant', 'fuel-options'], queryFn: fu.options, retry: false });
  if (oq.error?.status === 403) return <NoPermission what={t('f.dipTitle')} permission="plant.fuel.dip" />; if (oq.isPending) return <Skeleton label={t('f.dipTitle')} rows={3} />; if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  const tanks = oq.data.tanks.filter((x) => x.type !== 'CARD'); const tank = tanks.find((x) => String(x.id) === String(f.tankId));
  const save = async () => {
    const found = checkDip(f, { today: today() }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!online) { act.setError({ form: t('f.offline') }); return; }
    if (!act.ask(t('f.dipAsk', { tank: tank?.code ?? '', day: fmtDate(f.dipDate), l: f.dipLitres }))) return;
    const d = await act.run('save', () => fu.dip({ tankId: Number(f.tankId), dipDate: f.dipDate, dipLitres: Number(f.dipLitres), note: f.note.trim() || null }), t('f.dipSaved')); if (d) setRes(d);
  };
  const photo = (file) => (online ? act.run('photo', async () => { const up = await filePhoto(file, 'plt_fuel_dips', res.id); return fu.dipFile(res.id, up.id); }, t('f.photoAdded')).then((d) => d && setRes(d)) : act.setError({ form: t('f.offline') }));
  const req = <span aria-hidden="true" className="muted"> *</span>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="fd-h" data-testid="plant-fuel-dip"><PageHeader id="fd-h" title={t('f.dipTitle')} subtitle={t('f.dipIntro')} />
      <Related t={t} links={[{ to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'fd-reports' }, { to: '/plant/fuel-issues', text: t('f.issuesTitle'), testid: 'fd-issues' }, { to: '/plant/fuel-tanks', text: t('f.tanksTitle'), testid: 'fd-tanks' }]} testid="fd-related" />
      <OfflineNotice t={() => t('f.offline')} on={online} /><p className="muted small">{t('requiredNote')}</p>
      <Said t={t} act={act} fieldOf={fieldOf(t)} fallback="fd-h" testid="fd" />
      {tanks.length === 0 ? <div className="mdm-panel" data-testid="fd-empty"><h2>{t('f.noTanksTitle')}</h2><p className="muted">{t('f.noTanksBody')}</p></div> :
        <form className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} aria-labelledby="fd-h">
          <Field label={<>{t('f.tank')}{req}</>} name="tankId" error={act.error}><select id="fd-tank-i" value={f.tankId} onChange={(ev) => set('tankId', ev.target.value)} aria-required="true" data-testid="fd-tank"><option value="">{t('choose')}</option>{tanks.map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
          {tank && <p className="muted small" data-testid="fd-book">{t('f.bookNow', { l: fmtQty(tank.bookLitres) })}</p>}
          <div className="form-grid"><Field label={<>{t('date')}{req}</>} name="dipDate" error={act.error}><input id="fd-date-i" type="date" max={today()} value={f.dipDate} onChange={(ev) => set('dipDate', ev.target.value)} aria-required="true" data-testid="fd-date" /></Field>
            <Field label={<>{t('f.dipLitres')}{req}</>} name="dipLitres" error={act.error}><input id="fd-litres-i" type="number" inputMode="decimal" step="any" min="0" value={f.dipLitres} onChange={(ev) => set('dipLitres', ev.target.value)} aria-required="true" data-testid="fd-litres" /></Field></div>
          <Field label={t('comment')} name="note" error={act.error}><input id="fd-note-i" value={f.note} onChange={(ev) => set('note', ev.target.value)} maxLength={300} data-testid="fd-note-in" /></Field>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="save" primary label={t('f.saveDip')} onClick={save} testid="fd-save" /></div></form>}
      {res && <section className="mdm-panel" aria-labelledby="fd-rh" data-testid="fd-result" data-within={res.within ? 'yes' : 'no'}><h2 id="fd-rh">{res.tank} · {fmtDate(res.date)}</h2>
        <dl className="kv"><div><dt>{t('f.opening')}</dt><dd>{fmtQty(res.opening)}</dd></div><div><dt>{t('f.receipts')}</dt><dd>{fmtQty(res.receipts)}</dd></div><div><dt>{t('f.issues')}</dt><dd>{fmtQty(res.issues)}</dd></div><div><dt>{t('f.book')}</dt><dd>{fmtQty(res.book)}</dd></div><div><dt>{t('f.dipLitres')}</dt><dd>{fmtQty(res.dipLitres)}</dd></div><div><dt>{t('f.variance')}</dt><dd data-testid="fd-variance">{fmtQty(res.variance)}</dd></div></dl>
        <p className={res.within ? 'muted' : 'field-error'} role={res.within ? undefined : 'alert'} data-testid="fd-verdict">{res.within ? t('f.withinTolerance', { n: fmtQty(res.tolerance) }) : t('f.outOfTolerance', { n: fmtQty(res.tolerance) })}</p>
        {!res.within && <p><Link className="btn" to="/plant/fuel-anomalies" data-testid="fd-anomalies">{t('f.toAnomalies')}</Link></p>}
        <div className="pl-file"><PhotoButton label={t('f.dipPhoto')} onPick={photo} testId="fd-photo" done={Boolean(res.photoFileId)} /></div>
        <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => { setRes(null); setF(BLANK()); act.setNote(null); }} data-testid="fd-next">{t('f.nextDip')}</button></div></section>}
    </section>
  );
}
