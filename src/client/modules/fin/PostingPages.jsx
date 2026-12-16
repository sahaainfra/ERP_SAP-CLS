import Truncate from '../../platform/design/Truncate.jsx';
import FinanceTable from './FinanceTable.jsx';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { JN_TONE, gl, money, pe } from './api.js';
import { AskPanel, GlError, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.02: the pages of the posting engine — the rule matrix (versions, a change proposed and approved, the test against a sample event), the failed postings
// (worklist: post again, put right by a journal, close), the replay of history (dry run, approval, result) and the sub-ledgers against the ledger.
const PS_TONE = { POSTED: 'APPROVED', FAILED: 'REJECTED', SKIPPED: 'DRAFT', RESOLVED: 'APPROVED', IGNORED: 'CANCELLED' };
const OPS = ['eq', 'ne', 'in', 'gt', 'gte', 'lt', 'lte', 'empty', 'notempty'];
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const useRecordQuery = (key, fn, id) => useQuery({ queryKey: ['gl', key, id], queryFn: () => fn(id), retry: false, enabled: Boolean(id) });
// P646–P648: a record that does not exist (404) says so with the way back to its list; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 && missing ? <div data-testid={missing.testid}><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{what}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
const ok = (problems) => Object.fromEntries(Object.entries(problems).filter(([, m]) => m));

/** The decision of the approver on a workflow task (approve, return, reject). */
function Decide({ x, run, busy, setError }) {
  const t = useT('fin'); const [comment, setComment] = useState(''); const [err, setErr] = useState(null);
  if (!x.approve || !x.taskId) return null;
  const decide = (action) => { setErr(null); if (action !== 'approve' && comment.trim().length < 5) { setError(null); setErr({ form: t('act.sayWhy'), fields: { comment: t('gl.v.reason') } }); return; } run(() => gl.decide(x.taskId, action, comment.trim() || null), t(`done.${action}`)); };
  return (
    <div className="mdm-panel no-print" data-testid="pe-decide"><h2>{t('act.decision')}</h2>
      <FormErrors error={err} labels={{ comment: t('act.comment') }} testid="pe-decide-errors" />
      <Field label={t('act.comment')} name="comment" error={err}><textarea className="fin-comment" name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} data-testid="pe-comment" /></Field>
      <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => decide('approve')} data-testid="pe-approve">{t('act.approve')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('return')}>{t('act.return')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => decide('reject')}>{t('act.reject')}</button></div>
    </div>
  );
}

