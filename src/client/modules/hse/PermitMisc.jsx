import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import './forms.css';
import { useSession } from '../core/api/index.js';
import { hse, qs } from './api.js';
import { ErrorLine, big, useRecord, useRunner } from './HseParts.jsx';
import { PermitState, stamp } from './PermitsPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Active Permits board per site, Permit Approvals worklist and Permit Types (part 19.02).
const boardLink = { display: 'inline-flex', alignItems: 'center', minHeight: 'var(--erp-target-min)' };

function Card({ x }) {
  const t = useT('hse');
  return (
    <li className="mdm-panel" style={{ overflowWrap: 'anywhere' }} data-testid="hse-board-card" data-risk={x.riskClass}>
      <h3><Link style={boardLink} to={`/hse/permits?id=${x.id}`}>{x.docNo}</Link></h3>
      <PermitState x={x} /> {x.riskClass === 'HIGH' && <StatusBadge status="REJECTED" label={t('pm.high')} />}
      <p>{x.title}</p><p>{x.type} · {x.location ?? '—'}</p>
      <p>{t('pm.from')}: {stamp(x.validFrom)} · {t('pm.to')}: {stamp(x.validTo)}
        {x.minutesLeft != null && <> · {t('pm.left', { n: x.minutesLeft })}</>}</p>
      <p>{t('pm.workers')}: {x.workerCount} · {t('pm.supervisor')}: {x.supervisor}</p>
      {x.suspendedReason && x.permitStatus === 'SUSPENDED' && <p className="field-error">{x.suspendedReason}</p>}
    </li>
  );
}

