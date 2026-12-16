import Truncate from '../../platform/design/Truncate.jsx';
import FinanceTable from './FinanceTable.jsx';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, downloadCsv, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { FormErrors, Tabs, check, failure, keepInAddress } from './masterParts.jsx';
import { CHANGE_STATUS, CONTROLS, TYPES, fin, parseLedgers } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Chart of Accounts (Finance, part 06.05, FR-01, FR-02, FR-06): the group tree of the company (Assets, Liabilities, Equity, Income, Expenses and the groups under them, each with its Schedule III line) with its
// ledgers (type, normal side, control account, manual posting, blocked), search and filters; the Schedule III view that shows whether every group and account lands on a line (T-02); the import of a ledger list
// from Tally or another package with its mapping report (each ledger with the group it lands in, or why not); the export (CSV); and the changes waiting for approval. Every new or changed group or account is a
// change the CFO approves (maker-checker); nothing changes in the chart before that.
// P638: the tab and the filters are kept in the address (reload, Back and a shared link keep them); the tabs name their panel; the form is
// checked before it is sent and its error summary takes the focus and links to each field; the values typed stay on any error.
const fromAddress = () => { const p = new URLSearchParams(window.location.search); return { tab: p.get('tab') ?? (p.get('change') ? 'changes' : 'tree'), f: { q: p.get('q') ?? '', status: p.get('status') ?? '', type: p.get('type') ?? '', control: p.get('control') ?? '' } }; };
const blankAccount = (groupId) => ({ code: '', name: '', groupId, type: 'EXPENSE', normalBalance: 'DR', isControl: false, controlKind: '', manualPosting: true, reason: '' });
// Index once per query result. Preserve the server order within each branch.
function indexChart({ groups = [], accounts = [] } = {}) {
  const groupsById = new Map(groups.map(g => [g.id, g]));
  const groupBy = (rows, key) => {
    const lists = new Map();
    for (const row of rows) {
      if (!lists.has(row[key])) lists.set(row[key], []);
      lists.get(row[key]).push(row);
    }
    return lists;
  };
  const children = groupBy(groups, 'parentId');
  const ledgers = groupBy(accounts, 'groupId');
  const populated = new Set();
  for (let id of ledgers.keys()) {
    while (id != null && !populated.has(id)) {
      populated.add(id);
      id = groupsById.get(id)?.parentId;
    }
  }
  return { groupsById, children, ledgers, populated };
}

