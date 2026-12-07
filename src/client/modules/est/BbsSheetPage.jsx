import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { DIAS, bendPreview, mto, qty } from './api.js';
import { DrawingViewer, RevisePanel, lineLabel, useSearch } from './parts.jsx';
import { TONE } from './TakeoffPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import FormSummary from '../hr/FormSummary.jsx';
import ReasonPanel from '../hr/ReasonPanel.jsx';
import useAct from '../hr/useAct.js';
import '../hr/hr-pages.css';
import { checkBbsLines, checkSheetHead } from './checks.js';

// BBS Editor (part 09.02, FR-02, BR-01): the bar marks of a member: diameter, IS 2502 shape code from the library, the lengths of its legs, the members and bars, and at once the cut length (hooks added, bends deducted, both
// configurable), the total length and the weight (d x d / 162 kg/m); the summary by diameter below. The server works every figure out again on save; the checker releases a revision; a new drawing revision is a new revision.
// P297: the header and the bar marks checked first (a mark once per member, a diameter of 6 to 50 mm, each leg of the shape, members and bars from 1) in a summary naming the mark and field, linked to the cell;
// a mark whose figures cannot be worked out yet is said in words ("not worked out: give a, b"), not only by a dash; the figures shown are worked out live and the saved ones are the server's (the weight in the
// header); sending and deleting ask first; withdraw, cancel and a new revision on the page; one action at a time; read time in India time; the summary and take-off links by right; 44 px targets.
const FIELD = { member: ['member', 'bbs.member'], barMark: ['mark', 'bbs.mark'], dia: ['dia', 'bbs.dia'], shapeCode: ['shape', 'bbs.shape'], a: ['a', 'bbs.legA'], b: ['b', 'bbs.legB'], c: ['c', 'bbs.legC'], d: ['d', 'bbs.legD'], membersCount: ['members', 'bbs.membersCount'], barsEach: ['bars', 'bbs.barsEach'] };
const HEAD = { title: ['bbs-f-title', 'head.title'], projectId: ['bbs-project', 'new.project'], member: ['bbs-f-member', 'bbs.member'], drawingRef: ['bbs-f-drawing', 'to.drawingRef'], drawingRev: ['bbs-f-rev', 'to.drawingRev'] };
const fromLine = (l) => ({ member: l.member, barMark: l.barMark, dia: l.dia, shapeCode: l.shapeCode, a: l.a ?? '', b: l.b ?? '', c: l.c ?? '', d: l.d ?? '', membersCount: l.membersCount, barsEach: l.barsEach });
const blank = (member) => ({ member, barMark: '', dia: 12, shapeCode: '00', a: '', b: '', c: '', d: '', membersCount: 1, barsEach: 1 });
const s = (v) => (v === '' || v == null ? null : String(v));
export default function BbsSheetPage() {
  const t = useT('est');
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['est', 'bbs', id], queryFn: () => mto.bbs(id), enabled: Boolean(id), retry: false });
  const x = q.data;
  usePageTitle(x ? x.ref : t('bbs.new'));
  const act = useAct('est'); const { busy, run, ask, error, setError, note } = act;
  const [h, setH] = useState({ title: '', projectId: sp.get('projectId') ? Number(sp.get('projectId')) : null, drawingRef: '', drawingRev: '', member: '' });
  const [lines, setLines] = useState([]); const [revising, setRevising] = useState(false); const [reviseError, setReviseError] = useState(null);
  useEffect(() => { if (x) setLines(x.lines.map(fromLine)); }, [x?.id, x?.rowVersion]);
  const go = (r) => { if (r?.id) navigateTo(`/est/bbs/sheet?id=${r.id}`, { force: true }); };
  const working = (k, label) => (busy === k ? t('cls.working') : label);
  const words = (local) => Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`check.${m}`)]));
  const links = <p className="small hr-links" data-testid="bbs-links"><Link to="/est/bbs">{t('bbs.list')}</Link> · <Link to={`/est/bbs-summary${x?.projectId ? `?projectId=${x.projectId}` : ''}`}>{t('bbs.summary')}</Link>{perms.includes('est.takeoff.view') && <> · <Link to="/est/takeoffs">{t('to.list')}</Link></>}</p>;
  if (!id) {
    const save = async (e) => {
      e.preventDefault();
      const local = checkSheetHead(h, { bbs: true });
      if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: words(local) }); return; }
      go(await run('create', () => mto.createBbs({ title: h.title.trim(), projectId: h.projectId, drawingRef: h.drawingRef.trim(), drawingRev: h.drawingRev.trim() || null, member: h.member.trim() })));
    };
    return (
      <section aria-labelledby="bbs-new-h" data-testid="bbs-new" className="hr-cls bd-pages">
        <PageHeader id="bbs-new-h" title={t('bbs.new')} />
        <form className="mdm-panel mdm-fields" noValidate onSubmit={save} aria-label={t('bbs.new')}>
          <div className="hr-full"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [HEAD[k]?.[0] ?? 'bbs-f-title', HEAD[k] ? t(HEAD[k][1]) : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bbs-error" /></div>
          <Field label={t('head.title')} name="title" error={error}><input id="bbs-f-title" value={h.title} maxLength={200} onChange={(e) => setH({ ...h, title: e.target.value })} required data-testid="bbs-title" /></Field>
          <LookupField id="bbs-project" label={t('new.project')} lookup="iam/projects" value={h.projectId} onChange={(v) => setH({ ...h, projectId: v })} required error={error?.fields?.projectId} />
          <Field label={t('bbs.member')} name="member" error={error}><input id="bbs-f-member" value={h.member} maxLength={120} onChange={(e) => setH({ ...h, member: e.target.value })} required data-testid="bbs-member" /></Field>
          <Field label={t('to.drawingRef')} name="drawingRef" error={error}><input id="bbs-f-drawing" value={h.drawingRef} maxLength={60} onChange={(e) => setH({ ...h, drawingRef: e.target.value })} required data-testid="bbs-drawing" /></Field>
          <Field label={t('to.drawingRev')} name="drawingRev" error={error}><input id="bbs-f-rev" value={h.drawingRev} maxLength={40} onChange={(e) => setH({ ...h, drawingRev: e.target.value })} data-testid="bbs-drawing-rev" /></Field>
          <div className="actions hr-full"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => navigateTo('/est/bbs')} data-testid="bbs-close">{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="bbs-create">{working('create', t('to.create'))}</button></div>
        </form>
        {links}
      </section>
    );
  }
  if (q.error?.status === 403) return <NoPermission what={t('bbs.list')} permission="est.bb.view" />;
  if (q.isPending) return <Skeleton label={t('bbs.list')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const edit = x.can.edit; const shapeOf = (c) => x.shapes.find((sh) => sh.code === c);
  const set = (i, patch) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const prev = lines.map((l) => bendPreview(shapeOf(l.shapeCode), x.deductions, l));
  const live = new Map(); prev.forEach((p, i) => { if (p) live.set(lines[i].dia, (live.get(lines[i].dia) ?? 0) + p.weight); });
  const liveTotal = [...live.values()].reduce((a, b) => a + b, 0);
  const pending = prev.filter((p) => !p).length;
  const missing = (l) => { const sh = shapeOf(l.shapeCode); const legs = Object.keys(sh?.legs ?? {}).filter((k) => l[k] === '' || l[k] == null); return legs.length ? t('bbs.notWorked', { legs: legs.join(', ') }) : t('bbs.notWorkedBars'); };
  const ASKS = {
    withdraw: { go: t('act.withdraw'), send: (r) => mto.bbsAct(id, 'withdraw', { reason: r }), done: t('obj.withdrawn') },
    cancel: { go: t('act.cancel'), send: (r) => mto.bbsAct(id, 'cancel', { reason: r }), done: t('obj.cancelled') },
  };
  const asked = act.asking && ASKS[act.asking];
  const item = (k) => { const l = lineLabel(t, k, lines, Object.fromEntries(Object.entries(FIELD).map(([f, [, lb]]) => [f, lb])), (r) => r.barMark); return l ? [`bbs-${FIELD[l.field]?.[0] ?? 'mark'}-${l.i}`, l.label] : [HEAD[k]?.[0] ?? 'bbs-lines', HEAD[k] ? t(HEAD[k][1]) : t(`fld.${k}`, { defaultValue: k })]; };
  const summary = <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [...item(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="bbs-error" />;
  const save = (e) => {
    e.preventDefault();
    const local = checkBbsLines(lines, x.shapes);
    if (Object.keys(local).length) { setError({ form: t('cls.fixFirst'), fields: words(local) }); return; }
    run('save', () => mto.bbsLines(id, { lines: lines.map((l) => ({ member: s(l.member), barMark: String(l.barMark).trim(), dia: Number(l.dia), shapeCode: l.shapeCode, a: s(l.a), b: s(l.b), c: s(l.c), d: s(l.d), membersCount: Number(l.membersCount) || 1, barsEach: Number(l.barsEach) || 1 })), version: x.rowVersion }), t('bbs.saved'));
  };
  const cell = (i, f) => `bbs-${f}-${i}`;
  return (
    <section aria-labelledby="bbs-h" data-testid="bbs" data-status={x.status} className="hr-cls bd-pages">
      <header>
        <PageHeader id="bbs-h" title={<>{t('bbs.title')} {x.ref} <StatusBadge status={TONE[x.status]} label={x.statusLabel} /></>} subtitle={<>{x.title} · {x.member} · {x.project?.name} · {t('to.drawingIs', { ref: x.drawingRef, rev: x.drawingRev ?? '–' })}</>} />
        <dl className="op-figures"><div><dt>{t('bbs.weight')}</dt><dd data-testid="bbs-weight">{qty(x.weightKg)}{' '}{t('bbsSheet.kg')}</dd></div><div><dt>{t('bbs.marks')}</dt><dd data-testid="bbs-marks">{x.lines.length}</dd></div></dl>
        <AsOf query={q} t={t} testid="bbs-asof" />
        {summary}{note && <p className="mdm-banner" role="status" data-testid="bbs-note">{note}</p>}
        <div className="actions-row no-print" data-testid="bbs-actions">
          {x.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (ask(t('bbs.sendAsk', { ref: x.ref, n: x.lines.length, kg: qty(x.weightKg) }))) run('submit', () => mto.bbsAct(id, 'submit'), t('to.sent')); }} data-testid="bbs-submit">{working('submit', t('to.send'))}</button>}
          {x.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="bbs-withdraw">{t('act.withdraw')}</button>}
          {x.can.revise && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setReviseError(null); setRevising(true); }} data-testid="bbs-revise">{t('to.revise')}</button>}
          <button type="button" className="btn" onClick={() => navigateTo(`/est/mto-delta?kind=bbs&id=${id}`)} data-testid="bbs-delta">{t('to.delta')}</button>
          <button type="button" className="btn" onClick={() => navigateTo(`/est/bbs-summary?bbsId=${id}`)} data-testid="bbs-summary-link">{t('bbs.summary')}</button>
          {x.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="bbs-cancel">{t('act.cancel')}</button>}
          {x.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} onClick={async () => { if (ask(t('act.confirmDelete'))) { const r = await run('delete', () => mto.removeBbs(id)); if (r) navigateTo('/est/bbs', { force: true }); } }} data-testid="bbs-delete">{t('act.delete')}</button>}
          {x.can.print && <a className="btn" href={`/api/v1/est/bbs/${id}/print`} target="_blank" rel="noreferrer" data-testid="bbs-print">{t('act.print')}</a>}
        </div>
        {asked && <ReasonPanel title={`${asked.go}: ${x.ref}`} label={t('act.reason')} short={t('act.why')} go={asked.go} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
          onSend={async (r) => Boolean(await run(act.asking, () => asked.send(r), asked.done, act.setAskError))} onClose={act.stop} testid="bbs-reason" />}
        {revising && <RevisePanel title={`${t('to.revise')}: ${x.ref}`} needsReason={x.status === 'APPROVED'} busy={Boolean(busy)} error={reviseError?.form}
          onSend={async (b) => { const r = await run('revise', () => mto.bbsAct(id, x.status === 'APPROVED' ? 'amend' : 'revisions', b), t('to.revised'), setReviseError); if (r) go(r); return Boolean(r); }} onClose={() => setRevising(false)} testid="bbs-revise-panel" />}
      </header>
      <details className="mdm-panel" data-testid="bbs-shapes"><summary>{t('bbs.library')}</summary>
        <p className="small muted">{t('bbs.deductions', { d45: x.deductions.d45, d90: x.deductions.d90, d135: x.deductions.d135 })}</p>
        <ul className="mdm-list">{x.shapes.map((sh) => <li key={sh.code}><strong>{sh.code}</strong> · {sh.name} · {t('bbs.legs', { legs: Object.entries(sh.legs ?? {}).map(([k, c]) => (Number(c) === 1 ? k : `${c}${k}`)).join(' + ') })}{sh.hooks ? ` · ${t('bbs.hooks', { n: sh.hooks, d: sh.hookD })}` : ''}</li>)}</ul>
      </details>
      <form noValidate onSubmit={save} aria-label={t('bbs.lines')} data-testid="bbs-lines" id="bbs-lines" tabIndex={-1}>
        <div className="table-wrap" role="region" aria-label={t('bbs.lines')} tabIndex={0}><table className="data-table">
          <caption className="sr-only">{t('bbs.linesCaption', { n: lines.length })}</caption>
          <thead><tr><th scope="col">{t('bbs.member')}</th><th scope="col">{t('bbs.mark')}</th><th scope="col">{t('bbs.dia')}</th><th scope="col">{t('bbs.shape')}</th><th scope="col">a</th><th scope="col">b</th><th scope="col">c</th><th scope="col">d</th><th scope="col">{t('bbs.membersCount')}</th><th scope="col">{t('bbs.barsEach')}</th><th scope="col">{t('bbs.nos')}</th><th scope="col">{t('bbs.cut')}</th><th scope="col">{t('bbs.total')}</th><th scope="col">{t('bbs.weightKg')}</th>{edit && <th scope="col"><span className="sr-only">{t('act.remove')}</span></th>}</tr></thead>
          <tbody>{lines.map((l, i) => { const sh = shapeOf(l.shapeCode); const p = prev[i]; const bad = (f) => Boolean(error?.fields?.[`lines.${i}.${f}`]) || undefined; return (
            <tr key={i} data-testid={`bbs-row-${i}`}>
              <td data-label={t('bbs.member')}><input id={cell(i, 'member')} value={l.member} onChange={(e) => set(i, { member: e.target.value })} disabled={!edit} size={4} maxLength={120} aria-label={t('bbs.member')} data-testid={`bbs-member-${i}`} /></td>
              <td data-label={t('bbs.mark')}><input id={cell(i, 'mark')} value={l.barMark} onChange={(e) => set(i, { barMark: e.target.value })} disabled={!edit} size={4} maxLength={20} aria-label={t('bbs.mark')} aria-invalid={bad('barMark')} data-testid={`bbs-mark-${i}`} /></td>
              <td data-label={t('bbs.dia')}><select id={cell(i, 'dia')} value={l.dia} onChange={(e) => set(i, { dia: Number(e.target.value) })} disabled={!edit} aria-label={t('bbs.dia')} aria-invalid={bad('dia')} data-testid={`bbs-dia-${i}`}>{DIAS.map((d) => <option key={d} value={d}>{d}</option>)}</select></td>
              <td data-label={t('bbs.shape')}><select id={cell(i, 'shape')} value={l.shapeCode} onChange={(e) => set(i, { shapeCode: e.target.value })} disabled={!edit} aria-label={t('bbs.shape')} aria-invalid={bad('shapeCode')} data-testid={`bbs-shape-${i}`}>{x.shapes.map((sh2) => <option key={sh2.code} value={sh2.code}>{sh2.code} · {sh2.name}</option>)}</select></td>
              {['a', 'b', 'c', 'd'].map((k) => <td key={k} data-label={k}><input id={cell(i, k)} type="number" min="0" step="0.001" inputMode="decimal" value={l[k]} onChange={(e) => set(i, { [k]: e.target.value })} disabled={!edit || !(sh?.legs ?? {})[k]} size={4} aria-label={t('bbs.dim', { k })} aria-invalid={bad(k)} data-testid={`bbs-${k}-${i}`} /></td>)}
              <td data-label={t('bbs.membersCount')}><input id={cell(i, 'members')} type="number" min="1" step="1" inputMode="numeric" value={l.membersCount} onChange={(e) => set(i, { membersCount: e.target.value })} disabled={!edit} size={3} aria-label={t('bbs.membersCount')} aria-invalid={bad('membersCount')} data-testid={`bbs-members-${i}`} /></td>
              <td data-label={t('bbs.barsEach')}><input id={cell(i, 'bars')} type="number" min="1" step="1" inputMode="numeric" value={l.barsEach} onChange={(e) => set(i, { barsEach: e.target.value })} disabled={!edit} size={3} aria-label={t('bbs.barsEach')} aria-invalid={bad('barsEach')} data-testid={`bbs-bars-${i}`} /></td>
              {p ? <><td data-label={t('bbs.nos')}>{p.nos}</td><td data-label={t('bbs.cut')} data-testid={`bbs-cut-${i}`}>{qty(p.cut)}</td><td data-label={t('bbs.total')}>{qty(p.total)}</td><td data-label={t('bbs.weightKg')} data-testid={`bbs-w-${i}`}>{qty(p.weight)}</td></>
                : <td colSpan={4} className="muted small" data-testid={`bbs-pending-${i}`}>{missing(l)}</td>}
              {edit && <td><button type="button" className="btn btn-small" disabled={Boolean(busy)} onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label={t('items.removeRow', { no: l.barMark || i + 1 })} data-testid={`bbs-remove-${i}`}>✕</button></td>}
            </tr>); })}</tbody>
        </table></div>
        {lines.length === 0 && <p className="muted" data-testid="bbs-no-lines">{t('bbs.noLines')}</p>}
        {edit && <div className="actions"><button type="button" className="btn" disabled={Boolean(busy)} onClick={() => setLines([...lines, blank(x.member)])} data-testid="bbs-add">{t('bbs.addMark')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="bbs-save">{working('save', t('to.saveLines'))}</button></div>}
        {edit && <p className="small" role="status" data-testid="bbs-live">{t('bbs.live', { kg: qty(Math.round(liveTotal * 1000) / 1000) })}{pending > 0 ? ` ${t('bbs.livePending', { n: pending })}` : ''}</p>}
      </form>
      <h2>{t('bbs.byDia')}</h2>
      {x.byDia.length === 0 ? <p className="muted" data-testid="bbs-by-dia-none">{t('bbs.noLines')}</p> : <div className="table-wrap" role="region" aria-label={t('bbs.byDia')} tabIndex={0}><table className="data-table" data-testid="bbs-by-dia"><caption className="sr-only">{t('bbs.byDiaCaption', { kg: qty(x.weightKg) })}</caption><thead><tr><th scope="col">{t('bbs.dia')}</th><th scope="col">{t('bbs.marks')}</th><th scope="col">{t('bbs.nos')}</th><th scope="col">{t('bbs.total')}</th><th scope="col">{t('bbs.weightKg')}</th><th scope="col">{t('bbsSheet.mt')}</th></tr></thead>
        <tbody>{x.byDia.map((d) => <tr key={d.dia} data-testid={`bbs-dia-row-${d.dia}`}><th scope="row" data-label={t('bbs.dia')}>{t('bbsSheet.mm', { dia: d.dia ?? '' })}</th><td data-label={t('bbs.marks')}>{d.marks}</td><td data-label={t('bbs.nos')}>{d.bars}</td><td data-label={t('bbs.total')}>{qty(d.totalLength)}</td><td data-label={t('bbs.weightKg')}>{qty(d.weightKg)}</td><td data-label={t('bbsSheet.mt')}>{d.weightMt}</td></tr>)}</tbody></table></div>}
      <DrawingViewer entity="mto_bbs" entityId={id} canEdit={edit} />
      <h2>{t('tab.versions')}</h2>
      <ul className="mdm-list" data-testid="bbs-revisions">{x.revisions.map((r) => <li key={r.id}>{r.id === id ? <strong>R{r.revisionNo}</strong> : <Link to={`/est/bbs/sheet?id=${r.id}`}>R{r.revisionNo}</Link>} · {r.drawingRev ?? '–'} · {r.statusLabel} · {r.createdBy}</li>)}</ul>
      {links}
    </section>
  );
}
