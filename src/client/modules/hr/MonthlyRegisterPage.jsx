import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { RegisterTable } from './HrTables.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DAY_STATUS, dayIST, hoursText, regs } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { fmtDate } from '../../../shared/dates.js';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Monthly Attendance Register (HR, part 07.06, FR-02 and FR-09): the people in the rows, the days of the attendance period in the columns, a code and a colour for each day (the colour is never the only sign: the code is written), and the totals
// at the right: present days, paid days, days of loss of pay and overtime hours. A day opens to show the punches and what made it. The register can be exported (XLSX, CSV, PDF) and printed; HR recomputes a site and locks the period from here.
// P208: the period, the site and the day opened are in the address (`period=`, `site=`, `day=<employee>.<date>`), so a reload, a shared link or Back shows the same register; the time it was read is said with the
// totals; "Work out again" asks first, shows it is working and cannot be pressed twice; every day is a 44 px target (the month grid scrolls within its frame alongside the phone cards); the texts in en, hi and te.
const CELL = { P: 'ok', H: 'warn', A: 'bad', M: 'bad', L: 'info', HD: 'muted', WO: 'muted', OD: 'ok', CO: 'info', HW: 'ok', WW: 'ok' };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The register's parameters in the address: a day of last month, every site and no day opened when absent. */
export function registerParamsOf(search) {
  const p = new URLSearchParams(search);
  const [emp, date] = (p.get('day') ?? '').split('.');
  return { period: DAY.test(p.get('period') ?? '') ? p.get('period') : dayIST(-31), siteId: /^\d+$/.test(p.get('site') ?? '') ? p.get('site') : '', day: /^\d+$/.test(emp ?? '') && DAY.test(date ?? '') ? { employeeId: Number(emp), date } : null };
}
export default function MonthlyRegisterPage() {
  const t = useT('hr');
  usePageTitle(t('monthlyRegister.monthlyAttendanceRegister'));
  const qc = useQueryClient();
  const [prm, setPrm] = useState(() => registerParamsOf(window.location.search));
  useEffect(() => { const back = () => setPrm(registerParamsOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const { period, siteId } = prm;
  const setPeriod = (x) => { setPrm((v) => ({ ...v, period: x, day: null })); writeParam('period', x, dayIST(-31)); writeParam('day', ''); };
  const setSiteId = (x) => { setPrm((v) => ({ ...v, siteId: x, day: null })); writeParam('site', x); writeParam('day', ''); };
  const setOpen = (o) => { setPrm((v) => ({ ...v, day: o ? { employeeId: o.employeeId, date: o.date } : null })); writeParam('day', o ? `${o.employeeId}.${o.date}` : ''); };
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const filters = { period, siteId: siteId || undefined };
  const q = useQuery({ queryKey: ['att', 'register', period, siteId], queryFn: () => regs.register(filters), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.theAttendanceRegister')} permission="att.register.view" />;
  const d = q.data;
  const person = prm.day && d?.rows.find((r) => r.employeeId === prm.day.employeeId);
  const open = person && d.days.includes(prm.day.date) ? { ...prm.day, name: person.name } : null;
  const fq = new URLSearchParams({ [`filter[periodStart]`]: d?.period.start ?? period, ...(siteId ? { 'filter[siteId]': siteId } : {}) }).toString();
  const recompute = async () => {
    if (busy || !window.confirm(t('monthlyRegister.recomputeConfirm', { label: d.period.label }))) return;
    setError(null); setNote(null); setBusy(true);
    try { const r = await regs.recompute({ siteId: Number(siteId), from: d.period.start, to: d.period.end }); setNote(t(r.arrears ? 'monthlyRegister.noteRecomputedArrears' : 'monthlyRegister.noteRecomputed', { employees: r.employees, days: r.days, created: r.created, updated: r.updated, arrears: r.arrears })); qc.invalidateQueries({ queryKey: ['att'] }); } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="rgs-title" data-testid="register" className="hr-cls hr-workspace">
      <PageHeader id="rgs-title" title={t('monthlyRegister.monthlyAttendanceRegister')} />
      <form className="srch-form" aria-label={t('monthlyRegister.parameters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('monthlyRegister.anyDayOfThe')} name="period" error={null}><input type="date" value={period} onChange={(e) => { if (DAY.test(e.target.value)) setPeriod(e.target.value); }} data-testid="rgs-period" /></Field>
        <LookupField id="rgs-site" label={t('monthlyRegister.site')} lookup="iam/sites" value={siteId} onChange={(x) => setSiteId(x)} />
        {d && <a className="btn" href={`/api/v1/att/register/export?format=xlsx&${fq}`} data-testid="rgs-xlsx"><Truncate text={t('monthlyRegister.exportXlsx')} /></a>}
        {d && <a className="btn" href={`/api/v1/att/register/export?format=csv&${fq}`} data-testid="rgs-csv"><Truncate text={t('monthlyRegister.exportCsv')} /></a>}
        {d && <a className="btn" href={`/api/v1/att/register/export?format=pdf&${fq}`} data-testid="rgs-pdf"><Truncate text={t('monthlyRegister.exportPdf')} /></a>}
        {d && <a className="btn" href={`/api/v1/att/register/print?period=${d.period.start}${siteId ? `&siteId=${siteId}` : ''}`} target="_blank" rel="noreferrer" data-testid="rgs-print"><Truncate text={t('monthlyRegister.print')} /></a>}
        {d?.can.recompute && siteId && <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={recompute} data-testid="rgs-recompute"><Truncate text={busy ? t('requisition.working') : t('monthlyRegister.workOutAgain')} /></button>}
      </form>
      {error?.form && <p className="field-error" role="alert" data-testid="rgs-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="rgs-note">{note}</p>}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('monthlyRegister.loadingTheRegister')} rows={5} /> : (
        <>
          <p data-testid="rgs-head"><strong>{d.period.label}</strong> ({d.period.start}{' '}{t('monthlyRegister.to', { end: d.period.end ?? '' })}) · {d.lock ? <span data-testid="rgs-locked">{t('monthlyRegister.lockedBy', { lockedBy: d.lock.lockedBy ?? '' })}{d.lock.status === 'REOPEN_PENDING' ? " " + t('monthlyRegister.reopeningIsWaitingFor') : ''}</span> : <span data-testid="rgs-open">{t('monthlyRegister.notLocked')}</span>}</p>
          <p className="muted small hr-asof" data-testid="rgs-asof">{t('monthlyRegister.shownRead', { n: d.rows.length, ...readAt(q.dataUpdatedAt) })}</p>
          <dl className="op-figures" data-testid="rgs-totals"><div><dt>{t('monthlyRegister.people')}</dt><dd>{d.totals.employees}</dd></div><div><dt>{t('monthlyRegister.presentDays')}</dt><dd>{d.totals.presentDays}</dd></div><div><dt>{t('monthlyRegister.paidDays')}</dt><dd data-testid="rgs-paid">{d.totals.paidDays}</dd></div><div><dt>{t('monthlyRegister.lossOfPayDays')}</dt><dd>{d.totals.lopDays}</dd></div><div><dt>{t('monthlyRegister.overtimeHours')}</dt><dd>{d.totals.otHours}</dd></div><div><dt>{t('monthlyRegister.missingPunches')}</dt><dd>{d.totals.missingPunch}</dd></div></dl>
          {d.rows.length === 0 ? <EmptyState title={t('monthlyRegister.noAttendanceInThis')} message={t('monthlyRegister.emptyHelp')} /> : (
            <RegisterTable rows={d.rows} title={t('monthlyRegister.attendanceRegister')} testId="rgs-table"
              columns={[{ key: 'name', label: t('monthlyRegister.person') },
                { key: 'presentDays', label: t('monthlyRegister.present'), type: 'number', value: row => row.totals.presentDays },
                { key: 'paidDays', label: t('monthlyRegister.paid'), type: 'number', value: row => row.totals.paidDays },
                { key: 'lopDays', label: t('monthlyRegister.lop'), type: 'number', value: row => row.totals.lopDays },
                { key: 'otHours', label: t('monthlyRegister.otH'), type: 'number', value: row => row.totals.otHours }]}
              days={d.days.map((x, i) => <th key={x} scope="col" className={d.weekdays[i] === 0 ? 'att-sun' : ''}>{x.slice(8)}</th>)}
              phoneCards={people => (
                <ul className="ui-phone-only att-phone-list" data-testid="rgs-phone-list" aria-label={t('monthlyRegister.peopleInTheRegister')}>
                  {people.map((p) => (
                    <li key={p.employeeId} className="mdm-panel" data-testid="rgs-phone-person">
                      <Truncate as="strong" text={p.name} /> <span className="muted small">{p.code}</span>
                      <div className="small">{t('monthlyRegister.presentPaidLopOt', { presentDays: p.totals.presentDays ?? '', paidDays: p.totals.paidDays ?? '', lopDays: p.totals.lopDays ?? '', otHours: t('people.hours', { value: p.totals.otHours ?? '' }) })}</div>
                      <details><summary><Truncate text={t('monthlyRegister.days')} /></summary><ul className="att-phone-days">{d.days.filter((x) => p.cells[x]).map((x) => <li key={x}><span>{fmtDate(x)}</span> <strong className={`att-${CELL[p.cells[x].code] ?? 'muted'}`}>{p.cells[x].code}</strong></li>)}</ul></details>
                    </li>
                  ))}
                </ul>
              )}>
              {p => (
                <tr key={p.employeeId} data-testid="rgs-row">
                    <th scope="row" data-label={t('monthlyRegister.person')}><Truncate text={p.name} /> <span className="muted small">{p.code}</span></th>
                    {d.days.map((x) => { const c = p.cells[x]; return <td key={x} data-label={x.slice(8)} className={c ? `att-cell att-${CELL[c.code] ?? 'muted'}` : 'att-cell'}>{c && <button type="button" className="att-cell-btn" onClick={() => setOpen({ employeeId: p.employeeId, date: x, name: p.name })} aria-label={`${p.name}, ${x}: ${optionLabel(DAY_STATUS[c.status])}`} data-testid="rgs-cell" data-code={c.code}>{c.code}{c.late ? '*' : ''}</button>}</td>; })}
                    <td className="num" data-label={t('monthlyRegister.present')}>{p.totals.presentDays}</td><td className="num" data-label={t('monthlyRegister.paid')}>{p.totals.paidDays}</td><td className="num" data-label={t('monthlyRegister.lop')}>{p.totals.lopDays}</td><td className="num" data-label={t('monthlyRegister.otH')}>{p.totals.otHours}</td>
                  </tr>
              )}
            </RegisterTable>
          )}
          <p className="muted small" data-testid="rgs-legend">{t('monthlyRegister.late', { v: d.legend.map((l) => `${l.code} ${l.label}`).join(' · ') })}</p>
          {open && <DayPanel open={open} close={() => setOpen(null)} />}
          <p className="small hr-links"><Link to="/att/daily"><Truncate text={t('monthlyRegister.dailyAttendance')} /></Link> · <Link to="/att/lock"><Truncate text={t('monthlyRegister.periodLock')} /></Link> · <Link to="/att/approvals"><Truncate text={t('monthlyRegister.attendanceApprovals')} /></Link></p>
        </>
      )}
    </section>
  );
}

function DayPanel({ open, close }) {
  const t = useT('hr');
  const q = useQuery({ queryKey: ['att', 'day', open.employeeId, open.date], queryFn: () => regs.day(open.employeeId, open.date), retry: false });
  return (
    <aside className="mdm-panel" aria-label={t('monthlyRegister.dayOf', { name: open.name, date: open.date })} data-testid="rgs-day">
      <h2>{open.name}, {open.date}</h2>
      {q.isPending ? <Skeleton label={t('monthlyRegister.loadingTheDay')} rows={2} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <p><strong>{q.data.statusLabel}</strong>{q.data.locked ? " " + t('monthlyRegister.locked') : ''}{' '}{t('monthlyRegister.worked')}{' '}{hoursText(q.data.workedMinutes)}{' '}{t('monthlyRegister.overtimePaid')}{' '}{hoursText(q.data.otPaidMinutes)}{' '}{t('monthlyRegister.paidDayLossOf', { paidDay: q.data.paidDay ?? '', lopDay: q.data.lopDay ?? '' })}</p>
          <p className="small">{t('monthlyRegister.in')}{' '}{q.data.inTime ?? '—'}{' '}{t('monthlyRegister.out')}{' '}{q.data.outTime ?? '—'}{' '}{t('monthlyRegister.madeFrom')}{' '}{q.data.source.toLowerCase()}</p>
          {q.data.flags.length > 0 && <ul className="mdm-list">{q.data.flags.map((f) => <li key={f.code}>{f.label}</li>)}</ul>}
          {q.data.requests.length > 0 && <p className="small">{t('monthlyRegister.requests', { v: q.data.requests.map((r) => `${r.docNo} (${r.status.toLowerCase()})`).join(', ') })}</p>}
        </>
      )}
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="rgs-day-close"><Truncate text={t('monthlyRegister.close')} /></button></ActionBar>
    </aside>
  );
}
