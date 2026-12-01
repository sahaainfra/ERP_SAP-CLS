import { useEffect, useMemo, useState } from 'react';
import { DashboardGrid, FilterBar } from '../../platform/dashboard/Dashboard.jsx';
import { useDashboardList, useDecideDashboardChange, useProposeRoleDefault, useRoleDefaults, useRoleHistory } from '../../platform/dashboard/api.js';
import { addWidget, fit, sameLayout } from '../../platform/dashboard/layout.js';
import { datePresets } from '../../platform/list/state.js';
import { todayIst } from '../../platform/forms/dates.js';
import { useContextOptions } from '../../platform/shell/api.js';
import { Banner } from '../../platform/feedback/Feedback.jsx';
import { formatDateTime } from '../../platform/format.js';
import { QueryState, errorInfo, navigateTo } from '../core/pages/ui.jsx';
import { NoPermission } from '../../platform/feedback/states.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The Dashboard Designer (part 03.07, FR-03, AC-02/05; a Config page): an administrator arranges the default dashboard of a role. A change is a
// request that another administrator approves (maker-checker); once approved, everyone of that role who has no layout of their own sees it.

const validLayout = (v) => Array.isArray(v) && v.every((i) => i && typeof i.id === 'string' && typeof i.widget === 'string' && Number.isFinite(i.w) && Number.isFinite(i.h));

function Pending({ pending, me, code }) {
  const t = useT('uix');
  const decide = useDecideDashboardChange(code);
  const [comment, setComment] = useState({});
  const [error, setError] = useState('');
  if (pending.length === 0) return <p className="muted" data-testid="dd-no-pending">{t('dashboardDesigner.noChangesAreWaiting')}</p>;
  const act = async (p, action) => {
    setError('');
    try { await decide.mutateAsync({ id: p.id, action, comment: comment[p.id] || (action === 'approve' ? 'Approved' : '') }); } catch (err) { const i = errorInfo(err); setError(`${i.form}${i.correlationId ? ` (Correlation ID ${i.correlationId})` : ''}`); }
  };
  return (
    <>
      {error && <p className="ff-error" role="alert">{error}</p>}
      <ul className="dd-pending">
        {pending.map((p) => (
          <li key={p.id} data-testid="dd-pending-item">
            <strong>{p.remove ? t('dashboardDesigner.remove') : t('dashboardDesigner.set')}{' '}{t('dashboardDesigner.theDefaultOf', { role: p.role ?? '' })}</strong>{!p.remove && `, ${p.widgets} widget${p.widgets === 1 ? '' : 's'}`}
            <span className="muted small">{' '}{t('dashboardDesigner.raisedByOnReason', { requestedBy: p.requestedBy ?? '', requestedAt: formatDateTime(p.requestedAt), reason: p.reason ?? '' })}</span>
            {p.requestedBy === me
              ? <span className="muted small">{' '}{t('dashboardDesigner.youRaisedItSo')}</span>
              : (
                <span className="dd-decide">
                  <input aria-label={`Comment on request ${p.id}`} placeholder={t('dashboardDesigner.commentNeededToReject')} value={comment[p.id] ?? ''} onChange={(e) => setComment({ ...comment, [p.id]: e.target.value })} />
                  <button type="button" className="btn btn-small btn-primary" disabled={decide.isPending} onClick={() => act(p, 'approve')}>{t('dashboardDesigner.approve')}</button>
                  <button type="button" className="btn btn-small btn-danger" disabled={decide.isPending || !(comment[p.id] ?? '').trim()} onClick={() => act(p, 'reject')}>{t('dashboardDesigner.reject')}</button>
                </span>
              )}
          </li>
        ))}
      </ul>
    </>
  );
}