export default function ChartOfAccountsPage() {
  const t = useT('fin');
  const tabs = [['tree', t('financeTab.tree')], ['schedule', t('financeTab.schedule')], ['import', t('financeTab.import')], ['changes', t('financeTab.changes')]];
  usePageTitle(t('chartOfAccounts.chartOfAccounts'));
  const qc = useQueryClient();
  const [tab, setTab] = useState(() => fromAddress().tab);
  const [f, setF] = useState(() => fromAddress().f);
  useEffect(() => { keepInAddress({ tab: tab === 'tree' ? '' : tab, ...f }); }, [tab, f]);
  const q = useQuery({ queryKey: ['fin', 'chart', f], queryFn: () => fin.chart(f), retry: false });
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [exporting, setExporting] = useState(false);
  const { groupsById, children, ledgers, populated } = useMemo(() => indexChart(q.data), [q.data]);
  if (q.error?.status === 403) return <NoPermission what={t('finance.chart')} permission="fin.coa.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('chartOfAccounts.loadingTheChartOf')} rows={6} />;
  const d = q.data;
  const done = (msg) => { setNote(msg); setForm(null); setError(null); qc.invalidateQueries({ queryKey: ['fin'] }); };
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    const need = (v, key) => !String(v ?? '').trim() && t(key);
    if (!check(setError, { code: need(form.code, 'masters.v.code'), name: need(form.name, 'masters.v.name'), ...(form.kind === 'account' ? { groupId: need(form.groupId, 'masters.v.group') } : { parentId: need(form.parentId, 'masters.v.parent') }), reason: need(form.reason, 'masters.v.reason') }, (n) => t('masters.v.summary', { n }))) return;
    try {
      if (form.kind === 'account') { const g = groupsById.get(Number(form.groupId)); const out = await fin.createAccount({ code: form.code, name: form.name, groupId: Number(form.groupId), type: form.type, normalBalance: form.normalBalance, isControl: form.isControl, controlKind: form.isControl ? form.controlKind || null : null, manualPosting: form.manualPosting, ...(g && form.normalBalance !== ({ ASSET: 'DR', EXPENSE: 'DR' }[g.nature] ?? 'CR') ? { contraReason: form.reason } : {}), reason: form.reason }); done(t('cmx.sent', { what: out.what, id: out.id })); }
      else { const p = groupsById.get(Number(form.parentId)); const out = await fin.createGroup({ code: form.code, name: form.name, parentId: Number(form.parentId), nature: p?.nature ?? 'ASSET', schedule3: form.schedule3 || null, reason: form.reason }); done(t('cmx.sent', { what: out.what, id: out.id })); }
    } catch (err) { setError(failure(err)); }
  };
  const exportCsv = async () => { setExporting(true); try { downloadCsv('chart-of-accounts.csv', await fin.exportCsv()); } catch (err) { setError(failure(err)); } finally { setExporting(false); } };
  const filtered = Boolean(f.q || f.status || f.type || f.control);
  const accountsOf = (gid) => ledgers.get(gid) ?? [];
  const tree = (parent, depth) => (children.get(parent) ?? []).filter(g => !filtered || populated.has(g.id)).map((g) => (
    <li key={g.id} data-testid="coa-group">
      <div className="coa-group" style={{ paddingInlineStart: `${depth}rem` }}><strong>{g.code} {g.name}</strong> {g.schedule3Label && <span className="muted small">· {g.schedule3Label}</span>}{!g.parentId && <span className="muted small"> · {t(`nature.${g.nature}`)}</span>}{g.pendingChangeId && <span className="small">{' '}{t('chartOfAccounts.changeWaiting')}</span>}</div>
      {accountsOf(g.id).length > 0 && <ul className="coa-accounts">{accountsOf(g.id).map((a) => (
        <li key={a.id} style={{ paddingInlineStart: `${depth + 1}rem` }} data-testid="coa-account"><Link to={`/finance/accounts/account?id=${a.id}`}>{a.code} {a.name}</Link> <span className="muted small">{t(`typeLabel.${a.type}`)} · {a.normalBalance}</span>
          {a.isControl && <span className="chip small" title={t('chartOfAccounts.takesPostingsFromThe')}>{t('chartOfAccounts.control', { controlLabel: a.controlLabel ?? '' })}{a.manualPosting ? " " + t('chartOfAccounts.manualAllowed') : ''}</span>}{a.status === 'BLOCKED' && <StatusBadge status="SUSPENDED" label={t('chartOfAccounts.blocked')} />}</li>))}</ul>}
      {children.has(g.id) && <ul className="coa-tree">{tree(g.id, depth + 1)}</ul>}
    </li>));
  return (
    <section aria-labelledby="coa-title" data-testid="chart-of-accounts" className="fin-page fin-masters fin-view">
      <PageHeader id="coa-title" title={t('chartOfAccounts.chartOfAccounts')} actions={<><div className="actions-row">{d.canEdit && <><button type="button" className="btn btn-primary btn-small" onClick={() => { setError(null); setForm({ kind: 'account', ...blankAccount(d.groups.find((g) => g.parentId)?.id ?? '') }); }} data-testid="coa-new-account">{t('chartOfAccounts.newAccount')}</button><button type="button" className="btn btn-small" onClick={() => { setError(null); setForm({ kind: 'group', code: '', name: '', parentId: d.groups.find((g) => !g.parentId)?.id, schedule3: '', reason: '' }); }} data-testid="coa-new-group">{t('chartOfAccounts.newGroup')}</button></>}<button type="button" className="btn btn-small" onClick={exportCsv} disabled={exporting} aria-busy={exporting} data-testid="coa-export">{exporting ? t('masters.exporting') : t('chartOfAccounts.exportCsv')}</button></div></>} />
      {d.missingControls.length > 0 && <p className="mdm-banner is-warning" role="alert" data-testid="coa-missing">{t('chartOfAccounts.controlAccountsMissing', { v: d.missingControls.map((m) => m.label).join(', ') })}.</p>}
      {d.pending > 0 && <p className="mdm-banner" data-testid="coa-pending">{t(d.pending === 1 ? 'finance.onePending' : 'finance.manyPending', { count: d.pending })}{' '}<button type="button" className="btn btn-small" onClick={() => setTab('changes')}>{t('chartOfAccounts.seeThem')}</button></p>}
      {note && <p className="mdm-banner" role="status" data-testid="coa-note">{note}</p>}
      {error?.form && !form && <p className="field-error" role="alert">{error.form}</p>}
      <Tabs tabs={tabs.filter(([k]) => k !== 'import' || d.canImport)} value={tab} onChange={setTab} label={t('chartOfAccounts.view')} prefix="coa" />
      {form && (
        <form onSubmit={submit} noValidate aria-label={form.kind === 'account' ? t('chartOfAccounts.newAccount') : t('chartOfAccounts.newGroup')} className="fin-form" data-testid="coa-form">
          <FormErrors error={error} testid="coa-error-summary" labels={{ code: t('chartOfAccounts.codeRequired'), name: t('chartOfAccounts.nameRequired'), groupId: t('chartOfAccounts.groupRequired'), parentId: t('chartOfAccounts.underRequired'), reason: t('chartOfAccounts.reasonRequired') }} />
          <h2>{form.kind === 'account' ? t('chartOfAccounts.newAccount') : t('chartOfAccounts.newGroup')}</h2>
          <div className="mdm-fields">
            <Field label={t('chartOfAccounts.codeRequired')} name="code" error={error}><input name="code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} autoComplete="off" data-testid="coa-f-code" /></Field>
            <Field label={t('chartOfAccounts.nameRequired')} name="name" error={error}><input name="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="coa-f-name" /></Field>
            {form.kind === 'account' ? <>
              <Field label={t('chartOfAccounts.groupRequired')} name="groupId" error={error}><select name="groupId" value={form.groupId} onChange={(e) => setForm({ ...form, groupId: e.target.value })} data-testid="coa-f-group">{d.groups.filter((g) => g.parentId).map((g) => <option key={g.id} value={g.id}>{g.code} {g.name} ({t(`nature.${g.nature}`)})</option>)}</select></Field>
              <Field label={t('chartOfAccounts.type')} name="type" error={error}><select name="type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} data-testid="coa-f-type">{TYPES.map(([k]) => <option key={k} value={k}>{t(`typeLabel.${k}`)}</option>)}</select></Field>
              <Field label={t('chartOfAccounts.normalSide')} name="normalBalance" error={error} hint={t('finance.normalHint')}><select name="normalBalance" value={form.normalBalance} onChange={(e) => setForm({ ...form, normalBalance: e.target.value })}><option value="DR">{t('chartOfAccounts.debit')}</option><option value="CR">{t('chartOfAccounts.credit')}</option></select></Field>
              <Field label={t('chartOfAccounts.controlAccount')} name="controlKind" error={error}><select name="controlKind" value={form.isControl ? form.controlKind : ''} onChange={(e) => setForm({ ...form, isControl: Boolean(e.target.value), controlKind: e.target.value, manualPosting: !e.target.value })}><option value="">{t('chartOfAccounts.no')}</option>{CONTROLS.map(([k]) => <option key={k} value={k}>{t(`controlLabel.${k}`)}</option>)}</select></Field>
              <label className="check"><input type="checkbox" checked={form.manualPosting} onChange={(e) => setForm({ ...form, manualPosting: e.target.checked })} />{' '}{t('chartOfAccounts.manualJournalsMayPost')}{form.isControl ? " " + t('chartOfAccounts.anExceptionForA') : ''}</label>
            </> : <>
              <Field label={t('chartOfAccounts.underRequired')} name="parentId" error={error}><select name="parentId" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })} data-testid="coa-f-parent">{d.groups.map((g) => <option key={g.id} value={g.id}>{g.code} {g.name}</option>)}</select></Field>
              <Field label={t('chartOfAccounts.scheduleIiiLine')} name="schedule3" error={error}><select name="schedule3" value={form.schedule3} onChange={(e) => setForm({ ...form, schedule3: e.target.value })} data-testid="coa-f-s3"><option value="">{t('chartOfAccounts.sameAsTheParent')}</option>{d.schedule3.filter((s) => s.nature === groupsById.get(Number(form.parentId))?.nature).map((s) => <option key={s.code} value={s.code}>{s.section}: {s.label}</option>)}</select></Field>
            </>}
            <Field label={t('chartOfAccounts.reasonRequired')} name="reason" error={error}><input name="reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="coa-f-reason" /></Field>
          </div>
          <div className="actions ff-actionbar"><button type="button" className="btn" onClick={() => { setForm(null); setError(null); }}>{t('chartOfAccounts.cancel')}</button><button type="submit" className="btn btn-primary" data-testid="coa-f-save">{t('chartOfAccounts.sendForApproval')}</button></div>
        </form>
      )}
      <div id="coa-panel" role="tabpanel" aria-labelledby={`coa-tab-${tab}`}>
      {tab === 'tree' && <>
        <div className="filters" role="search">
          <label>{t('chartOfAccounts.search')}{' '}<input type="search" name="q" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t('chartOfAccounts.codeOrName')} data-testid="coa-q" /></label>
          <label>{t('chartOfAccounts.type')}{' '}<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">{t('chartOfAccounts.all')}</option>{TYPES.map(([k]) => <option key={k} value={k}>{t(`typeLabel.${k}`)}</option>)}</select></label>
          <label>{t('chartOfAccounts.control2')}{' '}<select value={f.control} onChange={(e) => setF({ ...f, control: e.target.value })} data-testid="coa-control"><option value="">{t('chartOfAccounts.all')}</option><option value="yes">{t('chartOfAccounts.controlAccounts')}</option><option value="no">{t('chartOfAccounts.others')}</option></select></label>
          <label>{t('chartOfAccounts.status')}{' '}<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">{t('chartOfAccounts.all')}</option><option value="ACTIVE">{t('chartOfAccounts.active')}</option><option value="BLOCKED">{t('chartOfAccounts.blocked')}</option></select></label>
        </div>
        {d.accounts.length === 0 ? <EmptyState title={t('chartOfAccounts.noAccountMatches')} message={t('finance.filters')} /> : <ul className="coa-tree" aria-label={t('chartOfAccounts.chartOfAccounts2')}>{tree(null, 0)}</ul>}
      </>}
      {tab === 'schedule' && <ScheduleIII />}
      {tab === 'import' && d.canImport && <ImportPanel onDone={done} />}
      {tab === 'changes' && <ChangesPanel />}
      </div>
    </section>
  );
}