// ---- the rule matrix ----
const dimsText = (d) => Object.entries(d ?? {}).map(([k, v]) => `${k}=${v}`).join(', ');
const dimsOf = (text) => Object.fromEntries(String(text ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('=').map((y) => y.trim())).filter(([k, v]) => k && v));
function RuleEditor({ base, onDone }) {
  const t = useT('fin'); const { error, setError, busy, run } = useGlRunner();
  const [h, setH] = useState({ name: base.name, priority: base.priority, effectiveFrom: base.status === 'DRAFT' || base.status === 'RETURNED' ? base.effectiveFrom : today(), voucherType: base.voucherType, narration: base.narration, reason: base.status === 'DRAFT' || base.status === 'RETURNED' ? (base.reason ?? '') : '' });
  const [conds, setConds] = useState(base.conditions.map((c) => ({ ...c, value: Array.isArray(c.value) ? c.value.join(',') : (c.value ?? '') })));
  const [lines, setLines] = useState(base.lines.map((l) => ({ ...l, dims: dimsText(l.dims) })));
  const f = error?.fields ?? {}; const draft = base.status === 'DRAFT' || base.status === 'RETURNED';
  // P646: the fields are checked before the draft is sent: the summary lists each problem and moves to the field; what was typed is kept
  const problems = () => ok({
    name: h.name.trim().length < 3 && t('gl.v.name'), priority: !/^\d{1,3}$/.test(String(h.priority).trim()) || Number(h.priority) < 1 ? t('pe.v.priority') : null, effectiveFrom: !h.effectiveFrom && t('gl.v.date'),
    reason: h.reason.trim().length < 5 && t('pe.v.reason'),
    ...Object.fromEntries(conds.map((c, i) => [`conditions.${i}.field`, !String(c.field).trim() && t('pe.v.condField')])),
    ...(base.action === 'REVERSE' ? {} : { lines: (lines.length < 2 || !lines.some((l) => l.side === 'DR') || !lines.some((l) => l.side === 'CR')) && t('pe.v.lines'), ...Object.fromEntries(lines.flatMap((l, i) => [[`lines.${i}.account`, !String(l.account).trim() && t('pe.v.account')], [`lines.${i}.amount`, !String(l.amount).trim() && t('pe.v.amount')]])) }),
  });
  const labels = { name: t('rc.name'), priority: t('pr.priority'), effectiveFrom: t('pr.from'), reason: t('pr.reason'), lines: t('pr.lines'), ...Object.fromEntries(conds.map((_, i) => [`conditions.${i}.field`, `${t('pr.conditions')} ${i + 1}`])), ...Object.fromEntries(lines.flatMap((_, i) => [[`lines.${i}.account`, `${t('jn.line', { n: i + 1 })} · ${t('pr.accountCode')}`], [`lines.${i}.amount`, `${t('jn.line', { n: i + 1 })} · ${t('pr.amount')}`]])) };
  const body = () => ({ name: h.name, priority: Number(h.priority), effectiveFrom: h.effectiveFrom, voucherType: h.voucherType, narration: h.narration, reason: h.reason, conditions: conds.map((c) => ({ field: c.field, op: c.op, ...(['empty', 'notempty'].includes(c.op) ? {} : { value: c.op === 'in' ? String(c.value).split(',').map((x) => x.trim()) : c.value }) })), lines: lines.map((l) => ({ side: l.side, account: l.account, amount: l.amount, ...(l.dims ? { dims: dimsOf(l.dims) } : {}), ...(l.narration ? { narration: l.narration } : {}) })) });
  const save = async () => { if (!check(setError, problems(), (n) => t('masters.v.summary', { n }))) return; const r = await run(() => (draft ? pe.updateRule(base.id, { ...body(), version: base.rowVersion }) : pe.propose({ ...body(), ruleCode: base.ruleCode, eventType: base.eventType, action: base.action, reversesEvent: base.reversesEvent ?? null })), t('pr.saved')); if (r) onDone(r.id); };
  const set = (k) => (e) => setH({ ...h, [k]: e.target.value });
  return (
    <form className="mdm-panel" data-testid="pe-rule-editor" onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
      <FormErrors error={error} labels={labels} testid="pe-rule-errors" />
      <div className="form-grid">
        <Field label={t('rc.name')} name="name" error={error}><input className="fin-control" name="name" value={h.name} onChange={set('name')} maxLength={160} /></Field>
        <Field label={t('pr.priority')} name="priority" error={error}><input className="fin-control" name="priority" inputMode="numeric" value={h.priority} onChange={set('priority')} /></Field>
        <Field label={t('pr.from')} name="effectiveFrom" error={error}><input className="fin-control" name="effectiveFrom" type="date" value={h.effectiveFrom} onChange={set('effectiveFrom')} data-testid="pe-from" /></Field>
        <Field label={t('pr.narration')} name="narration" error={error}><input className="fin-control" name="narration" value={h.narration} onChange={set('narration')} maxLength={200} /></Field>
        <Field label={t('pr.reason')} name="reason" error={error}><input className="fin-control" name="reason" value={h.reason} onChange={set('reason')} maxLength={500} data-testid="pe-reason" /></Field>
      </div>
      <h2>{t('pr.conditions')}</h2>
      {conds.map((c, i) => (
        <div key={i} className="form-grid" data-testid={`pe-cond-${i + 1}`}>
          <Field label={t('pr.field')} name={`conditions.${i}.field`} error={error}><input className="fin-control" name={`conditions.${i}.field`} value={c.field} onChange={(e) => setConds(conds.map((x, k) => (k === i ? { ...x, field: e.target.value } : x)))} /></Field>
          <Field label={t('pr.op')} name={`conditions.${i}.op`} error={error}><select className="fin-control" name={`conditions.${i}.op`} value={c.op} onChange={(e) => setConds(conds.map((x, k) => (k === i ? { ...x, op: e.target.value } : x)))}>{OPS.map((o) => <option key={o} value={o}>{o}</option>)}</select></Field>
          <Field label={t('pr.value')} name={`conditions.${i}.value`} error={error}><input className="fin-control" name={`conditions.${i}.value`} value={c.value} onChange={(e) => setConds(conds.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} /></Field>
          <div className="actions-row"><button type="button" className="btn" onClick={() => setConds(conds.filter((_, k) => k !== i))}>{t('pr.remove')}</button></div>
        </div>))}
      <div className="actions-row"><button type="button" className="btn" onClick={() => setConds([...conds, { field: '', op: 'eq', value: '' }])}>{t('pr.addCond')}</button></div>
      {base.action !== 'REVERSE' && <>
        <h2 id="lines" tabIndex={-1}>{t('pr.lines')}</h2>{f.lines && <p className="field-error" data-testid="pe-lines-error">{f.lines}</p>}
        {lines.map((l, i) => (
          <fieldset key={i} className="mdm-panel" data-testid={`pe-line-${i + 1}`}><legend>{t('jn.line', { n: i + 1 })}</legend><div className="form-grid">
            <Field label={t('pr.side')} name={`lines.${i}.side`} error={error}><select className="fin-control" name={`lines.${i}.side`} value={l.side} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, side: e.target.value } : x)))}><option value="DR">{t('jn.debit')}</option><option value="CR">{t('jn.credit')}</option></select></Field>
            <Field label={t('pr.accountCode')} name={`lines.${i}.account`} error={error}><input className="fin-control" name={`lines.${i}.account`} value={l.account} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, account: e.target.value } : x)))} maxLength={20} data-testid={`pe-account-${i + 1}`} /></Field>
            <Field label={t('pr.amount')} name={`lines.${i}.amount`} error={error}><input className="fin-control" name={`lines.${i}.amount`} value={l.amount} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, amount: e.target.value } : x)))} maxLength={300} /></Field>
            <Field label={t('pr.dimsMap')} name={`lines.${i}.dims`} error={error}><input className="fin-control" name={`lines.${i}.dims`} value={l.dims} onChange={(e) => setLines(lines.map((x, k) => (k === i ? { ...x, dims: e.target.value } : x)))} /></Field>
          </div><div className="actions-row"><button type="button" className="btn" onClick={() => setLines(lines.filter((_, k) => k !== i))}>{t('pr.remove')}</button></div></fieldset>))}
        <div className="actions-row"><button type="button" className="btn" onClick={() => setLines([...lines, { side: 'DR', account: '', amount: '', dims: '' }])}>{t('pr.addLine')}</button></div>
      </>}
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="pe-save">{busy ? t('gl.saving') : t('pr.save')}</button></div>
    </form>
  );
}

