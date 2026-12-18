import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { LEVEL_TONE, RISK_CATEGORIES, RISK_STRATEGIES, RISK_TONE, dayIST, fetchProjFile, inr, rk } from './api.js';
import { checkContingency, checkReading, checkRiskEdit, checkWhy10 } from './checks.js';
import { AsOf, FormSummary, ReasonPanel, eventWords, useAct, useAddressTab, whenIST } from '../bd/cls.js';
import { Tabs, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proj-cls.css';

// Risk (part 10.06, FR-01, FR-04, FR-05, BR-01, BR-02): one risk or opportunity with its assessment (the score, level and EMV are the server's), exposure, response actions (tasks) and early-warning triggers, contingency, and its history. The owner asks to
// close it with a justification; a high or critical risk waits for the project manager.
// P326: the tab in the address; read in India time with Refresh; one action at a time, each saying it is working; the assessment checked before saving (a title of 3, the owner, the exposure as amounts and
// whole days, each action with its owner and due date, each trigger named with a whole threshold) in a summary linked to the field, opening the tab of the first problem, the values kept; the request to
// close says a justification under 10 characters (Send was greyed out without saying why); withdrawing, reopening and cancelling ask why on the page (a dismissed prompt sent nothing and said nothing);
// contingency checked (an amount and why) and asked first, releasing asked first; a reading checked as a whole number; print saying it is working and what went wrong; the closure and history in India
// time; the tables labelled regions; 44 px targets. Who may edit, close, approve, read a trigger or move contingency stays the server's (`can`); the save is sent with the version read.
const TABS = ['assessment', 'response', 'contingency', 'history'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const norm = (r) => ({ title: r.title, description: r.description ?? '', cause: r.cause ?? '', effect: r.effect ?? '', category: r.category, ownerUser: r.ownerUser, probability: r.probability, impactCost: r.impactCost, impactTime: r.impactTime, impactQuality: r.impactQuality, impactSafety: r.impactSafety, strategy: r.strategy,
  residualProbability: r.residualProbability ?? '', residualImpact: r.residualImpact ?? '', exposureCost: r.exposureCost, exposureDays: Object.fromEntries(Object.entries(r.exposureDays).map(([k, v]) => [k, String(v)])), actions: r.actions.map((a) => ({ description: a.description, ownerUser: a.ownerUser, dueDate: a.dueDate })), triggers: r.triggers.map((x) => ({ name: x.name, indicator: x.indicator ?? '', comparator: x.comparator, threshold: String(x.threshold), unit: x.unit ?? '' })) });
/** The control of a field the server or the page names, and its tab. */
const where = (k) => {
  const [a, i, f] = k.split('.');
  if (a === 'exposureCost') return ['assessment', `rk-cost-${i}`];
  if (a === 'exposureDays') return ['assessment', `rk-days-${i}`];
  if (a === 'actions') return ['response', { description: `rk-ad-${i}`, ownerUser: `rk-ao-${i}`, dueDate: `rk-adue-${i}` }[f] ?? `rk-ad-${i}`];
  if (a === 'triggers') return ['response', { name: `rk-trg-name-${i}`, threshold: `rk-trg-th-${i}` }[f] ?? `rk-trg-name-${i}`];
  return ['assessment', `rk-${a}`];
};
export default function RiskPage() {
  const t = useT('proj');
  const id = Number(useSearch().get('id')) || null;
  const q = useQuery({ queryKey: ['proj', 'risk', id], queryFn: () => rk.risk(id), enabled: Boolean(id), retry: false });
  const h = useQuery({ queryKey: ['proj', 'risk-history', id], queryFn: () => rk.riskHistory(id), enabled: Boolean(id) && q.isSuccess, retry: false });
  const [tab0, setTab] = useAddressTab('assessment'); const tab = TABS.includes(tab0) ? tab0 : 'assessment';
  const [f, setF] = useState(null); const act = useAct('proj'); const { error, note, busy } = act;
  const [reading, setReading] = useState({}); const [readErr, setReadErr] = useState({}); const [cont, setCont] = useState({ kind: 'ALLOCATION', amount: '', reason: '' }); const [closing, setClosing] = useState(null); const [at, setAt] = useState(null);
  usePageTitle(q.data ? `${q.data.docNo} ${q.data.title}` : t('rk.title'));
  if (!id) return <section aria-labelledby="rk-h" data-testid="rk-none" className="hr-cls bd-pages"><PageHeader id="rk-h" title={t('rk.title')} subtitle={<>{t('bq.noId')} <Link to="/proj/risks">{t('rk.registerTitle')}</Link></>} /></section>;
  if (q.error?.status === 403) return <NoPermission what={t('rk.registerTitle')} permission="proj.risk.view" />;
  if (q.isPending) return <Skeleton label={t('rk.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const c = r.can; const form = f ?? norm(r); const dirty = f !== null; const editing = c.edit;
  const set = (k, v) => setF({ ...form, [k]: v });
  const setIn = (k, kk, v) => set(k, { ...form[k], [kk]: v });
  const upd = (list, i, k, v) => set(list, form[list].map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const run = (fn, done, key = 'work', place = null) => { setAt(place); return act.run(key, fn, done); };
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const fail = (bad, place) => { setAt(place); act.setError(mineOf(t, bad)); };
  const labelOf = (k) => {
    const [a, i, fld] = k.split('.');
    if (a === 'exposureCost') return `${t('rk.costRs')} · ${t(i === 'mostLikely' ? 'rk.mostLikelyShort' : `rk.${i}`)}`;
    if (a === 'exposureDays') return `${t('rk.delayDays')} · ${t(i === 'mostLikely' ? 'rk.mostLikelyShort' : `rk.${i}`)}`;
    if (a === 'actions') return `${t('rk.action')} ${Number(i) + 1} · ${{ description: t('rk.action'), ownerUser: t('rk.col.owner'), dueDate: t('rk.due') }[fld] ?? fld}`;
    if (a === 'triggers') return `${t('rk.indicator')} ${Number(i) + 1} · ${{ name: t('rk.indicator'), threshold: t('rk.threshold') }[fld] ?? fld}`;
    return { title: t('rk.col.title'), ownerUser: t('rk.col.owner'), category: t('rk.col.category'), cause: t('rk.cause'), effect: t('rk.effect'), strategy: t('rk.strategy'), probability: t('rk.probability'), reason: t('rk.justification'), amount: t('rk.amount'), value: t('rk.newReading') }[a] ?? k;
  };
  const save = async () => {
    const bad = checkRiskEdit(form);
    if (Object.keys(bad).length) { fail(bad, 'save'); setTab(where(Object.keys(bad)[0])[0]); return; }
    const body = { ...form, title: form.title.trim(), description: form.description || null, cause: form.cause || null, effect: form.effect || null, probability: Number(form.probability), impactCost: Number(form.impactCost), impactTime: Number(form.impactTime), impactQuality: Number(form.impactQuality), impactSafety: Number(form.impactSafety),
      residualProbability: form.residualProbability === '' ? null : Number(form.residualProbability), residualImpact: form.residualImpact === '' ? null : Number(form.residualImpact),
      exposureCost: Object.fromEntries(Object.entries(form.exposureCost).map(([k, v]) => [k, String(v).trim()])), exposureDays: Object.fromEntries(Object.entries(form.exposureDays).map(([k, v]) => [k, Number(v)])),
      actions: form.actions.map((a) => ({ ...a, description: a.description.trim() })), triggers: form.triggers.map((x) => ({ ...x, name: x.name.trim(), indicator: x.indicator || null, unit: x.unit || null, threshold: Number(x.threshold) })), rowVersion: r.rowVersion };
    if (await run(() => rk.updateRisk(r.id, body), t('rk.saved'), 'save', 'save')) setF(null);
  };
  const close = async (e) => {
    e.preventDefault();
    const bad = checkWhy10(closing.reason); if (Object.keys(bad).length) { fail(bad, 'close'); return; }
    if (await run(() => rk.riskAct(r.id, 'submit', { reason: closing.reason.trim(), occurred: closing.occurred }), r.needsApproval ? t('rk.closeSent') : t('rk.closedNow'), 'close', 'close')) setClosing(null);
  };
  const saveCont = async (e) => {
    e.preventDefault();
    const bad = checkContingency(cont); if (Object.keys(bad).length) { fail(bad, 'cont'); return; }
    if (!act.ask(t(cont.kind === 'ALLOCATION' ? 'rk.allocAsk' : 'rk.drawAsk', { amount: inr(cont.amount), doc: r.docNo }))) return;
    if (await run(() => rk.contingency(r.id, { ...cont, amount: cont.amount.trim(), reason: cont.reason.trim() }), t('rk.contSaved'), 'cont', 'cont')) setCont({ kind: cont.kind, amount: '', reason: '' });
  };
  const record = (live, i) => {
    const v = reading[live.id] ?? '';
    if (Object.keys(checkReading(v)).length) { setReadErr({ ...readErr, [live.id]: t('check.whole') }); return; }
    setReadErr({ ...readErr, [live.id]: null });
    run(() => rk.reading(r.id, live.id, { value: Number(v) }), t('rk.readingSaved'), `read-${i}`).then((x) => x && setReading({ ...reading, [live.id]: '' }));
  };
  const asked = { withdraw: [t('act.withdraw'), 'withdraw', t('rk.withdrawn')], amend: [t('rk.reopen'), 'amend', t('rk.reopened')], cancel: [t('act.cancel'), 'cancel', t('rk.cancelled')] }[act.asking];
  const summary = (place, testid) => at === place && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [place === 'close' ? 'rk-close-reason' : ({ amount: 'rk-cont-amount', reason: 'rk-cont-reason', kind: 'rk-cont-kind' }[k] ?? 'rk-cont-amount'), place === 'cont' && k === 'reason' ? t('rk.reason') : labelOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const fieldErr = (place) => (at === place ? error : null);
  const scale = [1, 2, 3, 4, 5];
  const sel = (k, label, optional = false) => <Field label={label} name={k} error={fieldErr('save')}><select value={form[k]} disabled={!editing} onChange={(e) => set(k, e.target.value)} id={`rk-${k}`} data-testid={`rk-${k}`}>{optional && <option value="">—</option>}{scale.map((n) => <option key={n} value={n}>{n}</option>)}</select></Field>;
  return (
    <section aria-labelledby="rk-h" data-testid="risk" data-status={r.status} data-level={r.level} className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <header>
        <PageHeader id="rk-h" title={<>{r.docNo} · {r.title} <StatusBadge status={RISK_TONE[r.status]} label={r.statusLabel} /> <StatusBadge status={LEVEL_TONE[r.level]} label={`${r.score} · ${t(`rk.level.${r.level}`)}`} /></>} subtitle={<>{r.projectCode} {r.projectName} · {r.typeLabel} · {r.categoryLabel} · {t('rk.col.owner')}: {r.ownerUser}{' '}{t('risk.emv', { emv: inr(r.emv) })} ({r.probabilityPct}%)</>} />
        <AsOf query={q} t={t} testid="rk-asof" />
        {r.status === 'CLOSE_REQUESTED' && <p className="mdm-banner" role="status" data-testid="rk-closing">{t('rk.closeWaiting', { by: r.requestedBy })}</p>}
        {r.closedAt && <p className="mdm-banner" role="status" data-testid="rk-closed">{t('rk.closedBy', { by: r.closedBy, at: whenIST(r.closedAt), why: r.closeReason ?? '' })}</p>}
        {r.occurredIssueId && <p className="mdm-banner" role="status"><Link to={`/proj/issue?id=${r.occurredIssueId}`}>{t('rk.occurredIssue')}</Link></p>}
        {(at === null || at === 'save') && <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [where(k)[1], labelOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="rk-error" />}
        {note && <p className="mdm-banner" role="status" data-testid="rk-note">{note}</p>}
        {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
        <div className="actions-row no-print">
          {editing && <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty || Boolean(busy)} aria-busy={busy === 'save'} data-testid="rk-save">{w('save', t('act.save'))}</button>}
          {editing && dirty && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { act.setError(null); setF(null); }} data-testid="rk-undo">{t('mtg.undo')}</button>}
          {c.submit && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { act.setError(null); setClosing(closing ? null : { reason: '', occurred: false }); }} aria-expanded={Boolean(closing)} data-testid="rk-close">{t('rk.closeAsk')}</button>}
          {c.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="rk-withdraw">{t('act.withdraw')}</button>}
          {c.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="rk-reopen">{t('rk.reopen')}</button>}
          {c.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="rk-cancel">{t('act.cancel')}</button>}
          {c.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => run(() => fetchProjFile(`/risks/${r.id}/print?format=html`, { open: true, name: `${r.docNo}.html`, t }), null, 'print')} data-testid="rk-print">{w('print', t('act.print'))}</button>}
        </div>
        {asked && <ReasonPanel title={`${asked[0]}: ${r.docNo}`} label={t('obj.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (x) => Boolean(await act.run(act.asking, () => rk.riskAct(r.id, asked[1], { reason: x }), asked[2], act.setAskError))} onClose={act.stop} testid="rk-reason" />}
      </header>
      {closing && (
        <form className="mdm-panel" noValidate aria-label={t('rk.closeAsk')} data-testid="rk-close-form" onSubmit={close}>
          <h2>{t('rk.closeAsk')}</h2>
          {summary('close', 'rk-close-error')}
          {r.needsApproval && <p className="muted">{t('rk.closeNeedsPm')}</p>}
          <Field label={t('rk.justification')} name="reason" error={fieldErr('close')}><textarea value={closing.reason} onChange={(e) => setClosing({ ...closing, reason: e.target.value })} rows={3} maxLength={1000} id="rk-close-reason" data-testid="rk-close-reason" /></Field>
          {r.rtype === 'RISK' && <label className="check"><input type="checkbox" checked={closing.occurred} onChange={() => setClosing({ ...closing, occurred: !closing.occurred })} data-testid="rk-close-occurred" /> {t('rk.occurred')}</label>}
          <div className="actions"><button type="button" className="btn" onClick={() => { act.setError(null); setClosing(null); }}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} data-testid="rk-close-send">{w('close', t('act.submit'))}</button></div>
        </form>
      )}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label={t('rk.title')} />
      {tab === 'assessment' && (
        <div className="mdm-panel" role="tabpanel" aria-labelledby="ptab-assessment" data-testid="rk-tab-assessment">
          <div className="form-grid">
            <Field label={t('rk.col.title')} name="title" error={fieldErr('save')}><input value={form.title} disabled={!editing} onChange={(e) => set('title', e.target.value)} maxLength={200} id="rk-title" data-testid="rk-title" /></Field>
            <Field label={t('rk.col.category')} name="category" error={fieldErr('save')}><select value={form.category} disabled={!editing} onChange={(e) => set('category', e.target.value)} id="rk-category">{RISK_CATEGORIES.map((k) => <option key={k} value={k}>{t(`rk.cat.${k}`)}</option>)}</select></Field>
            <LookupField id="rk-ownerUser" label={t('rk.col.owner')} lookup="proj/people" valueKey="code" value={form.ownerUser} onChange={(v) => set('ownerUser', v)} disabled={!editing} />
            <Field label={t('rk.cause')} name="cause" error={fieldErr('save')}><textarea value={form.cause} disabled={!editing} onChange={(e) => set('cause', e.target.value)} rows={2} maxLength={2000} id="rk-cause" /></Field>
            <Field label={t('rk.effect')} name="effect" error={fieldErr('save')}><textarea value={form.effect} disabled={!editing} onChange={(e) => set('effect', e.target.value)} rows={2} maxLength={2000} id="rk-effect" /></Field>
            {sel('probability', t('rk.probability'))}{sel('impactCost', t('rk.impactCost'))}{sel('impactTime', t('rk.impactTime'))}{sel('impactQuality', t('rk.impactQuality'))}{sel('impactSafety', t('rk.impactSafety'))}
            <Field label={t('rk.strategy')} name="strategy" error={fieldErr('save')}><select value={form.strategy} disabled={!editing} onChange={(e) => set('strategy', e.target.value)} id="rk-strategy" data-testid="rk-strategy">{RISK_STRATEGIES[r.rtype].map((k) => <option key={k} value={k}>{t(`rk.strat.${k}`)}</option>)}</select></Field>
            {sel('residualProbability', t('rk.residualProbability'), true)}{sel('residualImpact', t('rk.residualImpact'), true)}
          </div>
          <p data-testid="rk-residual">{r.residualScore != null ? t('rk.residual', { score: r.residualScore, level: t(`rk.level.${r.residualLevel}`) }) : t('rk.noResidual')}</p>
          <h2>{t('rk.exposure')}</h2>
          <div className="form-grid">
            {['min', 'mostLikely', 'max'].map((k) => <Field key={k} label={`${t('rk.costRs')} · ${t(k === 'mostLikely' ? 'rk.mostLikelyShort' : `rk.${k}`)}`} name={`exposureCost.${k}`} error={fieldErr('save')}><input value={form.exposureCost[k]} disabled={!editing} onChange={(e) => setIn('exposureCost', k, e.target.value)} inputMode="decimal" id={`rk-cost-${k}`} data-testid={`rk-cost-${k}`} /></Field>)}
            {['min', 'mostLikely', 'max'].map((k) => <Field key={k} label={`${t('rk.delayDays')} · ${t(k === 'mostLikely' ? 'rk.mostLikelyShort' : `rk.${k}`)}`} name={`exposureDays.${k}`} error={fieldErr('save')}><input inputMode="numeric" value={form.exposureDays[k]} disabled={!editing} onChange={(e) => setIn('exposureDays', k, e.target.value)} id={`rk-days-${k}`} data-testid={`rk-days-${k}`} /></Field>)}
          </div>
          <p data-testid="rk-emv"><strong>{t('rk.emv')}</strong>: {inr(r.emv)} = {r.probabilityPct}% × {inr(r.exposureCost.mostLikely)}</p>
          {dirty && <p className="muted small">{t('rk.emvAfterSave')}</p>}
        </div>
      )}
      {tab === 'response' && (
        <div className="mdm-panel" role="tabpanel" aria-labelledby="ptab-response" data-testid="rk-tab-response">
          <h2>{t('rk.actions')}</h2>
          {form.actions.length === 0 ? <p className="muted">{t('rk.noActions')}</p> : (
            <div className="table-wrap" role="region" aria-label={t('rk.actions')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('rk.actions')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('rk.action')}</th><th scope="col">{t('rk.col.owner')}</th><th scope="col">{t('rk.due')}</th><th scope="col">{t('rk.col.status')}</th></tr></thead>
              <tbody>{form.actions.map((a, i) => (
                <tr key={i} data-testid={`rk-action-${i}`}><td>{i + 1}</td>
                  <td>{editing ? <input aria-label={`${t('rk.action')} ${i + 1}`} value={a.description} onChange={(e) => upd('actions', i, 'description', e.target.value)} maxLength={1000} id={`rk-ad-${i}`} data-testid={`rk-ad-${i}`} /> : a.description}</td>
                  <td className="rk-action-owner">{editing ? <LookupField id={`rk-ao-${i}`} label={t('rk.col.owner')} lookup="proj/people" valueKey="code" value={a.ownerUser} onChange={(v) => upd('actions', i, 'ownerUser', v)} /> : a.ownerUser}</td>
                  <td>{editing ? <input type="date" aria-label={`${t('rk.due')} ${i + 1}`} value={a.dueDate} onChange={(e) => upd('actions', i, 'dueDate', e.target.value)} id={`rk-adue-${i}`} data-testid={`rk-adue-${i}`} /> : a.dueDate}</td>
                  <td>{r.actions[i] ? `${r.actions[i].statusLabel}${r.actions[i].overdue ? ` · ${t('rk.overdue')}` : ''}` : t('rk.unsaved')}{editing && <button type="button" className="btn" onClick={() => set('actions', form.actions.filter((_, j) => j !== i))} aria-label={`${t('act.remove')}: ${t('rk.action')} ${i + 1}`}>{t('act.remove')}</button>}</td></tr>
              ))}</tbody></table></div>
          )}
          {editing && <button type="button" className="btn" onClick={() => set('actions', [...form.actions, { description: '', ownerUser: r.ownerUser, dueDate: dayIST(14) }])} data-testid="rk-add-action">{t('rk.addAction')}</button>}
          <h2>{t('rk.triggers')}</h2>
          {form.triggers.length === 0 ? <p className="muted">{t('rk.noTriggers')}</p> : (
            <div className="table-wrap" role="region" aria-label={t('rk.triggers')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('rk.triggers')}</caption><thead><tr><th scope="col">{t('rk.indicator')}</th><th scope="col">{t('rk.condition')}</th><th scope="col">{t('rk.reading')}</th><th scope="col">{t('rk.col.status')}</th></tr></thead>
              <tbody>{form.triggers.map((x, i) => {
                const live = r.triggers[i];
                return (
                  <tr key={i} data-testid={`rk-trigger-${i}`} data-status={live?.status ?? 'NEW'}>
                    <td>{editing ? <input aria-label={`${t('rk.indicator')} ${i + 1}`} value={x.name} onChange={(e) => upd('triggers', i, 'name', e.target.value)} maxLength={160} id={`rk-trg-name-${i}`} data-testid={`rk-trg-name-${i}`} /> : x.name}</td>
                    <td>{editing ? <><select aria-label={t('rk.condition')} value={x.comparator} onChange={(e) => upd('triggers', i, 'comparator', e.target.value)}>{['GTE', 'GT', 'LTE', 'LT'].map((k) => <option key={k} value={k}>{t(`rk.cmp.${k}`)}</option>)}</select> <input inputMode="numeric" aria-label={t('rk.threshold')} value={x.threshold} onChange={(e) => upd('triggers', i, 'threshold', e.target.value)} id={`rk-trg-th-${i}`} data-testid={`rk-trg-th-${i}`} className="rk-inline-input" /> <input aria-label={t('rk.unit')} value={x.unit} onChange={(e) => upd('triggers', i, 'unit', e.target.value)} maxLength={30} size={5} /></> : `${t(`rk.cmp.${x.comparator}`)} ${x.threshold}${x.unit ? ` ${x.unit}` : ''}`}</td>
                    <td>{live ? <>{live.currentValue ?? '—'} {c.reading && <><input inputMode="numeric" aria-label={`${t('rk.newReading')}: ${x.name}`} aria-invalid={Boolean(readErr[live.id])} aria-describedby={readErr[live.id] ? `rk-reading-err-${i}` : undefined} value={reading[live.id] ?? ''} onChange={(e) => setReading({ ...reading, [live.id]: e.target.value })} data-testid={`rk-reading-${i}`} className="rk-inline-input" /> <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `read-${i}`} onClick={() => record(live, i)} data-testid={`rk-reading-save-${i}`}>{w(`read-${i}`, t('rk.record'))}</button>{readErr[live.id] && <span className="field-error" role="alert" id={`rk-reading-err-${i}`} data-testid={`rk-reading-error-${i}`}>{readErr[live.id]}</span>}</>}</> : '—'}</td>
                    <td>{live ? (live.status === 'FIRED' ? <strong role="status" data-testid={`rk-fired-${i}`}>{t('rk.fired')}</strong> : t('rk.armed')) : t('rk.unsaved')}{live?.status === 'FIRED' && c.reading && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => run(() => rk.rearm(r.id, live.id), t('rk.rearmed'), `rearm-${i}`)}>{w(`rearm-${i}`, t('rk.rearm'))}</button>}{editing && <button type="button" className="btn" onClick={() => set('triggers', form.triggers.filter((_, j) => j !== i))} aria-label={`${t('act.remove')}: ${x.name || `${t('rk.indicator')} ${i + 1}`}`}>{t('act.remove')}</button>}</td>
                  </tr>
                );
              })}</tbody></table></div>
          )}
          {editing && <button type="button" className="btn" onClick={() => set('triggers', [...form.triggers, { name: '', indicator: '', comparator: 'GTE', threshold: '0', unit: '' }])} data-testid="rk-add-trigger">{t('rk.addTrigger')}</button>}
        </div>
      )}
      {tab === 'contingency' && (
        <div className="mdm-panel" role="tabpanel" aria-labelledby="ptab-contingency" data-testid="rk-tab-contingency">
          <p><strong>{t('rk.allocated')}</strong>: {inr(r.contingencyAllocated)} · <strong>{t('rk.drawn')}</strong>: {inr(r.contingencyDrawn)}</p>
          {r.contingency.length > 0 && (
            <div className="table-wrap" role="region" aria-label={t('rk.contNew')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('rk.contNew')}</caption><thead><tr><th scope="col">{t('rk.kind')}</th><th scope="col" className="num">{t('rk.amount')}</th><th scope="col">{t('rk.col.status')}</th><th scope="col">{t('rk.reason')}</th><th scope="col">{t('rk.by')}</th></tr></thead>
              <tbody>{r.contingency.map((e) => <tr key={e.id} data-testid="rk-cont-row"><th scope="row">{t(`rk.cont.${e.kind}`)}</th><td className="num">{inr(e.amount)}</td><td>{t(`rk.contStatus.${e.status}`)}{c.contingency && e.kind === 'ALLOCATION' && e.status === 'ACTIVE' && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `rel-${e.id}`} onClick={() => { if (act.ask(t('rk.releaseAsk', { amount: inr(e.amount), doc: r.docNo }))) run(() => rk.release(r.id, e.id), t('rk.released'), `rel-${e.id}`); }} data-testid={`rk-release-${e.id}`}>{w(`rel-${e.id}`, t('rk.release'))}</button>}</td><td>{e.reason}</td><td>{e.by}</td></tr>)}</tbody></table></div>
          )}
          {c.contingency && r.rtype === 'RISK' && (
            <form className="mdm-panel" noValidate aria-label={t('rk.contNew')} data-testid="rk-cont-form" onSubmit={saveCont}>
              <h3>{t('rk.contNew')}</h3>
              {summary('cont', 'rk-cont-error')}
              <div className="form-grid">
                <Field label={t('rk.kind')} name="kind" error={fieldErr('cont')}><select value={cont.kind} onChange={(e) => setCont({ ...cont, kind: e.target.value })} id="rk-cont-kind" data-testid="rk-cont-kind"><option value="ALLOCATION">{t('rk.cont.ALLOCATION')}</option><option value="DRAWDOWN">{t('rk.cont.DRAWDOWN')}</option></select></Field>
                <Field label={t('rk.amount')} name="amount" error={fieldErr('cont')}><input value={cont.amount} onChange={(e) => setCont({ ...cont, amount: e.target.value })} inputMode="decimal" id="rk-cont-amount" data-testid="rk-cont-amount" /></Field>
                <Field label={t('rk.reason')} name="reason" error={fieldErr('cont')}><input value={cont.reason} onChange={(e) => setCont({ ...cont, reason: e.target.value })} maxLength={1000} id="rk-cont-reason" data-testid="rk-cont-reason" /></Field>
              </div>
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'cont'} data-testid="rk-cont-save">{w('cont', t('act.save'))}</button></div>
            </form>
          )}
        </div>
      )}
      {tab === 'history' && (
        <div className="mdm-panel" role="tabpanel" aria-labelledby="ptab-history" data-testid="rk-tab-history">
          <h2>{t('rk.history')}</h2>
          <ul className="mdm-list" data-testid="rk-history">{(h.data?.audit ?? []).map((a, n) => <li key={n}><span className="muted small">{whenIST(a.at)}</span> {eventWords(a.action)} · {a.actor}{a.from?.score != null && a.to?.score != null ? ` (${t('rk.scoreMoved', { from: a.from.score, to: a.to.score })})` : ''}{a.reason ? ` — ${a.reason}` : ''}</li>)}</ul>
          {(h.data?.approvals ?? []).length > 0 && <><h2>{t('rk.approvals')}</h2><ul className="mdm-list">{h.data.approvals.map((a, n) => <li key={n}><span className="muted small">{whenIST(a.at)}</span> {eventWords(a.event)} · {a.actor}{a.comment ? ` — ${a.comment}` : ''}</li>)}</ul></>}
          {r.issues.length > 0 && <><h2>{t('rk.linkedIssues')}</h2><ul className="mdm-list">{r.issues.map((x) => <li key={x.id}><Link to={`/proj/issue?id=${x.id}`}>{x.docNo}</Link> {x.title} ({x.statusLabel})</li>)}</ul></>}
        </div>
      )}
      <p className="small hr-links"><Link to={`/proj/risks?filter[projectId]=${r.projectId}`}>{t('rk.registerTitle')}</Link> · <Link to={`/proj/risk-dashboard?projectId=${r.projectId}`}>{t('rk.dashTitle')}</Link></p>
    </section>
  );
}