function ScheduleIII() {
  const t = useT('fin');
  const q = useQuery({ queryKey: ['fin', 'schedule3'], queryFn: fin.schedule3, retry: false });
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('chartOfAccounts.loadingScheduleIii')} rows={4} />;
  const s = q.data;
  return (
    <div data-testid="coa-s3">
      <p className={`mdm-banner ${s.complete ? '' : 'is-warning'}`} role="status" data-testid="coa-s3-status">{s.complete ? t('chartOfAccounts.everyGroupAndAccount') : t('schedule.incomplete', { issues: [
        s.unmappedGroups.length && t('schedule.groups', { count: s.unmappedGroups.length, codes: s.unmappedGroups.map(g => g.code).join(', ') }),
        s.unmappedAccounts.length && t('schedule.accounts', { count: s.unmappedAccounts.length }),
        s.wrongNature.length && t('schedule.nature', { count: s.wrongNature.length }),
        s.linesWithoutGroup.length && t('schedule.lines', { count: s.linesWithoutGroup.length }),
      ].filter(Boolean).join('; ') })}</p>
      {['BS', 'PL'].map((st) => (
        <div key={st}><h2>{st === 'BS' ? t('chartOfAccounts.balanceSheet') : t('chartOfAccounts.statementOfProfitAnd')}</h2>
          <FinanceTable title={st === 'BS' ? t('chartOfAccounts.balanceSheetLines') : t('chartOfAccounts.profitAndLossLines')} rows={s.lines.filter((l) => l.statement === st)}
            columns={[
              { key: 'section', label: t('chartOfAccounts.section') },
              { key: 'label', label: t('chartOfAccounts.line') },
              { key: 'groups', label: t('chartOfAccounts.groups'), value: l => l.groups.map(g => g.code + ' ' + g.name).join(', ') },
              { key: 'accounts', label: t('chartOfAccounts.accounts'), type: 'number', value: l => l.accounts.length },
            ]}>
            {(l) => <tr key={l.code} data-testid="coa-s3-line"><td data-label={t('chartOfAccounts.section')}>{l.section}</td><th scope="row" data-label={t('chartOfAccounts.line')}><Truncate text={l.label} /></th><td data-label={t('chartOfAccounts.groups')}>{l.groups.map((g) => `${g.code} ${g.name}`).join(', ') || <span className="muted">{t('chartOfAccounts.none')}</span>}</td><td data-label={t('chartOfAccounts.accounts')}>{l.accounts.length}</td></tr>}
          </FinanceTable>
        </div>))}
    </div>
  );
}

