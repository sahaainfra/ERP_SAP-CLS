import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import { useEffect, useRef, useState } from 'react';
import { Field, FormDialog, Link, Pager, can, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useRequestRuleChange, useSodRule, useSodRules, useSodTest, useSwitchOffRule } from '../api/privileged.js';
import { useRoles } from '../api/access.js';
import { useUsers } from '../api/users.js';
import RecordHistory from '../../../platform/audit/RecordHistory.jsx';
import { SeverityChip } from '../components/privilegedCommon.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import './SodRulesPage.css';

const lines = (text) => String(text ?? '').split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);

/** A rule in full: both sides, the conditions and the requests made about it. */
function RuleDetail({ id, onClose, manage, onChange, onSwitchOff }) {
  const t = useT('iam');
  const q = useSodRule(id);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [id]);
  const r = q.data;
  return (
    <aside className="card" aria-labelledby="rule-detail-title" data-testid="rule-detail">
      <div className="page-head"><h2 id="rule-detail-title" ref={heading} tabIndex={-1}><Truncate lines={2} text={r ? `${r.code} ${r.name}` : t('sodRules.rule')} /></h2><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={t('sodRules.close')} /></button></div>
      <QueryState query={q} what={t('query.theRule')} permission="iam.sod.view" />
      {r && (
        <>
          <p>{r.description}</p>
          <dl className="kv">
            <dt>{t('sodRules.whenItApplies')}</dt><dd>{r.kind === 'PERMISSION' ? t('sodRules.whatAPersonHolds') : t('feedback.sameScope', { value: r.scope.toLowerCase() })}</dd>
            <dt>{t('sodRules.ifBroken')}</dt><dd><SeverityChip severity={r.severity} /> {r.active ? '' : t('sodRules.switchedOff')}</dd>
            <dt>{t('sodRules.sideA')}</dt><dd>{r.setA.map((x) => <code key={x}>{x} </code>)}</dd>
            <dt>{t('sodRules.sideB')}</dt><dd>{r.setB.map((x) => <code key={x}>{x} </code>)}</dd>
            {r.conditions?.minAmountPaise != null && <><dt>{t('sodRules.onlyFrom')}</dt><dd>{t('sodRules.rupees', { v: (r.conditions.minAmountPaise / 100).toLocaleString('en-IN') })}</dd></>}
            <dt>{t('sodRules.openViolations')}</dt><dd><Link to={`/admin/sod/violations?ruleId=${r.id}`}>{r.openViolations}</Link></dd>
          </dl>
          {r.requests.length > 0 && <><h3><Truncate lines={2} text={t('sodRules.changesAskedFor')} /></h3><ul>{r.requests.map((x) => <li key={x.id}>#{x.id} {x.title}: <strong>{x.status.toLowerCase()}</strong></li>)}</ul></>}
          {manage && <div className="actions"><button type="button" className="btn" onClick={() => onChange(r)}><Truncate text={t('sodRules.proposeAChange')} /></button>{r.active && <button type="button" className="btn" onClick={() => onSwitchOff(r)}><Truncate text={t('sodRules.switchOff')} /></button>}</div>}
          <RecordHistory entity="iam_sod_rules" id={r.id} />
        </>
      )}
    </aside>
  );
}

/** Try the rules on a person: what they hold now, and what one more role would do. */
function TestPanel() {
  const t = useT('iam');
  const [userId, setUserId] = useState('');
  const [roleId, setRoleId] = useState('');
  const users = useUsers({ pageSize: 200, sort: 'displayName' });
  const roles = useRoles({ pageSize: 100, filters: { status: 'ACTIVE' } });
  const test = useSodTest({ userId, roleId });
  const out = test.data;
  const rows = (list) => list.map((c) => <li key={c.rule}><SeverityChip severity={c.severity} /> <strong>{c.rule}</strong> {c.name}: {c.a.join(', ')} ({c.rolesA.join(', ')}{t('sodRules.with', { v: c.b.join(', ') })} ({c.rolesB.join(', ')})</li>);
  return (
    <section className="card" aria-labelledby="test-title" data-testid="rule-test">
      <h2 id="test-title"><Truncate lines={2} text={t('sodRules.testTheRulesOn')} /></h2>
      <div className="form-grid">
        <label className="field"><span>{t('sodRules.person')}</span>
          <select aria-label={t('sodRules.personToTest')} value={userId} onChange={(e) => setUserId(e.target.value)}><option value="">{t('sodRules.chooseAPerson')}</option>{(users.data?.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}</select>
        </label>
        <label className="field"><span>{t('sodRules.ifTheyWereAlso')}</span>
          <select aria-label={t('sodRules.roleToTry')} value={roleId} onChange={(e) => setRoleId(e.target.value)}><option value="">{t('sodRules.noExtraRole')}</option>{(roles.data?.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.code} - {r.name}</option>)}</select>
        </label>
      </div>
      <QueryState query={users} what={t('query.thePeopleToTest')} permission="iam.user.view" />
      <QueryState query={roles} what={t('query.theRolesToTest')} permission="iam.role.view" />
      {userId && <QueryState query={test} what={t('query.theRuleTest')} permission="iam.sod.view" />}
      {out && (
        <div role="status" aria-live="polite">
          <h3><Truncate lines={2} text={t('sodRules.holdsNow')} /></h3>
          {out.now.length === 0 ? <p>{t('sodRules.noConflicts')}</p> : <ul>{rows(out.now)}</ul>}
          {out.withRole && (
            <>
              <h3><Truncate lines={2} text={t('sodRules.with2', { role: out.withRole.role ?? '' })} /></h3>
              <p><strong data-testid="test-verdict">{out.withRole.allowed ? t('sodRules.allowed') : t('sodRules.blocked')}</strong>{out.withRole.conflicts.length === 0 ? t('sodRules.noNewConflict') : t('sodRules.newConflicts')}</p>
              {out.withRole.conflicts.length > 0 && <ul>{rows(out.withRole.conflicts)}</ul>}
            </>
          )}
        </div>
      )}
    </section>
  );
}

/** Segregation-of-duties rules: the standard ten, the changes asked for, and a way to test them. */
export default function SodRulesPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('sodRules.segregationOfDutiesRules2'));
  const manage = can(session, 'iam.sod.manage');
  const { page, value, update } = useAuditListLocation();
  const q = value('q').slice(0, 100);
  const requestedSeverity = value('filter[severity]') || value('severity');
  const severity = ['BLOCK', 'WARN', 'DETECT'].includes(requestedSeverity) ? requestedSeverity : '';
  const sort = value('sort') === '-code' ? '-code' : 'code';
  const entry = Number(value('ruleId'));
  const selected = Number.isSafeInteger(entry) && entry > 0 ? entry : null;
  const listRegion = useRef(null);
  const previousRule = useRef(null);
  const [editing, setEditing] = useState(null);
  const [off, setOff] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useSodRules({ page, pageSize: 25, q, sort, filters: { severity } });
  useAuditPageBounds(list, page, update);
  const request = useRequestRuleChange();
  const switchOff = useSwitchOffRule();
  const dialog = useRef(null);
  const offDialog = useRef(null);
  const loading = list.isPlaceholderData || (list.isSuccess && page > list.data.meta.totalPages);
  const result = list.isSuccess && !loading ? list.data : null;
  const rows = result?.data ?? [];
  const waitingForRows = list.isPending || loading;
  useEffect(() => {
    if (!selected && previousRule.current) {
      // Back can close a reloaded detail before its list query has returned.
      if (waitingForRows) return;
      const trigger = listRegion.current?.querySelector(`[data-rule-id="${previousRule.current}"]`);
      (trigger ?? listRegion.current)?.focus();
    }
    previousRule.current = selected;
  }, [selected, waitingForRows]);
  const filter = fields => update({ page: 1, ruleId: '', ...fields });

  function selectRule(id) {
    update({ ruleId: id }, !selected);
    if (!selected) window.history.replaceState({ ...window.history.state, sodRuleFromList: true }, '');
  }
  function closeRule() {
    if (window.history.state?.sodRuleFromList) window.history.back();
    else update({ ruleId: '' });
  }
  const open = (rule) => { setEditing(rule ?? null); setError(null); dialog.current?.showModal(); };
  return (
    <section className="iam-page audit-list sod-rules-page" aria-labelledby="page-title">
      <nav aria-label={t('sodRules.breadcrumb')} className="breadcrumb">{t('sodRules.administrationSegregationOfDuties')}</nav>
      <PageHeader id="page-title" title={t('sodRules.segregationOfDutiesRules2')} actions={<>{manage && <button type="button" className="btn btn-primary" onClick={() => open(null)}><Truncate text={t('sodRules.proposeARule')} /></button>}</>} subtitle={t('sodRules.theseRulesKeepOne')} />
      <p role="status" className="notice" data-testid="rule-notice">{notice}</p>
      <div className="toolbar">
          <label className="field field-inline"><span className="sr-only">{t('sodRules.searchRules')}</span><input type="search" placeholder={t('sodRules.searchCodeOrName')} value={q} maxLength={100} onChange={e => filter({ q: e.target.value })} /></label>
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{t('sodRules.severity')}</span>
            <select aria-label={t('sodRules.severity')} value={severity} onChange={e => filter({ 'filter[severity]': e.target.value, severity: '' })}><option value="">{t('sodRules.ifBrokenAny')}</option><option value="BLOCK">{t('sodRules.blocks')}</option><option value="WARN">{t('sodRules.warns')}</option><option value="DETECT">{t('sodRules.detects')}</option></select>
          </label>
          <label className="field field-inline"><span>{t('sodRules.code')}</span>
            <select value={sort} onChange={e => filter({ sort: e.target.value })}>
              <option value="code">A–Z</option><option value="-code">Z–A</option>
            </select>
          </label>
        </AuditListFilters>
      </div>
      <QueryState query={loading ? { isPending: true } : list} what={t('query.theRules')} permission="iam.sod.view" />
      {result && rows.length === 0 && <div role="status"><EmptyState title={t('sodRules.noRules')} message={t('sodRules.noRulesMatch')} /></div>}
      <div ref={listRegion} tabIndex={-1} role="region" aria-label={t('sodRules.segregationOfDutiesRules')}>
        {rows.length > 0 && (
          <>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('sodRules.segregationOfDutiesRules')}</caption>
                <thead><tr><th>{t('sodRules.code')}</th><th>{t('sodRules.rule')}</th><th>{t('sodRules.appliesTo')}</th><th>{t('sodRules.ifBroken')}</th><th>{t('sodRules.openViolations')}</th><th>{t('sodRules.state')}</th><th><span className="sr-only">{t('sodRules.actions')}</span></th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} data-testid={`rule-${r.code}`}>
                      <td data-label={t('sodRules.code')}><code>{r.code}</code></td>
                      <td data-label={t('sodRules.rule')}>{r.name}</td>
                      <td data-label={t('sodRules.appliesTo')}>{r.kind === 'PERMISSION' ? t('sodRules.whatAPersonHolds2') : t('feedback.scope', { value: r.scope.toLowerCase() })}</td>
                      <td data-label={t('sodRules.ifBroken')}><SeverityChip severity={r.severity} /></td>
                      <td data-label={t('sodRules.openViolations')}>{r.openViolations}</td>
                      <td data-label={t('sodRules.state')}>{r.active ? t('sodRules.on') : t('sodRules.off')}</td>
                      <td data-label={t('sodRules.actions')}><button type="button" className="btn btn-small" aria-label={t('sodRules.openCode', { code: r.code })} data-rule-id={r.id} aria-expanded={selected === r.id} onClick={() => selectRule(r.id)}><Truncate text={t('sodRules.open')} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager meta={result.meta} page={page} setPage={next => filter({ page: next })} noun={t('labels.rules')} />
          </>
        )}
      </div>
      {selected && <RuleDetail id={selected} manage={manage} onClose={closeRule} onChange={open} onSwitchOff={(r) => { setOff(r); setError(null); offDialog.current?.showModal(); }} />}
      <TestPanel />

      <FormDialog
        dialogRef={dialog}
        title={editing ? t('feedback.propose', { code: editing.code }) : t('sodRules.proposeANewRule')}
        submitLabel={t('labels.sendForApproval')}
        error={error}
        busy={request.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const rule = {
              code: String(f.get('code')), name: String(f.get('name')), description: String(f.get('description') ?? ''), kind: String(f.get('kind')), setA: lines(f.get('setA')), setB: lines(f.get('setB')),
              scope: String(f.get('kind')) === 'PERMISSION' ? 'USER' : String(f.get('scope')), severity: String(f.get('severity')),
              conditions: f.get('minAmount') ? { minAmountPaise: Math.round(Number(f.get('minAmount')) * 100) } : {}, active: true,
            };
            const out = await request.mutateAsync({ ruleId: editing?.id, rule, reason: String(f.get('reason')) });
            dialog.current?.close();
            setNotice(t('feedback.audit', { id: out.id }));
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <div key={editing?.id ?? 'new'} className="form-grid">
          <Field label={t('sodRules.code2')} name="code" error={error} hint={t('labels.forExampleSOD11')}><input name="code" required defaultValue={editing?.code ?? ''} readOnly={Boolean(editing)} maxLength={20} /></Field>
          <Field label={t('sodRules.name')} name="name" error={error}><input name="name" required minLength={3} maxLength={120} defaultValue={editing?.name ?? ''} /></Field>
          <Field label={t('sodRules.whatItProtects')} name="description" error={error}><input name="description" maxLength={500} defaultValue={editing?.description ?? ''} /></Field>
          <Field label={t('sodRules.kind')} name="kind" error={error}><select name="kind" defaultValue={editing?.kind ?? 'ACTION'}><option value="ACTION">{t('sodRules.actionsOnOneDocument')}</option><option value="PERMISSION">{t('sodRules.permissionsAPersonHolds')}</option></select></Field>
          <Field label={t('sodRules.scopeForActions')} name="scope" error={error}><select name="scope" defaultValue={editing?.scope === 'USER' ? 'DOCUMENT' : editing?.scope ?? 'DOCUMENT'}><option value="DOCUMENT">{t('sodRules.sameDocument')}</option><option value="VENDOR">{t('sodRules.sameVendor')}</option><option value="PERIOD">{t('sodRules.samePeriod')}</option><option value="PROJECT">{t('sodRules.sameProject')}</option></select></Field>
          <Field label={t('sodRules.sideA2')} name="setA" error={error} hint={t('labels.onePerLineAStandsForAny')}><textarea name="setA" rows="3" required defaultValue={editing?.setA.join('\n') ?? ''} /></Field>
          <Field label={t('sodRules.sideB2')} name="setB" error={error} hint={t('labels.noOnePersonMayDoOrHold')}><textarea name="setB" rows="3" required defaultValue={editing?.setB.join('\n') ?? ''} /></Field>
          <Field label={t('sodRules.ifBroken2')} name="severity" error={error}><select name="severity" defaultValue={editing?.severity ?? 'BLOCK'}><option value="BLOCK">{t('sodRules.blockIt')}</option><option value="WARN">{t('sodRules.warnAndRecord')}</option><option value="DETECT">{t('sodRules.recordOnly')}</option></select></Field>
          <Field label={t('sodRules.onlyAboveRupeesOptional')} name="minAmount" error={error}><input name="minAmount" type="number" min="0" step="1" defaultValue={editing?.conditions?.minAmountPaise != null ? editing.conditions.minAmountPaise / 100 : ''} /></Field>
        </div>
      </FormDialog>
      <FormDialog
        dialogRef={offDialog}
        title={off ? t('feedback.off', { code: off.code }) : t('sodRules.switchOffARule')}
        submitLabel={t('labels.sendForApproval')}
        error={error}
        busy={switchOff.isPending}
        onSubmit={async (f) => {
          setError(null);
          try {
            const out = await switchOff.mutateAsync({ id: off.id, reason: String(f.get('reason')) });
            offDialog.current?.close();
            setNotice(t('feedback.awaitOff', { id: out.id, code: off.code }));
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <p className="muted">{t('sodRules.theRuleStaysIn')}</p>
      </FormDialog>
    </section>
  );
}
