import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useRef, useState } from 'react';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { authHeaders } from '../../platform/api/index.js';
import { formatDateTime } from '../../platform/format.js';
import { exportUrl, useAddDefect, useDecideRoute, usePendingRoutes, useProposeRoute, useResolveDefect, useSignoff, useTracker, useTransition } from '../../platform/migration/api.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import Icon from '../../platform/design/Icon.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Screen Migration Tracker (part 03.10, FR-06, FR-07, BR-02): a report of how far the pages of the application are onto the design system. A parameter
// panel (module, status, page type, words, open defects), the progress by module as a chart that drills into the table, the table with totals, the details
// of a page (defects, its old address, verification), the sign-off of a module by its owner, and the export. A page is Verified by its owner, never by the
// person who migrated it; the old address of a page is a redirect that another system administrator approves.

const STATUS = { NOT_STARTED: 'Not started', MIGRATED: 'Migrated', VERIFIED: 'Verified', SCHEDULED: 'Scheduled' };
const TONE = { NOT_STARTED: 'neutral', MIGRATED: 'info', VERIFIED: 'success', SCHEDULED: 'warning' };
const MODULE = { core: 'Core platform', iam: 'People and access', ui: 'Design system and shell' };
const TYPE = { DASHBOARD: 'Dashboard', LIST: 'List report', OBJECT: 'Object page', FORM: 'Form', WORKLIST: 'Worklist', REPORT: 'Report' };