export function PermitBoardPage() {
  const t = useT('hse');
  usePageTitle(t('pb.title'));
  const [siteId, setSiteId] = useState('');
  const sites = useQuery({ queryKey: ['hse', 'permit-board-sites'], queryFn: () => hse.get('/permits/board/sites'), retry: false });
  const board = useQuery({
    queryKey: ['hse', 'permit-board', siteId],
    queryFn: () => hse.get(`/permits/board${qs({ siteId })}`),
    refetchInterval: 30_000,
    retry: false,
  });
  if (board.error?.status === 403 || sites.error?.status === 403) {
    return <NoPermission what={t('pb.title')} permission="hse.permit.view" />;
  }
  const totals = board.data?.totals;
  const groups = ['active', 'onHold', 'suspended', 'expired', 'waiting'];
  return (
    <section aria-labelledby="pb-h" data-testid="hse-permit-board">
      <PageHeader id="pb-h" title={t('pb.title')} subtitle={<>{t('pb.intro')} <Link style={boardLink} to="/hse/permits">{t('pm.register')}</Link></>} />
      <div className="form-grid no-print">
        <Field label={t('site')} name="siteId" error={null}>
          <select value={siteId} onChange={e => setSiteId(e.target.value)} disabled={!sites.data} style={big} data-testid="hse-board-site">
            <option value="">{t('kpi.allSites')}</option>
            {(sites.data ?? []).map(site => <option key={site.id} value={site.id}>{site.code} {site.name}</option>)}
          </select>
        </Field>
        {sites.isError && <ErrorState error={sites.error} onRetry={sites.refetch} />}
      </div>
      {board.isPending && <Skeleton label={t('pb.title')} rows={4} />}
      {board.isError && <ErrorState error={board.error} onRetry={board.refetch} />}
      {board.isSuccess && <>
        <p role="status" data-testid="hse-board-totals">{t('pb.totals', { active: totals.active, soon: totals.expiringSoon, suspended: totals.suspended, hold: totals.onHold, waiting: totals.waiting })}</p>
        {groups.every(group => board.data[group].length === 0) && <div className="empty-state" data-testid="hse-board-empty"><h2>{t('pb.emptyTitle')}</h2><p>{t('pb.emptyBody')}</p></div>}
        {groups.map(group => board.data[group].length > 0 && <div key={group}>
          <h2>{t(`pb.${group}`)} ({board.data[group].length})</h2>
          <ul style={{ listStyle: 'none', padding: 0 }}>{board.data[group].map(permit => <Card key={permit.id} x={permit} />)}</ul>
        </div>)}
      </>}
    </section>
  );
}
function PermitDecision({ permit, busy, run, refresh }) {
  const t = useT('hse');
  const common = useT('common');
  const [comment, setComment] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [working, setWorking] = useState(false);
  const input = useRef(null);
  const attempt = useRef(null);
  const complete = useRef(false);
  const problems = permit.workers.flatMap(worker => worker.problems);

  async function decide(action) {
    if (busy || working || complete.current) return;
    const reason = comment.trim();
    if (action !== 'approve' && reason.length < 5) {
      setInvalid(true);
      input.current.focus();
      return;
    }
    setInvalid(false);
    setWorking(true);
    if (attempt.current?.action !== action || attempt.current.reason !== reason) {
      attempt.current = { action, reason, key: globalThis.crypto.randomUUID() };
    }
    try {
      await run(async () => {
        try {
          const result = await hse.decide(permit.taskId, action, reason || null, attempt.current.key);
          complete.current = true;
          return result;
        } catch (error) {
          if (error.status === 409) await refresh();
          throw error;
        }
      }, t(`done.${action}`));
    } finally {
      setWorking(false);
    }
  }

  return (
    <li className="mdm-panel form-grid" style={{ overflowWrap: 'anywhere' }} data-testid="hse-pa-card">
      <div><h2><Link style={{ display: 'inline-flex', alignItems: 'center', ...big }} to={`/hse/permits?id=${permit.id}`}>{permit.docNo}</Link></h2>
        <p>{permit.title}</p><p>{permit.type} · {permit.location ?? '—'} {permit.riskClass === 'HIGH' && <StatusBadge status="REJECTED" label={t('pm.high')} />}</p>
        <p>{t('pm.from')}: {stamp(permit.validFrom)} · {t('pm.to')}: {stamp(permit.validTo)}</p>
        <p>{t('pm.workers')}: {permit.workerCount} · {permit.requestedBy}</p>
        {problems.length > 0 && <p className="field-error">{problems.join('; ')}</p>}
      </div>
      <fieldset aria-busy={working} disabled={busy || working || complete.current}>
        <legend>{t('decision')}</legend>
        {invalid && <p role="alert" id={`reason-${permit.taskId}`} className="field-error">{t('sayWhy')}</p>}
        <Field label={t('comment')} name="comment" error={null}>
          <input ref={input} value={comment} aria-invalid={invalid} aria-describedby={invalid ? `reason-${permit.taskId}` : undefined}
            onChange={e => { setComment(e.target.value); if (e.target.value.trim().length >= 5) setInvalid(false); }}
            style={{ ...big, maxWidth: '100%' }} data-testid="hse-pa-comment" />
        </Field>
        <div className="actions-row">{[['approve', 'approve'], ['return', 'returnIt'], ['reject', 'reject']].map(([action, label]) => (
          <button key={action} type="button" className={action === 'approve' ? 'btn btn-primary' : 'btn'} style={big}
            onClick={() => decide(action)} data-testid={`hse-pa-${action}`}>{t(label)}</button>
        ))}</div>
      </fieldset>
      {working && <p role="status">{common('working')}</p>}
    </li>
  );
}

