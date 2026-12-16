import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../site/parts.jsx';
import { DIM_KEYS, DIM_LIST, DIM_RULE, gl, money } from './api.js';
import { useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check } from './masterParts.jsx';

// Browsers can scroll an input into the viewport underneath the sticky
// totals. Recheck after the amount and balance text have settled.
function revealEntryField({ target, currentTarget }) {
  if (!target.matches('input, select, textarea') || !window.matchMedia('(width < 600px)').matches) return;
  requestAnimationFrame(() => {
    if (target !== document.activeElement) return;
    const bar = currentTarget.querySelector('.ff-actionbar');
    if (bar && target.getBoundingClientRect().bottom > bar.getBoundingClientRect().top) {
      target.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  });
}

// Part 23.01, page "Manual Journal": the header (type, date, kind, narration), the lines in debit or credit with the dimensions each account asks for (its 06.05 rules:
// needed, open or not allowed), the totals live at the bottom and the server's own check of the lines as they are typed; Save draft or Save and send for approval.
export const blank = () => ({ accountId: '', debit: '', credit: '', narration: '', ...Object.fromEntries(DIM_KEYS.map((k) => [k, ''])) });
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const toPaise = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? 0 : Math.round(Number(v) * 100));

/**
 * P642/P645: the lines checked before they are sent (the server checks them again): at least two lines with an account, each with a debit or a
 * credit that is a number above zero, and, when `balanced`, debits equal to credits. Field names are those of the server's own problems.
 */
export function lineProblems(t, lines, { balanced }) {
  const out = {}; const used = lines.map((l, i) => [l, i]).filter(([l]) => l.accountId);
  if (used.length < 2) { const empty = lines.findIndex((l) => !l.accountId); out[`lines.${empty < 0 ? 0 : empty}.accountId`] = t('gl.v.lines'); }
  for (const [l, i] of used) {
    const v = l.debit !== '' ? l.debit : l.credit;
    if (v === '' || Number.isNaN(Number(v)) || Number(v) <= 0) out[`lines.${i}.${l.debit === '' && l.credit !== '' ? 'credit' : 'debit'}`] = t('gl.v.amount');
  }
  const dr = lines.reduce((a, l) => a + toPaise(l.debit), 0); const cr = lines.reduce((a, l) => a + toPaise(l.credit), 0);
  if (balanced && used.length >= 2 && dr !== cr) out.lines = t('gl.v.balance');
  return out;
}

