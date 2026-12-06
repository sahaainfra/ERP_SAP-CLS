import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary, useUnsavedGuard } from '../../platform/forms/index.js';
import { formatDateTime } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { download, keyMaker, mdm, scoreTone } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './QualityRulesPage.css';

// Data Quality Rules & Stewards (Administration, part 06.01, FR-04, FR-07): the score of each master and the rules that fail most, the rules in force (required, format of PAN, GSTIN, IFSC, PIN and others, not reviewed for N
// days) with their severity, and the stewards of each master. The system administrator changes them as one proposal with a reason; nothing changes before the IT administrator or the director approves it (maker-checker).
// The page checks what the server would refuse before sending (a reason of 10 characters, a person for every steward row, a steward for every master, the days of a "not reviewed" rule) and lists it in one summary with
// links to the rows; what was typed stays after a refusal. Send uses a key made from the proposal, so pressing it again after a lost answer sends one proposal; a proposal already waiting is said, not repeated.
const SEV = ['ERROR', 'WARNING', 'INFO'];
const toBody = (d) => ({ rules: d.rules.map(({ masterType, field, rule, param, severity, active }) => ({ masterType, field, rule, param: param === '' || param == null ? null : String(param), severity, active: active !== false })), stewards: d.stewards.map(({ masterType, username, role }) => ({ masterType, username: username.trim(), role })), reason: d.reason.trim() });

/** What the page can see is wrong before sending: field -> message, in the order of the page. The server checks the same again. */
export function check(d, types, t) {
  const e = {};
  d.rules.forEach((r, i) => {
    if (r.rule === 'STALE' && !(Number.isInteger(Number(r.param)) && Number(r.param) >= 1)) e[`rules.${i}`] = t('qualityRules.errDays', { n: i + 1 });
    else if (r.rule === 'FORMAT' && !r.param) e[`rules.${i}`] = t('qualityRules.errFormat', { n: i + 1 });
  });
  const seen = new Set();
  d.stewards.forEach((s, i) => {
    const who = s.username.trim().toLowerCase();
    if (!who) e[`stewards.${i}`] = t('qualityRules.errPerson', { n: i + 1 });
    else if (seen.has(`${s.masterType}|${who}`)) e[`stewards.${i}`] = t('qualityRules.errTwice', { n: i + 1 });
    seen.add(`${s.masterType}|${who}`);
  });
  const missing = types.filter((x) => !d.stewards.some((s) => s.masterType === x.type && s.username.trim()));
  if (missing.length) e.stewards = t('qualityRules.errNoSteward', { masters: missing.map((x) => x.label).join(', ') });
  if (d.reason.trim().length < 10) e.reason = t('qualityRules.errReason');
  return e;
}

