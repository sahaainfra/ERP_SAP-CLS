import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useReasonCodes, useSaveReason } from '../../platform/protocol/api.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useUnsavedGuard, confirmLeave } from '../../platform/forms/guard.js';
import './ProtocolPages.css';
import { useOnline } from '../../platform/device/layout.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Reason Codes (part 04.04, section 7.5): the one list of reasons the ERP offers when someone cancels, rejects, returns, reverses, deviates or overrides. A company adds its
// own, and may switch a shared one off for itself; the dialogs of every module read this list.
export const ACTIONS = { cancel: 'alertRules.cancel', reject: 'mobileApprovals.reject', return: 'engChoice.ReturnForCorrection', reverse: 'engChoice.Reverse', deviate: 'engChoice.Deviate', override: 'engChoice.OverrideAControl' };

function Form({ initial, onDone, onCancel }) {
  const t = useT('eng');
  const actionsLabels = useEngLabels(ACTIONS);
  const save = useSaveReason();
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const online = useOnline();
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setError(null);
    save.mutate({ actionType: String(f.get('actionType')), code: String(f.get('code')).trim().toUpperCase(), label: String(f.get('label')), requiresEvidence: f.get('evidence') === 'on', needsText: f.get('text') === 'on', active: f.get('active') === 'on', sortOrder: Number(f.get('sort')), version: initial?.scope === 'company' ? initial.version : 0 },
      { onSuccess: (r) => onDone(r), onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <form onChange={() => setDirty(true)} className="form-grid card" onSubmit={submit} aria-label={initial ? t('engDetail.change', { a: initial.code }) : t('reasonCodes.newReasonCode')}>
      <h2>{initial ? t('engDetail.change', { a: initial.code }) : t('reasonCodes.newReasonCode')}</h2>
      <Field label={t('reasonCodes.forTheAction')} name="actionType" error={error}><select name="actionType" defaultValue={initial?.actionType ?? 'cancel'} disabled={Boolean(initial)}>{Object.entries(actionsLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {initial && <input type="hidden" name="actionType" value={initial.actionType} />}
      <Field label={t('reasonCodes.code')} name="code" error={error} hint={t('engHint.capitalLettersDigitsAndUnderscores')}><input name="code" required pattern="[A-Za-z][A-Za-z0-9_]{1,39}" defaultValue={initial?.code ?? ''} readOnly={Boolean(initial)} /></Field>
      <Field label={t('reasonCodes.whatThePersonReads')} name="label" error={error}><input name="label" required minLength={3} maxLength={120} defaultValue={initial?.label ?? ''} /></Field>
      <Field label={t('reasonCodes.order')} name="sort" error={error}><input name="sort" type="number" min="1" max="999" defaultValue={initial?.sortOrder ?? 100} /></Field>
      <label className="check"><input type="checkbox" name="evidence" defaultChecked={initial?.requiresEvidence} />{' '}{t('reasonCodes.evidenceMustBeAttached')}</label>
      <label className="check"><input type="checkbox" name="text" defaultChecked={initial?.needsText} />{' '}{t('reasonCodes.thePersonMustExplain')}</label>
      <label className="check"><input type="checkbox" name="active" defaultChecked={initial ? initial.active : true} />{' '}{t('reasonCodes.offeredInTheDialogs')}</label>
      {!online && <p role="status">{t('protocol.offlineDraft')}</p>}
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={!online || save.isPending} aria-busy={save.isPending}><Truncate text={t('reasonCodes.save')} /></button><button type="button" className="btn" onClick={onCancel}><Truncate text={t('reasonCodes.cancel')} /></button></ActionBar>
    </form>
  );
}

export default function ReasonCodesPage({ session }) {
  const t = useT('eng');
  const actionsLabels = useEngLabels(ACTIONS);
  const columns = useMemo(() => [
    { key: 'actionType', label: t('reasonCodes.action'), value: r => actionsLabels[r.actionType] },
    { key: 'code', label: t('reasonCodes.code') },
    { key: 'label', label: t('reasonCodes.reason') },
    { key: 'requiresEvidence', label: t('reasonCodes.needsEvidence'), type: 'yes/no' },
    { key: 'needsText', label: t('reasonCodes.needsWords'), type: 'yes/no' },
    { key: 'scope', label: t('reasonCodes.source'), value: r => t(r.scope === 'system' ? 'reasonCodes.shared' : 'reasonCodes.thisCompany') },
    { key: 'active', label: t('reasonCodes.offered'), type: 'status', order: ['true', 'false'], labels: { true: t('reasonCodes.yes'), false: t('reasonCodes.switchedOff') } },
  ], [t, actionsLabels]);
  usePageTitle(t('reasonCodes.reasonCodes'));
  const [action, setAction] = useState('');
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const list = useReasonCodes(true);
  const rows = useMemo(() => (list.data ?? []).filter((r) => !action || r.actionType === action), [list.data, action]);
  const manage = can(session, 'eng.pcs.manage');
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theReasonCodes')} permission="eng.pcs.view" />;
  return (
    <section className="protocol-page eng-workspace" aria-labelledby="rc-title" data-testid="reason-codes">
      <PageHeader id="rc-title" title={t('reasonCodes.reasonCodes')} subtitle={t('reasonCodes.theReasonsOfferedWhen')} />
      {notice && <p role="status" className="notice" data-testid="rc-notice">{notice}</p>}
      <div className="srch-tools">{manage && !editing && <button type="button" className="btn btn-primary" onClick={() => setEditing({})}><Truncate text={t('reasonCodes.newReasonCode')} /></button>}<Link to="/admin/controls"><Truncate text={t('reasonCodes.controlPoints')} /></Link></div>
      {editing && <Form key={JSON.stringify([editing.actionType, editing.code])} initial={editing.code ? editing : null} onCancel={() => setEditing(null)} onDone={(r) => { setEditing(null); setNotice(t('engMessage.codeSaved', { value: r.code })); }} />}
      <form className="srch-form" role="search" aria-label={t('reasonCodes.filterTheReasonCodes')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('reasonCodes.action')}</span><select value={action} onChange={(e) => setAction(e.target.value)}><option value="">{t('reasonCodes.allActions')}</option>{Object.entries(actionsLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </form>
      {list.isPending && <Skeleton label={t('reasonCodes.loadingTheReasonCodes')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('reasonCodes.theReasonCodesCould')} error={list.error} onRetry={() => list.refetch()} />}
      {list.data && (rows.length === 0 ? <EmptyState title={t('reasonCodes.noReasonCode')} message={t('engMessage.addOneForThisAction')} /> : (
        <PlainTable title={t('reasonCodes.reasonCodes2')} rows={rows} columns={columns} actions={t('reasonCodes.actions')}>
          {(r) => (
            <tr key={`${r.actionType}-${r.code}`} data-testid={`rc-row-${r.actionType}-${r.code}`}>
              <td data-label={t('reasonCodes.action')}>{actionsLabels[r.actionType]}</td><th scope="row" data-label={t('reasonCodes.code')}><code>{r.code}</code></th><td data-label={t('reasonCodes.reason')}><Truncate text={r.label} /></td>
              <td data-label={t('reasonCodes.needsEvidence')}>{r.requiresEvidence ? t('reasonCodes.yes') : t('reasonCodes.no')}</td><td data-label={t('reasonCodes.needsWords')}>{r.needsText ? t('reasonCodes.yes') : t('reasonCodes.no')}</td><td data-label={t('reasonCodes.source')}>{r.scope === 'system' ? t('reasonCodes.shared') : t('reasonCodes.thisCompany')}</td>
              <td data-label={t('reasonCodes.offered')}><StatusBadge status={r.active ? 'approved' : 'cancelled'} label={r.active ? t('reasonCodes.yes') : t('reasonCodes.switchedOff')} /></td>
              <td data-label={t('reasonCodes.actions')}>{manage && <button type="button" className="btn btn-small" onClick={() => { if (confirmLeave()) setEditing(r); }}>{t('reasonCodes.change')}<span className="sr-only"> {r.code}</span></button>}</td>
            </tr>)}
        </PlainTable>
      ))}
    </section>
  );
}