function Details({ page, dialogRef, canSign, onDone }) {
  const t = useT('uix');
  const addDefect = useAddDefect();
  const resolve = useResolveDefect();
  const transition = useTransition();
  const route = useProposeRoute();
  const [error, setError] = useState(null);
  const [scheduling, setScheduling] = useState(false);
  if (!page) return <dialog ref={dialogRef} className="dialog" aria-label={t('migrationTracker.pageDetails')} />;
  const fail = (e) => setError(errorInfo(e));
  const run = (mutation, body, message) => mutation.mutate({ code: page.code, version: page.version, ...body }, { onSuccess: (r) => { setError(null); onDone(message(r)); }, onError: fail });
  return (
    <dialog ref={dialogRef} className="dialog dialog-wide" aria-labelledby="mt-d-title">
      <h2 id="mt-d-title">{page.label}</h2>
      <p className="muted small"><code>{page.code}</code> · {MODULE[page.module]} · {TYPE[page.type]}{' '}{t('migrationTracker.ownerMigratedInPart', { ownerRole: page.ownerRole ?? '' })}{' '}{page.migratedInPart ?? 'n/a'}{page.migratedBy ? ` by ${page.migratedBy}` : ''}</p>
      <p><StatusBadge status={TONE[page.status] === 'success' ? 'approved' : page.status === 'SCHEDULED' ? 'returned' : page.status === 'MIGRATED' ? 'submitted' : 'draft'} label={STATUS[page.status]} />
        {page.verifiedBy && <>{' '}{t('migrationTracker.verifiedByOn', { verifiedBy: page.verifiedBy ?? '', verifiedAt: formatDateTime(page.verifiedAt) })}</>}{page.scheduledPart && <>{' '}{t('migrationTracker.toBeRebuiltIn', { scheduledPart: page.scheduledPart ?? '' })}</>}</p>
      <p>{t('migrationTracker.address')}{' '}<code>{page.newRoute}</code>{page.redirects && <>{t('migrationTracker.reachedFromTheOld')}{' '}<code>{page.oldRoute}</code></>}</p>
      {page.notes && <p className="muted small">{page.notes}</p>}
      {error && <div role="alert" className="state state-error"><p>{error.form}</p>{error.correlationId && <p className="muted small">{t('migrationTracker.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
      <h3>{t('migrationTracker.defects')}</h3>
      {page.defects.length === 0 ? <p className="muted">{t('migrationTracker.noDefectsWereFound')}</p> : (
        <ul className="lp-list">
          {page.defects.map((d) => (
            <li key={d.id}><strong>{d.id}</strong> <span className={d.status === 'OPEN' ? '' : 'muted'}>{d.severity}: {d.text}</span> <span className="muted small">({d.status === 'OPEN' ? `for ${d.ownerPart}` : `resolved: ${d.note}`})</span>
              {d.status === 'OPEN' && canSign && (
                <form className="srch-meta" onSubmit={(e) => { e.preventDefault(); const note = String(new FormData(e.currentTarget).get('note')); run(resolve, { defectId: d.id, note }, () => `Defect ${d.id} resolved.`); }}>
                  <input name="note" aria-label={`What was done about ${d.id}`} placeholder={t('migrationTracker.whatWasDone')} required minLength={5} maxLength={300} /><button type="submit" className="btn btn-small" disabled={resolve.isPending}>{t('migrationTracker.resolve', { id: d.id ?? '' })}</button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      {canSign && (
        <>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(addDefect, { text: String(f.get('text')), severity: String(f.get('severity')), ownerPart: String(f.get('ownerPart')) }, () => 'Defect added.'); e.currentTarget.reset(); }}>
            <Field label={t('migrationTracker.aDefectFoundOn')} name="text" error={error}><input name="text" required minLength={5} maxLength={300} /></Field>
            <Field label={t('migrationTracker.severity')} name="severity" error={error}><select name="severity" defaultValue="Medium">{['Low', 'Medium', 'High', 'Critical'].map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label={t('migrationTracker.partThatOwnsThe')} name="ownerPart" error={error}><input name="ownerPart" required maxLength={60} defaultValue={page.migratedInPart ?? ''} /></Field>
            <div className="actions"><button type="submit" className="btn" disabled={addDefect.isPending}>{t('migrationTracker.addDefect')}</button></div>
          </form>
          <h3>{t('migrationTracker.status')}</h3>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const to = String(f.get('to')); run(transition, { to, reason: String(f.get('reason')), ...(to === 'SCHEDULED' ? { scheduledPart: String(f.get('scheduledPart')) } : {}) }, (r) => `${page.label} is now ${STATUS[r.status].toLowerCase()}.`); }}>
            <Field label={t('migrationTracker.changeTo')} name="to" error={error}>
              <select name="to" defaultValue={page.status === 'MIGRATED' ? 'VERIFIED' : 'MIGRATED'} onChange={(e) => setScheduling(e.target.value === 'SCHEDULED')}>
                <option value="VERIFIED">{t('migrationTracker.verifiedCheckedWithThe')}</option><option value="MIGRATED">{t('migrationTracker.migratedReopen')}</option><option value="SCHEDULED">{t('migrationTracker.scheduledToAnotherPart')}</option>
              </select>
            </Field>
            {scheduling && <Field label={t('migrationTracker.partThatWillRebuild')} name="scheduledPart" error={error}><input name="scheduledPart" pattern="\d\d\.\d\d" placeholder="04.08" required /></Field>}
            <Field label={t('migrationTracker.reasonOrWhatWas')} name="reason" error={error}><input name="reason" required minLength={5} maxLength={500} /></Field>
            <div className="actions"><button type="submit" className="btn btn-primary" disabled={transition.isPending}>{t('migrationTracker.changeStatus')}</button></div>
          </form>
          <h3>{t('migrationTracker.oldAddress')}</h3>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(route, { oldRoute: String(f.get('oldRoute')), reason: String(f.get('reason')) }, (r) => `Request ${r.id} raised. Another system administrator must approve it before the old address redirects.`); }}>
            <Field label={t('migrationTracker.addressThatShouldLead')} name="oldRoute" error={error} hint={`Give ${page.newRoute} itself to take a redirect away.`}><input name="oldRoute" required defaultValue={page.oldRoute} maxLength={200} /></Field>
            <Field label={t('migrationTracker.reason')} name="reason" error={error}><input name="reason" required minLength={5} maxLength={500} /></Field>
            <div className="actions"><button type="submit" className="btn" disabled={route.isPending}>{t('migrationTracker.requestThisAddress')}</button></div>
          </form>
        </>
      )}
      <div className="actions"><button type="button" className="btn" onClick={() => dialogRef.current?.close()}>{t('migrationTracker.close')}</button></div>
    </dialog>
  );
}

function PendingRoutes({ me }) {
  const t = useT('uix');
  const pending = usePendingRoutes();
  const decide = useDecideRoute();
  const [comment, setComment] = useState({});
  if (!pending.data || pending.data.length === 0) return null;
  return (
    <section aria-labelledby="mt-pending"><h2 id="mt-pending">{t('migrationTracker.oldAddressesWaitingFor')}</h2>
      <table className="grid" aria-label={t('migrationTracker.oldAddressesWaitingFor')}>
        <thead><tr><th>{t('migrationTracker.page')}</th><th>{t('migrationTracker.address')}</th><th>{t('migrationTracker.requestedBy')}</th><th>{t('migrationTracker.reason')}</th><th>{t('migrationTracker.decision')}</th></tr></thead>
        <tbody>
          {pending.data.map((p) => (
            <tr key={p.id}>
              <td data-label="Page"><code>{p.code}</code></td><td data-label="Address"><code>{p.oldRoute}</code></td><td data-label="Requested by">{p.requestedBy}</td><td data-label="Reason">{p.reason}</td>
              <td data-label="Decision">
                {p.requestedBy === me ? <span className="muted">{t('migrationTracker.waitingForAnotherAdministrator')}</span> : (
                  <>
                    <input aria-label={`Comment for request ${p.id}`} placeholder={t('migrationTracker.commentNeededToReject')} value={comment[p.id] ?? ''} onChange={(e) => setComment({ ...comment, [p.id]: e.target.value })} />
                    <button type="button" className="btn btn-small btn-primary" disabled={decide.isPending} onClick={() => decide.mutate({ id: p.id, action: 'approve', comment: comment[p.id] || 'Approved' })}>{t('migrationTracker.approve')}</button>
                    <button type="button" className="btn btn-small btn-danger" disabled={decide.isPending} onClick={() => decide.mutate({ id: p.id, action: 'reject', comment: comment[p.id] ?? '' })}>{t('migrationTracker.reject')}</button>
                    {decide.isError && decide.variables?.id === p.id && <span className="field-error" role="alert">{errorInfo(decide.error).form}</span>}
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function MigrationTrackerPage({ session }) {
  const tt = useT('uix');
  const columns = useMemo(() => [
    { key: 'label', label: tt('migrationTracker.page'), value: r => [r.label, r.code].join(' ') },
    { key: 'module', label: tt('migrationTracker.module'), value: r => MODULE[r.module] },
    { key: 'type', label: tt('migrationTracker.type'), value: r => TYPE[r.type] },
    { key: 'newRoute', label: tt('migrationTracker.address'), value: r => [r.newRoute, r.redirects ? r.oldRoute : ''].join(' ') },
    { key: 'status', label: tt('migrationTracker.status'), type: 'status', order: ['NOT_STARTED', 'SCHEDULED', 'MIGRATED', 'VERIFIED'], labels: STATUS },
    { key: 'openDefects', label: tt('migrationTracker.openDefects2'), type: 'number' },
  ], [tt]);
  usePageTitle(tt('migrationTracker.screenMigrationTracker'));
  const [filters, setFilters] = useState({ module: '', status: '', type: '', q: '', defects: '' });
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState(null);
  const [signoff, setSignoff] = useState(null);
  const [signoffError, setSignoffError] = useState(null);
  const dialog = useRef(null);
  const signoffDialog = useRef(null);
  const tracker = useTracker(filters);
  const sign = useSignoff();
  const data = tracker.data;
  const set = (patch) => setFilters((f) => ({ ...f, ...patch }));
  const current = open && data?.rows.find((r) => r.code === open);
  const chart = useMemo(() => data && ({
    categories: data.summary.byModule.map((m) => MODULE[m.module]),
    series: [['verified', 'Verified'], ['migrated', 'Migrated'], ['scheduled', 'Scheduled'], ['notStarted', 'Not started']].map(([k, name]) => ({ name, values: data.summary.byModule.map((m) => m[k]), drill: data.summary.byModule.map((m) => `#module=${m.module}&status=${({ verified: 'VERIFIED', migrated: 'MIGRATED', scheduled: 'SCHEDULED', notStarted: 'NOT_STARTED' })[k]}`) })),
    unit: 'pages',
  }), [data]);
  const drill = (to) => { const p = new URLSearchParams(String(to).replace(/^#/, '')); set({ module: p.get('module') ?? '', status: p.get('status') ?? '' }); };
  const download = async (format) => {
    const res = await fetch(exportUrl(format, { module: filters.module, status: filters.status, type: filters.type, q: filters.q, defects: filters.defects }), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
    if (!res.ok) { setNotice('The export could not be prepared.'); return; }
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `screen-migration.${format}` }).click();
    URL.revokeObjectURL(url);
  };
  const submitSignoff = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    sign.mutate({ module: signoff, comment: String(f.get('comment')) }, {
      onSuccess: (r) => { setNotice(`${MODULE[r.module]}: ${r.verified.length} page(s) verified${r.skipped.length ? `, ${r.skipped.length} left: ${r.skipped.map((s) => `${s.code} (${s.reason})`).join('; ')}` : ''}.`); signoffDialog.current?.close(); setSignoff(null); },
      onError: (err) => setSignoffError(errorInfo(err)),
    });
  };

  if (tracker.error?.status === 403) return <NoPermission what="the Screen Migration Tracker" permission="ui.migration.view" />;
  const t = data?.summary.totals;
  const pct = t && t.total ? Math.round(((t.migrated + t.verified + t.scheduled) / t.total) * 100) : 0;
  const rows = data?.rows ?? [];
  return (
    <section aria-labelledby="mt-title" data-testid="migration-tracker">
      <PageHeader id="mt-title" title={tt('migrationTracker.screenMigrationTracker')} subtitle={tt('migrationTracker.howFarEachPage')} />
      {notice && <p role="status" className="notice" data-testid="mt-notice">{notice}</p>}
      {tracker.isPending && <Skeleton label={tt('migrationTracker.loadingTheTracker')} rows={5} />}
      {tracker.isError && tracker.error?.status !== 403 && <ErrorState title={tt('migrationTracker.theTrackerCouldNot')} error={tracker.error} onRetry={() => tracker.refetch()} />}
      {data && (
        <>
          <ul className="srch-meta" aria-label={tt('migrationTracker.progress')} data-testid="mt-progress">
            <li><strong data-testid="mt-total">{t.total}</strong>{' '}{tt('migrationTracker.pages')}</li><li><strong>{t.verified}</strong>{' '}{tt('migrationTracker.verified')}</li><li><strong>{t.migrated}</strong>{' '}{tt('migrationTracker.migrated')}</li><li><strong>{t.scheduled}</strong>{' '}{tt('migrationTracker.scheduled')}</li><li><strong>{t.notStarted}</strong>{' '}{tt('migrationTracker.notStarted')}</li>
            <li><strong>{pct}%</strong>{' '}{tt('migrationTracker.migratedVerifiedOrScheduled')}</li><li><strong data-testid="mt-defects">{t.openDefects}</strong>{' '}{tt('migrationTracker.openDefects')}</li><li><strong>{t.redirects}</strong>{' '}{tt('migrationTracker.oldAddressesRedirect')}</li>
          </ul>
          <div className="wd-body" style={{ maxWidth: '44rem' }}><Chart type="stacked" data={chart} title={tt('migrationTracker.pagesByModuleAnd')} onDrill={drill} exportName="migration-progress" /></div>
          <PendingRoutes me={session?.user} />
          <form className="srch-form" aria-label={tt('migrationTracker.reportParameters')} role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="field"><span>{tt('migrationTracker.module')}</span><select value={filters.module} onChange={(e) => set({ module: e.target.value })}><option value="">{tt('migrationTracker.allModules')}</option>{data.modules.map((m) => <option key={m} value={m}>{MODULE[m]}</option>)}</select></label>
            <label className="field"><span>{tt('migrationTracker.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('migrationTracker.anyStatus')}</option>{data.statuses.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}</select></label>
            <label className="field"><span>{tt('migrationTracker.pageType')}</span><select value={filters.type} onChange={(e) => set({ type: e.target.value })}><option value="">{tt('migrationTracker.anyType')}</option>{data.types.map((x) => <option key={x} value={x}>{TYPE[x]}</option>)}</select></label>
            <label className="field"><span>{tt('migrationTracker.nameOrAddress')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={filters.defects === 'open'} onChange={(e) => set({ defects: e.target.checked ? 'open' : '' })} />{' '}{tt('migrationTracker.onlyPagesWithOpen')}</label>
          </form>
          <div className="srch-tools">
            <button type="button" className="btn" onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('migrationTracker.exportXlsx')}</button>
            <button type="button" className="btn" onClick={() => download('csv')}><Icon name="erp.action.export" size={16} />{' '}{tt('migrationTracker.exportCsv')}</button>
            {data.canSignOff && data.modules.map((m) => <button key={m} type="button" className="btn" onClick={() => { setSignoff(m); setSignoffError(null); setTimeout(() => signoffDialog.current?.showModal(), 0); }}>{tt('migrationTracker.signOff', { v: MODULE[m] ?? '' })}</button>)}
            {(filters.module || filters.status || filters.type || filters.q || filters.defects) && <button type="button" className="btn" onClick={() => setFilters({ module: '', status: '', type: '', q: '', defects: '' })}>{tt('migrationTracker.clearFilters')}</button>}
          </div>
          {rows.length === 0 ? <EmptyState title={tt('migrationTracker.noPageMatches')} message="Change the parameters above." action={{ label: 'Clear filters', onClick: () => setFilters({ module: '', status: '', type: '', q: '', defects: '' }) }} /> : (
            <PlainTable title={tt('migrationTracker.pages2')} rows={rows} columns={columns} actions={tt('migrationTracker.actions')}
              footer={shown => <tfoot><tr><th scope="row" colSpan={5}>{tt('migrationTracker.totalOfThePage', { rowsCount: shown.length })}</th><td className="num" data-testid="mt-shown-defects">{shown.reduce((n, r) => n + r.openDefects, 0)}</td><td /></tr></tfoot>}>
              {(r) => (
                <tr key={r.code} data-testid={`mt-row-${r.code}`}>
                  <th scope="row" data-label={tt('migrationTracker.page')}>{r.label}<br /><code className="small">{r.code}</code></th>
                  <td data-label={tt('migrationTracker.module')}>{MODULE[r.module]}</td><td data-label={tt('migrationTracker.type')}>{TYPE[r.type]}</td>
                  <td data-label={tt('migrationTracker.address')}><code>{r.newRoute}</code>{r.redirects && <><br /><span className="muted small">{tt('migrationTracker.from')}{' '}<code>{r.oldRoute}</code></span></>}</td>
                  <td data-label={tt('migrationTracker.status')}><StatusBadge status={r.status === 'VERIFIED' ? 'approved' : r.status === 'SCHEDULED' ? 'returned' : r.status === 'MIGRATED' ? 'submitted' : 'draft'} label={STATUS[r.status]} />{r.scheduledPart && <span className="muted small">{' '}{tt('migrationTracker.to', { scheduledPart: r.scheduledPart ?? '' })}</span>}</td>
                  <td className="num" data-label={tt('migrationTracker.openDefects2')}>{r.openDefects}</td>
                  <td><button type="button" className="btn btn-small" aria-label={`Details of ${r.label}`} onClick={() => { setOpen(r.code); setTimeout(() => dialog.current?.showModal(), 0); }}>{tt('migrationTracker.details')}</button></td>
                </tr>
              )}
            </PlainTable>
          )}
          <p className="muted small">{tt('migrationTracker.schedulingThisReportBy')}</p>
        </>
      )}
      <Details key={current?.code ?? 'none'} page={current} dialogRef={dialog} canSign={data?.canSignOff} onDone={setNotice} />
      <dialog ref={signoffDialog} className="dialog" aria-labelledby="mt-so-title">
        <form onSubmit={submitSignoff} method="dialog">
          <h2 id="mt-so-title">{tt('migrationTracker.signOff2')}{' '}{signoff ? MODULE[signoff] : ''}</h2>
          <p>{tt('migrationTracker.everyMigratedPageOf')}</p>
          <label className="field"><span>{tt('migrationTracker.whatWasCheckedAnd')}</span><input name="comment" required minLength={5} maxLength={500} /></label>
          {signoffError && <p role="alert" className="error">{signoffError.form}{signoffError.correlationId && <> (<code>{signoffError.correlationId}</code>)</>}</p>}
          <div className="actions"><button type="button" className="btn" onClick={() => signoffDialog.current?.close()}>{tt('migrationTracker.cancel')}</button><button type="submit" className="btn btn-primary" disabled={sign.isPending}>{tt('migrationTracker.signOff2')}</button></div>
        </form>
      </dialog>
    </section>
  );
}