export function LineEditor({ i, line, set, remove, opt, errors, canRemove, opening }) {
  const t = useT('fin');
  const a = opt.accounts.find((x) => String(x.id) === String(line.accountId)); const rules = a?.rules ?? {};
  const shown = DIM_KEYS.filter((k) => (DIM_RULE[k] ? rules[DIM_RULE[k]] && rules[DIM_RULE[k]] !== 'NOT_ALLOWED' : true));
  const E = { fields: errors }; const nm = (k) => `lines.${i}.${k}`;
  const choices = (k) => { const list = opt[DIM_LIST[k]] ?? []; if (k === 'siteId' && line.projectId) return list.filter((s) => String(s.projectId) === String(line.projectId)); if (k === 'wbsId' && line.projectId) return list.filter((s) => String(s.projectId) === String(line.projectId)); return list; };
  const up = (k) => (e) => set({ ...line, [k]: e.target.value, ...(k === 'debit' && e.target.value ? { credit: '' } : {}), ...(k === 'credit' && e.target.value ? { debit: '' } : {}) });
  return (
    <fieldset className="mdm-panel gl-line" data-testid={`gl-entry-line-${i + 1}`}>
      <legend>{t('jn.line', { n: i + 1 })}</legend>
      <div className="form-grid">
        <Field label={t('jn.account')} name={nm('accountId')} error={E}>
          <select className="fin-control" name={nm('accountId')} value={line.accountId} onChange={up('accountId')} data-testid={`gl-account-${i + 1}`}><option value="">{t('jn.pickAccount')}</option>
            {opt.accounts.map((x) => <option key={x.id} value={x.id} disabled={!x.manual && !opening}>{x.code} {x.name}{x.control ? ` — ${t('jn.control')}` : !x.manual ? ` — ${t('jn.noManual')}` : ''}</option>)}</select></Field>
        <Field label={t('jn.debit')} name={nm('debit')} error={E}><input className="fin-control" name={nm('debit')} inputMode="decimal" value={line.debit} onChange={up('debit')} data-testid={`gl-debit-${i + 1}`} /></Field>
        <Field label={t('jn.credit')} name={nm('credit')} error={E}><input className="fin-control" name={nm('credit')} inputMode="decimal" value={line.credit} onChange={up('credit')} data-testid={`gl-credit-${i + 1}`} /></Field>
        {shown.map((k) => (
          <Field key={k} label={`${t(`dim.${k}`)}${DIM_RULE[k] && rules[DIM_RULE[k]] === 'MANDATORY' ? ` (${t('jn.mandatory')})` : ''}`} name={nm(k)} error={E}>
            <select className="fin-control" name={nm(k)} value={line[k]} onChange={up(k)} data-testid={`gl-${k}-${i + 1}`}><option value="">{t('common.none')}</option>{choices(k).map((o) => <option key={o.id} value={o.id}>{o.code ? `${o.code} ` : ''}{o.name ?? ''}</option>)}</select></Field>
        ))}
        <Field label={t('jn.lineNarration')} name={nm('narration')} error={E}><input className="fin-control" name={nm('narration')} value={line.narration} onChange={up('narration')} maxLength={300} /></Field>
      </div>
      {canRemove && <div className="actions-row"><button type="button" className="btn" onClick={remove} aria-label={t('jn.removeLine', { n: i + 1 })} data-testid={`gl-remove-${i + 1}`}>{t('jn.removeLine', { n: i + 1 })}</button></div>}
    </fieldset>
  );
}

