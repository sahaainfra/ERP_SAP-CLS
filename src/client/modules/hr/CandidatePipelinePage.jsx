import { optionLabel } from './optionLabel.js';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { SOURCES, STAGES, recruit, rupees } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// Candidate Pipeline (HR, part 07.02): the board of candidates in a column per stage (Applied, Screened, Interview, Selected, Offered, Accepted, Joined, Rejected), filtered by requisition and name, with the source of each.
// A card moves one step by drag and drop or by its "Move to" list (keyboard); the server decides whether the move is allowed (an interview must be passed before Selected; Offered, Accepted and Joined come from the offer and
// the joining) and says why not. A move forward in the first stages is undone with Undo; Rejected asks for the reason. "Add a candidate" enters one against an approved requisition; Print prints the board.
// P183: the requisition and the name searched are in the address (`requisitionId=`, `q=`; a reload, a shared link or Back from a candidate opens the same board); the search waits 300 ms after the last key;
// what is shown is said ("n candidates"); Rejected asks for the reason on the page (at least 5 characters, said before anything is sent) instead of a browser prompt; a move shows that it is working and
// cannot be sent twice; 44 px targets.
const NEXT = { APPLIED: ['SCREENED'], SCREENED: ['INTERVIEW'], INTERVIEW: ['SELECTED'] };
export default function CandidatePipelinePage() {
  const t = useT('hr');
  usePageTitle(t('candidatePipeline.candidatePipeline'));
  const qc = useQueryClient();
  const sp = new URLSearchParams(window.location.search);
  const [reqId, setReqId0] = useState(sp.get('requisitionId') ?? '');
  const [typed, setTyped] = useState(sp.get('q') ?? '');
  const [text, setText] = useState(sp.get('q') ?? '');
  const [rejecting, setRejecting] = useState(null);
  const [moving, setMoving] = useState(false);
  const setReqId = (v) => { setReqId0(v); writeParam('requisitionId', v); };
  // the name searched reaches the server and the address 300 ms after the last key
  useEffect(() => { const h = setTimeout(() => { setText(typed.trim()); writeParam('q', typed.trim()); }, 300); return () => clearTimeout(h); }, [typed]);
  useEffect(() => { const back = () => { const p = new URLSearchParams(window.location.search); setReqId0(p.get('requisitionId') ?? ''); setTyped(p.get('q') ?? ''); setText(p.get('q') ?? ''); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [error, setError] = useState(null);
  const [undo, setUndo] = useState(null);
  const [adding, setAdding] = useState(false);
  const [drag, setDrag] = useState(null);
  const q = useQuery({ queryKey: ['hr', 'board', reqId, text], queryFn: () => recruit.board({ requisitionId: reqId || undefined, q: text || undefined }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.thePipeline')} permission="hr.candidate.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const b = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['hr', 'board'] });
  const move = async (c, stage, { reason, isUndo = false } = {}) => {
    if (moving) return false;
    setError(null); setMoving(true);
    try {
      const out = await recruit.stage(c.id, { stage, version: c.rowVersion, reason, undo: isUndo });
      setUndo(!isUndo && ['SCREENED', 'INTERVIEW', 'SELECTED'].includes(stage) ? { id: c.id, from: c.stage, version: out.rowVersion, name: c.name } : null);
      refresh();
      return true;
    } catch (e) { setError(errorInfo(e)); return false; } finally { setMoving(false); }
  };
  const reject = (c) => { setError(null); setRejecting({ c, reason: '', error: null }); };
  const confirmReject = async (e) => {
    e.preventDefault();
    if (rejecting.reason.trim().length < 5) { setRejecting({ ...rejecting, error: { fields: { reason: t('candidatePipeline.reasonTooShort') } } }); return; }
    if (await move(rejecting.c, 'REJECTED', { reason: rejecting.reason.trim() })) setRejecting(null);
  };
  const count = b ? b.stages.reduce((n, s0) => n + s0.candidates.length, 0) : 0;
  return (
    <section aria-labelledby="cp-title" data-testid="pipeline" className="hr-cls hr-workspace">
      <PageHeader id="cp-title" title={t('candidatePipeline.candidatePipeline')} />
      <form className="srch-form" aria-label={t('candidatePipeline.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('candidatePipeline.requisition')} name="requisition" error={null}><select value={reqId} onChange={(e) => setReqId(e.target.value)} data-testid="cp-requisition"><option value="">{t('candidatePipeline.allRequisitions')}</option>{(b?.requisitions ?? []).map((r) => <option key={r.id} value={r.id}>{r.docNo} · {r.designation} ({r.positions})</option>)}</select></Field>
        <Field label={t('candidatePipeline.candidate')} name="q" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('candidatePipeline.name')} data-testid="cp-search" /></Field>
        <button type="button" className={adding ? 'btn' : 'btn btn-primary'} onClick={() => setAdding(!adding)} data-testid="cp-add"><Truncate text={t('candidatePipeline.addACandidate')} /></button>
        <button type="button" className="btn" onClick={() => window.print()}><Truncate text={t('candidatePipeline.print')} /></button>
      </form>
      {adding && <AddCandidate requisitions={b?.requisitions ?? []} reqId={reqId} done={(c) => { setAdding(false); refresh(); navigateTo(`/hr/recruitment/candidate?id=${c.id}`); }} close={() => setAdding(false)} />}
      {error?.form && <p className="field-error" role="alert" data-testid="cp-error">{error.form}</p>}
      {rejecting && <form className="mdm-panel hr-reason" noValidate onSubmit={confirmReject} data-testid="cp-reject-form" aria-label={t('candidatePipeline.rejectName', { name: rejecting.c.name })}>
        <Field label={t('candidatePipeline.whyRejected', { name: rejecting.c.name })} name="reason" error={rejecting.error}><textarea rows="2" required autoFocus value={rejecting.reason} onChange={(e) => setRejecting({ ...rejecting, reason: e.target.value, error: null })} data-testid="cp-reject-reason" /></Field>
        <ActionBar><button type="button" className="btn" onClick={() => setRejecting(null)}><Truncate text={t('candidatePipeline.close')} /></button><button type="submit" className="btn btn-primary" disabled={moving} aria-busy={moving} data-testid="cp-reject-go"><Truncate text={t('candidatePipeline.reject')} /></button></ActionBar>
      </form>}
      {b && !q.isPending && <p className="muted small" data-testid="cp-count" aria-live="polite">{t('candidatePipeline.nShown', { n: count })}{text ? ` · ${t('candidatePipeline.namedLike', { q: text })}` : ''}</p>}
      {undo && <p className="mdm-banner" role="status" data-testid="cp-undo">{t('candidatePipeline.moved', { name: undo.name ?? '' })}{' '}<button type="button" className="btn btn-small" onClick={() => move({ id: undo.id, stage: '', rowVersion: undo.version, name: undo.name }, undo.from, { isUndo: true })} data-testid="cp-undo-go"><Truncate text={t('candidatePipeline.undo')} /></button></p>}
      {q.isPending ? <Skeleton label={t('candidatePipeline.loadingThePipeline')} rows={4} /> : b.total === 0 && !text ? <EmptyState title={t('candidatePipeline.noCandidateYet')} message={b.requisitions.length ? t('candidatePipeline.addTheFirstCandidate') : t('candidatePipeline.candidatesAreEnteredAgainst')} /> : (
        <>
          <div className="hr-board" role="list" aria-label={t('candidatePipeline.stages')}>
            {b.stages.map((s) => (
              <section key={s.stage} role="listitem" className="hr-col" aria-label={`${optionLabel(s.label)}, ${s.candidates.length}`} data-testid={`cp-col-${s.stage}`}
                onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag && drag.stage !== s.stage) { if (s.stage === 'REJECTED') reject(drag); else move(drag, s.stage); } setDrag(null); }}>
                <h2><Truncate text={optionLabel(s.label)} lines={2} /> <span className="num">{s.candidates.length}</span></h2>
                {s.candidates.map((c) => (
                  <article key={c.id} className="hr-card" draggable onDragStart={() => setDrag(c)} data-testid="cp-card">
                    <h3><Link to={`/hr/recruitment/candidate?id=${c.id}`}><Truncate text={c.name} /></Link></h3>
                    <p className="muted small">{c.requisition} · {optionLabel(c.sourceLabel)} · {c.daysInStage}{' '}{t('candidatePipeline.daySHere')}</p>
                    {c.expectedCtc && <p className="small">{t('candidatePipeline.expects')}{' '}{rupees(c.expectedCtc)}</p>}
                    {c.lastInterview && <p className="small">{t('candidatePipeline.interview')}{' '}{c.lastInterview.toLowerCase()}</p>}
                    {!['JOINED', 'REJECTED', 'OFFERED', 'ACCEPTED'].includes(c.stage) && (
                      <label className="small">{t('candidatePipeline.moveTo')}{' '}<select aria-label={t('candidatePipeline.moveName', { name: c.name })} value="" disabled={moving} onChange={(e) => { const v = e.target.value; if (v === 'REJECTED') reject(c); else if (v) move(c, v); }} data-testid="cp-move">
                        <option value="">…</option>{(NEXT[c.stage] ?? []).map((n) => <option key={n} value={n}>{optionLabel(STAGES.find(([k]) => k === n)[1])}</option>)}<option value="REJECTED">{t('candidatePipeline.reject')}</option></select></label>
                    )}
                  </article>
                ))}
              </section>
            ))}
          </div>
          <p className="muted small" data-testid="cp-sources">{t('candidatePipeline.sourcesOfferedAcceptedAnd', { v: SOURCES.map(([k, l]) => `${optionLabel(l)} ${b.sources[k] ?? 0}`).join(' · ') })}</p>
        </>
      )}
      <p className="small hr-links"><Link to="/hr/requisitions"><Truncate text={t('candidatePipeline.manpowerRequisitions')} /></Link> · <Link to="/hr/offers"><Truncate text={t('candidatePipeline.offers')} /></Link> · <Link to="/hr/onboarding"><Truncate text={t('candidatePipeline.onboardingChecklist')} /></Link></p>
    </section>
  );
}

function AddCandidate({ requisitions, reqId, done, close }) {
  const t = useT('hr');
  const open = requisitions.filter((r) => r.status === 'APPROVED');
  const [v, setV] = useState({ fullName: '', mobile: '', email: '', source: 'REFERRAL', sourceDetail: '', requisitionId: reqId || '', expectedCtc: '', currentCtc: '', noticeDays: '' });
  const [error, setError] = useState(null);
  const [ack, setAck] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setError(null);
    try { done(await recruit.candCreate({ fullName: v.fullName, mobile: v.mobile, email: v.email || null, source: v.source, sourceDetail: v.sourceDetail || null, requisitionId: Number(v.requisitionId), expectedCtc: v.expectedCtc || null, currentCtc: v.currentCtc || null, noticeDays: v.noticeDays === '' ? null : Number(v.noticeDays), acknowledgeDuplicates: ack })); } catch (err) { setError(errorInfo(err)); }
  };
  const set = (p) => setV((cur) => ({ ...cur, ...p }));
  return (
    <form className="mdm-panel mdm-fields" onSubmit={submit} data-testid="cp-add-form">
      <Field label={t('candidatePipeline.requisitionRequired')} name="requisitionId" error={error}><select value={v.requisitionId} onChange={(e) => set({ requisitionId: e.target.value })} required data-testid="cp-add-req"><option value="">{t('candidatePipeline.choose')}</option>{open.map((r) => <option key={r.id} value={r.id}>{r.docNo} · {r.designation}</option>)}</select></Field>
      <Field label={t('candidatePipeline.nameRequired')} name="fullName" error={error}><input value={v.fullName} onChange={(e) => set({ fullName: e.target.value })} required data-testid="cp-add-name" /></Field>
      <Field label={t('candidatePipeline.mobileRequired')} name="mobile" error={error}><input inputMode="tel" value={v.mobile} onChange={(e) => set({ mobile: e.target.value })} required data-testid="cp-add-mobile" /></Field>
      <Field label={t('candidatePipeline.eMail')} name="email" error={error}><input type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} /></Field>
      <Field label={t('candidatePipeline.source')} name="source" error={error}><select value={v.source} onChange={(e) => set({ source: e.target.value })} data-testid="cp-add-source">{SOURCES.map(([k, l]) => <option key={k} value={k}>{optionLabel(l)}</option>)}</select></Field>
      <Field label={t('candidatePipeline.whoOrWhichAgency')} name="sourceDetail" error={error}><input value={v.sourceDetail} onChange={(e) => set({ sourceDetail: e.target.value })} /></Field>
      <Field label={t('candidatePipeline.currentCtcAYear')} name="currentCtc" error={error}><input inputMode="decimal" value={v.currentCtc} onChange={(e) => set({ currentCtc: e.target.value })} /></Field>
      <Field label={t('candidatePipeline.expectedCtcAYear')} name="expectedCtc" error={error}><input inputMode="decimal" value={v.expectedCtc} onChange={(e) => set({ expectedCtc: e.target.value })} data-testid="cp-add-expected" /></Field>
      <Field label={t('candidatePipeline.noticePeriodDays')} name="noticeDays" error={error}><input inputMode="numeric" value={v.noticeDays} onChange={(e) => set({ noticeDays: e.target.value })} /></Field>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {error?.code === 'DUPLICATE_WARNING' && <label className="check"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{' '}{t('candidatePipeline.iCheckedThisIs')}</label>}
      <ActionBar><button type="button" className="btn" onClick={close}><Truncate text={t('candidatePipeline.close')} /></button><button type="submit" className="btn btn-primary" data-testid="cp-add-go"><Truncate text={t('candidatePipeline.add')} /></button></ActionBar>
    </form>
  );
}
