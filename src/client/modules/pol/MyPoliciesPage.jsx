import CollectionTable from '../core/components/CollectionTable.jsx';
import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { fetchFileUrl } from '../core/api/index.js';
import { errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { CATEGORIES, keyMaker, pol } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './MyPoliciesPage.css';

const rowsFields = [
  { key: 'title', label: 'myPolicies.policy', value: row => [row.policyNo, row.title].join(' ') },
  { key: 'category', label: 'myPolicies.category', type: 'status', labelKeys: Object.fromEntries(CATEGORIES.map(([key]) => [key, `policyArea.${key}`])) },
  { key: 'version', label: 'myPolicies.version2', type: 'number' },
  { key: 'dueAt', label: 'myPolicies.dueIst', type: 'date' },
  { key: 'status', label: 'myPolicies.status', type: 'status', labelKeys: Object.fromEntries(['TO_ACKNOWLEDGE', 'OVERDUE', 'ACKNOWLEDGED'].map(key => [key, `policyState.${key}`])) },
];


// My Policies (part 05.05, section 7.3, FR-07): the policies that apply to the person, what is waiting for their acknowledgement (with the due date), the ones they acknowledged, the earlier versions (read-only). Opening
// a policy records that it was read; a policy with a knowledge check is acknowledged by answering the questions and reaching the pass mark; a failed try can be repeated.
// Only the signed-in person's own policies are shown (the server reads them for the session's user). The tab and the open policy are in the address, so a link or a reload shows the same; opening a policy is a step
// of Back. The totals are a description list with the time they were read; a refresh that fails keeps them and says how old they are. Due dates are IST dates.
const ST = { TO_ACKNOWLEDGE: ['IN_REVIEW', 'To acknowledge'], OVERDUE: ['REJECTED', 'Overdue'], ACKNOWLEDGED: ['COMPLETED', 'Acknowledged'] };
const TABS = ['todo', 'done', 'library', 'history'];
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  return { tab: TABS.includes(s.get('tab')) ? s.get('tab') : 'todo', v: /^\d+$/.test(s.get('v') ?? '') ? Number(s.get('v')) : null };
};
const toUrl = ({ tab, v }) => { const s = new URLSearchParams(); if (tab !== 'todo') s.set('tab', tab); if (v) s.set('v', String(v)); return `${window.location.pathname}${s.toString() ? `?${s}` : ''}`; };

