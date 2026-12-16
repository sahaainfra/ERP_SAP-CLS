import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import ReportTable from './ReportTable.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { downloadReport } from '../bi/api.js';
import { Missing } from '../ai/aiParts.jsx';
import { ExportOutcome, FormErrors, check, onFields, summary, useAdmAct, useExport } from './adminParts.jsx';

// Part 29.05: the Migration Cockpit (board, UI v3 §3.6). Objects move from planned through trial loads (run and rolled back, with their
// reconciliation) and the owner's sign-off to the final load in the cut-over freeze. Migration is desk work: on a phone the board stacks.
// P742: the figures say what they count, their scope and as-of time, and have an exact-value table (the sign-offs waiting for the person
// first on a phone); every form is checked on submit with a summary that links to the field and keeps what was typed (no silently disabled
// button); a decision on a changed object offers Reload; a missing object is said as missing; closing the cut-over is asked first; each
// file says its progress and outcome.

const read = async (path) => (await api.get(path)).data;
const send = (method, path, body) => api[method](path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/admin/data-migration${p.toString() ? `?${p}` : ''}`);
};
const TONE = { PLANNED: 'DRAFT', TRIAL: 'IN_REVIEW', READY: 'IN_REVIEW', SIGNOFF: 'SUBMITTED', SIGNED_OFF: 'APPROVED', LOADED: 'COMPLETED' };
const RUN = { PASSED: 'APPROVED', FAILED: 'REJECTED', LOADED: 'COMPLETED', ROLLED_BACK: 'RETURNED' };
const LANES = [['PLANNED', ['PLANNED']], ['TRIAL', ['TRIAL', 'READY']], ['SIGNOFF', ['SIGNOFF']], ['SIGNED_OFF', ['SIGNED_OFF']], ['LOADED', ['LOADED']]];
const toMap = (text) => Object.fromEntries(String(text).split('\n').map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((p) => p.length >= 2 && p[0]).map((p) => [p[0], p[1]]));
// PACK-64 (ff.admin.pack64): the opening registers and their legacy controls
const OPENING = new Set(['AP_OPEN_ITEMS', 'AR_OPEN_ITEMS', 'ADVANCES', 'RETENTIONS', 'BOQ_EXECUTED', 'RA_BILLS_TO_DATE']);
const SIDES = { ADVANCES: ['GIVEN', 'RECEIVED'], RETENTIONS: ['HELD', 'CLIENT'] };
const fromMap = (m) => Object.entries(m ?? {}).map(([a, b]) => `${a},${b}`).join('\n');
const MONEY = /^-?\d+(\.\d{1,2})?$/;
const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const Notice = ({ text, testid }) => (text ? <p role="status" className="muted small" data-testid={testid}>{text}</p> : null);

function ObjectPanel({ code, board }) {
  const t = useT('mig'); const tf = useT('fin');
  const { dateTime, number } = useFormat();
  const q = useQuery({ queryKey: ['mig', 'obj', code], queryFn: () => read(`/admin/migration/objects/${code}`), retry: false });
  const [map, setMap] = useState(null);
  const [run, setRun] = useState({ type: 'TRIAL', csv: '', delta: false, count: '', totalDebit: '', totalCredit: '', stockValue: '', total: '', asOf: '', account: '', accounts: {} });
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [at, setAt] = useState(null);
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('mig');
  const files = useExport();
  if (q.isPending) return <Skeleton label={code} rows={5} />;
  if (q.error?.status === 404) return <Missing title={t('m.object', { code })} body={t('m.objectBody')} back={t('m.back')} onBack={() => go({ object: '' })} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const o = q.data;
  const m = map ?? { rename: fromMap(Object.fromEntries(Object.entries(o.mapping.rename))), values: Object.fromEntries(o.columns.map((c) => [c.key, fromMap(o.mapping.values[c.key])])), upper: o.mapping.upper, dropBlank: o.mapping.dropBlank, defaults: Object.fromEntries(o.columns.map((c) => [c.key, o.mapping.defaults[c.key] ?? ''])) };
  const edit = (patch) => setMap({ ...m, ...patch });
  const file = (e) => { const f = e.target.files?.[0]; if (f) f.text().then((text) => setRun({ ...run, csv: text })); };
  const err = (k) => (at === k ? act.error : null);
  const begin = (k) => { setAt(k); setNotice(null); };
  const decide = async (action) => {
    begin('act'); const c = comment.trim();
    if (action !== 'approve' && !check(act.setError, { 'mig-comment': c.length < 5 ? t('v.comment') : null }, summary(tf))) return;
    const r = await act.go(() => send('post', `/admin/migration/objects/${code}/sign-off/act`, { action, comment: c || undefined }));
    if (r) { setComment(''); setNotice(t(`n.${action}`, { name: o.name })); } else act.setError((e) => onFields(e, { comment: 'mig-comment' }));
  };
  const askSignOff = async () => {
    begin('ask'); const r0 = reason.trim();
    if (!check(act.setError, { 'mig-reason': r0.length < 5 ? t('v.reason') : o.trialsPassed < o.trialsNeeded ? t('v.trials', { n: o.trialsPassed, of: o.trialsNeeded }) : null }, summary(tf))) return;
    const r = await act.go(() => send('post', `/admin/migration/objects/${code}/sign-off`, { reason: r0 }));
    if (r) { setReason(''); setNotice(t('n.asked', { owner: o.ownerRole })); } else act.setError((e) => onFields(e, { reason: 'mig-reason' }));
  };
  const saveMap = async () => {
    begin('map');
    if (!check(act.setError, { 'mig-rename': map ? null : t('v.nothing') }, summary(tf))) return;
    const r = await act.go(() => send('put', `/admin/migration/objects/${code}/mapping`, { rename: toMap(m.rename), upper: m.upper, dropBlank: m.dropBlank, defaults: Object.fromEntries(Object.entries(m.defaults).filter(([, v]) => v !== '')), values: Object.fromEntries(Object.entries(m.values).map(([k, v]) => [k, toMap(v)]).filter(([, v]) => Object.keys(v).length)) }));
    if (r) { setMap(null); setNotice(t('n.mapped', { v: r.data?.mappingVersion ?? o.mappingVersion + 1 })); } else act.setError((e) => onFields(e, { rename: 'mig-rename' }));
  };
  const doRun = async () => {
    begin('run');
    const lines = run.csv.trim().split(/\r?\n/).filter((l) => l.trim());
    const money = (v) => (v !== '' && !MONEY.test(String(v).replace(/,/g, '')) ? t('v.money') : null);
    const problems = { 'mig-csv': lines.length < 2 ? t('v.csv') : null, 'mig-dr': money(run.totalDebit), 'mig-cr': money(run.totalCredit), 'mig-sv': money(run.stockValue), 'mig-total': money(run.total), 'mig-asof': run.asOf && run.asOf > todayIST() ? t('v.asOf') : null };
    if (!check(act.setError, problems, summary(tf))) return;
    const controls = Object.fromEntries(Object.entries({ count: run.count === '' ? undefined : Number(run.count), totalDebit: run.totalDebit || undefined, totalCredit: run.totalCredit || undefined, stockValue: run.stockValue || undefined,
      total: run.total || undefined, asOf: run.asOf || undefined, controlAccount: run.account || (Object.values(run.accounts).some(Boolean) ? Object.fromEntries(Object.entries(run.accounts).filter(([, v]) => v)) : undefined) }).filter(([, v]) => v !== undefined));
    const r = await act.go(() => send('post', `/admin/migration/objects/${code}/runs`, { type: run.type, csv: run.csv, delta: run.delta, controls }));
    if (r) setNotice(t('n.run', { type: t(`rt.${r.data.type ?? run.type}`), status: t(`rs.${r.data.status}`), rec: number(r.data.records ?? 0, { decimals: 0 }), err: number(r.data.errors ?? 0, { decimals: 0 }) }));
    else act.setError((e) => onFields(e, { csv: 'mig-csv', controls: 'mig-count' }));
  };
  const labels = { 'mig-comment': t('comment'), 'mig-reason': t('signReason'), 'mig-rename': t('rename'), 'mig-csv': t('csv'), 'mig-dr': t('cDebit'), 'mig-cr': t('cCredit'), 'mig-sv': t('cStock'), 'mig-total': t('op.total'), 'mig-asof': t('op.asOf'), 'mig-count': t('cCount') };
  const reload = act.error?.status === 409 ? <button type="button" className="btn" onClick={() => act.reload()} data-testid="mig-reload"><Truncate text={t('reload')} /></button> : null;
  return <Card title={`${o.name} · ${o.code}`} subtitle={t('objSub', { kind: o.kindLabel, phase: t(`ph.${o.phase}`), seq: o.sequence, owner: o.ownerRole })} testid="mig-object">
    <p className="small"><StatusBadge status={TONE[o.status]} label={t(`st.${o.status}`)} size="sm" /> · {t('trials', { n: o.trialsPassed, of: o.trialsNeeded, v: o.mappingVersion })}{o.signedOffBy ? ` · ${t('signedBy', { who: o.signedOffBy })}` : ''}</p>
    <Notice text={notice} testid="mig-notice" />
    <ExportOutcome x={files} testid="mig-file-outcome" />
    {o.canSignOff && <form className="mig-decide" noValidate onSubmit={(e) => { e.preventDefault(); decide('approve'); }} aria-busy={act.busy} data-testid="mig-signoff">
      <FormErrors error={err('act')} labels={labels} testid="mig-act-errors" action={reload} />
      <Field name="mig-comment" label={t('comment')} error={err('act')}><input id="mig-comment" name="mig-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} /></Field>
      <p className="muted small" id="mig-act-note">{t('signNote')}</p>
      <ActionBar><button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby="mig-act-note" data-testid="mig-approve"><Truncate text={t('signOff')} /></button>
        <button type="button" className="btn" disabled={act.busy} onClick={() => decide('return')} data-testid="mig-return"><Truncate text={t('return')} /></button></ActionBar>
    </form>}
    {board.canManage && ['TRIAL', 'READY'].includes(o.status) && <form className="mig-form" noValidate onSubmit={(e) => { e.preventDefault(); askSignOff(); }} aria-busy={act.busy}>
      <FormErrors error={err('ask')} labels={labels} testid="mig-ask-errors" action={reload} />
      <Field name="mig-reason" label={t('signReason')} error={err('ask')}><input id="mig-reason" name="mig-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
      <button type="submit" className="btn" disabled={act.busy} data-testid="mig-ask"><Truncate text={t('askSignOff')} /></button>
    </form>}
    <details className="mig-section" open={!o.runs.length}><summary><Truncate text={t('mapping', { v: o.mappingVersion })} /></summary>
      <form noValidate onSubmit={(e) => { e.preventDefault(); saveMap(); }} aria-busy={act.busy}>
        <p className="muted small">{t('mappingHelp')}</p>
        <FormErrors error={err('map')} labels={labels} testid="mig-map-errors" action={reload} />
        <Field name="mig-rename" label={t('rename')} error={err('map')}><textarea id="mig-rename" name="mig-rename" rows={3} value={m.rename} onChange={(e) => edit({ rename: e.target.value })} disabled={!board.canManage} placeholder={t('migration.glCodeAccountcode')} /></Field>
        {o.columns.map((c) => <fieldset key={c.key} className="mig-col"><legend>{c.label}{c.required ? ' *' : ''} <code>{c.key}</code></legend>
          <Field name={`mig-v-${c.key}`} label={t('codeMap')}><textarea id={`mig-v-${c.key}`} rows={2} value={m.values[c.key]} onChange={(e) => edit({ values: { ...m.values, [c.key]: e.target.value } })} disabled={!board.canManage} placeholder={t('codeMapPh')} /></Field>
          <div className="mig-row">
            <label className="mig-check"><input type="checkbox" checked={m.upper.includes(c.key)} disabled={!board.canManage} onChange={(e) => edit({ upper: e.target.checked ? [...m.upper, c.key] : m.upper.filter((x) => x !== c.key) })} /> {t('upper')}</label>
            <label className="mig-check"><input type="checkbox" checked={m.dropBlank.includes(c.key)} disabled={!board.canManage} onChange={(e) => edit({ dropBlank: e.target.checked ? [...m.dropBlank, c.key] : m.dropBlank.filter((x) => x !== c.key) })} /> {t('dropBlank')}</label>
            <Field name={`mig-d-${c.key}`} label={t('default')}><input id={`mig-d-${c.key}`} value={m.defaults[c.key]} onChange={(e) => edit({ defaults: { ...m.defaults, [c.key]: e.target.value } })} disabled={!board.canManage} /></Field>
          </div>
        </fieldset>)}
        <div className="actions-row">
          {board.canManage && <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="mig-save-map"><Truncate text={t('saveMapping')} /></button>}
          <button type="button" className="btn" disabled={files.busy} onClick={() => files.get(() => downloadReport(`/api/v1/admin/migration/objects/${code}/mapping/export`, `mapping-${code}.xlsx`), t('x.mapping', { code }))} data-testid="mig-map-xlsx"><Truncate text={files.busy ? t('x.saving') : t('mappingXlsx')} /></button>
          {board.openings && <button type="button" className="btn" onClick={() => files.get(() => downloadReport(`/api/v1/admin/migration/templates/${o.kind}?format=xlsx`, `template-${o.kind.toLowerCase()}.xlsx`), t('x.template', { kind: o.kindLabel }))} disabled={files.busy} data-testid="mig-template"><Truncate text={t('op.template')} /></button>}
        </div>
      </form>
    </details>
    {o.canRun ? <form className="mig-section" noValidate onSubmit={(e) => { e.preventDefault(); doRun(); }} aria-busy={act.busy} data-testid="mig-run">
      <h3 className="mig-h"><Truncate lines={2} text={t('load')} /></h3>
      <FormErrors error={err('run')} labels={labels} testid="mig-run-errors" action={reload} />
      <div className="mig-form">
        <Field name="mig-type" label={t('loadType')}><select id="mig-type" value={run.type} onChange={(e) => setRun({ ...run, type: e.target.value })}>{o.status !== 'LOADED' && <option value="TRIAL">{t('trial')}</option>}<option value="FINAL">{t('final')}</option></select></Field>
        <Field name="mig-file" label={t('extract')}><input id="mig-file" type="file" accept=".csv,text/csv" onChange={file} /></Field>
        {run.type === 'FINAL' && <label className="mig-check"><input type="checkbox" checked={run.delta} onChange={(e) => setRun({ ...run, delta: e.target.checked })} /> {t('delta')}</label>}
      </div>
      <Field name="mig-csv" label={t('csv')} error={err('run')}><textarea id="mig-csv" name="mig-csv" rows={4} value={run.csv} onChange={(e) => setRun({ ...run, csv: e.target.value })} spellCheck={false} /></Field>
      <p className="muted small">{t('controlsHelp')}</p>
      <div className="mig-form">
        <Field name="mig-count" label={t('cCount')} error={err('run')}><input id="mig-count" name="mig-count" inputMode="numeric" value={run.count} onChange={(e) => setRun({ ...run, count: e.target.value.replace(/\D/g, '') })} /></Field>
        {o.kind === 'OPENING_TB' && <><Field name="mig-dr" label={t('cDebit')} error={err('run')}><input id="mig-dr" name="mig-dr" inputMode="decimal" value={run.totalDebit} onChange={(e) => setRun({ ...run, totalDebit: e.target.value })} /></Field>
          <Field name="mig-cr" label={t('cCredit')} error={err('run')}><input id="mig-cr" name="mig-cr" inputMode="decimal" value={run.totalCredit} onChange={(e) => setRun({ ...run, totalCredit: e.target.value })} /></Field></>}
        {o.kind === 'OPENING_STOCK' && <Field name="mig-sv" label={t('cStock')} error={err('run')}><input id="mig-sv" name="mig-sv" inputMode="decimal" value={run.stockValue} onChange={(e) => setRun({ ...run, stockValue: e.target.value })} /></Field>}
        {OPENING.has(o.kind) && <><Field name="mig-total" label={t('op.total')} error={err('run')}><input id="mig-total" name="mig-total" inputMode="decimal" value={run.total} onChange={(e) => setRun({ ...run, total: e.target.value })} /></Field>
          <Field name="mig-asof" label={t('op.asOf')} error={err('run')}><input id="mig-asof" name="mig-asof" type="date" value={run.asOf} onChange={(e) => setRun({ ...run, asOf: e.target.value })} /></Field></>}
        {['AP_OPEN_ITEMS', 'AR_OPEN_ITEMS'].includes(o.kind) && <Field name="mig-acct" label={t('op.account')}><input id="mig-acct" value={run.account} maxLength={40} onChange={(e) => setRun({ ...run, account: e.target.value })} /></Field>}
        {(SIDES[o.kind] ?? []).map((side) => <Field key={side} name={`mig-acct-${side}`} label={t(`op.account.${side}`)}><input id={`mig-acct-${side}`} value={run.accounts[side] ?? ''} maxLength={40} onChange={(e) => setRun({ ...run, accounts: { ...run.accounts, [side]: e.target.value } })} /></Field>)}
      </div>
      <p className="muted small" id="mig-run-note">{run.type === 'TRIAL' ? t('trialNote') : t('finalNote')}</p>
      <button type="submit" className="btn btn-primary" disabled={act.busy} aria-describedby="mig-run-note" data-testid="mig-go"><Truncate text={act.busy && at === 'run' ? t('loading') : run.type === 'TRIAL' ? t('runTrial') : t('runFinal')} /></button>
    </form> : null}
    <h3 className="mig-h"><Truncate lines={2} text={t('runs')} /></h3>
    <p className="muted small" data-testid="mig-runs-scope">{t('runs.scope', { n: number(o.runs.length, { decimals: 0 }), passed: number(o.trialsPassed, { decimals: 0 }) })}</p>
    {!o.runs.length ? <p className="muted">{t('noRuns')}</p> : <ul className="mig-runs">{o.runs.map((r) => <li key={r.id} className="mig-card" data-testid="mig-runrow">
      <div className="actions-row"><strong>{t(`rt.${r.type}`)}{r.mode === 'DELTA' ? ` · ${t('deltaShort')}` : ''}</strong><StatusBadge status={RUN[r.status]} label={t(`rs.${r.status}`)} size="sm" /></div>
      <p className="muted small">{dateTime(r.startedAt)} · {r.by} · {t('runCounts', { legacy: number(r.legacyRows, { decimals: 0 }), rec: number(r.records, { decimals: 0 }), err: number(r.errors, { decimals: 0 }), drop: number(r.dropped, { decimals: 0 }), v: r.mappingVersion })}</p>
      {r.reconciliation.length > 0 && <ReportTable title={t('recon')} className="mig-recon" rows={r.reconciliation} columns={[
        { key: 'check', label: t('check') },
        { key: 'legacy', label: t('legacy'), type: 'number' },
        { key: 'migrated', label: t('migrated'), type: 'number' },
        { key: 'ok', label: t('result'), value: x => t(x.ok ? 'ok' : 'off') },
      ]}>
        {(x) => <tr key={x.check} className={x.ok ? '' : 'mig-off'}><td data-label={t('check')}>{x.check}</td><td data-label={t('legacy')}>{x.legacy}</td><td data-label={t('migrated')}>{x.migrated}</td><td data-label={t('result')}>{x.ok ? `✓ ${t('ok')}` : `✗ ${t('off')}`}</td></tr>}
      </ReportTable>}
      {r.problems.slice(0, 5).map((p, i) => <p key={i} className="small mig-problem">{p.line ? t('rowN', { n: p.line }) : ''}{p.errors.map((e) => e.message).join(' ')}</p>)}
      {board.openings && <button type="button" className="btn" onClick={() => files.get(() => downloadReport(`/api/v1/admin/migration/runs/${r.id}/report?format=xlsx`, `migration-run-${r.id}.xlsx`), t('x.report', { id: r.id }))} disabled={files.busy} data-testid="mig-run-report"><Truncate text={t('op.report')} /></button>}
    </li>)}</ul>}
  </Card>;
}

/** PACK-64: the reconciliation sign-off sheet of a module, to print and sign. */
function SignoffSheet({ board }) {
  const t = useT('mig');
  const [module, setModule] = useState('');
  const x = useExport();
  if (!board.openings) return null;
  const dl = (format) => x.get(() => downloadReport(`/api/v1/admin/migration/signoff-sheet?format=${format}${module ? `&module=${module}` : ''}`, `migration-signoff-${(module || 'all').toLowerCase()}.${format}`), t('x.sheet', { module: module ? t(`op.mod.${module}`) : t('op.allModules'), format: format.toUpperCase() }));
  return <Card title={t('op.sheet')} subtitle={t('op.sheetSub')} testid="mig-sheet">
    <div className="mig-form">
      <Field name="mig-sheet-module" label={t('op.module')}><select id="mig-sheet-module" value={module} onChange={(e) => setModule(e.target.value)}><option value="">{t('op.allModules')}</option>{board.modules.map((m) => <option key={m} value={m}>{t(`op.mod.${m}`)}</option>)}</select></Field>
    </div>
    <div className="actions-row"><button type="button" className="btn" onClick={() => dl('xlsx')} disabled={x.busy} data-testid="mig-sheet-xlsx"><Truncate text={t('op.sheetXlsx')} /></button>
      <button type="button" className="btn" onClick={() => dl('pdf')} disabled={x.busy} data-testid="mig-sheet-pdf"><Truncate text={t('op.sheetPdf')} /></button></div>
    <ExportOutcome x={x} testid="mig-sheet-outcome" />
  </Card>;
}

function Cutover({ board }) {
  const t = useT('mig'); const tf = useT('fin');
  const { dateTime } = useFormat();
  const c = board.cutover;
  const [f, setF] = useState({ name: '', freezeFrom: '', freezeTo: '', rollbackPoint: '' });
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState(null);
  const act = useAdmAct('mig');
  const plan = async () => {
    setNotice(null);
    const problems = { 'mig-c-name': f.name.trim().length < 3 ? t('v.name') : null, 'mig-c-from': f.freezeFrom ? null : t('v.from'), 'mig-c-to': !f.freezeTo ? t('v.to') : f.freezeFrom && f.freezeTo <= f.freezeFrom ? t('v.toAfter') : null, 'mig-c-rb': f.rollbackPoint.trim().length < 5 ? t('v.rollback') : null };
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send('post', '/admin/migration/cutovers', { ...f, name: f.name.trim(), rollbackPoint: f.rollbackPoint.trim(), freezeFrom: new Date(f.freezeFrom).toISOString(), freezeTo: new Date(f.freezeTo).toISOString() }));
    if (r) setNotice(t('n.planned', { name: r.data.name })); else act.setError((e) => onFields(e, { name: 'mig-c-name', freezeFrom: 'mig-c-from', freezeTo: 'mig-c-to', rollbackPoint: 'mig-c-rb' }));
  };
  const status = async (s) => { setNotice(null); setAsking(false); const r = await act.go(() => send('post', `/admin/migration/cutovers/${c.id}/status`, { status: s })); if (r) setNotice(t(`n.cs.${s}`)); };
  const step = async (s) => { setNotice(null); await act.go(() => send('post', `/admin/migration/cutovers/${c.id}/steps/${s.no}`, { done: !s.done })); };
  const labels = { 'mig-c-name': t('name'), 'mig-c-from': t('freezeFrom'), 'mig-c-to': t('freezeTo'), 'mig-c-rb': t('rollback') };
  if (!c) return board.canManage ? <Card title={t('cutover')} subtitle={t('cutoverSub')} testid="mig-cutover">
    <form className="mig-form" noValidate onSubmit={(e) => { e.preventDefault(); plan(); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="mig-cut-errors" />
      <Field name="mig-c-name" label={t('name')} error={act.error}><input id="mig-c-name" name="mig-c-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} /></Field>
      <Field name="mig-c-from" label={t('freezeFrom')} error={act.error}><input id="mig-c-from" name="mig-c-from" type="datetime-local" value={f.freezeFrom} onChange={(e) => setF({ ...f, freezeFrom: e.target.value })} /></Field>
      <Field name="mig-c-to" label={t('freezeTo')} error={act.error}><input id="mig-c-to" name="mig-c-to" type="datetime-local" value={f.freezeTo} onChange={(e) => setF({ ...f, freezeTo: e.target.value })} /></Field>
      <Field name="mig-c-rb" label={t('rollback')} error={act.error}><input id="mig-c-rb" name="mig-c-rb" value={f.rollbackPoint} onChange={(e) => setF({ ...f, rollbackPoint: e.target.value })} maxLength={500} /></Field>
      <p className="muted small">{t('cutNote')}</p>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="mig-plan-cutover"><Truncate text={t('planCutover')} /></button>
    </form>
  </Card> : null;
  return <Card title={`${t('cutover')} · ${c.name}`} subtitle={t('window', { from: dateTime(c.freezeFrom), to: dateTime(c.freezeTo) })} testid="mig-cutover">
    {act.error && <FormErrors error={act.error} testid="mig-cut-errors" />}
    <Notice text={notice} testid="mig-cut-notice" />
    <p className="small"><StatusBadge status={c.status === 'FROZEN' ? 'IN_REVIEW' : c.status === 'CLOSED' ? 'COMPLETED' : 'DRAFT'} label={t(`cs.${c.status}`)} size="sm" /> · {t('rollbackIs', { r: c.rollbackPoint })}</p>
    <p className="muted small" data-testid="mig-steps-scope">{t('steps.scope', { done: c.steps.filter((s) => s.done).length, n: c.steps.length })}</p>
    <ol className="mig-steps">{c.steps.map((s) => <li key={s.no}><label className="mig-check"><input type="checkbox" checked={s.done} disabled={!board.canManage || c.status === 'CLOSED' || act.busy} onChange={() => step(s)} /> {s.title}</label>{s.done && <span className="muted small"> · {s.by}, {dateTime(s.at)}</span>}</li>)}</ol>
    {board.canManage && <div className="actions-row">
      {c.status === 'PLANNED' && <button type="button" className="btn btn-primary" disabled={act.busy} onClick={() => status('FROZEN')} data-testid="mig-freeze"><Truncate text={t('freeze')} /></button>}
      {c.status !== 'CLOSED' && !asking && <button type="button" className="btn" disabled={act.busy} onClick={() => setAsking(true)} data-testid="mig-close"><Truncate text={t('close')} /></button>}
    </div>}
    {asking && <div className="mig-confirm" role="group" aria-label={t('close')} data-testid="mig-close-confirm">
      <p className="small">{t('closeAsk', { done: c.steps.filter((s) => s.done).length, n: c.steps.length })}</p>
      <div className="actions-row"><button type="button" className="btn" onClick={() => setAsking(false)}><Truncate text={t('keepOpen')} /></button>
        <button type="button" className="btn btn-primary" disabled={act.busy} onClick={() => status('CLOSED')} data-testid="mig-close-yes"><Truncate text={t('closeYes')} /></button></div>
    </div>}
  </Card>;
}

function PlanForm({ board }) {
  const t = useT('mig'); const tf = useT('fin');
  const [f, setF] = useState({ code: '', name: '', kind: 'OPENING_TB', phase: 'BALANCES', sequence: '10', ownerRole: 'ACCMGR' });
  const act = useAdmAct('mig');
  const create = async () => {
    const code = f.code.trim().toUpperCase();
    const problems = { 'mig-p-code': !code ? t('v.code') : !/^[A-Z][A-Z0-9_-]{1,39}$/.test(code) ? t('v.codeFormat') : board.rows.some((r) => r.code === code) ? t('v.codeUsed', { code }) : null,
      'mig-p-name': f.name.trim().length < 3 ? t('v.name') : null, 'mig-p-seq': !/^\d{1,4}$/.test(f.sequence) ? t('v.sequence') : null, 'mig-p-owner': !/^[A-Z][A-Z0-9_-]{1,19}$/.test(f.ownerRole.trim()) ? t('v.owner') : null };
    if (!check(act.setError, problems, summary(tf))) return;
    const r = await act.go(() => send('post', '/admin/migration/objects', { ...f, code, name: f.name.trim(), ownerRole: f.ownerRole.trim(), sequence: Number(f.sequence) }));
    if (r) go({ object: r.data.code }); else act.setError((e) => onFields(e, { code: 'mig-p-code', name: 'mig-p-name', sequence: 'mig-p-seq', ownerRole: 'mig-p-owner', phase: 'mig-p-phase', kind: 'mig-p-kind' }));
  };
  const labels = { 'mig-p-code': t('code'), 'mig-p-name': t('name'), 'mig-p-seq': t('sequence'), 'mig-p-owner': t('owner'), 'mig-p-phase': t('phase'), 'mig-p-kind': t('kind') };
  return <details className="mig-section"><summary><Truncate text={t('planObject')} /></summary>
    <form className="mig-form" noValidate onSubmit={(e) => { e.preventDefault(); create(); }} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={labels} testid="mig-plan-errors" />
      <Field name="mig-p-code" label={t('code')} error={act.error}><input id="mig-p-code" name="mig-p-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} autoCapitalize="characters" maxLength={40} /></Field>
      <Field name="mig-p-name" label={t('name')} error={act.error}><input id="mig-p-name" name="mig-p-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} /></Field>
      <Field name="mig-p-kind" label={t('kind')} error={act.error}><select id="mig-p-kind" name="mig-p-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, phase: e.target.value.startsWith('TEMPLATE:') ? 'MASTERS' : 'BALANCES' })}>{board.kinds.map((k) => <option key={k.code} value={k.code}>{k.label}</option>)}</select></Field>
      <Field name="mig-p-phase" label={t('phase')} error={act.error}><select id="mig-p-phase" name="mig-p-phase" value={f.phase} onChange={(e) => setF({ ...f, phase: e.target.value })}>{['MASTERS', 'OPEN_DOCUMENTS', 'BALANCES'].map((p) => <option key={p} value={p}>{t(`ph.${p}`)}</option>)}</select></Field>
      <Field name="mig-p-seq" label={t('sequence')} error={act.error}><input id="mig-p-seq" name="mig-p-seq" inputMode="numeric" value={f.sequence} onChange={(e) => setF({ ...f, sequence: e.target.value.replace(/\D/g, '') })} /></Field>
      <Field name="mig-p-owner" label={t('owner')} error={act.error}><input id="mig-p-owner" name="mig-p-owner" value={f.ownerRole} onChange={(e) => setF({ ...f, ownerRole: e.target.value.toUpperCase() })} maxLength={20} /></Field>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="mig-add"><Truncate text={t('addObject')} /></button>
    </form>
  </details>;
}

function Figures({ d, at }) {
  const t = useT('mig');
  const { number, dateTime } = useFormat();
  const [table, setTable] = useState(false);
  const mine = d.rows.filter((r) => r.canSignOff);
  const lanes = LANES.map(([col, sts]) => [col, d.rows.filter((r) => sts.includes(r.status)).length]);
  const figures = [
    ['mine', number(mine.length, { decimals: 0 }), t('k.mineHelp'), mine.length],
    ['objects', number(d.totals.objects, { decimals: 0 }), t('k.objectsHelp'), d.totals.objects],
    ['signed', number(d.totals.signedOff, { decimals: 0 }), t('k.signedHelp'), d.totals.signedOff],
    ['loaded', number(d.totals.loaded, { decimals: 0 }), t('k.loadedHelp'), d.totals.loaded],
    ['cutover', d.cutover ? t(`cs.${d.cutover.status}`) : t('k.none'), d.cutover?.name ?? t('k.noneHelp')],
  ];
  return <>
    <p className="muted small" data-testid="mig-asof">{t('asof', { at: dateTime(new Date(at).toISOString()) })}</p>
    <KpiRow testid="mig-kpis" label={t('title')}>
      <KpiTile testid="mig-k-mine" kind="count" label={t('k.mine')} value={figures[0][1]} tone={mine.length ? 'warning' : 'success'} to={mine.length ? `/admin/data-migration?object=${mine[0].code}` : undefined}>{figures[0][2]}</KpiTile>
      <KpiTile testid="mig-k-objects" kind="count" label={t('k.objects')} value={figures[1][1]} tone="neutral">{figures[1][2]}</KpiTile>
      <KpiTile testid="mig-k-signed" kind="count" label={t('k.signed')} value={figures[2][1]} tone={d.totals.signedOff === d.totals.objects && d.totals.objects ? 'success' : 'warning'}>{figures[2][2]}</KpiTile>
      <KpiTile testid="mig-k-loaded" kind="count" label={t('k.loaded')} value={figures[3][1]} tone={d.totals.loaded === d.totals.objects && d.totals.objects ? 'success' : 'neutral'}>{figures[3][2]}</KpiTile>
      <KpiTile testid="mig-k-cutover" label={t('k.cutover')} value={figures[4][1]} tone={d.cutover?.status === 'FROZEN' ? 'warning' : 'neutral'}>{figures[4][2]}</KpiTile>
    </KpiRow>
    <div className="actions-row"><button type="button" className="btn" aria-expanded={table} aria-controls="mig-figures" onClick={() => setTable(!table)} data-testid="mig-table-toggle"><Truncate text={table ? t('hideTable') : t('showTable')} /></button></div>
    {table && <ReportTable title={t('table')} id="mig-figures" data-testid="mig-figures"
      rows={[...figures.map(([key, shown, note, value]) => ({ key, label: t(`k.${key}`), value, shown, note })),
        ...lanes.map(([col, value]) => ({ key: `lane-${col}`, label: t(`lane.${col}`), value, shown: number(value, { decimals: 0 }), note: t('laneHelp') }))]}
      columns={[
        { key: 'label', label: t('figure') },
        { key: 'value', label: t('value'), type: 'number' },
        { key: 'note', label: t('counts') },
      ]}>
        {row => <tr key={row.key} data-key={row.key}>
          <th scope="row">{row.label}</th>
          <td className="num" data-label={t('value')}>{row.shown}</td>
          <td data-label={t('counts')}>{row.note}</td>
        </tr>}
      </ReportTable>}
  </>;
}

export function MigrationCockpit() {
  const t = useT('mig');
  const { number } = useFormat();
  const search = useSearch();
  usePageTitle(t('title'));
  const selected = search.get('object') ?? '';
  const q = useQuery({ queryKey: ['mig', 'board'], queryFn: () => read('/admin/migration'), retry: false });
  return <section aria-labelledby="mig-h" data-testid="mig-page" className="admin-page fin-page fin-masters adm-mig">
    <PageHeader id="mig-h" title={t('title')} subtitle={t('subtitle')} />
    <p className="mig-desk" data-testid="mig-desk">{t('desk')}</p>
    {q.isPending ? <Skeleton label={t('title')} rows={6} /> : q.error?.status === 403 ? <NoPermission what={t('title')} permission="adm.migration.view" /> : q.error ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
      <Figures d={q.data} at={q.dataUpdatedAt} />
      {q.data.canManage && <PlanForm board={q.data} />}
      {!q.data.rows.length ? <EmptyState title={t('none')} message={q.data.canManage ? t('noneBody') : t('noneBodyView')} /> :
        <div className="mig-board" data-testid="mig-board">{LANES.map(([col, sts]) => {
          const items = q.data.rows.filter((r) => sts.includes(r.status));
          return <section key={col} className="mig-lane" aria-label={t(`lane.${col}`)} data-lane={col}>
            <h2 className="mig-lane-h">{t(`lane.${col}`)} <span className="muted">({number(items.length, { decimals: 0 })})</span></h2>
            {!items.length && <p className="muted small">{t('laneEmpty')}</p>}
            {items.map((r) => <button key={r.code} type="button" className={`mig-tile${selected === r.code ? ' mig-on' : ''}`} onClick={() => go({ object: r.code === selected ? '' : r.code })} aria-pressed={selected === r.code} data-testid="mig-tile" data-code={r.code}>
              <strong>{r.name}</strong><span className="small">{t(`ph.${r.phase}`)} · #{r.sequence} · {r.ownerRole}</span>
              <span className="small">{t('trials', { n: r.trialsPassed, of: r.trialsNeeded, v: r.mappingVersion })}</span>
              {r.lastRun && <StatusBadge status={RUN[r.lastRun.status]} label={t(`rs.${r.lastRun.status}`)} size="sm" />}
              {r.canSignOff && <span className="small mig-mine">{t('yourSignOff')}</span>}
            </button>)}
          </section>; })}</div>}
      {selected && <ObjectPanel key={selected} code={selected} board={q.data} />}
      <Cutover board={q.data} />
      <SignoffSheet board={q.data} />
    </>}
  </section>;
}