function ImportPanel({ onDone }) {
  const t = useT('fin');
  const [text, setText] = useState('');
  const [format, setFormat] = useState('TALLY');
  const [rep, setRep] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const rows = parseLedgers(text);
  const preview = async () => { setError(null); try { setRep(await fin.importPreview({ format, rows })); } catch (err) { setError(failure(err)); } };
  const send = async () => { setError(null); try { const out = await fin.importSubmit({ format, rows, reason }); onDone(t('finance.imported', { what: out.change.what, id: out.change.id, count: out.report.unmapped })); setRep(null); setText(''); } catch (err) { setError(failure(err)); } };
  const file = async (e) => { const fl = e.target.files?.[0]; if (fl) setText(await fl.text()); };
  return (
    <div data-testid="coa-import">
      <p className="small">{t('chartOfAccounts.exportThe')}{' '}<strong>{t('chartOfAccounts.listOfLedgers')}</strong>{' '}{t('chartOfAccounts.fromTallyOrAny')}</p>
      <div className="mdm-fields">
        <Field label={t('chartOfAccounts.source')} name="format" error={error}><select value={format} onChange={(e) => setFormat(e.target.value)}><option value="TALLY">{t('chartOfAccounts.tally')}</option><option value="GENERIC">{t('chartOfAccounts.anotherPackage')}</option></select></Field>
        <Field label={t('chartOfAccounts.fileCsv')} name="file" error={error}><input type="file" accept=".csv,text/csv,.txt" onChange={file} data-testid="coa-import-file" /></Field>
      </div>
      <Field label={t('chartOfAccounts.orPasteTheRows')} name="rows" error={error}><textarea rows={6} value={text} onChange={(e) => { setText(e.target.value); setRep(null); }} data-testid="coa-import-text" /></Field>
      <div className="actions-row"><button type="button" className="btn" disabled={!rows.length} onClick={preview} data-testid="coa-import-preview">{t('chartOfAccounts.showTheMappingReport', { rowsCount: rows.length ?? '' })}{rows.length === 1 ? '' : 's'})</button></div>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {rep && <>
        <p className="mdm-banner" role="status" data-testid="coa-import-summary">{t('chartOfAccounts.ofLedgersMapTo', { mapped: rep.mapped ?? '', total: rep.total ?? '' })}{rep.unmapped ? t('finance.notMapped', { count: rep.unmapped }) : ''}{rep.unknownGroups.length ? t('finance.unknown', { groups: rep.unknownGroups.join(', ') }) : ''}.</p>
        <FinanceTable title={t('chartOfAccounts.mappingReport')} rows={rep.rows}
          columns={[
            { key: 'row', label: '#', type: 'number' },
            { key: 'name', label: t('chartOfAccounts.ledger') },
            { key: 'parent', label: t('chartOfAccounts.groupInTheFile') },
            { key: 'group', label: t('chartOfAccounts.landsIn') },
            { key: 'type', label: t('chartOfAccounts.type'), value: r => r.type ? t(`typeLabel.${r.type}`) : '' },
            { key: 'code', label: t('chartOfAccounts.code') },
            { key: 'result', label: t('chartOfAccounts.result'), value: r => r.ok ? t('table.mapped', { by: r.mappedBy }) : r.problems.join('; ') },
          ]}>
          {(r) => <tr key={r.row} className={r.ok ? '' : 'is-overdue'} data-testid="coa-import-row"><td data-label={'#'}>{r.row}</td><th scope="row" data-label={t('chartOfAccounts.ledger')}><Truncate text={r.name} /></th><td data-label={t('chartOfAccounts.groupInTheFile')}>{r.parent}</td><td data-label={t('chartOfAccounts.landsIn')}>{r.group ?? '—'}{r.controlKind ? t('finance.control', { kind: r.controlKind }) : ''}</td><td data-label={t('chartOfAccounts.type')}>{r.type ? t(`typeLabel.${r.type}`) : '—'}</td><td data-label={t('chartOfAccounts.code')}>{r.code}</td><td data-label={t('chartOfAccounts.result')}>{r.ok ? t('table.mapped', { by: r.mappedBy }) : r.problems.join('; ')}</td></tr>}
        </FinanceTable>
        {rep.mapped > 0 && <div className="mdm-fields"><Field label={t('chartOfAccounts.reasonRequired')} name="reason" error={error}><input value={reason} onChange={(e) => setReason(e.target.value)} data-testid="coa-import-reason" /></Field>
          <div className="actions"><button type="button" className="btn btn-primary" onClick={send} data-testid="coa-import-send">{t('chartOfAccounts.sendAccount', { mapped: rep.mapped ?? '' })}{rep.mapped === 1 ? '' : 's'}{' '}{t('chartOfAccounts.forApproval')}</button></div></div>}
      </>}
    </div>
  );
}