export default function QualityRulesPage() {
  const tt = useT('mdm');
  usePageTitle(tt('qualityRules.dataQualityRulesStewards'));
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ['mdm', 'config'], queryFn: mdm.config, retry: false, placeholderData: (p) => p });
  const qual = useQuery({ queryKey: ['mdm', 'quality'], queryFn: () => mdm.quality(), retry: false, placeholderData: (p) => p });
  const [draft, setDraft] = useState(null);
  const [start, setStart] = useState('');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const keyOf = useRef(keyMaker()).current;
  const noteRef = useRef(null);
  const dirty = Boolean(draft) && JSON.stringify(toBody(draft)) !== start;
  useUnsavedGuard(dirty);
  useEffect(() => { if (note) noteRef.current?.focus(); }, [note]);
  if (cfg.error?.status === 403) return <NoPermission what="the data quality rules" permission="mdm.governance.view" />;
  if (cfg.isError && !cfg.data) return <ErrorState error={cfg.error} onRetry={cfg.refetch} />;
  if (cfg.isPending) return <Skeleton label={tt('qualityRules.loadingTheRules')} rows={4} />;
  const c = cfg.data;
  const edit = () => {
    const d = { rules: c.rules.map((r) => ({ ...r, param: r.param ?? null })), stewards: c.stewards.map(({ masterType, username, role }) => ({ masterType, username, role })), reason: '' };
    setDraft(d); setStart(JSON.stringify(toBody(d))); setError(null); setNote(null); setDiscarding(false);
  };
  const close = () => { setDraft(null); setError(null); setDiscarding(false); };
  const setRule = (i, p) => setDraft((d) => ({ ...d, rules: d.rules.map((r, j) => (j === i ? { ...r, ...p } : r)) }));
  const setSteward = (i, p) => setDraft((d) => ({ ...d, stewards: d.stewards.map((r, j) => (j === i ? { ...r, ...p } : r)) }));
  const send = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null); setNote(null);
    const wrong = check(draft, c.types, tt);
    if (Object.keys(wrong).length) { setError({ form: tt('qualityRules.correctTheFields'), fields: wrong }); return; }
    setBusy(true);
    try {
      const body = toBody(draft);
      const r = await mdm.propose(body, keyOf(JSON.stringify(body)));
      setDraft(null);
      setNote(tt('qualityRules.sentNotice', { version: r.version }));
      qc.invalidateQueries({ queryKey: ['mdm'] });
    } catch (err) {
      if (!err?.status) setError({ form: tt('qualityRules.notSent'), fields: {} });
      else {
        const info = errorInfo(err);
        // the server names the list (rules or stewards), not the row: the summary links the list
        setError({ ...info, form: info.form === 'Please correct the highlighted fields.' ? err.message : info.form, fields: Object.fromEntries(Object.entries(info.fields ?? {}).map(([k, v]) => [k, `${err.message} (${v})`])) });
        if (err.status === 409) cfg.refetch();
      }
    } finally { setBusy(false); }
  };
  const exportJson = async () => {
    setExporting(true); setExportError('');
    try { await download('/api/v1/mdm/config/export', 'master-data-rules.json', tt('qualityRules.exportFailed')); } catch (e) { setExportError(e?.message && e.name !== 'TypeError' ? e.message : tt('qualityRules.exportFailed')); } finally { setExporting(false); }
  };
  const fieldsOf = (t) => c.types.find((x) => x.type === t)?.fields ?? [];
  const labelOfType = (t) => c.types.find((x) => x.type === t)?.label ?? t;
  const R = draft ? draft.rules : c.rules;
  const S = draft ? draft.stewards : c.stewards;
  const fields = error?.fields ?? {};
  const labelOf = (k) => (/^rules\.\d+$/.test(k) ? tt('qualityRules.ruleN', { n: Number(k.split('.')[1]) + 1 }) : /^stewards\.\d+$/.test(k) ? tt('qualityRules.stewardN', { n: Number(k.split('.')[1]) + 1 }) : { rules: tt('qualityRules.rules'), stewards: tt('qualityRules.stewards'), reason: tt('qualityRules.reason') }[k] ?? k);
  const asOf = cfg.dataUpdatedAt ? formatDateTime(new Date(cfg.dataUpdatedAt).toISOString()) : '';
  const offline = cfg.fetchStatus === 'paused' || qual.fetchStatus === 'paused';
  const stale = cfg.isError || qual.isError;
  const waiting = Boolean(c.pending) && !draft;
  return (
    <section aria-labelledby="mdq-title" data-testid="mdm-quality">
      <PageHeader id="mdq-title" title={tt('qualityRules.dataQualityRulesStewards')} actions={<>
        {c.canEdit && !draft && !c.pending && <button type="button" className="btn btn-primary" onClick={edit} data-testid="mdq-edit">{tt('qualityRules.proposeAChange')}</button>}
        <button type="button" className="btn" onClick={exportJson} disabled={exporting} aria-busy={exporting} data-testid="mdq-export">{exporting ? tt('qualityRules.exporting') : exportError ? tt('qualityRules.exportAgain') : tt('qualityRules.exportRules', { rules: c.rules.length, stewards: c.stewards.length })}</button>
      </>} />
      <p className="muted small" role="status" data-testid="mdq-status">{c.canEdit ? tt('qualityRules.scopeEdit') : tt('qualityRules.scopeView')}{' '}{offline ? tt('qualityRules.offline', { at: asOf }) : stale ? tt('qualityRules.stale', { at: asOf }) : tt('qualityRules.asOf', { at: asOf })}{' '}{(offline || stale) && <button type="button" className="btn btn-small" onClick={() => { cfg.refetch(); qual.refetch(); }} data-testid="mdq-retry">{tt('qualityRules.tryAgain')}</button>}</p>
      {exportError && <p className="field-error" role="alert" data-testid="mdq-export-error">{exportError}</p>}
      {c.pending && <p className="mdm-banner" role="status" data-testid="mdq-pending">{tt('qualityRules.versionByWaitsFor', { version: c.pending.version ?? '', by: c.pending.by ?? '', reason: c.pending.reason ?? '' })}{' '}{tt('qualityRules.pendingCounts', { rules: c.pending.rules?.length ?? 0, stewards: c.pending.stewards?.length ?? 0, at: c.pending.at ? formatDateTime(c.pending.at) : '' })}</p>}
      {note && <p className="mdm-banner" role="status" tabIndex={-1} ref={noteRef} data-testid="mdq-note">{note}</p>}
      <h2>{tt('qualityRules.qualityByMaster')}</h2>
      {qual.isPending ? <Skeleton label={tt('qualityRules.loadingTheScores')} rows={2} /> : !qual.data ? <ErrorState error={qual.error} onRetry={qual.refetch} /> : qual.data.rows.map((m) => (
        <article key={m.type} className="mdm-card" data-testid={`mdq-score-${m.type}`}>
          <h3>{m.label}: <span className={`mdm-score mdm-score-${scoreTone(m.score)}`}>{m.score ?? '—'}</span></h3>
          <dl className="mdq-totals" aria-label={tt('qualityRules.totalsOf', { master: m.label })}>
            <div><dt>{tt('qualityRules.totalRecords')}</dt><dd data-testid={`mdq-records-${m.type}`}>{m.records ?? 0}</dd></div>
            <div><dt>{tt('qualityRules.totalBelow70')}</dt><dd data-testid={`mdq-below-${m.type}`}>{m.below70 ?? 0}</dd></div>
            <div><dt>{tt('qualityRules.totalStale')}</dt><dd data-testid={`mdq-stale-${m.type}`}>{m.stale ?? 0}</dd></div>
          </dl>
          {m.failing.length === 0 ? <p className="muted small">{tt('qualityRules.noRuleFails')}</p> : <ul className="mdm-list">{m.failing.slice(0, 6).map((x) => <li key={`${x.rule}${x.field}`} className={`mdm-sev-${x.severity.toLowerCase()}`}>{x.rule === 'STALE' ? tt('qualityRules.notReviewedOrChanged') : `${x.label}: ${x.rule.toLowerCase()}`} · {x.count}{' '}{tt('qualityRules.recordS')}</li>)}</ul>}
          {m.worst.filter((w) => w.score < 70).length > 0 && <p className="small">{tt('qualityRules.lowest')}{' '}{m.worst.filter((w) => w.score < 70).slice(0, 5).map((w) => <span key={w.id}><Link to={`/admin/master-data/records?type=${m.type}&id=${w.id}`}>{w.code}</Link> ({w.score}) </span>)}</p>}
        </article>))}
      <form onSubmit={send} noValidate aria-label={tt('qualityRules.rulesAndStewards')} data-testid="mdq-form">
        {draft && <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={fields} labelOf={labelOf} />}
        <h2>{tt('qualityRules.rules')}{' '}{draft ? tt('qualityRules.yourProposal') : `in force (version ${c.version || 'built-in'})`}</h2>
        <div id="f-rules" className="table-wrap" tabIndex={0} role="region" aria-label={tt('qualityRules.rules')}><table className="grid"><thead><tr><th>{tt('qualityRules.master')}</th><th>{tt('qualityRules.field')}</th><th>{tt('qualityRules.rule')}</th><th>{tt('qualityRules.formatOrDays')}</th><th>{tt('qualityRules.severity')}</th>{draft && <th><span className="sr-only">{tt('qualityRules.remove')}</span></th>}</tr></thead>
          <tbody>{R.map((r, i) => {
            const n = i + 1;
            const bad = fields[`rules.${i}`];
            return (
              <tr key={`${r.masterType}${r.field}${r.rule}${i}`} className={bad ? 'is-invalid' : ''} data-field={`f-rules-${i}`} data-testid="mdq-rule">
                <td data-label="Master">{labelOfType(r.masterType)}</td>
                <td data-label="Field">{draft ? <select aria-label={tt('qualityRules.fieldOfRule', { n })} value={r.field} onChange={(e) => setRule(i, { field: e.target.value })}><option value="*">{tt('qualityRules.wholeRecord')}</option>{fieldsOf(r.masterType).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select> : r.field === '*' ? tt('qualityRules.wholeRecord') : fieldsOf(r.masterType).find((x) => x.key === r.field)?.label ?? r.field}</td>
                <td data-label="Rule">{draft ? <select aria-label={tt('qualityRules.ruleOfRule', { n })} value={r.rule} onChange={(e) => setRule(i, { rule: e.target.value, param: e.target.value === 'STALE' ? '365' : e.target.value === 'FORMAT' ? c.formats[0]?.code ?? 'PAN' : null })} data-testid="mdq-rule-kind"><option value="REQUIRED">{tt('qualityRules.required')}</option><option value="FORMAT">{tt('qualityRules.format')}</option><option value="STALE">{tt('qualityRules.notReviewedFor')}</option></select> : { REQUIRED: 'Required', FORMAT: 'Format', STALE: 'Not reviewed for' }[r.rule]}</td>
                <td data-label="Format or days">{draft && r.rule === 'FORMAT' ? <select aria-label={tt('qualityRules.formatOfRule', { n })} value={r.param ?? ''} onChange={(e) => setRule(i, { param: e.target.value })}>{c.formats.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select> : draft && r.rule === 'STALE' ? <input aria-label={tt('qualityRules.daysOfRule', { n })} type="number" inputMode="numeric" min="1" value={r.param ?? ''} aria-invalid={bad ? true : undefined} onChange={(e) => setRule(i, { param: e.target.value })} data-testid="mdq-rule-days" /> : r.rule === 'STALE' ? `${r.param} days` : r.param ?? '—'}{bad && <span className="field-error">{bad}</span>}</td>
                <td data-label="Severity">{draft ? <select aria-label={tt('qualityRules.severityOfRule', { n })} value={r.severity} onChange={(e) => setRule(i, { severity: e.target.value })}>{SEV.map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}</select> : <span className={`mdm-sev-${r.severity.toLowerCase()}`}>{r.severity.toLowerCase()}</span>}</td>
                {draft && <td><button type="button" className="btn btn-small" aria-label={tt('qualityRules.removeRuleN', { n })} onClick={() => setDraft((d) => ({ ...d, rules: d.rules.filter((_, j) => j !== i) }))}>{tt('qualityRules.remove')}</button></td>}
              </tr>);
          })}</tbody></table></div>
        {draft && <button type="button" className="btn" onClick={() => setDraft((d) => ({ ...d, rules: [...d.rules, { masterType: c.types[0].type, field: c.types[0].fields[0].key, rule: 'REQUIRED', param: null, severity: 'WARNING', active: true }] }))} data-testid="mdq-add-rule">{tt('qualityRules.addARule')}</button>}
        <h2>{tt('qualityRules.stewards')}</h2>
        {fields.stewards && <p className="field-error" id="mdq-stewards-error" data-testid="mdq-stewards-error">{fields.stewards}</p>}
        {S.length === 0 && !draft ? <EmptyState compact title={tt('qualityRules.noStewardNamed')} message="Until a steward is named, the changes of a master go to the workflow administrators." /> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('qualityRules.stewards')}><table className="grid"><thead><tr><th>{tt('qualityRules.master')}</th><th>{tt('qualityRules.person')}</th><th>{tt('qualityRules.role')}</th>{draft && <th><span className="sr-only">{tt('qualityRules.remove')}</span></th>}</tr></thead>
            <tbody>{S.map((s, i) => {
              const n = i + 1;
              const bad = fields[`stewards.${i}`];
              return (
                <tr key={`${s.masterType}${i}`} className={bad ? 'is-invalid' : ''} data-testid="mdq-steward">
                  <td data-label="Master">{draft ? <select aria-label={tt('qualityRules.masterOfSteward', { n })} value={s.masterType} onChange={(e) => setSteward(i, { masterType: e.target.value })}>{c.types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</select> : labelOfType(s.masterType)}</td>
                  <td data-label="Person">{draft ? <><input id={`f-stewards-${i}`} aria-label={tt('qualityRules.userOfSteward', { n })} value={s.username} autoComplete="off" aria-invalid={bad ? true : undefined} aria-describedby={bad ? `mdq-steward-err-${i}` : undefined} onChange={(e) => setSteward(i, { username: e.target.value })} data-testid="mdq-steward-user" />{bad && <span className="field-error" id={`mdq-steward-err-${i}`}>{bad}</span>}</> : `${s.name} (${s.username})`}</td>
                  <td data-label="Role">{draft ? <select aria-label={tt('qualityRules.roleOfSteward', { n })} value={s.role} onChange={(e) => setSteward(i, { role: e.target.value })}><option value="PRIMARY">{tt('qualityRules.primary')}</option><option value="BACKUP">{tt('qualityRules.backup')}</option></select> : s.role.toLowerCase()}</td>
                  {draft && <td><button type="button" className="btn btn-small" aria-label={tt('qualityRules.removeStewardN', { n })} onClick={() => setDraft((d) => ({ ...d, stewards: d.stewards.filter((_, j) => j !== i) }))}>{tt('qualityRules.remove')}</button></td>}
                </tr>);
            })}</tbody></table></div>
        )}
        {draft && <>
          <div data-field="f-stewards"><button type="button" className="btn" onClick={() => setDraft((d) => ({ ...d, stewards: [...d.stewards, { masterType: c.types[0].type, username: '', role: 'PRIMARY' }] }))} data-testid="mdq-add-steward">{tt('qualityRules.addASteward')}</button></div>
          <Field label={tt('qualityRules.reasonRequiredMin10')} name="reason" error={{ fields }}><textarea id="f-reason" rows="2" value={draft.reason} maxLength={500} onChange={(e) => setDraft((d) => ({ ...d, reason: e.target.value }))} data-testid="mdq-reason" /></Field>
          <p className="muted small">{tt('qualityRules.approverNote')}</p>
          {error?.form && <span className="sr-only" data-testid="mdq-error">{error.form}</span>}
          {discarding ? (
            <div role="group" aria-labelledby="mdq-discard-title" className="mdm-banner" data-testid="mdq-discard-panel">
              <p id="mdq-discard-title"><strong>{tt('qualityRules.discardTitle')}</strong></p>
              <div className="actions"><button type="button" className="btn btn-danger" onClick={close} data-testid="mdq-discard-confirm">{tt('qualityRules.discard')}</button><button type="button" className="btn" onClick={() => setDiscarding(false)}>{tt('qualityRules.keepEditing')}</button></div>
            </div>
          ) : (
            <div className="actions mdq-actions"><button type="button" className="btn" onClick={() => (dirty ? setDiscarding(true) : close())} data-testid="mdq-cancel">{tt('qualityRules.cancel')}</button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="mdq-send">{busy ? tt('qualityRules.sending') : tt('qualityRules.sendForApproval')}</button></div>
          )}
        </>}
        {!c.canEdit && <p className="muted small" data-testid="mdq-readonly">{tt('qualityRules.readOnly')}</p>}
        {waiting && c.canEdit && <p className="muted small" data-testid="mdq-wait-note">{tt('qualityRules.waitNote')}</p>}
      </form>
      {c.history.length > 0 && <><h2>{tt('qualityRules.history')}</h2>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('qualityRules.history')}><table className="grid"><thead><tr><th>{tt('qualityRules.versionCol')}</th><th>{tt('qualityRules.statusCol')}</th><th>{tt('qualityRules.byCol')}</th><th>{tt('qualityRules.atCol')}</th><th>{tt('qualityRules.reason')}</th></tr></thead>
          <tbody>{c.history.map((h) => <tr key={`${h.version}${h.status}`} data-testid="mdq-history"><th scope="row" data-label="Version">{h.version}</th><td data-label="Status">{h.status.toLowerCase()}</td><td data-label="By">{h.by}</td><td data-label="When">{formatDateTime(h.at)}</td><td data-label="Reason">{h.reason}</td></tr>)}</tbody></table></div></>}
    </section>
  );
}
