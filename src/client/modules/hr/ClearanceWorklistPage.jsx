import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { writeParam } from './hrAddress.js';
import './hr-pages.css';

// My Clearance Items (HR, part 07.13, FR-02, the worklist): the clearances of leavers that the person's department owns (IT, stores, accounts, admin, the project of their team, HR), oldest last working day first, red when the day has passed,
// amber within three days. Each item is cleared, marked not applicable or cleared with an amount to recover in the full-and-final; what the system knows is shown (the user account, advances outstanding, open tasks, the exit interview) and
// an item that is not done cannot be cleared. HR can waive a department with a reason.
// P257: the figures (all, late, due within three days, on time) are buttons that show the clearances they count (`tone=` in the address, kept on reload and Back) and say what is shown; an amount
// to recover that is not an amount is said in that clearance's summary before anything is sent, with what was typed kept; a clearance changed on the page but not saved says so; Mark all cleared only
// changes the page; one save at a time; waiving asks its reason on the page; "Read on …" (India time) with Refresh.
const TONE = { RED: 'OVERDUE', AMBER: 'AT_RISK', GREEN: 'ACTIVE' };
const TONES = ['RED', 'AMBER', 'GREEN'];
const inr = (n) => `₹ ${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
/** The tone the address asks to show (RED, AMBER, GREEN), or every clearance (''). */
export const clearanceToneOf = (search) => { const k = new URLSearchParams(search).get('tone') ?? ''; return TONES.includes(k) ? k : ''; };
/** What is wrong with the items of a clearance before they are saved: an amount to recover is a number from 0. Returns { code: 'recovery' }. */
export function checkClearance(items) {
  const out = {};
  for (const i of items) { const r = String(i.recovery ?? '').trim(); if (r !== '' && !(Number.isFinite(Number(r)) && Number(r) >= 0)) out[i.code] = 'recovery'; }
  return out;
}
const rowId = (c, code) => `cw-${c.id}-${code}`;
export default function ClearanceWorklistPage() {
  const t = useT('sep');
  usePageTitle(t('clr.title'));
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ext', 'clearances'], queryFn: ext.clearances, retry: false });
  const [tone, setTone0] = useState(() => clearanceToneOf(window.location.search));
  useEffect(() => { const back = () => setTone0(clearanceToneOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setTone = (k) => { setTone0(k); writeParam('tone', k); };
  const [edit, setEdit] = useState({}); const [errors, setErrors] = useState({}); const [note, setNote] = useState(null);
  const [waiving, setWaiving] = useState(null); const [waiveError, setWaiveError] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  if (q.error?.status === 403) return <NoPermission what={t('clr.title')} permission="hr.clearance.view" />;
  const val = (c, i) => edit[c.id]?.[i.code] ?? { status: i.status, note: i.note ?? '', recovery: i.recovery ? String(i.recovery) : '' };
  const setItem = (c, i, patch) => setEdit((e) => ({ ...e, [c.id]: { ...(e[c.id] ?? {}), [i.code]: { ...(e[c.id]?.[i.code] ?? { status: i.status, note: i.note ?? '', recovery: i.recovery ? String(i.recovery) : '' }), ...patch } } }));
  const changed = (c) => c.items.some((i) => { const x = edit[c.id]?.[i.code]; return x && (x.status !== i.status || x.note !== (i.note ?? '') || x.recovery !== (i.recovery ? String(i.recovery) : '')); });
  /** One action at a time; its result said above the list. Resolves true when the server took it. */
  const run = async (key, fn, done, onError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setNote(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['ext'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const save = async (c) => {
    if (busyRef.current) return;
    const rows = c.items.map((i) => ({ code: i.code, ...val(c, i) }));
    const local = checkClearance(rows);
    if (Object.keys(local).length) { setErrors({ ...errors, [c.id]: { form: t('clr.fixFirst'), fields: Object.fromEntries(Object.keys(local).map((k) => [k, t('clr.check.recovery')])) } }); return; }
    setErrors({ ...errors, [c.id]: null });
    const ok = await run(`save-${c.id}`, () => ext.saveClearance(c.id, { items: rows.map((x) => ({ code: x.code, status: x.status, note: x.note || null, ...(x.recovery ? { recovery: Number(x.recovery) } : {}) })), version: c.rowVersion }), t('clr.saved'), (e) => setErrors((all) => ({ ...all, [c.id]: e })));
    if (ok) setEdit((e) => { const n = { ...e }; delete n[c.id]; return n; });
  };
  const list = q.data ?? [];
  const shown = tone ? list.filter((c) => c.tone === tone) : list;
  const count = (k) => (k ? list.filter((c) => c.tone === k).length : list.length);
  const tile = (k, label) => <div key={k || 'all'}><dt><Truncate text={label} lines={2} /></dt><dd><button type="button" className="btn btn-small" aria-pressed={tone === k} onClick={() => setTone(tone === k && k ? '' : k)} data-testid={`cw-tile-${k || 'all'}`}><span data-testid={`cw-n-${k || 'all'}`}>{count(k)}</span></button></dd></div>;
  return (
    <section aria-labelledby="cw-title" data-testid="clearances" className="hr-cls hr-workspace">
      <PageHeader id="cw-title" title={t('clr.title')} />
      {note && <p className="mdm-banner" role="status" data-testid="cw-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('clr.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : list.length === 0 ? <EmptyState title={t('clr.none')} message={t('clr.noneHint')} /> : (
        <>
          <AsOf query={q} t={t} testid="cw-asof" />
          <dl className="op-figures" data-testid="cw-figures">{tile('', t('clr.all'))}{tile('RED', t('clr.tone.RED'))}{tile('AMBER', t('clr.tone.AMBER'))}{tile('GREEN', t('clr.tone.GREEN'))}</dl>
          <p className="muted small" role="status" data-testid="cw-shown">{tone ? t('clr.shownFiltered', { n: shown.length, of: list.length, what: t(`clr.tone.${tone}`) }) : t('clr.shown', { n: shown.length })}</p>
          {shown.length === 0 ? <div data-testid="cw-none-shown"><EmptyState compact title={t('clr.noneShown')} /></div> : (
            <ul className="mdm-list" data-testid="cw-list">{shown.map((c) => { const err = errors[c.id]; return (
              <li key={c.id} className="mdm-panel" data-testid="cw-item" data-dept={c.department} data-tone={c.tone} data-id={c.id}>
                <h2><StatusBadge status={TONE[c.tone]} label={c.daysLeft < 0 ? t('clr.late', { n: -c.daysLeft }) : t('clr.left', { n: c.daysLeft })} /> {c.name}: {c.employee} <span className="muted small">{c.employeeCode} · {c.docNo} · {t('sep.lwd')} {c.lastWorkingDay}</span></h2>
                <p className="muted small" data-testid="cw-facts">{c.facts.userActive ? t('clr.userActive') : t('clr.userGone')} · {t('clr.advances', { amount: inr(c.facts.advancesMinor / 100) })} · {t('clr.tasks', { n: c.facts.openTasks })} · {c.facts.interview ? t('clr.ivDone') : t('clr.ivMissing')}</p>
                <FormSummary title={err?.form ?? ''} items={Object.entries(err?.fields ?? {}).map(([code, m]) => [`${rowId(c, code)}-recovery`, c.items.find((i) => i.code === code)?.label ?? code, m])} correlationId={err?.correlationId} correlationLabel={t('cls.correlationId')} testid="cw-summary" />
                <div className="table-wrap" tabIndex={0} role="region" aria-label={c.name}>
                  <table className="grid"><thead><tr><th>{t('clr.item')}</th><th>{t('sep.status')}</th><th>{t('clr.note')}</th><th>{t('clr.recovery')}</th></tr></thead>
                    <tbody>{c.items.map((i) => { const x = val(c, i); const bad = err?.fields?.[i.code]; return (
                      <tr key={i.code} data-testid="cw-row" data-code={i.code}>
                        <th scope="row" data-label={t('clr.item')}>{i.label}</th>
                        <td data-label={t('sep.status')}><select value={x.status} disabled={!c.can.clear} onChange={(e) => setItem(c, i, { status: e.target.value })} aria-label={`${t('sep.status')} ${i.label}`} data-testid="cw-status"><option value="PENDING">{t('item.PENDING')}</option><option value="CLEARED">{t('item.CLEARED')}</option><option value="NA">{t('item.NA')}</option></select></td>
                        <td data-label={t('clr.note')}><input value={x.note} maxLength={300} disabled={!c.can.clear} onChange={(e) => setItem(c, i, { note: e.target.value })} aria-label={`${t('clr.note')} ${i.label}`} data-testid="cw-note-input" /></td>
                        <td data-label={t('clr.recovery')}><input id={`${rowId(c, i.code)}-recovery`} type="number" min="0" step="0.01" value={x.recovery} disabled={!c.can.clear} onChange={(e) => setItem(c, i, { recovery: e.target.value })} aria-label={`${t('clr.recovery')} ${i.label}`} aria-invalid={bad ? true : undefined} data-testid="cw-recovery" />{bad && <span className="field-error small">{bad}</span>}</td>
                      </tr>); })}</tbody></table>
                </div>
                {changed(c) && <p className="muted small" role="status" data-testid="cw-unsaved">{t('clr.unsaved')}</p>}
                {waiving?.id === c.id && <ReasonPanel title={`${t('clr.waive')}: ${c.name} · ${c.employee}`} label={t('act.reason')} short={t('act.why')} go={t('clr.waive')} working={t('act.working')} close={t('act.close')} busy={Boolean(busy)} error={waiveError?.form}
                  onSend={(r) => run(`waive-${c.id}`, () => ext.waive(c.id, r), t('clr.waived'), setWaiveError)} onClose={() => { setWaiving(null); setWaiveError(null); }} testid="cw-reason" />}
                <ActionBar>
                  {c.can.clear && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `save-${c.id}`} onClick={() => save(c)} data-testid="cw-save"><Truncate text={busy === `save-${c.id}` ? t('act.working') : t('act.save')} /></button>}
                  {c.can.clear && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => c.items.forEach((i) => setItem(c, i, { status: 'CLEARED' }))} data-testid="cw-all"><Truncate text={t('clr.allCleared')} /></button>}
                  {c.can.waive && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setWaiveError(null); setWaiving(c); }} data-testid="cw-waive"><Truncate text={t('clr.waive')} /></button>}
                  <Link to={`/exit/separation?id=${c.separationId}`}><Truncate text={t('sep.open')} /></Link>
                </ActionBar>
              </li>); })}</ul>
          )}
        </>
      )}
    </section>
  );
}