function History({ code, role }) {
  const t = useT('uix');
  const h = useRoleHistory(code, role);
  if (h.isPending) return <p className="muted">{t('dashboardDesigner.loadingHistory')}</p>;
  if (!h.data?.length) return <p className="muted">{t('dashboardDesigner.noChangesRecordedFor')}</p>;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr><th scope="col">{t('dashboardDesigner.when')}</th><th scope="col">{t('dashboardDesigner.who')}</th><th scope="col">{t('dashboardDesigner.what')}</th><th scope="col">{t('dashboardDesigner.reason')}</th></tr></thead>
        <tbody>{h.data.map((a) => <tr key={a.id}><td>{formatDateTime(a.at)}</td><td>{a.actor}</td><td>{a.action}{a.newValues?.widgets ? `: ${a.newValues.widgets.length} widgets` : ''}</td><td>{a.reason ?? ''}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export default function DashboardDesignerPage({ session }) {
  const t = useT('uix');
  useEffect(() => { document.title = 'Dashboard Designer - Administration - ERP'; }, []);
  const list = useDashboardList();
  const [code, setCode] = useState('my-work');
  const [role, setRole] = useState('');
  const [draft, setDraft] = useState(null);
  const [name, setName] = useState('');
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState(null);
  const [filters, setFilters] = useState({ projectId: null, siteId: null, preset: 'this-fy' });
  const ctx = useContextOptions(true);
  const presets = useMemo(() => datePresets(todayIst()), []);
  const designer = useRoleDefaults(code);
  const propose = useProposeRoleDefault(code);
  const current = designer.data?.roles.find((r) => r.role === role) ?? null;
  const pendingForRole = designer.data?.pending.some((p) => p.role === role);

  useEffect(() => { setDraft(null); setMessage(null); }, [code, role]);
  useEffect(() => { if (!role && designer.data?.roleCodes.length) setRole(designer.data.roleCodes[0].code); }, [designer.data, role]);

  // 166.1 F-03: a person without the right is told so before any of the designer is drawn (the server refuses the data as well)
  if (!session?.permissions?.includes('ui.dashboard.manage')) return <NoPermission what="the Dashboard Designer" permission="ui.dashboard.manage" />;
  const gate = [list, designer].find((q) => q.isPending || q.isError);
  if (gate) return <section aria-labelledby="page-title"><PageHeader id="page-title" title={t('dashboardDesigner.dashboardDesigner')} /><QueryState query={gate} what="the dashboard designer" permission="ui.dashboard.manage" /></section>;

  const base = current?.layout ?? designer.data.system.layout;
  const layout = draft ?? base;
  const dirty = draft !== null && (!current || !sameLayout(draft, current.layout) || (name && name !== current.name));
  const incomplete = layout.some((i) => i.widget === 'notice.text' && !i.params?.text?.trim());
  const submit = async (remove) => {
    setMessage(null);
    try {
      const r = await propose.mutateAsync({ role, ...(remove ? { remove: true } : { layout: layout.map(fit), ...(name ? { name } : {}), filters: {} }), reason });
      setMessage({ tone: 'success', text: `Request ${r.id} is waiting for another administrator to approve.` });
      setDraft(null);
      setReason('');
    } catch (err) {
      const i = errorInfo(err);
      setMessage({ tone: 'error', text: `${i.form}${Object.values(i.fields).length ? ` ${Object.entries(i.fields).map(([f, m]) => `${f}: ${m}`).join('; ')}` : ''}${i.correlationId ? ` (Correlation ID ${i.correlationId})` : ''}` });
    }
  };
  const exportLayout = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ dashboard: code, role, layout: layout.map(fit) }, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: `dashboard-${code}-${role}.json` }).click();
    URL.revokeObjectURL(url);
  };
  const importLayout = async (file) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!validLayout(parsed.layout)) throw new Error('shape');
      setDraft(parsed.layout.map(fit));
      setMessage({ tone: 'info', text: `Layout of ${parsed.layout.length} places loaded from the file. Check it, then ask for the change.` });
    } catch { setMessage({ tone: 'error', text: 'That file is not a dashboard layout exported from this designer.' }); }
  };

  return (
    <section aria-labelledby="page-title" className="dash dd" data-testid="designer">
      <nav aria-label={t('dashboardDesigner.breadcrumb')} className="breadcrumb">{t('dashboardDesigner.administrationDashboardDesigner')}</nav>
      <PageHeader id="page-title" title={t('dashboardDesigner.dashboardDesigner')} subtitle={t('dashboardDesigner.setTheDashboardThat')} />
      {message && <Banner tone={message.tone === 'error' ? 'error' : message.tone === 'info' ? 'info' : 'success'} testId="dd-message" onClose={() => setMessage(null)}>{message.text}</Banner>}
      <div className="dd-pick">
        <label>{t('dashboardDesigner.dashboard')}<select value={code} onChange={(e) => setCode(e.target.value)} data-testid="dd-dashboard">
            {list.data.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
          </select>
        </label>
        <label>{t('dashboardDesigner.role')}<select value={role} onChange={(e) => setRole(e.target.value)} data-testid="dd-role">
            {designer.data.roleCodes.map((r) => <option key={r.code} value={r.code}>{r.code} {r.name}</option>)}
          </select>
        </label>
        <p className="muted small" data-testid="dd-state">
          {current ? `${role} has its own default, version ${current.version}, last changed by ${current.updatedBy ?? 'the system'}.` : `${role} has no default of its own, so its people see the standard layout.`}
          {pendingForRole ? " " + t('dashboardDesigner.aChangeIsAlready') : ''}
        </p>
      </div>

      <h2>{t('dashboardDesigner.layout')}</h2>
      <div className="dd-tools">
        <label className="dash-add">{t('dashboardDesigner.addAWidget')}<select value="" onChange={(e) => { const w = designer.data.catalogue.find((c) => c.code === e.target.value); if (w) setDraft(addWidget(layout, w, w.paramsKey === 'notice.text' ? { text: '' } : w.paramsKey === 'requests.top' ? { limit: 5 } : {})); }} data-testid="dd-add">
            <option value="">{t('dashboardDesigner.choose')}</option>
            {designer.data.catalogue.map((w) => <option key={w.code} value={w.code}>{w.title}</option>)}
          </select>
        </label>
        <button type="button" className="btn" onClick={exportLayout}>{t('dashboardDesigner.exportLayout')}</button>
        <label className="btn dd-import">{t('dashboardDesigner.importLayout')}<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { if (e.target.files[0]) importLayout(e.target.files[0]); e.target.value = ''; }} /></label>
        {draft !== null && <button type="button" className="btn" onClick={() => setDraft(null)}>{t('dashboardDesigner.discardChanges')}</button>}
      </div>
      <FilterBar filters={filters} onChange={setFilters} options={ctx.data} presets={presets} />
      <p className="muted small">{t('dashboardDesigner.thePreviewShowsYour')}</p>
      <DashboardGrid layout={layout} catalogue={designer.data.catalogue} filters={filters} presets={presets} edit onChange={setDraft} onDrill={(to) => navigateTo(to)} />

      <form className="dd-request" onSubmit={(e) => { e.preventDefault(); submit(false); }} aria-label={t('dashboardDesigner.requestAChange')}>
        <h2>{t('dashboardDesigner.askForTheChange')}</h2>
        <label>{t('dashboardDesigner.nameShownToThe')}<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={current?.name ?? designer.data.name} /></label>
        <label>{t('dashboardDesigner.reason')}<textarea value={reason} rows={2} maxLength={500} onChange={(e) => setReason(e.target.value)} required data-testid="dd-reason" aria-describedby="dd-reason-hint" />
          <span id="dd-reason-hint" className="muted small">{t('dashboardDesigner.atLeast5Characters')}</span>
        </label>
        <div className="dd-buttons">
          <button type="submit" className="btn btn-primary" disabled={!dirty || incomplete || reason.trim().length < 5 || propose.isPending || pendingForRole} data-testid="dd-submit">{t('dashboardDesigner.requestThisDefaultFor', { role: role ?? '' })}</button>
          {current && <button type="button" className="btn btn-danger" disabled={reason.trim().length < 5 || propose.isPending || pendingForRole} onClick={() => submit(true)}>{t('dashboardDesigner.requestRemovalOfThe')}</button>}
        </div>
        {incomplete && <p className="field-error">{t('dashboardDesigner.aNoticeNeedsIts')}</p>}
      </form>

      <h2>{t('dashboardDesigner.waitingForApproval')}</h2>
      <Pending pending={designer.data.pending} me={session?.user} code={code} />
      <h2>{t('dashboardDesigner.historyOf', { role: role ?? '' })}</h2>
      <History code={code} role={role} />
    </section>
  );
}