function RuleTest({ rule }) {
  const t = useT('fin'); const samples = useQuery({ queryKey: ['gl', 'samples', rule.eventType], queryFn: () => pe.samples(rule.eventType), retry: false });
  const [text, setText] = useState(''); const { error, busy, run } = useGlRunner(); const [out, setOut] = useState(null);
  const pick = (id) => { const s = samples.data?.find((x) => String(x.outboxId) === id); if (s) setText(JSON.stringify(s.data, null, 1)); };
  const go = async () => { let data; try { data = JSON.parse(text || '{}'); } catch { setOut({ ok: false, message: t('pr.figures') }); return; } const r = await run(() => pe.test({ ruleId: rule.id, eventType: rule.eventType, data })); if (r) setOut(r); };
  return (
    <div className="mdm-panel" data-testid="pe-test"><h2>{t('pr.test')}</h2><p className="muted">{t('pr.testIntro')}</p>
      <div className="form-grid"><Field label={t('pr.sample')} name="sample" error={null}><select className="fin-control" onChange={(e) => pick(e.target.value)} data-testid="pe-sample"><option value="">—</option>{(samples.data ?? []).map((s) => <option key={s.outboxId} value={s.outboxId}>{s.ref} · {String(s.occurredAt ?? '').slice(0, 10)}</option>)}</select></Field></div>
      <label>{t('pr.figures')}<textarea className="fin-payload" value={text} onChange={(e) => setText(e.target.value)} rows={6} data-testid="pe-test-data" /></label>
      <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={go} data-testid="pe-test-run">{t('pr.run')}</button></div>
      <GlError error={error} />
      {out && <div data-testid="pe-test-result" data-ok={out.ok ? 'yes' : 'no'}><p className={out.ok ? 'mdm-banner' : 'field-error'} role="status">{out.ok ? `${t('pr.wouldPost')} · ${out.date ?? ''} · ${out.narration ?? ''}` : `${t('pr.wouldFail')}: ${out.message}`}</p>
        {out.lines?.length > 0 && <FinanceTable title={t('jn.lines')} rows={out.lines}
          columns={[
            { key: 'account', label: t('jn.account') },
            { key: 'debit', label: t('jn.debit'), type: 'money' },
            { key: 'credit', label: t('jn.credit'), type: 'money' },
          ]}>
          {(l, i) => <tr key={i}><td data-label={t('jn.account')}>{l.account}</td><td className="num" data-label={t('jn.debit')}>{l.debit ? money(l.debit) : ''}</td><td className="num" data-label={t('jn.credit')}>{l.credit ? money(l.credit) : ''}</td></tr>}
        </FinanceTable>}</div>}
    </div>
  );
}