function ChangesPanel() {
  const t = useT('fin');
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const q = useQuery({ queryKey: ['fin', 'changes', status], queryFn: () => fin.changes({ status: status || undefined }), retry: false });
  const [error, setError] = useState(null);
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('chartOfAccounts.loadingTheChanges')} rows={3} />;
  const doIt = async (fn) => { setError(null); try { await fn(); qc.invalidateQueries({ queryKey: ['fin'] }); } catch (err) { setError(failure(err)); } };
  return (
    <div data-testid="coa-changes">
      <div className="filters"><label>{t('chartOfAccounts.status')}{' '}<select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="coa-changes-status"><option value="">{t('chartOfAccounts.all')}</option>{Object.keys(CHANGE_STATUS).map((k) => <option key={k} value={k}>{t(`financeStatus.${k}`)}</option>)}</select></label></div>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {q.data.rows.length === 0 ? <EmptyState title={t('chartOfAccounts.noChange')} message={t('finance.pending')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('chartOfAccounts.changes')}><table className="grid"><thead><tr><th>#</th><th>{t('chartOfAccounts.what')}</th><th>{t('chartOfAccounts.by')}</th><th>{t('chartOfAccounts.reason')}</th><th>{t('chartOfAccounts.status')}</th><th><span className="sr-only">{t('chartOfAccounts.actions')}</span></th></tr></thead>
          <tbody>{q.data.rows.map((c) => <tr key={c.id} data-testid="coa-change"><td data-label="#">{c.id}</td><th scope="row" data-label={t('chartOfAccounts.what')}>{c.what}</th><td data-label={t('chartOfAccounts.by')}>{c.requestedBy} ({c.makerRole})<div className="muted small">{formatDateTime(c.createdAt)}</div></td><td data-label={t('chartOfAccounts.reason')}><Truncate text={c.reason} /></td><td data-label={t('chartOfAccounts.status')}><StatusBadge status={CHANGE_STATUS[c.status][0]} label={t(`financeStatus.${c.status}`)} />{c.decidedBy && <div className="muted small">{c.decidedBy}</div>}</td>
            <td>{c.mine ? <button type="button" className="btn btn-small btn-primary" aria-label={t('masters.decideN', { id: c.id })} onClick={() => navigateTo('/approvals')} data-testid="coa-decide">{t('chartOfAccounts.decide')}</button> : c.own && c.status === 'RETURNED' ? <><button type="button" className="btn btn-small" aria-label={t('masters.sendAgainN', { id: c.id })} onClick={() => doIt(() => fin.resubmit(c.id, 'Checked and sent again'))}>{t('chartOfAccounts.sendAgain')}</button> <button type="button" className="btn btn-small" aria-label={t('masters.withdrawN', { id: c.id })} onClick={() => doIt(() => fin.withdraw(c.id, 'Withdrawn by the maker'))}>{t('chartOfAccounts.withdraw')}</button></> : c.own && c.status === 'PENDING' ? <button type="button" className="btn btn-small" aria-label={t('masters.withdrawN', { id: c.id })} onClick={() => doIt(() => fin.withdraw(c.id, 'Withdrawn by the maker'))} data-testid="coa-withdraw">{t('chartOfAccounts.withdraw')}</button> : c.entity === 'ACCOUNT' && c.appliedId ? <Link to={`/finance/accounts/account?id=${c.appliedId}`} aria-label={t('masters.openN', { what: c.what })}>{t('chartOfAccounts.open')}</Link> : null}</td></tr>)}</tbody></table></div>)}
    </div>
  );
}