export function PermitApprovalsPage() {
  const t = useT('hse');
  usePageTitle(t('pa.title'));
  const { error, run, busy, note } = useRunner();
  const q = useQuery({ queryKey: ['hse', 'permit-pending'], queryFn: () => hse.get('/permits/pending'), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('pa.title')} permission="hse.permit.approve" />;
  if (q.isPending) return <Skeleton label={t('pa.title')} rows={3} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  return (
    <section aria-labelledby="pa-h" data-testid="hse-permit-approvals">
      <PageHeader id="pa-h" title={t('pa.title')} subtitle={<>{t('pa.intro')} <Link style={{ display: 'inline-flex', alignItems: 'center', ...big }} to="/hse/permits">{t('pm.register')}</Link></>} />
      <ErrorLine error={error} id="hse-pa-error" />
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      {note && <p className="mdm-banner" role="status" data-testid="hse-pa-note">{note}</p>}
      {q.data.length === 0 ? <div className="empty-state" data-testid="hse-pa-empty"><h2>{t('pa.emptyTitle')}</h2><p>{t('pa.emptyBody')}</p></div> : (
        <ul style={{ listStyle: 'none', padding: 0 }}>{q.data.map(permit => (
          <PermitDecision key={permit.taskId} permit={permit} busy={busy || q.isError} run={run} refresh={q.refetch} />
        ))}</ul>)}
    </section>
  );
}
const blankPermitType = {
  code: '', name: '', riskClass: 'NORMAL', maxHours: 12, requiredCerts: [], requiresGasTest: false,
  gases: [], requiresIsolation: false, conflicts: '',
};

function NewPermitType() {
  const t = useT('hse');
  const common = useT('common');
  const { error, run, busy, note } = useRunner();
  const [v, setV] = useState(blankPermitType);
  const attempt = useRef(null);
  const oq = useQuery({ queryKey: ['hse', 'permit-type-options'], queryFn: () => hse.get('/permit-types/options'), retry: false });
  const o = oq.data;
  const toggle = (k, val) => setV({ ...v, [k]: v[k].includes(val) ? v[k].filter(x => x !== val) : [...v[k], val] });
  async function save(event) {
    event.preventDefault();
    if (busy || !oq.isSuccess) return;
    const payload = {
      ...v, maxHours: Number(v.maxHours), gases: v.requiresGasTest ? v.gases : [],
      conflicts: v.conflicts.split(',').map(code => code.trim()).filter(Boolean),
    };
    const signature = JSON.stringify(payload);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: globalThis.crypto.randomUUID() };
    const saved = await run(() => hse.make('/permit-types', payload, attempt.current.key), t('pt.saved'));
    if (saved) {
      attempt.current = null;
      setV(blankPermitType);
    }
  }
  return (
    <details className="mdm-panel no-print" data-testid="hse-pt-form"><summary>{t('pt.new')}</summary>
        {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
        {oq.isPending && <Skeleton label={t('pt.new')} rows={1} />}
        <form onSubmit={save}><fieldset disabled={busy}><ErrorLine error={error} id="hse-pt-error" />{note && <p className="mdm-banner" role="status" data-testid="hse-pt-note">{note}</p>}
        <div className="form-grid"><Field label={t('lib.code')} name="code" error={error}><input required minLength={2} value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} maxLength={40} style={big} data-testid="hse-pt-code" /></Field><Field label={t('pt.name')} name="name" error={error}><input required minLength={3} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={120} style={big} data-testid="hse-pt-name" /></Field>
          <Field label={t('pt.risk')} name="riskClass" error={error}><select value={v.riskClass} onChange={(e) => setV({ ...v, riskClass: e.target.value })} style={big} data-testid="hse-pt-risk"><option value="NORMAL">{t('pt.NORMAL')}</option><option value="HIGH">{t('pt.HIGH')}</option></select></Field>
          <Field label={t('pt.maxHours')} name="maxHours" error={error}><input required type="number" min="1" max="24" value={v.maxHours} onChange={(e) => setV({ ...v, maxHours: e.target.value })} style={big} /></Field>
          <Field label={t('pt.conflicts')} name="conflicts" error={error}><input value={v.conflicts} onChange={(e) => setV({ ...v, conflicts: e.target.value })} placeholder={t('permitMisc.hotConf')} style={big} /></Field></div>
        <fieldset><legend>{t('pt.certs')}</legend>{(o?.certTypes ?? []).map((c) => <label key={c.code} style={{ display: 'inline-block', minHeight: 'var(--erp-target-min)', marginRight: 12 }}><input type="checkbox" checked={v.requiredCerts.includes(c.code)} onChange={() => toggle('requiredCerts', c.code)} /> {c.name}</label>)}</fieldset>
        <label style={{ display: 'block', minHeight: 'var(--erp-target-min)' }}><input type="checkbox" checked={v.requiresGasTest} onChange={(e) => setV({ ...v, requiresGasTest: e.target.checked })} data-testid="hse-pt-gas" /> {t('pt.gasTest')}</label>
        {v.requiresGasTest && <fieldset><legend>{t('pm.gas')}</legend>{(o?.gases ?? []).map((g) => <label key={g.code} style={{ display: 'inline-block', minHeight: 'var(--erp-target-min)', marginRight: 12 }}><input type="checkbox" checked={v.gases.includes(g.code)} onChange={() => toggle('gases', g.code)} /> {g.code}</label>)}</fieldset>}
        <label style={{ display: 'block', minHeight: 'var(--erp-target-min)' }}><input type="checkbox" checked={v.requiresIsolation} onChange={(e) => setV({ ...v, requiresIsolation: e.target.checked })} /> {t('pt.isolation')}</label>
        <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} aria-busy={busy}
          disabled={busy || !oq.isSuccess || v.code.trim().length < 2 || v.name.trim().length < 3} data-testid="hse-pt-save">{busy ? common('working') : t('save')}</button></div></fieldset></form></details>
  );
}