function Reader({ versionId, onDone, onClose }) {
  const t = useT('pol');
  const q = useQuery({ queryKey: ['pol', 'read', versionId], queryFn: () => pol.read(versionId), retry: false });
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  const keyOf = useRef(keyMaker()).current;
  useEffect(() => { setAnswers([]); setResult(null); setError(null); }, [versionId]);
  useEffect(() => { if (q.data) heading.current?.focus(); }, [q.data?.version?.id]);
  const close = <button type="button" className="btn" onClick={onClose} data-testid="reader-close"><Truncate text={t('myPolicies.close')} /></button>;
  if (q.isPending) return <section className="card" data-testid="policy-reader"><Skeleton label={t('myPolicies.openingThePolicy')} rows={3} /></section>;
  if (q.isError) return <section className="card" data-testid="policy-reader"><ErrorState error={q.error} onRetry={q.refetch} /><div className="actions">{close}</div></section>;
  const d = q.data;
  const quiz = d.version.quiz ?? [];
  // the same answers pressed again after a lost answer send the same key; a new try (other answers) is a new key
  const go = async () => {
    if (busy) return;
    setError(null); setBusy(true);
    try { const r = await pol.acknowledge(versionId, answers, keyOf(`${versionId}-${JSON.stringify(answers)}`)); setResult(r); onDone?.(); q.refetch(); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('myPolicies.notSent') }); } finally { setBusy(false); }
  };
  const openFile = async (a) => { try { const l = await fetchFileUrl(a.id, {}); window.open(l.url, '_blank'); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('myPolicies.notSent') }); } };
  return (
    <article className="card mp-reader" aria-labelledby="rd-title" data-testid="policy-reader">
      <div className="mp-reader-head"><h2 id="rd-title" tabIndex={-1} ref={heading}>{d.policy.policyNo} · {d.policy.title}</h2>{close}</div>
      <p className="muted small">{t('myPolicies.version', { version: d.version.version ?? '' })} · {t(`policyArea.${d.policy.category}`)}{' '}{t('myPolicies.owner', { owner: d.policy.owner ?? '' })}{d.version.effectiveFrom ? t('myPolicies.effectiveDate', { date: formatDate(d.version.effectiveFrom) }) : ''}{d.readOnly ? " " + t('myPolicies.anEarlierVersionRead') : ''}</p>
      {d.version.changeSummary && d.version.version > 1 && <p className="notice small">{t('myPolicies.whatChanged', { changeSummary: d.version.changeSummary ?? '' })}</p>}
      <div className="policy-body" data-testid="reader-body" dangerouslySetInnerHTML={{ __html: d.version.bodyHtml }} />
      {d.version.attachments.length > 0 && <ul aria-label={t('myPolicies.attachments')}>{d.version.attachments.map((a) => <li key={a.id}><button type="button" className="link-button" onClick={() => openFile(a)}>{a.name}</button></li>)}</ul>}
      {d.mine?.acknowledgedAt && <p role="status" className="notice" data-testid="reader-done">{t('myPolicies.youAcknowledgedThisOn', { acknowledgedAt: formatDateTime(d.mine.acknowledgedAt) })}{' '}{t('myPolicies.ist')}{d.mine.quizScore !== null ? t('myPolicies.quizResult', { score: d.mine.quizScore }) : ''}.</p>}
      {error?.form && !d.canAcknowledge && <p className="field-error" role="alert" data-testid="reader-error">{error.form}</p>}
      {d.canAcknowledge && (
        <fieldset className="card" data-testid="reader-ack"><legend>{quiz.length ? t('myPolicies.quizPassMark', { mark: d.version.passMark }) : t('myPolicies.acknowledgeThisPolicy')}</legend>
          {quiz.map((qz, k) => <div key={k} role="radiogroup" aria-labelledby={`rd-q${k}`} className="mp-quiz"><p id={`rd-q${k}`}><strong>{k + 1}. {qz.q}</strong></p>{qz.options.map((o, i) => <label key={i} className="mp-option"><input type="radio" name={`q${k}`} checked={answers[k] === i} onChange={() => { const n = [...answers]; n[k] = i; setAnswers(n); }} data-testid={`rd-q${k}-${i}`} /><span>{o}</span></label>)}</div>)}
          {quiz.length > 0 && <p className="muted small" role="status" data-testid="reader-answered">{t('myPolicies.answered', { n: answers.filter((x) => x !== undefined).length, of: quiz.length })}</p>}
          {result && !result.passed && <p className="field-error" role="alert" data-testid="reader-wrong">{result.right}{' '}{t('myPolicies.ofRightThePass', { of: result.of ?? '', score: result.score ?? '', passMark: result.passMark ?? '' })}</p>}
          {error?.form && <p className="field-error" role="alert" data-testid="reader-error">{error.form}{error.correlationId && <> <code>{error.correlationId}</code></>}</p>}
          <button type="button" className="btn btn-primary btn-large" onClick={go} disabled={busy || (quiz.length > 0 && answers.filter((x) => x !== undefined).length < quiz.length)} aria-busy={busy} data-testid="reader-go">{busy ? t('myPolicies.sending') : quiz.length ? t('myPolicies.checkMyAnswersAnd') : t('myPolicies.iHaveReadAnd')}</button>
        </fieldset>
      )}
    </article>
  );
}