function Rule({ id }) {
  const t = useT('fin'); const q = useRecordQuery('rule', pe.rule, id); const { error, setError, note, busy, run } = useGlRunner(); const [editing, setEditing] = useState(false); usePageTitle(t('pr.title'));
  const [ask, setAsk] = useState(null);
  const g = guardOf(q, t('pr.title'), 'fin.posting_rule.view', { testid: 'pe-rule-missing', title: t('pe.ruleMissing'), body: t('pe.ruleMissingBody'), to: '/finance/posting-rules' }); if (g) return g; const x = q.data; const c = x.can ?? {};
  // P646: withdraw and cancel ask for the reason on the page (they were browser prompts)
  const asked = async ({ reason }) => { const a = ask; setAsk(null); await run(() => pe.ruleAct(x.id, a, { reason }), t(a === 'withdraw' ? 'act.withdrawn' : 'act.cancelled')); };
  return (
    <div data-testid="pe-rule" data-status={x.status} className="fin-masters">
      <PageHeader id="pr-h" title={<>{x.ruleCode} · {x.name} <StatusBadge status={JN_TONE[x.status]} label={x.status === 'APPROVED' ? t('pr.from') + ' ' + x.effectiveFrom : t(`st.${x.status}`)} /></>} subtitle={x.eventLabel} meta={<><Link to="/finance/posting-rules">{t('pr.title')}</Link> · {x.standard ? t('pr.standard') : t('pr.company')} · {t('pr.version')} {x.version}</>} />
      <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
      <div className="actions-row no-print">
        {c.change && <button type="button" className="btn fin-control" onClick={() => setEditing(!editing)} data-testid="pe-change">{t('pr.change')}</button>}
        {c.edit && <button type="button" className="btn" onClick={() => setEditing(!editing)} data-testid="pe-edit">{t('jn.edit')}</button>}
        {c.submit && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => run(() => pe.ruleAct(x.id, 'submit'), t('jn.submitted'))} data-testid="pe-submit">{t('act.submit')}</button>}
        {c.withdraw && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'withdraw'} onClick={() => setAsk('withdraw')} data-testid="pe-withdraw">{t('act.withdraw')}</button>}
        {c.cancel && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'cancel'} onClick={() => setAsk('cancel')} data-testid="pe-cancel">{t('act.cancel')}</button>}
      </div>
      {ask && <AskPanel key={ask} testid="pe-ask" busy={busy} needReason onClose={() => setAsk(null)} onConfirm={asked} title={t(`act.${ask}`)} question={t('gl.reasonQuestion', { doc: `${x.ruleCode} v${x.version}` })} confirm={t(`act.${ask}`)} />}
      <Decide x={x} run={run} busy={busy} setError={setError} />
      {editing && <RuleEditor base={x} onDone={(nid) => { setEditing(false); navigateTo(`/finance/posting-rules?id=${nid}`); }} />}
      <div className="table-scroll"><table className="data-table"><caption>{t('pr.conditions')}</caption><tbody>{x.conditions.length ? x.conditions.map((cd, i) => <tr key={i}><td>{cd.field}</td><td>{cd.op}</td><td>{Array.isArray(cd.value) ? cd.value.join(', ') : String(cd.value ?? '')}</td></tr>) : <tr><td>{t('pr.noConditions')}</td></tr>}</tbody></table></div>
      {x.action === 'REVERSE' ? <p className="mdm-banner">{t('pr.reverses')} {x.reversesEvent}</p> : (
        <FinanceTable title={t('pr.lines')} rows={x.lines} testId="pe-rule-lines" caption={t('pr.lines')}
          columns={[
            { key: 'side', label: t('pr.side'), value: l => l.side === 'DR' ? t('jn.debit') : t('jn.credit') },
            { key: 'account', label: t('pr.accountCode') },
            { key: 'amount', label: t('pr.amount') },
            { key: 'dims', label: t('pr.dimsMap'), value: l => dimsText(l.dims) },
          ]}>
          {(l, i) => <tr key={i}><td data-label={t('pr.side')}>{l.side === 'DR' ? t('jn.debit') : t('jn.credit')}</td><td data-label={t('pr.accountCode')}>{l.account}</td><td data-label={t('pr.amount')}><code>{l.amount}</code></td><td data-label={t('pr.dimsMap')}>{dimsText(l.dims)}</td></tr>}
        </FinanceTable>)}
      <RuleTest rule={x} />
      <FinanceTable title={t('pr.versions')} rows={x.versions} newest="effectiveFrom" caption={t('pr.versions')}
        columns={[
          { key: 'version', label: t('pr.version'), type: 'number' },
          { key: 'effectiveFrom', label: t('pr.from'), type: 'date' },
          { key: 'status', label: t('pm.status'), type: 'status', value: v => t(`st.${v.status}`) },
          { key: 'reason', label: t('pr.reason') },
        ]}>
        {(v) => <tr key={v.id}><td data-label={t('pr.version')}><Link to={`/finance/posting-rules?id=${v.id}`}>{v.standard ? t('pr.standard') : t('pr.company')} {v.version}</Link></td><td data-label={t('pr.from')}>{v.effectiveFrom}</td><td data-label={t('pm.status')}><StatusBadge status={JN_TONE[v.status]} label={t(`st.${v.status}`)} /></td><td data-label={t('pr.reason')}><Truncate text={v.reason ?? ''} /></td></tr>}
      </FinanceTable>
    </div>
  );
}