function PermitTypeDetail({ id }) {
  const t = useT('hse');
  const { q, guard } = useRecord('/permit-types', id, t('pt.title'), 'hse.permit_type.view');
  if (guard) return guard;
  const item = q.data;
  const fields = [
    ['lib.code', item.code], ['pt.risk', t(`pt.${item.riskClass}`)], ['pt.maxHours', item.maxHours],
    ['pt.certs', item.requiredCerts.join(', ')], ['pt.gasTest', t(item.requiresGasTest ? 'yes' : 'no')],
    ...(item.requiresGasTest ? [['pm.gas', item.gases.join(', ')]] : []),
    ['pt.isolation', t(item.requiresIsolation ? 'yes' : 'no')], ['pt.conflicts', item.conflicts.join(', ')],
    ['pm.ppe', item.ppe.join(', ')],
  ];
  return <section data-testid="hse-permit-type-detail" aria-labelledby="pt-detail">
    <PageHeader id="pt-detail" title={item.name} meta={<><Link className="btn" to="/hse/permit-types">{t('pt.title')}</Link> <StatusBadge status={item.status} /></>} />
    <dl className="mdm-panel">{fields.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd>{value || '—'}</dd></div>)}</dl>
  </section>;
}

const permitTypeRows = result => ({
  ...result, data: result.data.map(row => ({ ...row, risk: row.riskClass, gas: Number(row.requiresGasTest) })),
});

export function PermitTypesPage() {
  const t = useT('hse');
  usePageTitle(t('pt.title'));
  const session = useSession();
  const id = useSearch().get('id');
  if (id !== null) {
    if (!/^[1-9][0-9]*$/.test(id)) return <NoPermission what={t('pt.title')} permission="hse.permit_type.view" />;
    return <PermitTypeDetail id={id} />;
  }
  return (
    <section aria-labelledby="pt-h" data-testid="hse-permit-types">
      <PageHeader id="pt-h" title={t('pt.title')} subtitle={t('pt.intro')} />
      {session.data?.permissions.includes('hse.permit_type.create') && <NewPermitType />}
      <ListReport address selectList={permitTypeRows} listCode="hse.permit_types" endpoint="/hse/permit-types"
        exportEndpoint="/ui/lists/hse.permit_types/export" title={t('pt.title')} session={session.data}
        rowHref={r => `/hse/permit-types?id=${r.id}`} onOpen={r => navigateTo(`/hse/permit-types?id=${r.id}`)}
        cardFields={['code', 'name', 'risk', 'maxHours', 'status']} statusKey="status"
        empty={{ title: t('pt.emptyTitle'), text: t('pt.emptyBody') }} />
    </section>
  );
}
