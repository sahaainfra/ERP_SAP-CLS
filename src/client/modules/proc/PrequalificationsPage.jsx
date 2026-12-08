import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { RESULT_TONE, XPD_TONE, fmtDate, pct, procFile, pv8, today } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkPreq } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Vendor prequalification (part 15.08, FR-01, FR-02): the questionnaire is scored per section, a visit report is recorded, and the approval (procurement manager, quality manager, the direction for a strategic category) puts the vendor on the approved vendor list.
// P433: the list keeps its search, sort and page in the address and comes back to the same rows; the prequalification says when it was read; the questionnaire has the section as the row header and
// its foot gives the weighted score the server worked out next to the weights, which add to 100; sending, deleting and printing go one at a time, sending is asked first, withdrawing, re-evaluating
// and cancelling ask the reason on the page, the decision checks the comment of a return or rejection. The form checks the vendor, categories, regions, scores of 0 to 100, dates and lengths before
// saving, and before sending every section scored, a validity after today and the visit report of a strategic category, each problem linked to its field; what was typed is kept when the server refuses.
// The score, the result and the list entries stay the server's.
function Preq({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'preq', id], queryFn: () => pv8.preq(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'preq-history', id, q.data?.status], queryFn: () => pv8.preqHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('v.preqTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('v.preqTitle')} permission="proc.prequalification.view" />;
  if (q.isPending) return <Skeleton label={t('v.preqTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'x.withdrawn', cancel: 'x.cancelled', amend: 'x.saved' };
  const send = async (action, reason) => { const d = await pv8.preqAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/prequalifications?new=1&edit=${d.id}`); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => pv8.preqAct(r.id, 'submit'), t('x.submitted')); };
  const remove = async () => { if (act.ask(t('x.deleteAsk')) && await act.run('delete', () => pv8.preqDelete(r.id))) navigateTo('/proc/prequalifications'); };
  const weights = r.answers.reduce((s, a) => s + Number(a.weight ?? 0), 0);
  return (
    <div data-testid="pq-object" data-status={r.status} data-result={r.result}>
      <PageHeader id="pq-h" title={<>{r.docNo} <StatusBadge status={XPD_TONE[r.status]} label={t(`x.s.${r.status}`)} /> <StatusBadge status={RESULT_TONE[r.result]} label={t(`v.res.${r.result}`)} />{r.strategic && <> <StatusBadge status="RETURNED" label={t('v.strategic')} /></>}</>} meta={`${r.vendor} (${r.vendorCode})`} />
      <Related t={t} links={[{ to: '/proc/prequalifications', text: t('x.back'), testid: 'pq-back' }, { to: `/proc/vendor-scorecards?partner=${r.partnerId}`, text: t('v.scoreTitle'), testid: 'pq-card' }, { to: `/proc/prequalifications?new=1&edit=${r.id}`, text: t('x.edit'), testid: 'pq-edit', show: Boolean(can.edit) }, { to: '/proc/avl', text: t('v.avlTitle'), testid: 'pq-avl-link' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('x.approval'), testid: 'pq-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="pq-asof" />
      <dl className="kv" data-testid="pq-figures"><div><dt>{t('v.score')}</dt><dd data-testid="pq-score">{pct(r.score)}</dd></div><div><dt>{t('v.categories')}</dt><dd>{r.categories.map((c) => c.name).join(', ') || '—'}</dd></div><div><dt>{t('v.regions')}</dt><dd>{r.regions.length ? r.regions.join(', ') : t('v.allRegions')}</dd></div><div><dt>{t('v.validUntil')}</dt><dd>{fmtDate(r.validUntil)}</dd></div>
        <div><dt>{t('v.visit')}</dt><dd className="pr-text">{r.visitDate ? `${fmtDate(r.visitDate)} · ${r.visitNotes ?? ''}` : '—'}</dd></div>{r.conditions && <div><dt>{t('v.conditions')}</dt><dd className="pr-text">{r.conditions}</dd></div>}</dl>
      <Said t={t} act={act} fieldOf={{ comment: ['pq-decide-comment-i', t('p.comment')] }} fallback="pq-h" testid="pq" />
      <Region label={t('v.questionnaire')} testid="pq-answers-region"><table className="data-table" data-testid="pq-answers"><caption>{t('v.questionnaire')}</caption><thead><tr><th scope="col">{t('v.section')}</th><th scope="col" className="num">{t('v.weight')}</th><th scope="col" className="num">{t('v.sectionScore')}</th><th scope="col">{t('x.note')}</th></tr></thead>
        <tbody>{r.answers.map((a) => <tr key={a.section} data-testid="pq-answer"><th scope="row">{a.label}</th><td className="num">{a.weight}%</td><td className="num">{a.score ?? <span className="muted">{t('v.notScored')}</span>}</td><td className="pr-text">{a.note ?? ''}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">{t('v.score')}</th><td className="num" data-testid="pq-weights">{weights}%</td><td className="num" data-testid="pq-score-foot">{pct(r.score)}</td><td /></tr></tfoot></table></Region>
      {(r.avl ?? []).length > 0 && <Region label={t('v.onList')} testid="pq-avl-region"><table className="data-table" data-testid="pq-avl"><caption>{t('v.onList')}</caption><thead><tr><th scope="col">{t('v.category')}</th><th scope="col">{t('v.region')}</th><th scope="col">{t('x.status')}</th><th scope="col">{t('v.validUntil')}</th></tr></thead><tbody>{r.avl.map((e) => <tr key={e.id}><th scope="row">{e.category}</th><td>{e.region}</td><td>{e.statusLabel}</td><td>{fmtDate(e.validUntil)}</td></tr>)}</tbody></table></Region>}
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('x.submit')} onClick={submit} testid="pq-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('x.withdraw')} onClick={() => act.reason('withdraw')} testid="pq-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('v.reevaluate')} onClick={() => act.reason('amend')} testid="pq-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('x.cancel')} onClick={() => act.reason('cancel')} testid="pq-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('x.delete')} onClick={remove} testid="pq-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('x.print')} onClick={() => act.run('print', () => procFile(`/prequalifications/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="pq-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="pq-reason-panel" titles={{ withdraw: t('x.withdraw'), amend: t('v.reevaluate'), cancel: t('x.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="pq-decide" />}
      <HistoryTable t={t} data={hq.data} testid="pq-history" />
    </div>
  );
}

function PreqForm({ t, editId }) {
  const qc = useQueryClient();
  const oq = useQuery({ queryKey: ['proc', 'preq-options'], queryFn: pv8.options, retry: false }); const eq = useQuery({ queryKey: ['proc', 'preq', editId], queryFn: () => pv8.preq(editId), enabled: Boolean(editId), retry: false }); const e = eq.data;
  const [f, setF] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(null);
  const ask = (text) => (typeof window === 'undefined' || typeof window.confirm !== 'function' ? true : window.confirm(text));
  usePageTitle(editId ? t('x.edit') : t('v.newPreq'));
  if (oq.error?.status === 403) return <NoPermission what={t('v.newPreq')} permission="proc.prequalification.create" />;
  if (oq.isPending || (editId && eq.isPending)) return <Skeleton label={t('v.newPreq')} rows={4} />;
  if (oq.isError) return <ErrorState error={oq.error} onRetry={oq.refetch} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const o = oq.data; const form = f ?? { partnerId: e ? String(e.partnerId) : '', categoryIds: e ? e.categories.map((c) => c.id) : [], regions: e ? e.regions.join(', ') : '', strategic: e?.strategic ?? false, validUntil: e?.validUntil ?? '', visitDate: e?.visitDate ?? '', visitNotes: e?.visitNotes ?? '', conditions: e?.conditions ?? '', scores: e ? Object.fromEntries(e.answers.map((a) => [a.section, a.score == null ? '' : String(a.score)])) : {}, notes: e ? Object.fromEntries(e.answers.map((a) => [a.section, a.note ?? ''])) : {} };
  const set = (k, v) => setF({ ...form, [k]: v }); const toggle = (id) => set('categoryIds', form.categoryIds.includes(id) ? form.categoryIds.filter((x) => x !== id) : [...form.categoryIds, id]);
  const body = () => ({ categoryIds: form.categoryIds, regions: form.regions.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean), strategic: form.strategic, validUntil: form.validUntil || null, visitDate: form.visitDate || null, visitNotes: form.visitNotes || null, conditions: form.conditions || null,
    answers: o.sections.filter((s) => form.scores[s.code] !== '' && form.scores[s.code] != null).map((s) => ({ section: s.code, score: Number(form.scores[s.code]), note: form.notes[s.code] || null })) });
  const save = async (send) => {
    if (busy) return;
    const found = checkPreq(form, o.sections, { editing: Boolean(editId), send, today: today() }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (send && !ask(t('cls.sendAsk', { no: e?.docNo ?? t('v.newPreq') }))) return;
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = editId ? await pv8.preqUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await pv8.preqCreate({ partnerId: Number(form.partnerId), ...body() }); if (send) d = await pv8.preqAct(d.id, 'submit'); await qc.invalidateQueries({ queryKey: ['proc'] }); navigateTo(`/proc/prequalifications?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  // the weighted score of what is entered, the way the server works it out (each scored section's score by its weight, over the weights scored); the server's figure is the one kept
  const entered = o.sections.filter((s) => form.scores[s.code] !== '' && form.scores[s.code] != null && Number.isFinite(Number(form.scores[s.code])));
  const w = entered.reduce((s, x) => s + Number(x.weight), 0); const weighted = w ? Math.round((entered.reduce((s, x) => s + Number(form.scores[x.code]) * Number(x.weight), 0) / w) * 10) / 10 : null;
  const fieldOf = { partnerId: ['pqn-vendor-i', t('x.vendor')], categoryIds: ['pqn-cats', t('v.categories')], regions: ['pqn-regions-i', t('v.regions')], validUntil: ['pqn-valid-i', t('v.validUntil')], visitDate: ['pqn-visit-date-i', t('v.visitDate')], visitNotes: ['pqn-visit-notes-i', t('v.visitNotes')], conditions: ['pqn-conditions-i', t('v.conditions')],
    ...Object.fromEntries(o.sections.flatMap((s) => [[`scores.${s.code}`, [`pqn-score-${s.code}-i`, `${s.label} · ${t('v.sectionScore')}`]], [`notes.${s.code}`, [`pqn-note-${s.code}-i`, `${s.label} · ${t('x.note')}`]], [`answers.${o.sections.indexOf(s)}.score`, [`pqn-score-${s.code}-i`, `${s.label} · ${t('v.sectionScore')}`]]])) };
  const bad = (k) => Boolean(error?.fields?.[k]);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pqn-h" data-testid="proc-pq-form"><PageHeader id="pqn-h" title={editId ? t('x.edit') : t('v.newPreq')} subtitle={t('v.newPreqHelp', { q: o.thresholds.qualify, c: o.thresholds.conditional })} />
      <Related t={t} links={[{ to: '/proc/prequalifications', text: t('x.back'), testid: 'pqn-back' }, { to: `/proc/prequalifications?id=${editId}`, text: e?.docNo ?? '', testid: 'pqn-to-preq', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="pqn-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate aria-labelledby="pqn-h">
        <div className="form-grid">
          {editId ? <p data-testid="pqn-vendor-read">{e.vendor}</p> : <Field label={t('x.vendor')} name="partnerId" error={error}><select id="pqn-vendor-i" value={form.partnerId} onChange={(ev) => set('partnerId', ev.target.value)} data-testid="pqn-vendor"><option value="">{t('x.choose')}</option>{o.vendors.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>)}</select></Field>}
          <Field label={t('v.validUntil')} name="validUntil" error={error}><input id="pqn-valid-i" type="date" value={form.validUntil} min={today()} onChange={(ev) => set('validUntil', ev.target.value)} data-testid="pqn-valid" /></Field>
          <Field label={t('v.regions')} name="regions" error={error}><input id="pqn-regions-i" value={form.regions} maxLength={700} placeholder={t('v.regionsHelp')} onChange={(ev) => set('regions', ev.target.value)} data-testid="pqn-regions" /></Field></div>
        <fieldset id="pqn-cats" tabIndex={-1} aria-invalid={bad('categoryIds')} data-testid="pqn-cats"><legend>{t('v.categories')}</legend><div className="pr-actions">{o.categories.map((c) => <label key={c.id} className="pr-check"><input type="checkbox" checked={form.categoryIds.includes(c.id)} onChange={() => toggle(c.id)} data-testid={`pqn-cat-${c.code}`} /> {c.name}</label>)}</div>
          {bad('categoryIds') && <p className="field-error">{error.fields.categoryIds}</p>}</fieldset>
        <label className="pr-check"><input type="checkbox" checked={form.strategic} onChange={(ev) => set('strategic', ev.target.checked)} data-testid="pqn-strategic" /> {t('v.strategicHelp')}</label>
        <Region label={t('v.questionnaire')} testid="pqn-sections-region"><table className="data-table pr-form" data-testid="pqn-sections"><caption>{t('v.questionnaire')}</caption><thead><tr><th scope="col">{t('v.section')}</th><th scope="col" className="num">{t('v.weight')}</th><th scope="col">{t('v.sectionScore')}</th><th scope="col">{t('x.note')}</th></tr></thead>
          <tbody>{o.sections.map((s) => <tr key={s.code} data-testid="pqn-section"><th scope="row">{s.label}</th><td className="num">{s.weight}%</td><td><input id={`pqn-score-${s.code}-i`} className="pr-cell" type="number" inputMode="decimal" min="0" max="100" value={form.scores[s.code] ?? ''} onChange={(ev) => set('scores', { ...form.scores, [s.code]: ev.target.value })} aria-label={`${s.label} · ${t('v.sectionScore')}`} aria-invalid={bad(`scores.${s.code}`)} data-testid={`pqn-score-${s.code}`} /></td>
            <td><input id={`pqn-note-${s.code}-i`} className="pr-cell is-wide" value={form.notes[s.code] ?? ''} maxLength={500} onChange={(ev) => set('notes', { ...form.notes, [s.code]: ev.target.value })} aria-label={`${s.label} · ${t('x.note')}`} aria-invalid={bad(`notes.${s.code}`)} data-testid={`pqn-note-${s.code}`} /></td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('v.weighted')}</th><td className="num">{o.sections.reduce((s, x) => s + Number(x.weight), 0)}%</td><td className="num" data-testid="pqn-weighted">{weighted == null ? '—' : `${weighted}%`}</td><td className="muted">{t('v.weightedHelp', { n: entered.length, of: o.sections.length })}</td></tr></tfoot></table></Region>
        <div className="form-grid"><Field label={t('v.visitDate')} name="visitDate" error={error}><input id="pqn-visit-date-i" type="date" max={today()} value={form.visitDate} onChange={(ev) => set('visitDate', ev.target.value)} data-testid="pqn-visit-date" /></Field>
          <Field label={t('v.visitNotes')} name="visitNotes" error={error}><input id="pqn-visit-notes-i" value={form.visitNotes} maxLength={2000} onChange={(ev) => set('visitNotes', ev.target.value)} data-testid="pqn-visit-notes" /></Field>
          <Field label={t('v.conditions')} name="conditions" error={error}><input id="pqn-conditions-i" value={form.conditions} maxLength={1000} onChange={(ev) => set('conditions', ev.target.value)} data-testid="pqn-conditions" /></Field></div>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="pqn-h" testid="pqn-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="pqn-save">{busy === 'save' ? t('cls.working') : t('x.saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="pqn-send">{busy === 'send' ? t('cls.working') : t('x.sendForApproval')}</button></div></form></section>
  );
}

export default function PrequalificationsPage() {
  const t = useT('proc'); usePageTitle(t('v.preqTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <PreqForm key={sp.get('edit') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="pq-h" data-testid="proc-pq"><Preq key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pqs-h" data-testid="proc-pq"><PageHeader id="pqs-h" title={t('v.preqTitle')} subtitle={t('v.preqIntro')} />
      <Related t={t} links={[{ to: '/proc/prequalifications?new=1', text: t('v.newPreq'), testid: 'pqs-new', show: perms.includes('proc.prequalification.create') }, { to: '/proc/avl', text: t('v.avlTitle'), testid: 'pqs-avl' }, { to: '/proc/vendor-ranking', text: t('v.rankTitle'), testid: 'pqs-rank' }]} />
      <ListReport listCode="proc.prequalifications" endpoint="/proc/prequalifications" exportEndpoint="/ui/lists/proc.prequalifications/export" title={t('v.preqTitle')} session={session.data} rowHref={(r) => `/proc/prequalifications?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/prequalifications?id=${r.id}`)}
        cardFields={['docNo', 'vendor', 'score', 'result', 'validUntil']} statusKey="status" empty={{ title: t('v.preqEmptyTitle'), text: t('v.preqEmptyBody') }} address /></section>
  );
}