export default function JournalEntryPage() {
  const t = useT('fin'); usePageTitle(t('jn.entry')); const sp = useSearch(); const id = Number(sp.get('id')) || null;
  const opt = useQuery({ queryKey: ['gl', 'options'], queryFn: gl.options, retry: false });
  const existing = useQuery({ queryKey: ['gl', 'journal', id], queryFn: () => gl.journal(id), enabled: Boolean(id), retry: false });
  const [h, setH] = useState(null); const [lines, setLines] = useState([blank(), blank()]);
  const { error, setError, busy, run } = useGlRunner(); const [saving, setSaving] = useState(null); const made = useRef(null);
  useEffect(() => {
    if (h) return;
    if (id && existing.data) { const x = existing.data; setH({ voucherType: x.voucherType, voucherDate: x.voucherDate, kind: x.kind, narration: x.narration, autoReverseOn: x.autoReverseOn ?? '', version: x.version }); setLines(x.lines.map((l) => ({ ...blank(), accountId: String(l.accountId), debit: l.debit ? String(l.debit) : '', credit: l.credit ? String(l.credit) : '', narration: l.narration ?? '', ...Object.fromEntries(DIM_KEYS.map((k) => [k, l[k] == null ? '' : String(l[k])])) }))); }
    else if (!id && opt.data) setH({ voucherType: 'JV', voucherDate: opt.data.today ?? today(), kind: 'MANUAL', narration: '', autoReverseOn: '' });
  }, [id, existing.data, opt.data, h]);
  const dr = lines.reduce((a, l) => a + toPaise(l.debit), 0); const cr = lines.reduce((a, l) => a + toPaise(l.credit), 0);
  const body = useMemo(() => ({ kind: h?.kind ?? 'MANUAL', lines: lines.filter((l) => l.accountId).map((l) => Object.fromEntries(Object.entries(l).filter(([, v]) => v !== '').map(([k, v]) => [k, ['debit', 'credit', 'narration'].includes(k) ? v : Number(v)]))) }), [lines, h?.kind]);
  const live = useQuery({ queryKey: ['gl', 'check', JSON.stringify(body)], queryFn: () => gl.check(body), enabled: body.lines.length >= 2, retry: false, placeholderData: (p) => p });
  if (opt.error?.status === 403 || existing.error?.status === 403) return <NoPermission what={t('jn.entry')} permission="fin.journal.create" />;
  // P642: a journal that does not exist, or that is no longer a draft, says so and opens the journal (it was a refusal of a permission the person may hold)
  if (existing.error?.status === 404) return <section className="fin-masters fin-view" data-testid="gl-entry-missing"><EmptyState title={t('gl.missing')} message={t('gl.missingBody')} action={<Link className="btn" to="/finance/journals">{t('jn.title')}</Link>} /></section>;
  if (opt.isError) return <ErrorState error={opt.error} onRetry={opt.refetch} />;
  if (id && existing.isError) return <ErrorState error={existing.error} onRetry={existing.refetch} />;
  if (opt.isPending || (id && existing.isPending) || !h) return <Skeleton label={t('jn.entry')} rows={6} />;
  if (id && existing.data && !existing.data.can.edit) return <section className="fin-masters fin-view" data-testid="gl-entry-locked"><EmptyState title={t('gl.locked')} message={t('gl.lockedBody')} action={<Link className="btn" to={`/finance/journals?id=${id}`}>{t('gl.openJournal', { doc: existing.data.docNo })}</Link>} /></section>;
  const o = opt.data; const fields = { ...Object.fromEntries((live.data?.problems ?? []).map((p) => [p.field, p.message])), ...(error?.fields ?? {}) }; const E = { fields };
  // a version conflict: the journal is read again and only its version taken; every value typed stays
  const reload = async () => { const r = await existing.refetch(); if (r.data) { setH((v) => ({ ...v, version: r.data.version })); setError(null); } };
  const labels = { voucherDate: t('jn.date'), narration: t('jn.narration'), autoReverseOn: t('jn.autoReverse'), lines: t('jn.lines'), ...Object.fromEntries(lines.flatMap((_, i) => [[`lines.${i}.accountId`, t('jn.line', { n: i + 1 })], [`lines.${i}.debit`, t('jn.line', { n: i + 1 })], [`lines.${i}.credit`, t('jn.line', { n: i + 1 })]])) };
  const save = async (submit) => {
    // P642: checked before it is sent: the date, the narration (3 characters, as the server asks), the accrual's date, the lines; Save draft keeps an unbalanced draft
    const problems = { voucherDate: !h.voucherDate && t('gl.v.date'), narration: h.narration.trim().length < 3 && t('gl.v.narration'), autoReverseOn: h.kind === 'ACCRUAL' && !h.autoReverseOn && t('gl.v.date'), ...lineProblems(t, lines, { balanced: submit }) };
    if (!check(setError, problems, (n) => t('masters.v.summary', { n }))) return;
    setSaving(submit ? 'submit' : 'draft');
    const payload = { voucherType: h.voucherType, voucherDate: h.voucherDate, narration: h.narration, ...(h.kind === 'ACCRUAL' ? { autoReverseOn: h.autoReverseOn } : {}), lines: body.lines };
    // a draft made by an earlier try whose sending failed is changed, not made twice
    const target = id ?? made.current?.id;
    const x = await run(async () => {
      const saved = target ? await gl.update(target, { ...payload, version: target === id ? h.version : made.current.version }) : await gl.create({ ...payload, kind: h.kind });
      if (!id) made.current = { id: saved.id, version: saved.version };
      if (submit) await gl.act(saved.id, 'submit'); return saved;
    }, submit ? t('jn.submitted') : t('jn.saved'));
    setSaving(null);
    if (x) navigateTo(`/finance/journals?id=${x.id}`);
  };
  const setLine = (i) => (l) => setLines(lines.map((x, k) => (k === i ? l : x)));
  return (
    <section className="fin-masters fin-view" aria-labelledby="je-h" data-testid="gl-entry">
      <PageHeader id="je-h" title={id ? `${t('jn.entry')} · ${existing.data?.docNo ?? ''}` : t('jn.entry')} subtitle={t('jn.entryIntro')} meta={<Link to="/finance/journals">{t('jn.title')}</Link>} />
      <form onFocusCapture={revealEntryField} onInput={revealEntryField} onSubmit={(e) => { e.preventDefault(); save(false); }} noValidate aria-labelledby="je-h">
        <FormErrors error={error?.form || error?.fields ? { ...error, form: `${error.form ?? ''}${error.correlationId ? ` (${error.correlationId})` : ''}` } : null} labels={labels} testid="gl-entry-errors"
          action={error?.status === 409 && id ? <button type="button" className="btn" onClick={reload} data-testid="gl-entry-reload">{t('masters.reload')}</button> : null} />
        <div className="mdm-panel form-grid">
          <Field label={t('jn.kind')} name="kind" error={E}><select className="fin-control" name="kind" value={h.kind} onChange={(e) => setH({ ...h, kind: e.target.value, voucherType: e.target.value === 'OPENING' ? 'OB' : (h.voucherType === 'OB' ? 'JV' : h.voucherType) })} disabled={Boolean(id)} data-testid="gl-kind">{o.kinds.map((k) => <option key={k.code} value={k.code}>{t(`kind.${k.code}`)}</option>)}</select></Field>
          <Field label={t('jn.type')} name="voucherType" error={E}><select className="fin-control" name="voucherType" value={h.voucherType} onChange={(e) => setH({ ...h, voucherType: e.target.value })} disabled={h.kind === 'OPENING'} data-testid="gl-type">{o.voucherTypes.filter((v) => (h.kind === 'OPENING' ? v.code === 'OB' : v.code !== 'OB')).map((v) => <option key={v.code} value={v.code}>{t(`vt.${v.code}`)}</option>)}</select></Field>
          <Field label={t('jn.date')} name="voucherDate" error={E}><input className="fin-control" name="voucherDate" type="date" value={h.voucherDate} onChange={(e) => setH({ ...h, voucherDate: e.target.value })} data-testid="gl-date" /></Field>
          {h.kind === 'ACCRUAL' && <Field label={t('jn.autoReverse')} name="autoReverseOn" error={E}><input className="fin-control" name="autoReverseOn" type="date" value={h.autoReverseOn} onChange={(e) => setH({ ...h, autoReverseOn: e.target.value })} data-testid="gl-auto-reverse" /></Field>}
          <Field label={t('jn.narration')} name="narration" error={E}><input className="fin-control" name="narration" value={h.narration} onChange={(e) => setH({ ...h, narration: e.target.value })} maxLength={500} data-testid="gl-narration" /></Field>
        </div>
        <p className="muted">{t('jn.cfoNote', { limit: new Intl.NumberFormat('en-IN').format(o.cfoLimit) })}</p>
        {lines.map((l, i) => <LineEditor key={i} i={i} line={l} set={setLine(i)} remove={() => setLines(lines.filter((_, k) => k !== i))} opt={o} errors={fields} canRemove={lines.length > 2} opening={h.kind === 'OPENING'} />)}
        <div className="actions-row"><button type="button" className="btn fin-control" onClick={() => setLines([...lines, blank()])} data-testid="gl-add-line">{t('jn.addLine')}</button></div>
        {fields.lines && <p className="field-error" id="lines" tabIndex={-1} data-testid="gl-lines-error">{fields.lines}</p>}
        <div className="ff-actionbar" data-testid="gl-totals">
          <span>{t('jn.debit')} <strong data-testid="gl-total-debit">{money(dr / 100)}</strong></span>
          <span>{t('jn.credit')} <strong data-testid="gl-total-credit">{money(cr / 100)}</strong></span>
          <span data-testid="gl-balance-state" data-balanced={dr === cr && dr > 0 ? 'yes' : 'no'}>{dr === cr && dr > 0 ? t('jn.balanced') : `${t('jn.notBalanced')} · ${t('jn.difference')} ${money(Math.abs(dr - cr) / 100)}`}</span>
          <button type="submit" className="btn fin-control" disabled={busy} aria-busy={saving === 'draft' || undefined} data-testid="gl-save">{saving === 'draft' ? t('gl.saving') : t('jn.saveDraft')}</button>
          <button type="button" className="btn btn-primary fin-control" disabled={busy || dr !== cr || dr === 0} aria-busy={saving === 'submit' || undefined} onClick={() => save(true)} data-testid="gl-save-submit">{saving === 'submit' ? t('gl.saving') : t('jn.saveSubmit')}</button>
        </div>
      </form>
    </section>
  );
}
