import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field } from '../core/pages/ui.jsx';
import { bd } from './api.js';
import { whenIST } from '../bd/cls.js';
import './bud-cls.css';

/** The query of the address, followed when the page moves to another record of the same route. */
export function useSearch() {
  const [search, setSearch] = useState(window.location.search);
  useEffect(() => { const on = () => setSearch(window.location.search); window.addEventListener('popstate', on); return () => window.removeEventListener('popstate', on); }, []);
  return new URLSearchParams(search);
}
/** The project chooser: the projects with a project master whose budgets the person may see. `id` (the test id by default) is what a form summary links to. */
export function ProjectSelect({ value, onChange, testId = 'bd-project', id = testId, required = false, error = null }) {
  const t = useT('bud');
  const q = useQuery({ queryKey: ['bud', 'projects'], queryFn: bd.projects, retry: false });
  return (
    <Field label={t('f.project')} name="projectId" error={error}>
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)} required={required} data-testid={testId}>
        <option value="">{t('f.chooseProject')}</option>
        {(q.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
      </select>
    </Field>
  );
}
/** A horizontal bar for a share of the total, drawn with the design tokens (P356-P367: the sizes in bud-cls.css; `tone` "up" or "down" for a change). */
export function ShareBar({ pct, label, tone = '' }) {
  return <span role="img" aria-label={label} className="bd-bar"><span className={`bd-bar-fill${tone ? ` bd-bar-${tone}` : ''}`} style={{ '--bd-pct': Math.max(0, Math.min(100, Number(pct) || 0)) }} /></span>;
}
/** P356-P367: the approvals and the audit trail of a budget record, oldest first, each moment in India time (it was the server's UTC text cut to 16 characters). */
export function BudHistory({ data, testid, t }) {
  const rows = [...(data?.approvals ?? []).map((a) => ({ at: a.at, text: `${a.step_code ? `${a.step_code} ` : ''}${a.event} · ${a.actor}${a.comment ? `: ${a.comment}` : ''}` })), ...(data?.audit ?? []).map((a) => ({ at: a.at, text: `${a.action} · ${a.actor ?? a.by ?? ''}${a.reason ? `: ${a.reason}` : ''}` }))]
    .sort((x, y) => String(x.at).localeCompare(String(y.at)));
  if (rows.length === 0) return <p className="muted" data-testid={testid}>{t('page.noHistory')}</p>;
  return <ul className="mdm-list" data-testid={testid}>{rows.map((x, i) => <li key={i}><span className="muted small">{whenIST(x.at)}</span> {x.text}</li>)}</ul>;
}