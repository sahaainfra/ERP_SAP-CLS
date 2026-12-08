import { useQuery } from '@tanstack/react-query';
import { Field, Link } from '../core/pages/ui.jsx';
import { Summary, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { an, fmtDate } from './api.js';
import { checkPeriod } from './proc-checks.js';

// Pieces the procurement dashboard and its reports share (part 15.10).
/** Horizontal bars for labelled values: the widest is the full width; each bar is a link when the row has one. A zero draws no bar (P442: a stub read as a small figure). */
export function Bars({ rows, format, testId, label }) {
  const max = Math.max(1, ...rows.map((r) => r.value ?? r.count ?? 0));
  return (
    <ul className="bars" data-testid={testId} aria-label={label} style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {rows.map((r) => { const v = r.value ?? r.count ?? 0; const w = v === 0 ? 0 : Math.max(2, Math.round((v / max) * 100)); const text = <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span>{r.label}</span><strong>{format(v)}</strong></span>;
        return (<li key={r.key ?? r.label} data-testid={`${testId}-row`} style={{ margin: '6px 0' }}>{r.link ? <Link to={r.link}>{text}</Link> : text}
          <div role="presentation" style={{ height: 10, borderRadius: 5, background: 'var(--erp-color-status-info-bg)' }}><div style={{ width: `${w}%`, height: '100%', borderRadius: 5, background: 'var(--erp-color-status-info-solid)' }} /></div></li>); })}
    </ul>
  );
}

/** The parameter panel: project and period. */
export function ParamPanel({ t, value, onChange, children }) {
  const pq = useQuery({ queryKey: ['proc', 'an-projects'], queryFn: an.projects, retry: false }); const set = (k, v) => onChange({ ...value, [k]: v });
  return (
    <div className="mdm-panel no-print" data-testid="an-params"><div className="form-grid">
      <label>{t('x.project')}<select value={value.projectId ?? ''} onChange={(ev) => set('projectId', ev.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="an-project"><option value="">{t('n.allProjects')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></label>
      <label>{t('n.from')}<input type="date" value={value.from ?? ''} onChange={(ev) => set('from', ev.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="an-from" /></label>
      <label>{t('n.to')}<input type="date" value={value.to ?? ''} onChange={(ev) => set('to', ev.target.value)} style={{ minHeight: 'var(--erp-target-min)' }} data-testid="an-to" /></label>{children}</div></div>
  );
}

// P441-P443: the project and period of a report kept in the address (a reload, a shared link and Back show the same), checked before they are asked for: a date that is not a day, or an end before
// the start, is said in a summary linked to the field and the report is not asked again; the last figures stay on the page meanwhile. `extra` names further parameters and their defaults.
export function useReportParams(extra = {}) {
  const [a, setA] = useAddressParams({ projectId: '', from: '', to: '', ...extra });
  const found = checkPeriod(a);
  return { a, setA, found, ok: Object.keys(found).length === 0, f: { projectId: a.projectId, from: a.from, to: a.to } };
}

/** The parameter form of a report: project and period (and `children`), each change written to the address with `reset` (e.g. a closed drill-down). */
export function ReportParams({ t, p, label, reset = {}, fallback, testid, children }) {
  const pq = useQuery({ queryKey: ['proc', 'an-projects'], queryFn: an.projects, retry: false });
  const err = p.ok ? null : mineOf(t, p.found); const set = (k, v) => p.setA({ ...reset, [k]: v });
  return (
    <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={label} data-testid="an-params"><div className="form-grid">
      <Field label={t('x.project')} name="projectId"><select id="an-project-i" value={p.a.projectId} onChange={(ev) => set('projectId', ev.target.value)} data-testid="an-project"><option value="">{t('n.allProjects')}</option>{(pq.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></Field>
      <Field label={t('n.from')} name="from" error={err}><input id="an-from-i" type="date" value={p.a.from} onChange={(ev) => set('from', ev.target.value)} data-testid="an-from" /></Field>
      <Field label={t('n.to')} name="to" error={err}><input id="an-to-i" type="date" value={p.a.to} onChange={(ev) => set('to', ev.target.value)} data-testid="an-to" /></Field>{children}</div>
      {!p.ok && <Summary t={t} error={err} fieldOf={{ from: ['an-from-i', t('n.from')], to: ['an-to-i', t('n.to')] }} fallback={fallback} testid={testid} />}</form>
  );
}

/** What a report shows: the project (or all the person may see), the period the server used and the unit of its amounts. */
export function ReportScope({ t, d, testid, unit = true }) {
  const pq = useQuery({ queryKey: ['proc', 'an-projects'], queryFn: an.projects, retry: false });
  const pj = d.project ? (pq.data ?? []).find((x) => x.id === d.project.id) : null;
  return <p className="muted" data-testid={testid}>{d.project ? `${d.project.code}${pj ? ` · ${pj.name}` : ''}` : t('n.allProjects')} · {fmtDate(d.period.from)} – {fmtDate(d.period.to)}{unit ? ` · ${t('n.unitRs')}` : ''}</p>;
}
