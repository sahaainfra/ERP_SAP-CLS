import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useDocConfig, useProposeDocConfig } from '../../platform/documents/api.js';
import { Field, Link, can, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { LEVELS, RETENTION } from './documents-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Document Types & Folder Templates (part 04.10, section 7.4): the types with their approval chain, retention and default confidentiality, and the folder templates a project starts from.
// A change goes through approval (maker-checker) before it takes effect; only one change can wait at a time.
const lines = (nodes, depth = 0) => nodes.flatMap((n) => [`${'  '.repeat(depth)}${n.name}`, ...(n.children ? lines(n.children, depth + 1) : [])]);
const toText = (nodes) => lines(nodes).join('\n');
function fromText(text) {
  const root = [];
  const stack = [{ depth: -1, kids: root }];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const depth = Math.floor((line.length - line.trimStart().length) / 2);
    const node = { name: line.trim(), kids: [] };
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth) stack.pop();
    stack[stack.length - 1].kids.push(node);
    stack.push({ depth, kids: node.kids });
  }
  const clean = (ns) => ns.map((n) => ({ name: n.name, ...(n.kids.length ? { children: clean(n.kids) } : {}) }));
  return clean(root);
}

export default function DocumentTypesPage({ session }) {
  const tt = useT('eng');
  const levelsLabels = useEngLabels(LEVELS);
  const retentionLabels = useEngLabels(RETENTION);
  usePageTitle(tt('documentTypes.documentTypes2'));
  const q = useDocConfig();
  const propose = useProposeDocConfig();
  const [types, setTypes] = useState(null);
  const [tpl, setTpl] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (q.data && !types) {
      setTypes(q.data.types.map((t) => ({ ...t })));
      setTpl(q.data.templates.map((t) => ({ code: t.code, name: t.name, text: toText(t.tree) })));
    }
  }, [q.data, types]);
  if (!can(session, 'doc.config.view')) return <NoPermission />;
  if (q.isLoading || !types) return q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : <Skeleton />;
  const c = q.data;
  const locked = !c.canEdit || propose.isPending || Boolean(c.pendingBatch);
  const changed = types.some((type, i) => Object.keys(type).some(k => type[k] !== c.types[i]?.[k])) ||
    tpl.some((folder, i) => folder.name !== c.templates[i]?.name || folder.text !== toText(c.templates[i]?.tree ?? []));
  const setT = (i, p) => setTypes((a) => a.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const send = (e) => {
    e.preventDefault();
    if (locked || !changed) return;
    setError(null);
    propose.mutate({
      types: types.map((t, i) => ({ code: t.code, name: t.name, requiresReview: Boolean(t.requiresReview), reviewerRole: t.reviewerRole, approverRole: t.approverRole, hasValidity: Boolean(t.hasValidity), defaultConfidentiality: t.defaultConfidentiality, retentionClass: t.retentionClass, sortOrder: i + 1 })),
      templates: tpl.map((t) => ({ code: t.code, name: t.name, tree: fromText(t.text) })), reason,
    }, { onSuccess: () => { setSent(true); setReason(''); q.refetch(); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section className="eng-workspace" aria-labelledby="dt-title" data-testid="document-types">
      <PageHeader id="dt-title" title={tt('documentTypes.documentTypesFolderTemplates')} />
      {c.pendingBatch && <p role="status" className="notice" data-testid="doc-config-pending">{tt('documentTypes.aChangeIsWaiting', { by: c.pendingBatch.by ?? '' })}: {c.pendingBatch.reason}).{c.pendingBatch.instanceId ? <> <Link to={`/workflow/instance?id=${c.pendingBatch.instanceId}`}><Truncate text={tt('documentTypes.openTheApproval')} /></Link></> : null}</p>}
      {sent && <p role="status" className="notice">{tt('documentTypes.sentForApprovalThe')}</p>}
      <form className="form-grid" onSubmit={send} aria-label={tt('documentTypes.changeTheDocumentConfiguration')}>
        <h2><Truncate text={tt('documentTypes.documentTypes')} lines={2} /></h2>
        {types.length === 0 && <EmptyState title={tt('documentTypes.noTypes')} message={tt('engMessage.noDocumentTypesAreSetUp')} />}
        <div className="table-wrap"><table className="data-table" data-testid="type-table">
          <thead><tr><th>{tt('documentTypes.code')}</th><th>{tt('documentTypes.name')}</th><th>{tt('documentTypes.review')}</th><th>{tt('documentTypes.reviewerRole')}</th><th>{tt('documentTypes.approver')}</th><th>{tt('documentTypes.validity')}</th><th>{tt('documentTypes.confidentiality')}</th><th>{tt('documentTypes.retention')}</th></tr></thead>
          <tbody>{types.map((t, i) => (
            <tr key={t.code}>
              <td data-label={tt('documentTypes.code')}>{t.code}</td>
              <td data-label={tt('documentTypes.name')}><input aria-label={tt('engDetail.name', { a: t.code })} value={t.name} disabled={locked} maxLength={80} onChange={(e) => setT(i, { name: e.target.value })} /></td>
              <td data-label={tt('documentTypes.review')}><input type="checkbox" aria-label={tt('engDetail.review', { a: t.code })} checked={Boolean(t.requiresReview)} disabled={locked} onChange={(e) => setT(i, { requiresReview: e.target.checked })} /></td>
              <td data-label={tt('documentTypes.reviewerRole')}><input aria-label={tt('engDetail.reviewer', { a: t.code })} value={t.reviewerRole} disabled={locked} onChange={(e) => setT(i, { reviewerRole: e.target.value.toUpperCase() })} /></td>
              <td data-label={tt('documentTypes.approver')}><select aria-label={tt('engDetail.approver', { a: t.code })} value={t.approverRole} disabled={locked} onChange={(e) => setT(i, { approverRole: e.target.value })}><option value="PM">{tt('documentTypes.projectManager')}</option><option value="QCMGR">{tt('documentTypes.qcManager')}</option></select></td>
              <td data-label={tt('documentTypes.validity')}><input type="checkbox" aria-label={tt('engDetail.validity', { a: t.code })} checked={Boolean(t.hasValidity)} disabled={locked} onChange={(e) => setT(i, { hasValidity: e.target.checked })} /></td>
              <td data-label={tt('documentTypes.confidentiality')}><select aria-label={tt('engDetail.confidential', { a: t.code })} value={t.defaultConfidentiality} disabled={locked} onChange={(e) => setT(i, { defaultConfidentiality: e.target.value })}>{Object.entries(levelsLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td data-label={tt('documentTypes.retention')}><select aria-label={tt('engDetail.retention', { a: t.code })} value={t.retentionClass} disabled={locked} onChange={(e) => setT(i, { retentionClass: e.target.value })}>{Object.entries(retentionLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
            </tr>))}</tbody></table></div>
        <h2><Truncate text={tt('documentTypes.folderTemplates')} lines={2} /></h2>
        <p className="muted">{tt('documentTypes.oneFolderOnEach')}</p>
        {tpl.map((t, i) => (
          <div key={t.code} className="card">
            <h3>{t.code}</h3>
            <Field label={tt('engDetail.name', { a: t.code })} name={`templates.${i}.name`} error={error}><input value={t.name} disabled={locked} onChange={(e) => setTpl((a) => a.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field>
            <Field label={tt('engDetail.folders', { a: t.code })} name={`templates.${i}.tree`} error={error}><textarea rows="8" value={t.text} disabled={locked} onChange={(e) => setTpl((a) => a.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} /></Field>
          </div>))}
        {c.canEdit && <>
          <Field label={tt('documentTypes.reasonForTheChange')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          {error?.form && <p role="alert" className="error">{error.form}{Object.entries(error.fields ?? {}).map(([key, message]) => <span key={key} className="field-error">{message}</span>)}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={locked || !changed || reason.trim().length < 5}><Truncate text={propose.isPending ? tt('workflowEditor.saving') : tt('documentTypes.sendForApproval')} /></button></ActionBar>
        </>}
      </form>
    </section>
  );
}
