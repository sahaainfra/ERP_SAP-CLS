import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEPS, fmtDate, pl } from './api.js';
import { checkFragnet } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import './plan-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Time Impact Analysis (part 13.05, FR-03, BR-01): a fragnet (the activities the event adds and how they tie into the schedule) put into a copy of the schedule as at a date. Step 1 the delay and the date;
// step 2 the fragnet; step 3 the result worked out by the server: completion before and after, the shift, the activities that moved. Saving keeps the result with the delay; the schedule is never written.
// P382: the project and the delay in the address (a reload or a shared link returns to the same delay); the delay read in India time with Refresh; the data date and the fragnet checked before the
// server works it out (each activity a code of 1 to 30, not repeated, a name of 2 to 200 and whole days 0 to 3650; at least one link with both ends and a lag of whole days -999 to 999) in a summary
// linked to the row's control with what was typed kept; working out and keeping say they are working; keeping the analysis asked first; the result's two completions as labelled bars (with the dates
// in the text) and its tables with the code as the row header in labelled regions; 44 px targets. The copy of the schedule, the CPM pass on its calendar with its holidays and lags, the shift and the
// activities that move stay the server's.
const blankAct = (n) => ({ code: `F${n * 10}`, name: '', duration: '1' });
const blankLink = () => ({ pred: '', succ: '', type: 'FS', lag: '0' });
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const ROW = { code: 'tia-act-code', name: 'tia-act-name', duration: 'tia-act-dur', pred: 'tia-link-pred', succ: 'tia-link-succ', lag: 'tia-link-lag' };
/** The control of a field key (acts.0.name → tia-act-name-0) and its words (Activity 1: name). */
const where = (t, k) => {
  const m = /^(acts|links)\.(\d+)\.(\w+)$/.exec(k);
  if (m) return [`${ROW[m[3]] ?? 'tia-act-code'}-${m[2]}`, t(m[1] === 'acts' ? 'tia.actRow' : 'tia.linkRow', { n: Number(m[2]) + 1, f: t(`tia.f.${m[3]}`) })];
  if (k === 'dataDate') return ['tia-date', t('tia.dataDate')];
  if (k === 'links') return ['tia-link-pred-0', t('tia.fragLinks')];
  return ['tia-act-code-0', t('tia.fragActs')];
};