export default function MyPoliciesPage() {
  const t = useT('pol');
  usePageTitle(t('myPolicies.myPolicies'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['pol', 'my'], queryFn: pol.my, retry: false, placeholderData: (p) => p });
  const [s, setS] = useState(fromUrl);
  const pushed = useRef(false);
  useEffect(() => { if (toUrl(s) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(s)); }, [s]);
  useEffect(() => { const g = () => { pushed.current = false; setS(fromUrl()); }; window.addEventListener('popstate', g); return () => window.removeEventListener('popstate', g); }, []);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('myPolicies.loadingYourPolicies')} rows={3} />;
  const d = q.data;
  const { tab } = s;
  const rows = tab === 'todo' ? d.rows.filter((r) => r.status !== 'ACKNOWLEDGED') : tab === 'done' ? d.rows.filter((r) => r.status === 'ACKNOWLEDGED') : tab === 'library' ? d.rows : d.history;
  const open = (v) => { window.history.pushState(null, '', toUrl({ ...s, v })); pushed.current = true; setS({ ...s, v }); };
  const close = () => { if (pushed.current) window.history.back(); else setS({ ...s, v: null }); };
  const setTab = (k) => setS({ tab: k, v: null });
  const tabs = [['todo', t('myPolicies.tabTodo', { n: d.counts.toAcknowledge })], ['done', t('myPolicies.tabDone', { n: d.counts.acknowledged })], ['library', t('myPolicies.tabLibrary', { n: d.rows.length })], ['history', t('myPolicies.tabHistory', { n: d.history.length })]];
  const onTabKey = (e) => { const i = TABS.indexOf(tab); const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null; if (n === null) return; e.preventDefault(); const next = TABS[(n + TABS.length) % TABS.length]; setTab(next); document.getElementById(`mp-tab-${next}`)?.focus(); };
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused';
  return (
    <section data-setup-page="" aria-labelledby="mp-title" data-testid="my-policies">
      <PageHeader id="mp-title" title={t('myPolicies.myPolicies')} subtitle={<>{t('myPolicies.toAcknowledge', { toAcknowledge: d.counts.toAcknowledge ?? '' })}{d.counts.overdue ? `, ${d.counts.overdue} overdue` : ''}, {d.counts.acknowledged}{' '}{t('myPolicies.acknowledged')}</>} />
      <p className="muted small" data-testid="mp-scope">{t('myPolicies.scope')}</p>
      <dl className="mp-totals" aria-label={t('myPolicies.totals')} data-testid="mp-totals">
        <div><dt>{t('myPolicies.totalTodo')}</dt><dd data-testid="mp-total-todo">{d.counts.toAcknowledge}</dd></div>
        <div><dt>{t('myPolicies.totalOverdue')}</dt><dd data-testid="mp-total-overdue">{d.counts.overdue}</dd></div>
        <div><dt>{t('myPolicies.totalDone')}</dt><dd data-testid="mp-total-done">{d.counts.acknowledged}</dd></div>
        <div><dt>{t('myPolicies.totalHistory')}</dt><dd data-testid="mp-total-history">{d.history.length}</dd></div>
      </dl>
      <p className="muted small" role="status" data-testid="mp-status">{offline ? t('myPolicies.offline', { at: asOf }) : q.isError ? t('myPolicies.stale', { at: asOf }) : q.isFetching ? t('myPolicies.updating') : t('myPolicies.asOf', { at: asOf })}{' '}{(q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="mp-retry"><Truncate text={t('myPolicies.tryAgain')} /></button>}</p>
      <div className="mp-tabs" role="tablist" aria-label={t('myPolicies.myPolicies2')} onKeyDown={onTabKey}>
        {tabs.map(([k, l]) => <button key={k} id={`mp-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="mp-panel" tabIndex={tab === k ? 0 : -1} className={`lr-chip${tab === k ? ' is-on' : ''}`} onClick={() => setTab(k)} data-testid={`mp-tab-${k}`}>{l}</button>)}
      </div>
      <div role="tabpanel" id="mp-panel" aria-labelledby={`mp-tab-${tab}`}>
        {rows.length === 0 ? <EmptyState title={tab === 'todo' ? t('myPolicies.nothingToAcknowledge') : t('myPolicies.noPolicyHere')} message={tab === 'todo' ? t('myPolicies.whenAPolicyThat') : t('myPolicies.nothingToShow')} /> : (
          <CollectionTable t={t} title={t('myPolicies.policies')} rows={rows}
            fields={rowsFields} actions={t('myPolicies.open')} className="grid">
            {(r) => <tr key={r.versionId} className={r.status === 'OVERDUE' ? 'is-overdue' : s.v === r.versionId ? 'is-selected' : ''} data-testid="mp-row"><th scope="row" data-label={t('myPolicies.policy')}>{r.policyNo} · {r.title}</th><td data-label={t('myPolicies.category')}>{t(`policyArea.${r.category}`)}</td><td data-label={t('myPolicies.version2')}>{r.version}</td><td data-label={t('myPolicies.due')}>{r.acknowledgedAt ? '—' : r.dueAt ? formatDate(r.dueAt) : '—'}</td>
                <td data-label={t('myPolicies.status')}><StatusBadge status={ST[r.status][0]} label={t(`policyState.${r.status}`)} />{r.hasQuiz ? " " + t('myPolicies.quiz') : ''}</td><td><button type="button" className="btn btn-small btn-primary" onClick={() => open(r.versionId)} aria-label={`${r.status === 'ACKNOWLEDGED' || tab === 'history' ? t('myPolicies.read') : t('myPolicies.readAndAcknowledge')}: ${r.policyNo}, version ${r.version}`} aria-current={s.v === r.versionId ? 'true' : undefined} data-testid="mp-open">{r.status === 'ACKNOWLEDGED' || tab === 'history' ? t('myPolicies.read') : t('myPolicies.readAndAcknowledge')}</button></td></tr>}
          </CollectionTable>
        )}
      </div>
      {s.v && <Reader versionId={s.v} onClose={close} onDone={() => qc.invalidateQueries({ queryKey: ['pol', 'my'] })} />}
    </section>
  );
}
