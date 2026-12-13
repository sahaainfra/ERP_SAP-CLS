import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useFormat, useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { FormErrors, Missing, Scroll, Tabs, check, summary, useAiAct } from './aiParts.jsx';

// Part 28.05: Vision Suggestions (worklist, UI v3 §3.1). Site photographs analysed on upload; each suggestion is drawn as a box with its
// confidence and is only a suggestion: a person confirms it into a safety observation or an NCR, notes a progress cue, or marks it wrong.
// Faces and people are shown blurred; nobody is identified and nothing is used for discipline (BR-01).
// P736: a decision is checked with a summary that leads to its field (what was typed is kept, a description too short is said, not dropped);
// a result changed elsewhere offers Reload; each decision is said in a notice; a missing photograph is said; the queue and the performance
// table say what they show and their totals; tabs name their panel; 44 px targets.

const read = async (path) => (await api.get(path)).data;
const write = (path, body) => api.post(path, body, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
const go = (patch) => {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) { if (v === '' || v == null) p.delete(k); else p.set(k, String(v)); }
  navigateTo(`/ai/vision${p.toString() ? `?${p}` : ''}`);
};
const SLA_TONE = { ON_TIME: 'APPROVED', DUE_SOON: 'AT_RISK', OVERDUE: 'REJECTED' };
const ST_TONE = { PENDING: 'IN_REVIEW', REVIEWED: 'APPROVED', NO_FINDINGS: 'DRAFT', FAILED: 'REJECTED' };
const L_TONE = { PENDING: 'AT_RISK', CONFIRMED: 'APPROVED', FALSE_POSITIVE: 'CANCELLED', INFO: 'DRAFT' };
const pct = (v) => `${Math.round(Number(v) * 100)}%`;
const STATUSES = ['PENDING', 'REVIEWED', 'NO_FINDINGS', 'FAILED', 'ALL'];
const fmtNum = (number, v, d = 1) => number(typeof v === 'number' && !Number.isInteger(v) ? String(v) : v, { decimals: d });

