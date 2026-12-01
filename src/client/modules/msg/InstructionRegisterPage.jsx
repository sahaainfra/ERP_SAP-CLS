import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { INSTR_STATUS, PRIORITY, comm } from '../../platform/messages/Comm.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Instruction Register (part 05.04, section 7.3): the instructions a person sent (or all of them, for those who may see all): sender, recipients, acknowledgement percentage, overdue. A parameter panel, KPI tiles and a bar
// for each instruction, drill-down to the recipients and the message, CSV export that honours the filters, and cancel for the sender.
export default function InstructionRegisterPage() {
  const t = useT('msg');
  usePageTitle(t('instructionRegister.instructionRegister'));
  const qc = useQueryClient();
  const [f, setF] = useState({ view: 'sent', status: '', priority: '', overdue: '', q: '', from: '', to: '' });
  const [open, setOpen] = useState(null);
  const [error, setError] = useState(null);
  const q = useQuery({ queryKey: ['comm', 'register', f], queryFn: () => comm.instructions(f), retry: false, placeholderData: (p) => p });
  const detail = useQuery({ queryKey: ['comm', 'instruction', open], queryFn: () => comm.instruction(open), enabled: Boolean(open), retry: false });
  if (q.error?.status === 403) return <NoPermission what="the instruction register" permission="msg.instruction.send" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('instructionRegister.loadingTheRegister')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const exportCsv = async () => { const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(); const res = await fetch(`/api/v1/msg/instructions/export?${qs}`, { headers: authHeaders() }); const url = URL.createObjectURL(await res.blob()); Object.assign(document.createElement('a'), { href: url, download: 'instruction-register.csv' }).click(); URL.revokeObjectURL(url); };
  const cancel = async (r) => { const why = window.prompt('Why is this instruction being cancelled?') ?? ''; if (why.trim().length < 5) return; try { await comm.cancelInstruction(r.id, why.trim()); qc.invalidateQueries({ queryKey: ['comm'] }); } catch (e) { setError(errorInfo(e)); } };
  return (
    <section aria-labelledby="ir-title" data-testid="instruction-register">
      <PageHeader id="ir-title" title={t('instructionRegister.instructionRegister')} />
      <form className="srch-form" role="search" aria-label={t('instructionRegister.filterTheRegister')} onSubmit={(e) => e.preventDefault()}>
        {d.canAll && <Field label={t('instructionRegister.show')} name="view" error={null}><select value={f.view} onChange={(e) => set({ view: e.target.value })} data-testid="ir-view"><option value="sent">{t('instructionRegister.sentByMe')}</option><option value="all">{t('instructionRegister.allInstructions')}</option></select></Field>}
        <Field label={t('instructionRegister.status')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="ir-status"><option value="">{t('instructionRegister.any')}</option>{Object.entries(INSTR_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('instructionRegister.priority')} name="priority" error={null}><select value={f.priority} onChange={(e) => set({ priority: e.target.value })}><option value="">{t('instructionRegister.any')}</option>{Object.entries(PRIORITY).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('instructionRegister.overdueOnly')} name="overdue" error={null}><select value={f.overdue} onChange={(e) => set({ overdue: e.target.value })} data-testid="ir-overdue"><option value="">{t('instructionRegister.no')}</option><option value="1">{t('instructionRegister.yes')}</option></select></Field>
        <Field label={t('instructionRegister.search')} name="q" error={null}><input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} data-testid="ir-q" /></Field>
        <Field label={t('instructionRegister.from')} name="from" error={null}><input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label={t('instructionRegister.to')} name="to" error={null}><input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
        <button type="button" className="btn" onClick={exportCsv} data-testid="ir-export">{t('instructionRegister.exportCsv')}</button>
      </form>
      <div className="cc-tiles" role="group" aria-label={t('instructionRegister.totals')}>
        {[['Instructions', d.summary.total], ['Open', d.summary.open], ['Escalated', d.summary.escalated], ['Overdue', d.summary.overdue], ['Average acknowledged', `${d.summary.percent}%`]].map(([l, v]) => <div key={l} className="cc-tile" data-testid={`ir-sum-${l.split(' ')[0].toLowerCase()}`}><span className="cc-value num">{v}</span><span className="cc-label">{l}</span></div>)}
      </div>
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      {d.rows.length === 0 ? <EmptyState title={t('instructionRegister.noInstructionMatches')} message="Mark a message of yours as an instruction in Messages, or change the filters." action={<button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/messages')}>{t('instructionRegister.openMessages')}</button>} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('instructionRegister.instructions')}><table className="grid"><thead><tr><th>{t('instructionRegister.instruction')}</th><th>{t('instructionRegister.sender')}</th><th>{t('instructionRegister.conversation')}</th><th>{t('instructionRegister.priority')}</th><th>{t('instructionRegister.due')}</th><th>{t('instructionRegister.status')}</th><th>{t('instructionRegister.acknowledged')}</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.id} className={r.overdue ? 'is-overdue' : ''} data-testid="ir-row">
              <th scope="row" data-label="Instruction"><button type="button" className="link-button" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id} data-testid="ir-open">{r.title}</button></th>
              <td data-label="Sender">{r.sender.name}</td><td data-label="Conversation">{r.conversation}</td>
              <td data-label="Priority"><StatusBadge status={PRIORITY[r.priority][0]} label={PRIORITY[r.priority][1]} /></td>
              <td data-label="Due">{r.dueAt ? formatDateTime(r.dueAt) : '—'}{r.overdue ? " " + t('instructionRegister.overdue') : ''}</td>
              <td data-label="Status"><StatusBadge status={INSTR_STATUS[r.status][0]} label={INSTR_STATUS[r.status][1]} /></td>
              <td data-label="Acknowledged"><span className="cc-bar" role="img" aria-label={`${r.percent} percent`}><i style={{ width: `${r.percent}%` }} /></span> {r.acknowledged}{' '}{t('instructionRegister.of', { total: r.total ?? '' })} ({r.percent}%)</td>
            </tr>))}</tbody></table></div>
      )}
      {open && (
        <section className="card" aria-label={t('instructionRegister.instructionDetails')} data-testid="ir-detail">
          {detail.isPending ? <Skeleton label={t('instructionRegister.loading')} rows={2} /> : detail.isError ? <ErrorState error={detail.error} onRetry={detail.refetch} /> : (
            <>
              <h2>{detail.data.title}</h2><p className="muted">{detail.data.excerpt}</p>
              {detail.data.cancelReason && <p className="muted">{t('instructionRegister.cancelled', { cancelReason: detail.data.cancelReason ?? '' })}</p>}
              {detail.data.recipients && <div className="table-wrap" tabIndex={0} role="region" aria-label={t('instructionRegister.recipients')}><table className="grid"><thead><tr><th>{t('instructionRegister.person')}</th><th>{t('instructionRegister.acknowledged')}</th><th>{t('instructionRegister.answer')}</th></tr></thead><tbody>{detail.data.recipients.map((r) => <tr key={r.username} data-testid="ir-recipient"><th scope="row" data-label="Person">{r.name}</th><td data-label="Acknowledged">{r.acknowledgedAt ? formatDateTime(r.acknowledgedAt) : t('instructionRegister.notYet')}</td><td data-label="Answer">{r.response ?? '—'}</td></tr>)}</tbody></table></div>}
              <div className="actions"><button type="button" className="btn" onClick={() => navigateTo(`/collab/messages?c=${detail.data.conversationId}&m=${detail.data.messageId}`)}>{t('instructionRegister.openTheMessage')}</button>{['OPEN', 'ESCALATED'].includes(detail.data.status) && <button type="button" className="btn" onClick={() => cancel(detail.data)} data-testid="ir-cancel">{t('instructionRegister.cancelTheInstruction')}</button>}</div>
            </>
          )}
        </section>
      )}
    </section>
  );
}
