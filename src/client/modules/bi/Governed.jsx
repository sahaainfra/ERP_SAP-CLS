// PACK-62 (27.01-27.03, ADR-816): governed reports. The datasets the person may use, their certification (maker-checker) and snapshots, a
// builder that runs only certified datasets (live or as of a captured month), saved reports, and schedules delivered through the outbound
// gateway with their delivery log. The server limits every row to the person's scope of the dataset's source permission.
import { reportSourcePermissions } from '../../../shared/governedAccess.js';
import { hasRoutePermission } from '../../platform/access/index.js';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card, Section } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { usePageTitle } from '../core/pages/ui.jsx';

const G = '/bi/governed';
const read = async (path) => (await api.get(path)).data;
const once = () => ({ headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
/** Paise (an integer) as a rupee string, without floating point. */
const rupees = (paise) => {
  const n = Number(paise ?? 0); const sign = n < 0 ? '-' : ''; const a = Math.abs(n);
  return `${sign}${Math.trunc(a / 100)}.${String(a % 100).padStart(2, '0')}`;
};

function useCell() {
  const { money, number } = useFormat();
  return (column, value) => (column.kind !== 'measure' ? (value ?? '—') : column.unit === 'paise' ? money(rupees(value)) : number(String(value ?? 0)));
}

function Problem({ error }) {
  if (!error) return null;
  return <div role="alert"><p>{error.message}</p>{Array.isArray(error.details) && <ul>{error.details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>}</div>;
}

function Result({ result }) {
  const t = useT('bi');
  const cell = useCell();
  if (!result) return null;
  return <div className="table-wrap" data-testid="governed-result">
    <p>{t('governed.resultMeta', { total: String(result.total), version: String(result.datasetVersion) })}{result.asOf ? ` · ${t('governed.asOf', { month: result.asOf })}` : ''}</p>
    {result.rows.length === 0 ? <EmptyState title={t('governed.noRows')} /> : <table className="data-table">
      <thead><tr>{result.columns.map((c) => <th key={c.key} scope="col" className={c.kind === 'measure' ? 'num' : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>{result.rows.map((r, i) => <tr key={i}>{result.columns.map((c) => <td key={c.key} className={c.kind === 'measure' ? 'num' : undefined}>{cell(c, r[c.key])}</td>)}</tr>)}</tbody>
    </table>}
  </div>;
}

function Certification({ dataset, session }) {
  const t = useT('bi');
  const cache = useQueryClient();
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const requests = useQuery({ queryKey: ['bi', 'governed', 'cert', dataset.code], queryFn: () => read(`${G}/datasets/${dataset.code}/certification`), retry: false });
  const refresh = () => cache.invalidateQueries({ queryKey: ['bi', 'governed'] });
  const submit = useMutation({ mutationFn: () => api.post(`${G}/datasets/${dataset.code}/certification`, { certify: !dataset.certified, reason }, once()), onSuccess: () => { setReason(''); return refresh(); } });
  const decide = useMutation({ mutationFn: ({ id, action, version }) => api.post(`${G}/certification-requests/${id}/decision`, { action, version, ...(comment ? { comment } : {}) }, once()), onSuccess: () => { setComment(''); return refresh(); } });
  const pending = requests.data?.find((r) => r.status === 'SUBMITTED');
  const role = pending?.chain[pending.currentStep - 1];
  const canDecide = pending && session?.user !== pending.requestedBy && role?.split('|').some((r) => session?.roles?.includes(r));
  return <div className="stack-sm">
    {requests.isPending && <Skeleton label={t('governed.certification')} />}
    {pending ? <>
      <p>{t('governed.pending', { by: pending.requestedBy, reason: pending.reason ?? '' })}</p>
      {canDecide && <form onSubmit={(e) => { e.preventDefault(); decide.mutate({ id: pending.id, action: e.nativeEvent.submitter?.value ?? 'approve', version: pending.version }); }}>
        <label>{t('governed.comment')}<input value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} /></label>
        <button className="btn btn-primary" value="approve" disabled={decide.isPending}>{t('governed.approve')}</button>
        <button className="btn" value="reject" disabled={decide.isPending}>{t('governed.reject')}</button>
      </form>}
    </> : requests.isSuccess && <form onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
      <label>{t('governed.reason')}<input value={reason} required minLength={5} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
      <button className="btn" disabled={submit.isPending}>{dataset.certified ? t('governed.requestRevoke') : t('governed.requestCertify')}</button>
    </form>}
    <Problem error={submit.error ?? decide.error} />
  </div>;
}

function Builder({ datasets, onSaved }) {
  const t = useT('bi');
  const certified = datasets.filter((d) => d.certified);
  const [code, setCode] = useState(certified[0]?.code ?? '');
  const dataset = certified.find((d) => d.code === code);
  const [dims, setDims] = useState([]);
  const [measures, setMeasures] = useState([]);
  const [asOf, setAsOf] = useState('');
  const [name, setName] = useState('');
  const definition = { dimensions: dims, measures, filters: {} };
  const run = useMutation({ mutationFn: async () => (await api.post(`${G}/query`, { dataset: code, ...definition, ...(asOf ? { asOf } : {}) })).data });
  const save = useMutation({ mutationFn: () => api.post(`${G}/reports`, { name, dataset: code, definition }, once()), onSuccess: () => { setName(''); onSaved(); } });
  if (!certified.length) return <EmptyState title={t('governed.noCertified')} />;
  const toggle = (list, set, k) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  return <div className="stack">
    <label>{t('governed.dataset')}<select value={code} onChange={(e) => { setCode(e.target.value); setDims([]); setMeasures([]); run.reset(); }}>
      {certified.map((d) => <option key={d.code} value={d.code}>{d.label} (v{d.version})</option>)}
    </select></label>
    {dataset && <>
      <fieldset><legend>{t('governed.dimensions')}</legend>{dataset.dimensions.map((d) => <label key={d.key} className="check">
        <input type="checkbox" checked={dims.includes(d.key)} disabled={!dims.includes(d.key) && dims.length >= 4} onChange={() => toggle(dims, setDims, d.key)} />{d.label}</label>)}</fieldset>
      <fieldset><legend>{t('governed.measures')}</legend>{dataset.measures.map((m) => <label key={m.key} className="check">
        <input type="checkbox" checked={measures.includes(m.key)} onChange={() => toggle(measures, setMeasures, m.key)} />{m.label}</label>)}</fieldset>
      <label>{t('governed.asOfMonth')}<input type="month" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></label>
      <div className="row-actions">
        <button className="btn btn-primary" disabled={!measures.length || run.isPending} onClick={() => run.mutate()}>{t('governed.run')}</button>
      </div>
      <Problem error={run.error} />
      <Result result={run.data} />
      {run.data && !asOf && <form className="row-actions" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <label>{t('governed.reportName')}<input value={name} required maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
        <button className="btn" disabled={save.isPending}>{t('governed.save')}</button>
      </form>}
      <Problem error={save.error} />
    </>}
  </div>;
}

function Schedules({ reports }) {
  const t = useT('bi');
  const cache = useQueryClient();
  const list = useQuery({ queryKey: ['bi', 'governed', 'schedules'], queryFn: () => read(`${G}/schedules`) });
  const [open, setOpen] = useState(null);
  const deliveries = useQuery({ queryKey: ['bi', 'governed', 'deliveries', open], queryFn: () => read(`${G}/schedules/${open}/deliveries`), enabled: Boolean(open) });
  const create = useMutation({ mutationFn: (body) => api.post(`${G}/schedules`, body, once()), onSuccess: () => cache.invalidateQueries({ queryKey: ['bi', 'governed', 'schedules'] }) });
  const change = useMutation({ mutationFn: ({ id, ...body }) => api.put(`${G}/schedules/${id}`, body), onSuccess: () => cache.invalidateQueries({ queryKey: ['bi', 'governed', 'schedules'] }) });
  const mine = reports.filter((r) => r.mine);
  return <div className="stack">
    {mine.length > 0 && <form className="row-actions" onSubmit={(e) => {
      e.preventDefault(); const f = new FormData(e.currentTarget);
      const role = String(f.get('role') ?? '');
      create.mutate({ reportId: Number(f.get('reportId')), frequency: f.get('frequency'), channel: f.get('channel'), ...(role ? { target: 'ROLE', role } : {}) });
    }}>
      <label>{t('governed.report')}<select name="reportId">{mine.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>{t('governed.frequency')}<select name="frequency">{['DAILY', 'WEEKLY', 'MONTHLY'].map((f) => <option key={f} value={f}>{t(`governed.freq.${f}`)}</option>)}</select></label>
      <label>{t('governed.channel')}<select name="channel">{['EMAIL', 'WHATSAPP'].map((c) => <option key={c} value={c}>{t(`governed.channel.${c}`)}</option>)}</select></label>
      <label>{t('governed.forRole')}<input name="role" maxLength={20} pattern="[A-Z][A-Z0-9-]{1,19}" /></label>
      <button className="btn btn-primary" disabled={create.isPending}>{t('governed.schedule')}</button>
    </form>}
    <Problem error={create.error ?? change.error} />
    {list.isPending && <Skeleton label={t('governed.schedules')} />}
    {list.error && <ErrorState error={list.error} onRetry={list.refetch} />}
    {list.data?.length === 0 && <EmptyState title={t('governed.noSchedules')} />}
    {list.data?.length > 0 && <table className="data-table"><thead><tr>
      <th scope="col">{t('governed.report')}</th><th scope="col">{t('governed.recipients')}</th><th scope="col">{t('governed.frequency')}</th><th scope="col">{t('governed.status')}</th><th scope="col" />
    </tr></thead><tbody>{list.data.map((s) => <tr key={s.id}>
      <td>{reports.find((r) => r.id === s.reportId)?.name ?? s.reportId}</td>
      <td>{s.target === 'ROLE' ? t('governed.role', { role: s.role }) : t('governed.me')} · {t(`governed.channel.${s.channel}`)}</td>
      <td>{t(`governed.freq.${s.frequency}`)}</td><td>{s.status}</td>
      <td className="row-actions">
        <button className="btn" onClick={() => change.mutate({ id: s.id, status: s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE', version: s.version })}>{s.status === 'ACTIVE' ? t('governed.pause') : t('governed.resume')}</button>
        <button className="btn" onClick={() => setOpen(open === s.id ? null : s.id)}>{t('governed.deliveries')}</button>
      </td>
    </tr>)}</tbody></table>}
    {open && deliveries.data && (deliveries.data.length === 0 ? <EmptyState title={t('governed.noDeliveries')} /> : <ul>{deliveries.data.map((d) => <li key={d.id}>
      {d.scheduledFor} · {d.recipient} · {d.status}{d.messageStatus ? ` (${d.messageStatus})` : ''}{d.detail ? ` · ${d.detail}` : ''}</li>)}</ul>)}
  </div>;
}

function SavedReports({ reports, onChange }) {
  const t = useT('bi');
  const [result, setResult] = useState(null);
  const run = useMutation({ mutationFn: async (id) => (await api.post(`${G}/reports/${id}/run`, {})).data, onSuccess: setResult });
  const remove = useMutation({ mutationFn: ({ id, version }) => api.delete(`${G}/reports/${id}?version=${version}`), onSuccess: onChange });
  if (!reports.length) return <EmptyState title={t('governed.noReports')} />;
  return <div className="stack">
    <ul className="stack-sm">{reports.map((r) => <li key={r.id} className="row-actions">
      <strong>{r.name}</strong> <span>{r.dataset} v{r.datasetVersion}{r.mine ? '' : ` · ${t('governed.sharedBy', { owner: r.owner })}`}{r.current ? '' : ` · ${t('governed.outdated')}`}</span>
      <button className="btn" onClick={() => run.mutate(r.id)} disabled={run.isPending}>{t('governed.run')}</button>
      {r.mine && <button className="btn" onClick={() => remove.mutate(r)} disabled={remove.isPending}>{t('governed.delete')}</button>}
    </li>)}</ul>
    <Problem error={run.error ?? remove.error} />
    {result && <Result result={result} />}
  </div>;
}

export function GovernedReports({ session }) {
  const t = useT('bi');
  usePageTitle(t('pages.governedReports'));
  const cache = useQueryClient();
  const datasets = useQuery({ queryKey: ['bi', 'governed', 'datasets'], queryFn: () => read(`${G}/datasets`) });
  const canReadReports = hasRoutePermission(session?.permissions, reportSourcePermissions);
  const reports = useQuery({ queryKey: ['bi', 'governed', 'reports'], enabled: canReadReports, queryFn: () => read(`${G}/reports`) });
  const reload = () => cache.invalidateQueries({ queryKey: ['bi', 'governed'] });
  return <div className="page">
    <PageHeader title={t('pages.governedReports')} subtitle={t('governed.subtitle')} />
    {datasets.isPending && <Skeleton label={t('governed.datasets')} />}
    {datasets.error && <ErrorState error={datasets.error} onRetry={datasets.refetch} />}
    {datasets.data && <>
      <Section title={t('governed.datasets')}>
        {datasets.data.length === 0 ? <EmptyState title={t('governed.noDatasets')} /> : <div className="card-grid">{datasets.data.map((d) => <Card key={d.code} title={`${d.label} · v${d.version}`}
          subtitle={d.certified ? t('governed.certified') : t('governed.notCertified')}>
          <p>{d.snapshot ? t('governed.snapshot', { month: d.snapshot.period, rows: String(d.snapshot.rows) }) : t('governed.noSnapshot')}</p>
          <p className="muted">{d.dimensions.map((x) => x.label).join(', ')} · {d.measures.map((x) => x.label).join(', ')}</p>
          {d.canCertify && <Certification dataset={d} session={session} />}
        </Card>)}</div>}
      </Section>
      {canReadReports && <>
        <Section title={t('governed.builder')}><Builder datasets={datasets.data.filter((dataset) => session.permissions.includes(dataset.sourcePermission))} onSaved={reload} /></Section>
        <Section title={t('governed.savedReports')}>
          {reports.error ? <ErrorState error={reports.error} onRetry={reports.refetch} /> : reports.data && <SavedReports reports={reports.data} onChange={reload} />}
        </Section>
        <Section title={t('governed.schedules')}>{reports.data && <Schedules reports={reports.data} />}</Section>
      </>}
    </>}
  </div>;
}