export function PostingRulesPage() {
  const t = useT('fin'); usePageTitle(t('pr.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section className="fin-view" aria-labelledby="pr-h"><Rule id={id} /></section>;
  return (
    <section aria-labelledby="prs-h" data-testid="pe-rules" className="fin-masters fin-view"><PageHeader id="prs-h" title={t('pr.title')} subtitle={t('pr.intro')} meta={<><Link to="/finance/failed-postings">{t('fp.title')}</Link> · <Link to="/finance/reconciliation">{t('rc2.title')}</Link></>} />
      <ListReport listCode="fin.posting_rules" endpoint="/fin/posting-rules" exportEndpoint="/ui/lists/fin.posting_rules/export" exportPermission="fin.posting_rule.view" address clampPage title={t('pr.title')} session={session.data} rowHref={(r) => `/finance/posting-rules?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/posting-rules?id=${r.id}`)} cardFields={['ruleCode', 'name', 'eventType', 'effectiveFrom', 'status']} statusKey="status" empty={{ title: t('pr.emptyTitle'), text: t('pr.emptyBody') }} />
    </section>
  );
}

// ---- the failed postings ----
function Posting({ id }) {
  const t = useT('fin'); const q = useRecordQuery('posting', pe.posting, id); const { error, setError, note, setNote, busy, run } = useGlRunner(); const [f, setF] = useState({ journalId: '', note: '' }); const session = useSession(); usePageTitle(t('fp.title'));
  const g = guardOf(q, t('fp.title'), 'fin.posting.view', { testid: 'pe-posting-missing', title: t('pe.postingMissing'), body: t('pe.postingMissingBody'), to: '/finance/failed-postings' }); if (g) return g; const x = q.data;
  // P647: closing a failed posting says what was done (and, put right by a journal, which one) before it is sent; what was typed is kept
  const close = (outcome) => { if (!check(setError, { note: f.note.trim().length < 5 && t('pe.v.note'), journalId: outcome === 'RESOLVED' && !(Number(f.journalId) > 0) && t('pe.v.journal') }, (n) => t('masters.v.summary', { n }))) return; run(() => pe.resolve(x.id, { outcome, journalId: outcome === 'RESOLVED' ? Number(f.journalId) : undefined, note: f.note.trim() }), t(`pe.closed.${outcome}`)); };
  const repost = async () => { const r = await run(() => pe.repost(x.id)); if (r) setNote(r.status === 'POSTED' ? t('fp.reposted') : t('fp.stillFailed', { why: r.error })); };
  return (
    <div data-testid="pe-posting" data-status={x.status} className="fin-masters">
      <PageHeader id="fp-h" title={<>{x.docRef} <StatusBadge status={PS_TONE[x.status]} label={t(`ps.${x.status}`)} /></>} subtitle={x.eventLabel} meta={<><Link to="/finance/failed-postings">{t('fp.title')}</Link> · {x.eventDate ?? ''}</>} />
      <KpiRow label={t('fp.title')}><KpiTile label={t('rp.total')} value={money(x.amount)} amount={x.amount} kind="money" /><KpiTile label={t('fp.attempts')} value={String(x.attempts)} /><KpiTile label={t('fp.age')} value={String(x.age)} /></KpiRow>
      {x.error && <p className="field-error" role="alert" data-testid="pe-error"><strong>{x.errorCode}</strong> · {x.error}</p>}
      {x.journal && <p className="mdm-banner"><Link to={`/finance/journals?id=${x.journal.id}`}>{x.journal.voucher_no}</Link></p>}
      {!(x.status === 'FAILED' && can(session.data, 'fin.posting.resolve')) && <GlError error={error} />}{note && <p className="mdm-banner" role="status" data-testid="pe-note">{note}</p>}
      {x.status === 'FAILED' && <div className="actions-row no-print">
        {can(session.data, 'fin.posting.repost') && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={repost} data-testid="pe-repost">{t('fp.repost')}</button>}
      </div>}
      {x.status === 'FAILED' && can(session.data, 'fin.posting.resolve') && <form className="mdm-panel no-print" onSubmit={(e) => e.preventDefault()} noValidate aria-labelledby="pe-close-h" data-testid="pe-close">
        <h2 id="pe-close-h">{t('pe.closeTitle')}</h2>
        <FormErrors error={error} labels={{ note: t('fp.note'), journalId: t('fp.journalId') }} testid="pe-close-errors" />
        <div className="form-grid">
          <Field label={t('fp.note')} name="note" error={error}><input className="fin-control" name="note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} data-testid="pe-note-input" /></Field>
          <Field label={t('fp.journalId')} name="journalId" error={error}><input className="fin-control" name="journalId" inputMode="numeric" value={f.journalId} onChange={(e) => setF({ ...f, journalId: e.target.value })} data-testid="pe-journal-input" /></Field>
        </div>
        <div className="actions-row ff-actionbar"><button type="button" className="btn fin-control" disabled={busy} onClick={() => close('RESOLVED')} data-testid="pe-resolve">{t('fp.resolve')}</button><button type="button" className="btn fin-control" disabled={busy} onClick={() => close('IGNORED')} data-testid="pe-ignore">{t('fp.ignore')}</button></div>
      </form>}
      {x.preview && <div className="mdm-panel" data-testid="pe-preview"><h2>{t('fp.preview')}</h2>{x.preview.ok ? <FinanceTable title={t('jn.lines')} rows={x.preview.lines}
        columns={[
          { key: 'account', label: t('jn.account'), value: l => l.account ?? l.accountId },
          { key: 'debit', label: t('jn.debit'), type: 'money' },
          { key: 'credit', label: t('jn.credit'), type: 'money' },
        ]}>
        {(l, i) => <tr key={i}><td data-label={t('jn.account')}>{l.account ?? l.accountId}</td><td className="num" data-label={t('jn.debit')}>{l.debit ? money(l.debit) : ''}</td><td className="num" data-label={t('jn.credit')}>{l.credit ? money(l.credit) : ''}</td></tr>}
      </FinanceTable> : <p className="field-error">{x.preview.code} · {x.preview.message}</p>}</div>}
      <details className="mdm-panel pe-payload"><summary>{t('fp.payload')}</summary><pre className="fin-pre">{JSON.stringify(x.payload, null, 1)}</pre></details>
    </div>
  );
}

export function FailedPostingsPage() {
  const t = useT('fin'); usePageTitle(t('fp.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  const s = useQuery({ queryKey: ['gl', 'posting-summary'], queryFn: pe.summary, retry: false, enabled: !id }); const { error, note, setNote, busy, run } = useGlRunner(); const [ask, setAsk] = useState(false);
  if (id) return <section className="fin-view" aria-labelledby="fp-h"><Posting id={id} /></section>;
  if (s.error?.status === 403) return <NoPermission what={t('fp.title')} permission="fin.posting.view" />;
  const counts = s.data?.counts ?? {};
  return (
    <section aria-labelledby="fps-h" data-testid="pe-failed" className="fin-masters fin-view"><PageHeader id="fps-h" title={t('fp.title')} subtitle={t('fp.intro')} meta={<><Link to="/finance/posting-rules">{t('pr.title')}</Link> · <Link to="/finance/posting-replay">{t('rp.title')}</Link></>} />
      {s.data && <KpiRow label={t('fp.counts')}><KpiTile label={t('ps.FAILED')} value={String(counts.FAILED ?? 0)} tone={counts.FAILED ? 'danger' : 'neutral'} valueTestid="pe-failed-count" /><KpiTile label={t('ps.POSTED')} value={String(counts.POSTED ?? 0)} /><KpiTile label={t('ps.IGNORED')} value={String((counts.IGNORED ?? 0) + (counts.RESOLVED ?? 0))} /></KpiRow>}
      {s.data?.oldestFailed && <p className="muted">{t('fp.oldest', { d: String(s.data.oldestFailed).slice(0, 10) })}</p>}
      <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
      {/* P647: posting every failed event again asks first, then says how many posted */}
      {counts.FAILED > 0 && can(session.data, 'fin.posting.repost') && <div className="actions-row"><button type="button" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} aria-expanded={ask} onClick={() => setAsk(true)} data-testid="pe-repost-all">{busy ? t('pe.reposting') : t('fp.repostAll')}</button></div>}
      {ask && <AskPanel testid="pe-repost-ask" busy={busy} onClose={() => setAsk(false)} onConfirm={async () => { setAsk(false); const r = await run(() => pe.repostAll()); if (r) setNote(t('pe.repostAllDone', { posted: r.posted, tried: r.tried })); }} title={t('fp.repostAll')} question={t('pe.repostAllQuestion', { n: counts.FAILED })} confirm={t('fp.repostAll')} />}
      <ListReport listCode="fin.postings" endpoint="/fin/postings" exportEndpoint="/ui/lists/fin.postings/export" csvExportEndpoint="/fin/postings/export" exportPermission="fin.posting.view" address clampPage title={t('fp.title')} session={session.data} rowHref={(r) => `/finance/failed-postings?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/failed-postings?id=${r.id}`)} cardFields={['docRef', 'eventType', 'errorCode', 'age', 'status']} statusKey="status" dateKey="eventDate" empty={{ title: t('fp.emptyTitle'), text: t('fp.emptyBody') }} />
    </section>
  );
}

// ---- the replay ----
function Run({ id }) {
  const t = useT('fin'); const q = useRecordQuery('replay', pe.replay, id); const { error, setError, note, busy, run } = useGlRunner(); const [ask, setAsk] = useState(null); usePageTitle(t('rp.title'));
  const g = guardOf(q, t('rp.title'), 'fin.replay.view', { testid: 'pe-run-missing', title: t('pe.runMissing'), body: t('pe.runMissingBody'), to: '/finance/posting-replay' }); if (g) return g; const x = q.data; const d = x.dryRun ?? {};
  // P648: withdraw and cancel ask for the reason on the page (they were browser prompts)
  const asked = async ({ reason }) => { const a = ask; setAsk(null); await run(() => pe.replayAct(x.id, a, { reason }), t(a === 'withdraw' ? 'act.withdrawn' : 'act.cancelled')); };
  return (
    <div data-testid="pe-run" data-status={x.status} className="fin-masters">
      <PageHeader id="rp-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status]} label={t(`st.${x.status}`)} /></>} subtitle={`${x.from} – ${x.to}`} meta={<Link to="/finance/posting-replay">{t('rp.title')}</Link>} />
      <KpiRow label={t('rp.dryRun')}><KpiTile label={t('rp.events')} value={String(d.events ?? 0)} valueTestid="pe-run-events" /><KpiTile label={t('rp.wouldPost')} value={String(d.wouldPost ?? 0)} valueTestid="pe-run-post" /><KpiTile label={t('rp.total')} value={money(d.total)} amount={d.total} kind="money" /><KpiTile label={t('rp.failures')} value={String(Object.values(d.failures ?? {}).reduce((a, b) => a + b, 0))} /></KpiRow>
      <GlError error={error} />{note && <p className="mdm-banner" role="status">{note}</p>}
      <div className="actions-row no-print">
        {x.can?.submit && <button type="button" className="btn btn-primary fin-control" disabled={busy} onClick={() => run(() => pe.replayAct(x.id, 'submit'), t('jn.submitted'))} data-testid="pe-run-submit">{t('act.submit')}</button>}
        {x.can?.withdraw && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'withdraw'} onClick={() => setAsk('withdraw')} data-testid="pe-run-withdraw">{t('act.withdraw')}</button>}
        {x.can?.cancel && <button type="button" className="btn" disabled={busy} aria-expanded={ask === 'cancel'} onClick={() => setAsk('cancel')} data-testid="pe-run-cancel">{t('act.cancel')}</button>}
      </div>
      {ask && <AskPanel key={ask} testid="pe-run-ask" busy={busy} needReason onClose={() => setAsk(null)} onConfirm={asked} title={t(`act.${ask}`)} question={t('gl.reasonQuestion', { doc: x.docNo })} confirm={t(`act.${ask}`)} />}
      <Decide x={x} run={run} busy={busy} setError={setError} />
      {x.result && <p className="mdm-banner" data-testid="pe-run-result">{t('rp.result')}: {t('rp.posted')} {x.result.posted} · {t('rp.failed')} {x.result.failed} · {money(x.result.total)}</p>}
      <div className="table-scroll"><table className="data-table"><caption>{t('rp.failures')}</caption><tbody>{Object.keys(d.failures ?? {}).length ? Object.entries(d.failures).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td></tr>) : <tr><td>{t('rp.none')}</td></tr>}</tbody></table></div>
      {d.items?.length > 0 && <FinanceTable title={t('rp.items')} rows={d.items} newest="date" caption={t('rp.items')}
        columns={[
          { key: 'ref', label: t('pr.event'), value: i => i.ref ?? i.type },
          { key: 'date', label: t('jn.date'), type: 'date' },
          { key: 'amount', label: t('rp.total'), type: 'money' },
          { key: 'result', label: t('fp.reason'), value: i => i.ok ? t('ps.POSTED') : `${i.code}: ${i.message}` },
        ]}>
        {(i) => <tr key={i.eventId}><td data-label={t('pr.event')}>{i.ref ?? i.type}</td><td data-label={t('jn.date')}>{i.date ?? ''}</td><td className="num" data-label={t('rp.total')}>{money(i.amount)}</td><td data-label={t('fp.reason')}>{i.ok ? t('ps.POSTED') : `${i.code}: ${i.message}`}</td></tr>}
      </FinanceTable>}
    </div>
  );
}

