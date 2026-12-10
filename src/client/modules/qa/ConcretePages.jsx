import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ErrorSummary } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import TestExport from './TestExport.jsx';
import './qa-test-pages.css';
import { fmtDate, qa, qs } from './api.js';
import { sel } from './QaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Concrete Strength Acceptance and Concrete Traceability (part 18.05): the groups of four 28-day results by grade against the IS 456 mean and individual limits; and the chain from a batch, truck, sample or pour to the cubes and their results.
export function AcceptancePage() {
  const t = useT('qa'); usePageTitle(t('ca.title')); const session = useSession();
  const [projectId, setProjectId] = useState(() => new URLSearchParams(location.search).get('projectId') ?? '');
  const filter = qs({ projectId });
  const selectProject = (id) => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('projectId', id);
    else url.searchParams.delete('projectId');
    history.replaceState(history.state, '', url);
    setProjectId(id);
  };
  const oq = useQuery({ queryKey: ['qa', 'projects'], queryFn: () => qa.get('/projects').then((p) => ({ projects: p })), retry: false });
  const q = useQuery({ queryKey: ['qa', 'acceptance', projectId], queryFn: () => qa.get(`/concrete-acceptance${filter}`), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('ca.title')} permission="qa.pour_card.view" />;
  const a = q.data;
  return (
    <section className="qa-test-page" aria-labelledby="ca-h" data-testid="qa-acceptance"><PageHeader id="ca-h" title={t('ca.title')} subtitle={a && <>{t('ca.rule', { m: a.margin, d: a.drop })} · {t('ca.failedGroups', { n: a.failedGroups })}</>} />
      <div className="mdm-panel no-print"><label>{t('project')}<select value={projectId} onChange={(e) => selectProject(e.target.value)} style={sel} data-testid="ca-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select></label>{a && session.data?.permissions.includes('qa.pour_card.export') && <TestExport key={projectId} path={`/concrete-acceptance/export${filter}`} filename="concrete-acceptance.csv" testId="ca-export" />}</div>
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.fetchStatus === 'paused' && <p role="status">{t('report.reconnect')}</p>}
      {q.isLoading && <Skeleton label={t('ca.title')} rows={4} />}
      {a && <p role="status">{t('ca.scope', { scope: (oq.data?.projects ?? []).find(p => String(p.id) === projectId)?.code ?? (projectId || t('allProjects')), date: fmtDate(q.dataUpdatedAt) })}</p>}
      {a && (a.rows.length === 0 ? <EmptyState title={t('ca.emptyTitle')} message={t('ca.emptyBody')} /> : a.rows.map((g) => (
        <div className="table-scroll" key={`${g.projectId}-${g.grade}`}><table className="data-table" data-testid="ca-table"><caption>{g.project} · {g.grade}</caption><thead><tr><th>{t('ca.group')}</th><th>{t('ca.samples')}</th><th className="num">{t('cube.mean')}</th><th className="num">{t('ca.required')}</th><th className="num">{t('ca.lowest')}</th><th>{t('ins.verdict')}</th></tr></thead>
          <tbody>{g.groups.map((x) => <tr key={x.groupNo} data-testid="ca-group" data-accepted={String(x.accepted)}><td>{x.groupNo}</td><td>{x.samples.map((s) => <Link key={s.sampleId} to={`/qa/cubes?id=${s.sampleId}`}>{s.sampleNo} </Link>)}</td><td className="num">{x.mean}</td><td className="num">{x.required}</td><td className="num">{x.lowest ?? '—'}</td><td>{x.complete ? <StatusBadge status={x.accepted ? 'APPROVED' : 'REJECTED'} label={x.accepted ? t('ca.accepted') : !x.meanOk ? t('ca.meanShort') : t('ca.individualLow')} /> : <StatusBadge status="DRAFT" label={t('ca.needMore', { n: x.needMore })} />}</td></tr>)}</tbody></table></div>)))}
    </section>
  );
}
export function TraceabilityPage() {
  const t = useT('qa'); usePageTitle(t('ct.title')); const [key, setKey] = useState(() => new URLSearchParams(location.search).get('q')?.trim() ?? '');
  const [text, setText] = useState(key);
  const [invalid, setInvalid] = useState(false);
  const q = useQuery({ queryKey: ['qa', 'trace', key], queryFn: () => qa.get(`/concrete-traceability?q=${encodeURIComponent(key)}`), enabled: Boolean(key), retry: false });
  const search = (event) => {
    event.preventDefault();
    const next = text.trim();
    setInvalid(!next);
    const url = new URL(location.href);
    if (next) url.searchParams.set('q', next);
    else url.searchParams.delete('q');
    history.replaceState(history.state, '', url);
    if (next && next === key) q.refetch();
    setKey(next);
  };
  if (q.error?.status === 403) return <NoPermission what={t('ct.title')} permission="qa.pour_card.view" />;
  return (
    <section className="qa-test-page" aria-labelledby="ct-h" data-testid="qa-trace"><PageHeader id="ct-h" title={t('ct.title')} subtitle={t('ct.intro')} />
      <form className="mdm-panel no-print" onSubmit={search}>
        <ErrorSummary errors={invalid ? { q: t('form.required') } : {}} labelOf={() => t('ct.search')} /><Field label={t('ct.search')} name="q"><input id={fieldId('q')} aria-required="true" aria-invalid={invalid} value={text} onChange={(e) => { setText(e.target.value); setInvalid(false); }} maxLength={80} style={sel} data-testid="ct-q" /></Field><button type="submit" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-min)' }} data-testid="ct-go">{t('ct.go')}</button></form>
      {q.fetchStatus === 'paused' && <p role="status">{t('report.reconnect')}</p>}{q.isFetching && <Skeleton label={t('ct.title')} rows={3} />}{q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && q.data.pours.length === 0 && <EmptyState title={t('ct.emptyTitle')} message={t('ct.emptyBody')} />}
      {q.data?.pours.map((p) => (
        <div className="mdm-panel" key={p.pourCardId} data-testid="ct-pour"><h2><Link to={`/qa/pour-cards?id=${p.pourCardId}`}>{p.docNo}</Link> · {p.element} · {p.grade}</h2><p className="muted">{p.project} · {t(`pour.${p.pourStatus}`)} · {p.actualVolume} m³{p.pourStart ? ` · ${fmtDate(p.pourStart)}` : ''}</p>
          <div className="table-scroll"><table className="data-table" data-testid="ct-tickets"><thead><tr><th>{t('pc.ticketNo')}</th><th>{t('pc.batch')}</th><th>{t('pc.truck')}</th><th className="num">{t('pc.qty')}</th><th>{t('pc.samples')}</th>{p.tickets.some((k) => 'batch' in k) && <th>{t('ct.cubes')}</th>}</tr></thead><tbody>{p.tickets.map((k) => <tr key={k.id} data-testid="ct-ticket"><td>{k.ticketNo}</td><td>{k.batchRef ?? '—'}{'batch' in k && <div className="muted" data-testid="ct-batch">{k.batch ? <>{t('ct.batchOf', { batch: k.batch.batchNo, plant: k.batch.plant ?? '—', mix: k.batch.mix ?? '—' })}{k.batch.varianceFlag && <> · <strong data-testid="ct-weight-flag">{t('ct.weightFlag')}</strong></>}</> : t('ct.noBatch')}</div>}</td><td>{k.truckNo ?? '—'}</td><td className="num">{k.qty}</td><td>{k.samples.join(', ') || '—'}</td>{'batch' in k && <td data-testid="ct-cube-results">{(k.cubeResults ?? []).map((r) => `${r.sampleNo} ${r.ageDays}d: ${r.mean} (${t(`acc.${r.acceptance}`)})`).join(' · ') || '—'}</td>}</tr>)}</tbody></table></div>
          <div className="table-scroll"><table className="data-table" data-testid="ct-samples"><thead><tr><th>{t('cube.sample')}</th><th>{t('pc.castDate')}</th><th>{t('cube.results')}</th></tr></thead><tbody>{p.samples.map((s) => <tr key={s.id} data-testid="ct-sample"><td><Link to={`/qa/cubes?id=${s.id}`}>{s.sampleNo}</Link></td><td>{fmtDate(s.castDate)}</td><td>{s.results.map((r) => `${r.ageDays}d: ${r.mean} (${t(`acc.${r.acceptance}`)})`).join(' · ') || '—'}</td></tr>)}</tbody></table></div></div>))}
    </section>
  );
}