function Suggestion({ s, r, t, act, notify }) {
  const tf = useT('fin');
  const [mode, setMode] = useState(null);
  const [text, setText] = useState('');
  const mine = act.error?.at === s.index;
  const error = mine ? act.error : null;
  const field = mode === 'wrong' ? `cv-why-${s.index}` : `cv-desc-${s.index}`;
  const begin = (m) => { act.setError(null); notify(null); setText(''); setMode(m); };
  const send = async (path, body, done) => {
    const res = await act.go(async () => (await write(`/ai/vision/${r.id}/labels/${s.index}/${path}`, body)).data);
    if (res) { setMode(null); setText(''); notify(done(res)); } else act.setError((e) => (e ? { ...e, at: s.index } : e));
  };
  const confirm = (e) => {
    e.preventDefault(); notify(null);
    const v = text.trim();
    if (!check((x) => act.setError(x && { ...x, at: s.index }), { [field]: v && v.length < 5 ? t('v.describe') : null }, summary(tf))) return;
    send('confirm', { rowVersion: r.rowVersion, ...(v ? { description: v } : {}) }, (res) => {
      const made = res.labels?.find((l) => l.index === s.index)?.created;
      return made ? t('n.created', { what: t(`l.${s.label}`), record: made.label }) : t('n.noted', { what: t(`l.${s.label}`) });
    });
  };
  const wrong = (e) => {
    e.preventDefault(); notify(null);
    if (!check((x) => act.setError(x && { ...x, at: s.index }), { [field]: text.trim().length < 3 ? t('v.wrong') : null }, summary(tf))) return;
    send('false-positive', { reason: text.trim(), rowVersion: r.rowVersion }, () => t('n.wrong', { what: t(`l.${s.label}`) }));
  };
  const errors = <FormErrors error={error} labels={{ [field]: mode === 'wrong' ? t('whatWrong') : t('describe') }} testid="cv-errors"
    action={error?.status === 409 ? <button type="button" className="btn" onClick={() => { act.reload(); setMode(null); }} data-testid="cv-reload">{t('reload')}</button> : null} />;
  return <li className="cv-sug" data-testid="cv-sug" data-label={s.label}>
    <div className="actions-row"><strong id={`cv-sug-${s.index}`}>{t(`l.${s.label}`)}{s.detail ? ` · ${s.detail}` : ''}</strong>
      <StatusBadge status={L_TONE[s.status]} label={s.status === 'INFO' ? t(`g.${s.group}`) : t(`ls.${s.status}`)} size="sm" /><span className="muted small">{t('sure', { pct: pct(s.confidence) })}</span></div>
    {s.created && <p className="small"><Link to={s.created.route}>{s.created.label}</Link></p>}
    {s.reason && <p className="muted small">{t('why', { reason: s.reason })}</p>}
    {s.status === 'PENDING' && r.can.review && !mode && <div className="actions-row cv-actions">
      <button type="button" className="btn btn-primary" onClick={() => begin('confirm')} aria-describedby={`cv-sug-${s.index}`} data-testid="cv-confirm">{t(`do.${s.action}`)}</button>
      <button type="button" className="btn" onClick={() => begin('wrong')} aria-describedby={`cv-sug-${s.index}`} data-testid="cv-wrong">{t('notRight')}</button>
    </div>}
    {mode === 'confirm' && <form noValidate onSubmit={confirm} aria-busy={act.busy} data-testid="cv-confirm-form">
      {errors}
      <p className="muted small">{t(`makes.${s.action}`)}</p>
      {s.action !== 'NOTE' && <Field name={field} label={t('describe')} hint={t(`hint.${s.action}`)} error={error}><textarea name={field} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} /></Field>}
      <div className="actions-row cv-actions"><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="cv-confirm-go">{act.busy ? t('working') : t(`go.${s.action}`)}</button><button type="button" className="btn" onClick={() => { setMode(null); act.setError(null); }}>{t('cancel')}</button></div>
    </form>}
    {mode === 'wrong' && <form noValidate onSubmit={wrong} aria-busy={act.busy} data-testid="cv-wrong-form">
      {errors}
      <Field name={field} label={`${t('whatWrong')} *`} hint={t('wrongHint')} error={error}><input name={field} required minLength={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="actions-row cv-actions"><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="cv-wrong-go">{act.busy ? t('working') : t('markWrong')}</button><button type="button" className="btn" onClick={() => { setMode(null); act.setError(null); }}>{t('cancel')}</button></div>
    </form>}
  </li>;
}

function Detail({ id }) {
  const t = useT('cv');
  const { dateTime } = useFormat();
  const q = useQuery({ queryKey: ['cv', 'one', id], queryFn: () => read(`/ai/vision/${id}`), retry: false });
  const act = useAiAct('cv');
  const [notice, setNotice] = useState(null);
  if (q.isPending) return <Skeleton label={t('detail')} rows={6} />;
  if (q.error?.status === 404) return <Missing title={t('missing')} body={t('missingBody')} back={t('back')} onBack={() => go({ id: '' })} />;
  if (q.error?.status === 403) return <NoPermission what={t('detail')} permission="ai.vision.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data;
  const shown = r.labels.filter((l) => l.group !== 'PRIVACY');
  return <Card title={r.fileName} subtitle={`${r.docNo} · ${r.model} · ${dateTime(r.analysedAt)}`} testid="cv-detail" menu={<button type="button" className="btn" onClick={() => go({ id: '' })}>{t('back')}</button>}>
    <div className="actions-row"><StatusBadge status={ST_TONE[r.status]} label={t(`st.${r.status}`)} />{r.sla && <StatusBadge status={SLA_TONE[r.sla]} label={t(`sla.${r.sla}`, { h: r.ageHours })} size="sm" />}{r.blurred && <StatusBadge status="APPROVED" label={t('blurred')} size="sm" />}</div>
    {r.reason && <p className="muted" role="status">{r.reason}</p>}
    <p className="muted small" data-testid="cv-scope">{t('d.scope', { n: shown.length, pending: r.pending, model: r.model })}</p>
    {notice && <p role="status" data-testid="cv-notice">{notice}</p>}
    <div className="cv-split">
      <figure className="cv-figure" data-testid="cv-figure">
        {r.image ? <img src={r.image} alt={t('photoAlt', { name: r.fileName })} /> : <p className="muted">{t('noImage')}</p>}
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">{shown.map((l) => <rect key={l.index} x={l.box[0]} y={l.box[1]} width={l.box[2]} height={l.box[3]} className={`cv-box cv-box-${l.group.toLowerCase()}`} vectorEffect="non-scaling-stroke" />)}</svg>
        <figcaption className="muted small">{t('caption')}</figcaption>
      </figure>
      <section aria-label={t('suggestions')}>
        {shown.length ? <ul className="cv-sugs">{shown.map((s) => <Suggestion key={s.index} s={s} r={r} t={t} act={act} notify={setNotice} />)}</ul> : <EmptyState compact title={t('nothing')} message={t('nothingBody')} />}
        <p className="muted small">{t('privacy')}</p>
      </section>
    </div>
  </Card>;
}