export default function TiaPage() {
  const t = useT('plan');
  usePageTitle(t('tia.title'));
  const sp = useSearch(); const qc = useQueryClient(); const delayId = Number(sp.get('delayId')) || null;
  const [projectId, setProject0] = useState(Number(sp.get('projectId')) || null); const [pick, setPick0] = useState(delayId);
  const setProjectId = (v) => { setProject0(v); writeParam('projectId', v ? String(v) : '', ''); };
  const setPick = (v) => { setPick0(v); writeParam('delayId', v ? String(v) : '', ''); };
  const [dataDate, setDataDate] = useState(''); const [acts, setActs] = useState([blankAct(1)]); const [links, setLinks] = useState([blankLink(), blankLink()]); const [noteText, setNoteText] = useState('');
  const [result, setResult] = useState(null); const act = useAct('plan'); const { error, busy } = act;
  const pq = useQuery({ queryKey: ['plan', 'projects'], queryFn: pl.projects, retry: false, enabled: !delayId });
  const lq = useQuery({ queryKey: ['plan', 'delays-open', projectId], queryFn: () => pl.delays(`filter[projectId]=${projectId}&filter[status]=DRAFT,RETURNED&pageSize=100`), enabled: Boolean(projectId) && !delayId, retry: false });
  const dq = useQuery({ queryKey: ['plan', 'delay', pick], queryFn: () => pl.delay(pick), enabled: Boolean(pick), retry: false });
  const d = dq.data;
  const oq = useQuery({ queryKey: ['plan', 'delay-options', d?.projectId], queryFn: () => pl.delayOptions(d.projectId), enabled: Boolean(d), retry: false });
  if (dq.error?.status === 403) return <NoPermission what={t('tia.title')} permission="plan.delay.analyse" />;
  const date = dataDate || d?.startDate || '';
  const fragnet = () => ({ activities: acts.map((a) => ({ code: a.code.trim(), name: a.name.trim(), duration: Number(a.duration || 0) })), links: links.filter((l) => l.pred && l.succ).map((l) => ({ pred: l.pred.trim(), succ: l.succ.trim(), type: l.type, lag: Number(l.lag || 0) })) });
  const checked = () => { const b = checkFragnet({ dataDate: date, acts, links }); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return false; } return true; };
  const preview = async (e) => { e.preventDefault(); if (!checked()) return; const r = await act.run('preview', () => pl.tiaPreview(d.id, { dataDate: date, fragnet: fragnet() }), null); if (r && r !== true) setResult(r); };
  const save = async () => {
    if (noteText.trim().length > 1000) { act.setError({ form: t('cls.fixFirst'), fields: { note: t('check.text1000') } }); return; }
    if (!checked() || !act.ask(t('tia.saveAsk', { no: d.docNo, n: result.impactDays }))) return;
    if (await act.run('save', () => pl.tiaSave(d.id, { dataDate: date, fragnet: fragnet(), note: noteText.trim() || null }), null)) { qc.invalidateQueries({ queryKey: ['plan'] }); navigateTo(`/plan/delays?id=${d.id}`); }
  };
  const setA = (i, p) => { setActs(acts.map((x, k) => (k === i ? { ...x, ...p } : x))); setResult(null); }; const setL = (i, p) => { setLinks(links.map((x, k) => (k === i ? { ...x, ...p } : x))); setResult(null); };
  const codes = [...acts.map((a) => a.code), ...(oq.data?.activities ?? []).map((a) => a.code)];
  const start = Date.parse(oq.data?.schedule?.start ?? result?.completionBefore ?? 0);
  const span = result ? Math.max(1, (Date.parse(result.completionAfter) - start) / 86_400_000) : 1;
  const share = (iso) => `${Math.max(2, Math.min(100, ((Date.parse(iso) - start) / 86_400_000 / span) * 100))}%`;
  const bad = (k) => Boolean(error?.fields?.[k]);
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => (k === 'note' ? ['tia-note', t('wp.note'), m] : [...where(t, k), m]));
  return (
    <section aria-labelledby="tia-h" data-testid="plan-tia" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="tia-h" title={t('tia.title')} subtitle={t('tia.intro')} />
      <form className="mdm-panel pl-params" onSubmit={(e) => e.preventDefault()} aria-label={t('tia.step1')} data-testid="tia-step1" noValidate>
        <h2>{t('tia.step1')}</h2>
        {!delayId && (
          <div className="form-grid">
            <Field label={t('f.project')} name="projectId"><select id="tia-project" value={projectId ?? ''} onChange={(e) => { setProjectId(e.target.value ? Number(e.target.value) : null); setPick(null); setResult(null); }} data-testid="tia-project"><option value="">{t('f.chooseProject')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
            <Field label={t('tia.delay')} name="delayId"><select id="tia-delay" value={pick ?? ''} onChange={(e) => { setPick(e.target.value ? Number(e.target.value) : null); setResult(null); }} disabled={!projectId} data-testid="tia-delay"><option value="">—</option>{(lq.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.title}</option>)}</select></Field>
          </div>
        )}
        {lq.data && lq.data.length === 0 && <p className="muted hr-links" data-testid="tia-none">{t('tia.noDelays')} <Link to="/plan/delays">{t('dl.title')}</Link></p>}
        {!pick && !projectId && !delayId && <p className="muted" data-testid="tia-choose">{t('tia.choose')}</p>}
        {pick && dq.isPending && <Skeleton label={t('tia.title')} rows={2} />}
        {dq.isError && dq.error?.status !== 403 && <ErrorState error={dq.error} onRetry={dq.refetch} />}
        {d && (
          <>
            <AsOf query={dq} t={t} testid="tia-asof" />
            <p data-testid="tia-delay-line"><Link to={`/plan/delays?id=${d.id}`}>{d.docNo}</Link> · {d.title} · {fmtDate(d.startDate)} – {fmtDate(d.endDate)} · {t(`dr.${d.responsibility}`)}</p>
            {!d.can.analyse && <p className="field-error" role="alert" data-testid="tia-locked">{t('tia.locked')}</p>}
            <div className="form-grid">
              <Field label={t('tia.dataDate')} name="dataDate"><input id="tia-date" type="date" value={date} aria-invalid={bad('dataDate')} onChange={(e) => { setDataDate(e.target.value); setResult(null); }} data-testid="tia-date" /></Field>
              <Field label={t('f.schedule')} name="schedule"><input id="tia-schedule" value={oq.data?.schedule ? `${oq.data.schedule.docNo} v${oq.data.schedule.versionNo} · ${fmtDate(oq.data.schedule.finish)}` : '—'} readOnly data-testid="tia-schedule" /></Field>
            </div>
          </>
        )}
      </form>
      <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tia-error" />
      {d?.can.analyse && (
        <form className="mdm-panel pl-params" onSubmit={preview} aria-label={t('tia.step2')} data-testid="tia-step2" noValidate>
          <h2>{t('tia.step2')}</h2>
          <datalist id="tia-codes">{codes.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="table-scroll" role="region" aria-label={t('tia.fragActs')} tabIndex={0}><table className="data-table"><caption>{t('tia.fragActs')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('f.code')}</th><th scope="col">{t('f.name')}</th><th scope="col" className="num">{t('f.duration')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
            <tbody>{acts.map((a, i) => <tr key={i} data-testid="tia-act"><th scope="row">{i + 1}</th>
              <td><input id={`tia-act-code-${i}`} aria-label={t('tia.actRow', { n: i + 1, f: t('tia.f.code') })} aria-invalid={bad(`acts.${i}.code`)} value={a.code} onChange={(e) => setA(i, { code: e.target.value })} maxLength={30} size={8} data-testid="tia-act-code" /></td>
              <td><input id={`tia-act-name-${i}`} aria-label={t('tia.actRow', { n: i + 1, f: t('tia.f.name') })} aria-invalid={bad(`acts.${i}.name`)} value={a.name} onChange={(e) => setA(i, { name: e.target.value })} maxLength={200} data-testid="tia-act-name" /></td>
              <td className="num"><input id={`tia-act-dur-${i}`} className="pl-num" type="number" inputMode="numeric" min="0" max="3650" step="1" aria-label={t('tia.actRow', { n: i + 1, f: t('tia.f.duration') })} aria-invalid={bad(`acts.${i}.duration`)} value={a.duration} onChange={(e) => setA(i, { duration: e.target.value })} data-testid="tia-act-dur" /></td>
              <td>{acts.length > 1 && <button type="button" className="btn" onClick={() => { setActs(acts.filter((_, k) => k !== i)); setResult(null); }} aria-label={t('tia.removeAct', { n: i + 1 })}>{t('act.remove')}</button>}</td></tr>)}</tbody></table></div>
          <div className="actions"><button type="button" className="btn" onClick={() => setActs([...acts, blankAct(acts.length + 1)])} data-testid="tia-add-act">{t('tia.addAct')}</button></div>
          <div className="table-scroll" role="region" aria-label={t('tia.fragLinks')} tabIndex={0}><table className="data-table"><caption>{t('tia.fragLinks')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('act.pred')}</th><th scope="col">{t('tia.succ')}</th><th scope="col">{t('act.linkType')}</th><th scope="col" className="num">{t('act.lag')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
            <tbody>{links.map((l, i) => <tr key={i} data-testid="tia-link"><th scope="row">{i + 1}</th>
              <td><input id={`tia-link-pred-${i}`} aria-label={t('tia.linkRow', { n: i + 1, f: t('tia.f.pred') })} aria-invalid={bad(`links.${i}.pred`)} list="tia-codes" value={l.pred} onChange={(e) => setL(i, { pred: e.target.value })} maxLength={30} size={8} data-testid="tia-link-pred" /></td>
              <td><input id={`tia-link-succ-${i}`} aria-label={t('tia.linkRow', { n: i + 1, f: t('tia.f.succ') })} aria-invalid={bad(`links.${i}.succ`)} list="tia-codes" value={l.succ} onChange={(e) => setL(i, { succ: e.target.value })} maxLength={30} size={8} data-testid="tia-link-succ" /></td>
              <td><select aria-label={t('tia.linkRow', { n: i + 1, f: t('act.linkType') })} value={l.type} onChange={(e) => setL(i, { type: e.target.value })}>{DEPS.map((x) => <option key={x} value={x}>{x}</option>)}</select></td>
              <td className="num"><input id={`tia-link-lag-${i}`} className="pl-num" type="number" inputMode="numeric" min="-999" max="999" step="1" aria-label={t('tia.linkRow', { n: i + 1, f: t('tia.f.lag') })} aria-invalid={bad(`links.${i}.lag`)} value={l.lag} onChange={(e) => setL(i, { lag: e.target.value })} data-testid="tia-link-lag" /></td>
              <td>{links.length > 1 && <button type="button" className="btn" onClick={() => { setLinks(links.filter((_, k) => k !== i)); setResult(null); }} aria-label={t('tia.removeLink', { n: i + 1 })}>{t('act.remove')}</button>}</td></tr>)}</tbody></table></div>
          <div className="actions"><button type="button" className="btn" onClick={() => setLinks([...links, blankLink()])} data-testid="tia-add-link">{t('tia.addLink')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'preview'} data-testid="tia-preview">{busy === 'preview' ? t('cls.working') : t('tia.run')}</button></div>
        </form>
      )}
      {result && (
        <section className="mdm-panel" aria-labelledby="tia-r-h" data-testid="tia-result">
          <h2 id="tia-r-h">{t('tia.step3')}</h2>
          <dl className="kv"><div><dt>{t('tia.before')}</dt><dd data-testid="tia-before">{fmtDate(result.completionBefore)}</dd></div><div><dt>{t('tia.after')}</dt><dd data-testid="tia-after">{fmtDate(result.completionAfter)}</dd></div><div><dt>{t('dl.impact')}</dt><dd data-testid="tia-impact">{t('tia.shift', { n: result.impactDays, w: result.impactWorkingDays })}</dd></div><div><dt>{t('tia.criticalHit')}</dt><dd>{result.affectedCritical.join(', ') || '—'}</dd></div></dl>
          <figure className="pl-figure" data-testid="tia-chart"><figcaption className="muted">{t('tia.chart')}</figcaption>
            <ul className="pl-hbars">
              <li><span className="pl-hbar-label">{t('tia.before')}</span><span role="img" aria-label={`${t('tia.before')}: ${fmtDate(result.completionBefore)}`} className="pl-bar pl-hbar"><span className="pl-bar-fill pl-bar-muted" style={{ '--pl-share': share(result.completionBefore) }} /></span><span>{fmtDate(result.completionBefore)}</span></li>
              <li><span className="pl-hbar-label">{t('tia.after')}</span><span role="img" aria-label={`${t('tia.after')}: ${fmtDate(result.completionAfter)}`} className="pl-bar pl-hbar"><span className="pl-bar-fill" style={{ '--pl-share': share(result.completionAfter) }} /></span><span>{fmtDate(result.completionAfter)} (+{result.impactDays})</span></li>
            </ul></figure>
          <div className="table-scroll" role="region" aria-label={t('tia.fragActs')} tabIndex={0}><table className="data-table" data-testid="tia-frag"><caption>{t('tia.fragActs')}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.name')}</th><th scope="col">{t('f.es')}</th><th scope="col">{t('f.ef')}</th><th scope="col">{t('f.critical')}</th></tr></thead>
            <tbody>{result.fragnet.map((a) => <tr key={a.code}><th scope="row">{a.code}</th><td>{a.name}</td><td>{fmtDate(a.es)}</td><td>{fmtDate(a.ef)}</td><td>{a.critical ? t('var.yes') : ''}</td></tr>)}</tbody></table></div>
          {result.moved.length > 0 && <div className="table-scroll" role="region" aria-label={t('tia.moved', { n: result.moved.length })} tabIndex={0}><table className="data-table" data-testid="tia-moved"><caption>{t('tia.moved', { n: result.moved.length })}</caption><thead><tr><th scope="col">{t('f.code')}</th><th scope="col">{t('f.activity')}</th><th scope="col">{t('tia.before')}</th><th scope="col">{t('tia.after')}</th><th scope="col" className="num">{t('tia.days')}</th></tr></thead>
            <tbody>{result.moved.slice(0, 50).map((m) => <tr key={m.code} data-testid="tia-moved-row"><th scope="row">{m.code}</th><td>{m.name}</td><td>{fmtDate(m.efBefore)}</td><td>{fmtDate(m.efAfter)}</td><td className="num">+{m.shift}</td></tr>)}</tbody></table></div>}
          <Field label={t('wp.note')} name="note"><input id="tia-note" value={noteText} aria-invalid={bad('note')} onChange={(e) => setNoteText(e.target.value)} maxLength={1000} data-testid="tia-note" /></Field>
          <p className="muted">{t('tia.copyNote')}</p>
          <div className="actions"><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} onClick={save} data-testid="tia-save">{busy === 'save' ? t('cls.working') : t('tia.save')}</button></div>
        </section>
      )}
    </section>
  );
}
