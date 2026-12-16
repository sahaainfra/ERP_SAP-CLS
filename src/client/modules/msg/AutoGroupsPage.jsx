import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { ErrorSummary, useUnsavedGuard } from '../../platform/forms/index.js';
import { comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './AutoGroupsPage.css';

// Auto Groups (Administration, part 05.04, FR-01): the rules that keep the project, site, department, team and discipline groups in step with the organisation and the assignments. A change is a new version approved by a
// second person; the groups it keeps and how many people are in each are listed below, and "Run now" does at once what the minute job does.
// The page checks the rules the way the server does before sending and lists every problem in one summary with links to the fields; what was typed stays when the server refuses (a change already waiting is shown
// from the server and the typed rules are kept). Sending again after a lost answer carries the same key, so the server makes one version. Only people who may change the rules see the buttons.
const STATUS = { ACTIVE: 'COMPLETED', PENDING: 'IN_REVIEW', RETIRED: 'DRAFT', REJECTED: 'REJECTED' };
const TYPES = ['PROJECT', 'SITE', 'DEPARTMENT', 'TEAM', 'DISCIPLINE'];
const SCOPES = ['COMPANY', 'PROJECT', 'SITE', 'DEPARTMENT'];
const ROLE = /^[A-Z][A-Z0-9_]{1,19}$/;
const rolesOf = (text) => text.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
const editOf = (rules) => rules.map((r) => ({ groupType: r.groupType, scopeType: r.scopeType, scopeId: r.scopeId == null ? '' : String(r.scopeId), roleText: r.roleFilter.join(', '), title: r.title, enabled: r.enabled }));
const bodyOf = (rules, reason) => ({ rules: rules.map((x) => ({ groupType: x.groupType, scopeType: x.scopeType, scopeId: x.scopeType === 'COMPANY' ? null : Number(x.scopeId) || null, roleFilter: ['TEAM', 'DISCIPLINE'].includes(x.groupType) ? rolesOf(x.roleText) : [], title: ['TEAM', 'DISCIPLINE'].includes(x.groupType) ? x.title.trim() : '', enabled: x.enabled })), reason: reason.trim() });
/** What the page can see is wrong before sending (the server's own rules): field -> message, in the order of the form. */
export function check(rules, reason, t) {
  const e = {};
  if (rules.length === 0) e.rules = t('autoGroups.errNoRule');
  rules.forEach((r, i) => {
    const named = ['TEAM', 'DISCIPLINE'].includes(r.groupType);
    if (!named && r.scopeType !== 'COMPANY' && r.scopeType !== r.groupType) e[`rules.${i}.scopeType`] = t('autoGroups.errScope', { kind: t(`autoGroups.type${r.groupType}`).toLowerCase() });
    if (r.scopeType !== 'COMPANY' && !/^[1-9]\d*$/.test(String(r.scopeId).trim())) e[`rules.${i}.scopeId`] = t('autoGroups.errScopeId');
    if (named && !r.title.trim()) e[`rules.${i}.title`] = t('autoGroups.errTitle');
    if (named) {
      const roles = rolesOf(r.roleText);
      if (!roles.length) e[`rules.${i}.roleFilter`] = t('autoGroups.errRoles');
      else if (roles.some((x) => !ROLE.test(x))) e[`rules.${i}.roleFilter`] = t('autoGroups.errRoleCode', { codes: roles.filter((x) => !ROLE.test(x)).join(', ') });
    }
  });
  if (reason.trim().length < 5) e.reason = t('autoGroups.errReason');
  return e;
}
// the server names a role by its place in the list; the summary links it to the roles field of that rule
const fieldOf = (path) => path.replace(/^(rules\.\d+\.roleFilter)\.\d+$/, '$1');

export default function AutoGroupsPage() {
  const t = useT('msg');
  usePageTitle(t('autoGroups.autoGroups'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['comm', 'rules'], queryFn: comm.rules, retry: false });
  const [rules, setRules] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const noticeRef = useRef(null);
  const attempt = useRef({ body: '', key: '' });
  useEffect(() => { if (q.data && !rules) setRules(editOf(q.data.rules)); }, [q.data, rules]);
  useEffect(() => { if (notice && rules) noticeRef.current?.focus(); }, [notice, Boolean(rules)]);
  const dirty = Boolean(q.data && rules) && (JSON.stringify(rules) !== JSON.stringify(editOf(q.data.rules)) || reason.trim() !== '');
  useUnsavedGuard(dirty);
  if (q.error?.status === 403) return <NoPermission what={t('ui.theAutoGroupRules')} permission="msg.autogroup.view" />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending || !rules) return <Skeleton label={t('autoGroups.loadingTheRules')} rows={3} />;
  const d = q.data;
  const editable = d.canEdit && d.pending.length === 0;
  const set = (i, p) => setRules(rules.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null); setNotice('');
    const wrong = check(rules, reason, t);
    if (Object.keys(wrong).length) { setError({ form: t('autoGroups.correctTheFields'), fields: wrong }); return; }
    const body = bodyOf(rules, reason);
    const sent = JSON.stringify(body);
    if (attempt.current.body !== sent) attempt.current = { body: sent, key: globalThis.crypto.randomUUID() };
    setBusy('send');
    try {
      const r = await comm.proposeRules(body, attempt.current.key);
      attempt.current = { body: '', key: '' };
      setNotice(t('autoGroups.sentNotice', { version: r.version }));
      setRules(null); setReason('');
      qc.invalidateQueries({ queryKey: ['comm', 'rules'] });
    } catch (er) {
      if (!er?.status) { setError({ form: t('autoGroups.notSent'), fields: {} }); return; }
      const info = errorInfo(er);
      // a change already waiting (sent by someone else): the page shows it from the server; the rules typed here stay
      if (er.status === 409) await q.refetch();
      setError({ ...info, fields: Object.fromEntries(Object.entries(info.fields ?? {}).map(([k, v]) => [fieldOf(k), v])) });
    } finally { setBusy(''); }
  };
  const run = async () => {
    if (busy) return;
    setError(null); setNotice(''); setBusy('run');
    try { const r = await comm.syncGroups(); setNotice(t('autoGroups.runNotice', { groups: r.groups, created: r.created, added: r.added, removed: r.removed })); qc.invalidateQueries({ queryKey: ['comm', 'rules'] }); } catch (er) { setError(er?.status ? errorInfo(er) : { form: t('autoGroups.notSent'), fields: {} }); } finally { setBusy(''); }
  };
  const fields = error?.fields ?? {};
  const labelOf = (k) => {
    const m = /^rules\.(\d+)\.(\w+)$/.exec(k);
    if (m) return t('autoGroups.ruleField', { n: Number(m[1]) + 1, field: t(`autoGroups.field_${m[2]}`) });
    return { reason: t('autoGroups.reasonLabel'), rules: t('autoGroups.rules') }[k] ?? k;
  };
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused' || (q.isError && q.error?.status === 0);
  return (
    <section data-setup-page="" aria-labelledby="ag-title" data-testid="auto-groups">
      <PageHeader id="ag-title" title={t('autoGroups.autoGroups')} subtitle={<>{t('autoGroups.version')}{' '}{d.version || t('autoGroups.default')}{' '}{t('autoGroups.isInForcePeople')}</>} />
      {(q.isError || offline) && <p className="notice is-warning" role="status" data-testid="ag-stale">{offline ? t('autoGroups.offline', { at: asOf }) : t('autoGroups.stale', { at: asOf })}{' '}<button type="button" className="btn btn-small" onClick={() => q.refetch()}><Truncate text={t('autoGroups.tryAgain')} /></button></p>}
      {d.pending.length > 0 && <p role="status" className="notice" data-testid="ag-pending">{t('autoGroups.versionWaitsForApproval', { version: d.pending[0].version ?? '', by: d.pending[0].by ?? '' })}</p>}
      {!d.canEdit && <p className="muted small" data-testid="ag-readonly">{t('autoGroups.readOnly')}</p>}
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="ag-notice">{notice}</p>}
      <form className="card form-grid" onSubmit={submit} noValidate aria-label={t('autoGroups.autoGroupRules')} data-testid="ag-form">
        <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />
        <fieldset disabled={!editable}><legend>{t('autoGroups.rules')}</legend>
          {rules.map((r, i) => {
            const named = ['TEAM', 'DISCIPLINE'].includes(r.groupType);
            return (
              <div key={i} className="card ag-rule" role="group" aria-labelledby={`ag-rule-${i}`} data-testid="ag-rule">
                <h3 id={`ag-rule-${i}`} className="ag-rule-title">{t('autoGroups.ruleN', { n: i + 1 })}</h3>
                <Field label={t('autoGroups.kindOfGroup')} name={`rules.${i}.groupType`} error={error}><select id={`f-rules-${i}-groupType`} value={r.groupType} onChange={(e) => set(i, { groupType: e.target.value })} data-testid={`ag-type-${i}`}>{TYPES.map((k) => <option key={k} value={k}>{t(`autoGroups.type${k}`)}</option>)}</select></Field>
                <Field label={t('autoGroups.where')} name={`rules.${i}.scopeType`} error={error}><select id={`f-rules-${i}-scopeType`} value={r.scopeType} onChange={(e) => set(i, { scopeType: e.target.value })} data-testid={`ag-scope-${i}`}>{SCOPES.map((k) => <option key={k} value={k}>{t(`autoGroups.scope${k}`)}</option>)}</select></Field>
                {r.scopeType !== 'COMPANY' && <Field label={t('autoGroups.numberOfThatProject')} name={`rules.${i}.scopeId`} error={error}><input id={`f-rules-${i}-scopeId`} inputMode="numeric" value={r.scopeId} onChange={(e) => set(i, { scopeId: e.target.value })} data-testid={`ag-scope-id-${i}`} /></Field>}
                {named && <>
                  <Field label={t('autoGroups.nameOfTheGroup')} name={`rules.${i}.title`} error={error}><input id={`f-rules-${i}-title`} value={r.title} maxLength={80} onChange={(e) => set(i, { title: e.target.value })} data-testid={`ag-title-${i}`} /></Field>
                  <Field label={t('autoGroups.rolesThatBelongTo')} name={`rules.${i}.roleFilter`} error={error}><input id={`f-rules-${i}-roleFilter`} value={r.roleText} onChange={(e) => set(i, { roleText: e.target.value })} data-testid={`ag-roles-${i}`} /></Field>
                </>}
                <div className="ag-rule-actions">
                  <label className="ag-check"><input type="checkbox" checked={r.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} data-testid={`ag-on-${i}`} /> {t('autoGroups.ruleIsOn', { n: i + 1 })}</label>
                  <button type="button" className="btn btn-small" aria-label={t('autoGroups.removeRuleN', { n: i + 1 })} onClick={() => setRules(rules.filter((_, k) => k !== i))} data-testid={`ag-remove-${i}`}><Truncate text={t('autoGroups.removeTheRule')} /></button>
                </div>
              </div>
            );
          })}
          <button type="button" id="f-rules" className="btn" onClick={() => setRules([...rules, { groupType: 'DISCIPLINE', scopeType: 'COMPANY', scopeId: '', roleText: '', title: '', enabled: true }])} data-testid="ag-add"><Truncate text={t('autoGroups.addARule')} /></button>
          <Field label={t('autoGroups.reasonForThisChange')} name="reason" error={error}><textarea id="f-reason" rows="2" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="ag-reason" /></Field>
        </fieldset>
        {d.canEdit && (
          <ActionBar><div className="actions ag-actions">
            <button type="submit" className="btn btn-primary btn-large" disabled={!editable || Boolean(busy)} aria-busy={busy === 'send'} data-testid="ag-submit">{busy === 'send' ? t('autoGroups.sending') : t('autoGroups.sendForApproval')}</button>
            {dirty && editable && <button type="button" className="btn" onClick={() => { setRules(editOf(d.rules)); setReason(''); setError(null); }} data-testid="ag-discard"><Truncate text={t('autoGroups.discardChanges')} /></button>}
            <button type="button" className="btn" onClick={run} disabled={Boolean(busy)} aria-busy={busy === 'run'} data-testid="ag-run">{busy === 'run' ? t('autoGroups.running') : t('autoGroups.runNow')}</button>
          </div></ActionBar>
        )}
      </form>
      <h2>{t('autoGroups.groupsKeptByThe')}</h2>
      {d.groups.length === 0 ? <EmptyState compact title={t('autoGroups.noGroupYet')} message={t('autoGroups.groupsAppearAfterRun')} /> : <div className="table-wrap" tabIndex={0} role="region" aria-label={t('autoGroups.groups')}><table className="grid"><thead><tr><th>{t('autoGroups.group')}</th><th>{t('autoGroups.kind')}</th><th>{t('autoGroups.people')}</th></tr></thead><tbody>{d.groups.map((g) => <tr key={g.id} data-testid="ag-group"><th scope="row" data-label={t('autoGroups.group')}><button type="button" className="link-button" onClick={() => navigateTo(`/collab/messages?c=${g.id}`)}>{g.title}</button></th><td data-label={t('autoGroups.kind')}>{TYPES.includes(g.type) ? t(`autoGroups.type${g.type}`) : g.type}</td><td data-label={t('autoGroups.people')}>{g.members}</td></tr>)}</tbody></table></div>}
      <h2>{t('autoGroups.history')}</h2>
      <div className="table-wrap" tabIndex={0} role="region" aria-label={t('autoGroups.historyOfTheRules')}><table className="grid"><thead><tr><th>{t('autoGroups.version')}</th><th>{t('autoGroups.status')}</th><th>{t('autoGroups.rules')}</th><th>{t('autoGroups.by')}</th><th>{t('autoGroups.reason')}</th><th>{t('autoGroups.sentIst')}</th></tr></thead><tbody>{d.history.map((h) => <tr key={`${h.version}-${h.status}`} data-testid="ag-history-row"><th scope="row" data-label={t('autoGroups.version')}>{h.version}</th><td data-label={t('autoGroups.status')}><StatusBadge status={STATUS[h.status]} label={t(`autoGroups.status${h.status}`)} /></td><td data-label={t('autoGroups.rules')}>{h.rules}</td><td data-label={t('autoGroups.by')}>{h.by}</td><td data-label={t('autoGroups.reason')}><Truncate text={h.reason} lines={2} /></td><td data-label={t('autoGroups.sent')}>{formatDateTime(h.at)}</td></tr>)}</tbody></table></div>
    </section>
  );
}