function Queue({ status }) {
  const t = useT('cv');
  const { number, dateTime } = useFormat();
  const q = useQuery({ queryKey: ['cv', 'list', status], queryFn: () => read(`/ai/vision?status=${status}`), retry: false });
  if (q.isPending) return <Skeleton label={t('title')} rows={6} />;
  if (q.error?.status === 403) return <NoPermission what={t('title')} permission="ai.vision.view" />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data;
  const all = Object.values(d.counts).reduce((a, b) => a + b, 0);
  return <>
    <p className="muted small" role="status" data-testid="cv-scope">{t('scope', { shown: d.rows.length, total: d.total, status: t(`f.${status}`), all })}</p>
    <KpiRow testid="cv-tiles" label={t('title')}>
      <KpiTile label={t('toReview')} value={number(d.counts.PENDING ?? 0, { decimals: 0 })} tone={d.counts.PENDING ? 'warning' : 'success'} to="/ai/vision">{t('oldestFirst')}</KpiTile>
      <KpiTile label={t('reviewed')} value={number(d.counts.REVIEWED ?? 0, { decimals: 0 })} to="/ai/vision?status=REVIEWED" />
      <KpiTile label={t('noFindings')} value={number(d.counts.NO_FINDINGS ?? 0, { decimals: 0 })} to="/ai/vision?status=NO_FINDINGS" />
    </KpiRow>
    <div className="toolbar"><Field name="cv-status" label={t('status')}><select value={STATUSES.includes(status) ? status : 'PENDING'} onChange={(e) => go({ status: e.target.value === 'PENDING' ? '' : e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{t(`f.${s}`)}</option>)}</select></Field>
      <p className="muted small">{t('detector', { d: d.detector })}</p></div>
    {!d.rows.length ? <EmptyState title={status === 'PENDING' ? t('empty') : t('noMatch', { status: t(`f.${status}`) })} message={status === 'PENDING' ? t('emptyBody') : t('noMatchBody')} action={<Link to="/site/dpr-entry">{t('toDpr')}</Link>} /> :
      <Card title={t('queue')} count={{ shown: d.rows.length, total: d.total }} testid="cv-card-queue">
        <Scroll label={t('queue')}><table className="data-table" data-testid="cv-queue">
          <thead><tr><th>{t('photo')}</th><th>{t('waiting')}</th><th className="num">{t('pending')}</th><th>{t('found')}</th><th>{t('status')}</th><th>{t('analysed')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="cv-row">
            <td data-label={t('photo')}><Link to={`/ai/vision?id=${r.id}`}>{r.fileName}</Link><div className="muted small">{r.docNo} · {t(`src.${r.source}`)}</div></td>
            <td data-label={t('waiting')}>{r.sla ? <StatusBadge status={SLA_TONE[r.sla]} label={t(`sla.${r.sla}`, { h: r.ageHours })} size="sm" /> : '—'}</td>
            <td data-label={t('pending')} className="num">{number(r.pending, { decimals: 0 })}</td>
            <td data-label={t('found')}>{r.labels.filter((l) => l.group !== 'PRIVACY').map((l) => t(`l.${l.label}`)).join(', ') || '—'}</td>
            <td data-label={t('status')}><StatusBadge status={ST_TONE[r.status]} label={t(`st.${r.status}`)} size="sm" /></td>
            <td data-label={t('analysed')}>{dateTime(r.analysedAt)}</td>
          </tr>)}</tbody>
        </table></Scroll>
      </Card>}
  </>;
}