export function ReplayPage() {
  const t = useT('fin'); usePageTitle(t('rp.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  const cat = useQuery({ queryKey: ['gl', 'catalogue'], queryFn: pe.catalogue, retry: false, enabled: !id && can(session.data, 'fin.replay.create') });
  const [f, setF] = useState({ eventTypes: [], from: '2026-04-01', to: today() }); const { error, setError, busy, run } = useGlRunner(); const made = useRef(null);
  if (id) return <section className="fin-view" aria-labelledby="rp-h"><Run id={id} /></section>;
  if (session.data && !can(session.data, 'fin.replay.view')) return <NoPermission what={t('rp.title')} permission="fin.replay.view" />;
  const toggle = (k) => setF({ ...f, eventTypes: f.eventTypes.includes(k) ? f.eventTypes.filter((x) => x !== k) : [...f.eventTypes, k] });
  // P648: the dry run checks what it was given before it is sent (an event chosen, the dates in order); a second click while it runs makes no second draft
  const dry = async (e) => {
    e.preventDefault(); if (made.current) return;
    if (!check(setError, { eventTypes: !f.eventTypes.length && t('pe.v.types'), from: !f.from && t('gl.v.date'), to: !f.to ? t('gl.v.date') : f.from && f.to < f.from ? t('gl.v.range') : null }, (n) => t('masters.v.summary', { n }))) return;
    made.current = 'busy'; const r = await run(() => pe.dryRun(f)); made.current = null; if (r) navigateTo(`/finance/posting-replay?id=${r.id}`);
  };
  return (
    <section aria-labelledby="rps-h" data-testid="pe-replay" className="fin-masters fin-view"><PageHeader id="rps-h" title={t('rp.title')} subtitle={t('rp.intro')} meta={<Link to="/finance/failed-postings">{t('fp.title')}</Link>} />
      {can(session.data, 'fin.replay.create') && (cat.isPending ? <Skeleton label={t('rp.types')} rows={3} /> : cat.isError ? <ErrorState error={cat.error} onRetry={cat.refetch} /> : <form className="mdm-panel" onSubmit={dry} noValidate aria-labelledby="pe-dry-h" data-testid="pe-dry-form">
        <h2 id="pe-dry-h">{t('rp.dryRun')}</h2>
        <FormErrors error={error} labels={{ eventTypes: t('rp.types'), from: t('rp.from'), to: t('rp.to') }} testid="pe-dry-errors" />
        <fieldset id="eventTypes" tabIndex={-1} aria-describedby={error?.fields?.eventTypes ? 'eventTypes-error' : undefined}><legend>{t('rp.types')}</legend>{(cat.data ?? []).map((c) => <label key={c.type} className="pe-check"><input type="checkbox" checked={f.eventTypes.includes(c.type)} onChange={() => toggle(c.type)} data-testid={`pe-type-${c.type}`} />{c.label}</label>)}
          {error?.fields?.eventTypes && <p className="field-error" id="eventTypes-error">{error.fields.eventTypes}</p>}</fieldset>
        <div className="form-grid"><Field label={t('rp.from')} name="from" error={error}><input className="fin-control" name="from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="pe-from-date" /></Field><Field label={t('rp.to')} name="to" error={error}><input className="fin-control" name="to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="pe-to-date" /></Field></div>
        <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={busy} aria-busy={busy || undefined} data-testid="pe-dry-run">{busy ? t('pe.running') : t('rp.dryRun')}</button></div>
      </form>)}
      {/* P648: the replays are a List Report (filter, sort, pages, export, kept in the address); they were a table of the latest 100 */}
      <div data-testid="pe-runs"><ListReport listCode="fin.replays" endpoint="/fin/replays" exportEndpoint="/ui/lists/fin.replays/export" exportPermission="fin.replay.view" address clampPage title={t('rp.runs')} session={session.data} rowHref={(r) => `/finance/posting-replay?id=${r.id}`} onOpen={(r) => navigateTo(`/finance/posting-replay?id=${r.id}`)} cardFields={['docNo', 'from', 'to', 'events', 'wouldPost', 'status']} statusKey="status" dateKey="from" empty={{ title: t('rp.emptyTitle'), text: t('rp.emptyBody') }} /></div>
    </section>
  );
}

// ---- the reconciliation ----
export function ReconciliationPage() {
  // P649: the date is read from and kept in the address (a reload, a shared link or Back shows the same date); a wrong date is said, not sent
  const t = useT('fin'); usePageTitle(t('rc2.title')); const sp = useSearch(); const first = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('asOf') ?? '') ? sp.get('asOf') : today();
  const [asOf, setAsOf] = useState(first); const [shown, setShown] = useState(first); const [err, setErr] = useState(null);
  const q = useQuery({ queryKey: ['gl', 'recon', shown], queryFn: () => pe.recon(shown), retry: false, placeholderData: (p) => p });
  if (q.error?.status === 403) return <NoPermission what={t('rc2.title')} permission="fin.posting.view" />;
  if (q.isPending) return <Skeleton label={t('rc2.title')} rows={6} />; if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const diffs = x.rows.filter((r) => r.difference !== 0).length; const unposted = Object.values(x.failed).reduce((a, b) => a + b, 0);
  const show = (e) => { e.preventDefault(); if (!check(setErr, { asOf: !asOf && t('gl.v.date') }, (n) => t('masters.v.summary', { n }))) return; setErr(null); setShown(asOf); keepInAddress({ asOf: asOf === today() ? '' : asOf }); };
  const chart = { categories: x.rows.map((r) => r.code), series: [{ name: t('rc2.sub'), values: x.rows.map((r) => Math.round(r.subledger)) }, { name: t('rc2.gl'), values: x.rows.map((r) => Math.round(r.gl)) }], unit: '' };
  return (
    <section aria-labelledby="rc2-h" data-testid="pe-recon" className="fin-masters fin-view"><PageHeader id="rc2-h" title={t('rc2.title')} subtitle={t('rc2.intro')} meta={<><Link to="/finance/failed-postings">{t('fp.title')}</Link> · <Link to={`/finance/trial-balance?asOf=${x.asOf}`}>{t('tb.title')}</Link></>} />
      <form className="mdm-panel" onSubmit={show} noValidate aria-label={t('common.filters')} data-testid="pe-recon-params">
        <FormErrors error={err} labels={{ asOf: t('rc2.asOf') }} testid="pe-recon-errors" />
        <div className="form-grid"><Field label={t('rc2.asOf')} name="asOf" error={err}><input className="fin-control" name="asOf" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} data-testid="pe-recon-asof" /></Field><div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary fin-control" disabled={q.isFetching} aria-busy={q.isFetching || undefined} data-testid="pe-recon-show">{t('common.apply')}</button></div></div>
      </form>
      {q.isError && <ErrorState error={q.error} onRetry={q.refetch} />}
      <p className={x.clean ? 'mdm-banner' : 'field-error'} role="status" data-testid="pe-recon-state" data-clean={x.clean ? 'yes' : 'no'} data-asof={x.asOf}>{t('rc2.asOf')} {x.asOf} · {x.clean ? t('rc2.clean') : t('rc2.notClean', { n: diffs })}</p>
      <KpiRow label={`${t('rc2.title')} ${x.asOf}`}><KpiTile label={t('pe.checks')} value={String(x.rows.length)} valueTestid="pe-recon-checks" /><KpiTile label={t('pe.withDiff')} value={String(diffs)} tone={diffs ? 'danger' : 'neutral'} valueTestid="pe-recon-diffs" /><KpiTile label={t('pe.unposted')} value={String(unposted)} tone={unposted ? 'danger' : 'neutral'} valueTestid="pe-recon-unposted" /></KpiRow>
      {x.rows.length === 0 ? <EmptyState title={t('rc2.title')} message={t('pe.reconEmpty')} /> : <>
        <FinanceTable title={t('rc2.title')} rows={x.rows} testId="pe-recon-rows" caption={<>{t('rc2.title')} · {t('rc2.asOf')} {x.asOf} · ₹</>}
          columns={[
            { key: 'label', label: t('pe.check') },
            { key: 'subledger', label: t('rc2.sub'), type: 'money' },
            { key: 'gl', label: t('rc2.gl'), type: 'money' },
            { key: 'difference', label: t('rc2.diff'), type: 'money' },
            { key: 'accounts', label: t('rc2.accounts') },
          ]}>
          {(r) => <tr key={r.code} data-testid={`pe-recon-${r.code}`} data-diff={r.difference}><th scope="row" data-label={t('pe.check')}>{r.drill ? <Link to={r.drill}>{r.label}</Link> : r.label}</th><td className="num" data-label={t('rc2.sub')}>{money(r.subledger)}</td><td className="num" data-label={t('rc2.gl')}>{money(r.gl)}</td><td className="num" data-label={t('rc2.diff')}><strong>{money(r.difference)}</strong></td><td data-label={t('rc2.accounts')}>{r.accounts}</td></tr>}
        </FinanceTable>
        <div className="mdm-panel"><Chart type="bar" data={chart} title={`${t('rc2.title')} ${x.asOf}`} exportName={`reconciliation-${x.asOf}`} tableSwitch /></div>
      </>}
      {unposted > 0 && <FinanceTable title={t('rc2.failed')} rows={Object.entries(x.failed)} caption={t('rc2.failed')}
        columns={[
          { key: 'event', label: t('pr.event'), value: ([k]) => k },
          { key: 'count', label: t('pe.count'), type: 'number', value: ([, v]) => v },
        ]}>
        {([k, v]) => <tr key={k}><th scope="row" data-label={t('pr.event')}><Link to={`/finance/failed-postings?filter[eventType]=${encodeURIComponent(k)}&filter[status]=FAILED`}>{k}</Link></th><td className="num" data-label={t('pe.count')}>{v}</td></tr>}
      </FinanceTable>}
    </section>
  );
}