function Performance() {
  const t = useT('cv');
  const { number } = useFormat();
  const q = useQuery({ queryKey: ['cv', 'perf'], queryFn: () => read('/ai/vision/performance'), retry: false });
  if (q.isPending) return <Skeleton label={t('tab.performance')} rows={4} />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.error?.status === 403) return <NoPermission what={t('tab.performance')} permission="ai.vision.view" />;
  if (!q.data.length) return <EmptyState title={t('noPerf')} message={t('noPerfBody')} />;
  const sum = (k) => q.data.reduce((a, p) => a + p[k], 0);
  const tot = { suggested: sum('suggested'), confirmed: sum('confirmed'), falsePositive: sum('falsePositive') };
  const decided = tot.confirmed + tot.falsePositive;
  return <Card title={t('tab.performance')} subtitle={t('perfSub')} testid="cv-card-perf">
    <p className="muted small" data-testid="cv-perf-scope">{t('perfScope', { rows: q.data.length, n: tot.suggested })}</p>
    <Scroll label={t('tab.performance')}><table className="data-table" data-testid="cv-perf">
      <thead><tr><th>{t('model')}</th><th>{t('label')}</th><th className="num">{t('suggested')}</th><th className="num">{t('confirmed')}</th><th className="num">{t('wrong')}</th><th className="num">{t('precision')}</th><th className="num">{t('avgConf')}</th></tr></thead>
      <tbody>{q.data.map((p) => <tr key={`${p.model}-${p.label}`}><td data-label={t('model')}>{p.model}</td><td data-label={t('label')}>{t(`l.${p.label}`)}</td><td data-label={t('suggested')} className="num">{number(p.suggested, { decimals: 0 })}</td>
        <td data-label={t('confirmed')} className="num">{number(p.confirmed, { decimals: 0 })}</td><td data-label={t('wrong')} className="num">{number(p.falsePositive, { decimals: 0 })}</td>
        <td data-label={t('precision')} className="num">{p.precisionPct == null ? '—' : `${fmtNum(number, p.precisionPct)}%`}</td><td data-label={t('avgConf')} className="num">{p.avgConfidence == null ? '—' : pct(p.avgConfidence)}</td></tr>)}</tbody>
      <tfoot><tr data-testid="cv-perf-total"><th scope="row" colSpan={2}>{t('total')}</th><td data-label={t('suggested')} className="num">{number(tot.suggested, { decimals: 0 })}</td><td data-label={t('confirmed')} className="num">{number(tot.confirmed, { decimals: 0 })}</td>
        <td data-label={t('wrong')} className="num">{number(tot.falsePositive, { decimals: 0 })}</td><td data-label={t('precision')} className="num">{decided ? `${fmtNum(number, Math.round((tot.confirmed / decided) * 1000) / 10)}%` : '—'}</td><td data-label={t('avgConf')} className="num">—</td></tr></tfoot>
    </table></Scroll>
  </Card>;
}

export function VisionPage() {
  const t = useT('cv');
  const search = useSearch();
  usePageTitle(t('title'));
  const id = search.get('id');
  const tab = search.get('tab') === 'performance' ? 'performance' : 'queue';
  const status = STATUSES.includes(search.get('status')) ? search.get('status') : 'PENDING';
  return <section aria-labelledby="cv-h" className="fin-page fin-masters ai-cv" data-testid="cv-page">
    <PageHeader id="cv-h" title={t('title')} subtitle={t('subtitle')} />
    {id ? <Detail id={id} /> : <>
      <div data-testid="cv-tabs"><Tabs prefix="cv" label={t('title')} tabs={['queue', 'performance'].map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={(k) => go({ tab: k === 'queue' ? '' : k, status: '' })} /></div>
      <div id="cv-panel" role="tabpanel" aria-labelledby={`cv-tab-${tab}`}>{tab === 'queue' ? <Queue status={status} /> : <Performance />}</div>
    </>}
  </section>;
}
