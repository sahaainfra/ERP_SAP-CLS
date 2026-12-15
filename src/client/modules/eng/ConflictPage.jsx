import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { labelIn, useLang, useT } from '../../platform/i18n/index.js';
import { settle, useOffline } from '../../platform/offline/engine.js';
import { useCommands, useOffActions } from '../../platform/offline/api.js';
import { Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Conflict Resolution (Mobile, part 04.15, FR-06): a change made offline met a record that was changed on the server meanwhile. Side by side, for every field that both sides changed: what it was when you went
// offline, what you wrote and what the server holds now. Keep mine, keep the server's, or choose field by field. Nothing is overwritten until you decide.
// The report covers the signed-in person's own conflicts in this company (the server never lists another person's); it is decided with a connection.
const LIMIT = 50;

function Conflict({ c, title, online, onDone }) {
  const t = useT('eng');
  const act = useOffActions();
  const [pick, setPick] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const fields = c.conflict.fields;
  const show = (v) => (v === null || v === undefined || v === '' ? t('conflict.empty') : String(v));
  const decide = async (choice, fieldsMap = {}) => {
    setError(null); setBusy(true);
    try {
      await act.resolve.mutateAsync({ id: c.id, choice, fields: fieldsMap });
      await settle(c.commandId);
      onDone({ title, choice });
    } catch (e) {
      // decided meanwhile (another window, a retry after a lost answer): the list is read again and shows the outcome
      if (e?.status === 409 || e?.status === 404) { await settle(c.commandId); onDone({ title, choice: null }); return; }
      setError(errorInfo(e));
    } finally { setBusy(false); }
  };
  const chosen = Object.fromEntries(fields.map((f) => [f.key, pick[f.key] ?? '']));
  const picked = fields.filter((f) => chosen[f.key]).length;
  const ready = picked === fields.length;
  const hintId = `cf-hint-${c.id}`;
  const disabled = busy || act.resolve.isPending || !online;
  return (
    <article className="card conflict" data-testid="conflict" aria-labelledby={`cf-title-${c.id}`}>
      <h2 id={`cf-title-${c.id}`}>{title}</h2>
      <p className="muted small">{t('conflict.capturedTheServerRecord', { clientCreatedAt: formatDateTime(c.clientCreatedAt), serverVersion: c.conflict.serverVersion ?? '', baseVersion: c.conflict.baseVersion ?? '' })}.</p>
      {fields.map((f) => (
        <fieldset key={f.key} className="conflict-field" data-testid={`cf-${f.key}`}>
          <legend>{f.label}</legend>
          <p className="muted small">{t('conflict.whenYouWentOffline')}{' '}<span data-testid={`cf-${f.key}-base`}>{show(f.base)}</span></p>
          <label className="choice"><input type="radio" name={`${c.id}-${f.key}`} checked={pick[f.key] === 'mine'} disabled={disabled} onChange={() => setPick({ ...pick, [f.key]: 'mine' })} /> <span>{t('conflict.mine')}{' '}<strong data-testid={`cf-${f.key}-mine`}>{show(f.mine)}</strong></span></label>
          <label className="choice"><input type="radio" name={`${c.id}-${f.key}`} checked={pick[f.key] === 'server'} disabled={disabled} onChange={() => setPick({ ...pick, [f.key]: 'server' })} /> <span>{t('conflict.server')}{' '}<strong data-testid={`cf-${f.key}-server`}>{show(f.server)}</strong></span></label>
        </fieldset>
      ))}
      {Object.keys(c.conflict.otherChanges ?? {}).length > 0 && <p className="muted small">{t('conflict.yourOtherChangesDo', { v: Object.keys(c.conflict.otherChanges).join(', ') })}</p>}
      {error && <p className="field-error" role="alert" data-testid="cf-error">{error.form}{error.correlationId ? t('engDetail.correlation', { a: error.correlationId }) : ''}</p>}
      <p className="muted small" id={hintId} data-testid="cf-progress">{t('conflict.chosen', { picked, total: fields.length })}</p>
      <div className="actions">
        <button type="button" className="btn btn-primary btn-large" disabled={disabled} onClick={() => decide('MINE')} data-testid="cf-mine"><Truncate text={t('conflict.keepMine')} /></button>
        <button type="button" className="btn btn-large" disabled={disabled} onClick={() => decide('SERVER')} data-testid="cf-server"><Truncate text={t('conflict.keepTheServerS')} /></button>
        <button type="button" className="btn btn-large" disabled={disabled || !ready} aria-describedby={hintId} onClick={() => decide('MERGE', chosen)} data-testid="cf-merge"><Truncate text={busy ? t('conflict.saving') : t('conflict.useMyChoices')} /></button>
      </div>
    </article>
  );
}

export default function ConflictPage() {
  const t = useT('eng');
  usePageTitle(t('conflict.conflictResolution'));
  const language = useLang();
  const off = useOffline();
  const q = useCommands({ status: 'CONFLICT', limit: LIMIT });
  const [done, setDone] = useState(null);
  const noticeRef = useRef(null);
  useEffect(() => { if (done) noticeRef.current?.focus(); }, [done]);
  if (q.isError && q.error?.status === 403) return <NoPermission what={t('engWhat.yourConflicts')} permission="" />;
  const rows = q.data?.rows ?? [];
  const total = q.data?.total ?? rows.length;
  const resolved = q.data?.counts?.RESOLVED ?? 0;
  const local = off.queue.filter((c) => c.status === 'CONFLICT').length;
  // the person reads the name of the form, not its code (a command sent without a label of its own)
  const titleOf = (c) => c.label ?? (off.forms.find((f) => f.code === c.type) ? labelIn(off.forms.find((f) => f.code === c.type), language) : c.type);
  const offline = !off.online;
  return (
    <section aria-labelledby="cr-title" className="conflicts eng-workspace" data-testid="conflicts">
      <PageHeader id="cr-title" title={t('conflict.conflictResolution')} subtitle={t('conflict.theseChangesWereMade')} />
      <p className="muted small" data-testid="cr-scope">{t('conflict.scope')}</p>
      {done && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="cr-done">{done.choice ? t(`conflict.done.${done.choice}`, { title: done.title }) : t('conflict.doneElsewhere', { title: done.title })}</p>}
      {offline && <p role="status" className="notice" data-testid="cr-offline">{t('conflict.offline', { local })}</p>}
      {q.isPending && !offline && <Skeleton label={t('conflict.loadingTheConflicts')} />}
      {q.isError && !offline && <ErrorState error={q.error} onRetry={q.refetch} />}
      {q.data && (
        <KpiRow label={t('conflict.totals')} testid="cr-totals">
          <KpiTile kind="count" label={t('conflict.waiting')} value={total} tone={total ? 'warning' : 'success'} valueTestid="cr-total-waiting" />
          <KpiTile kind="count" label={t('conflict.resolved')} value={resolved} valueTestid="cr-total-resolved" />
        </KpiRow>
      )}
      {q.data && total > rows.length && <p className="muted small" role="status" data-testid="cr-more">{t('conflict.showingFirst', { shown: rows.length, total })}</p>}
      {q.data && rows.length === 0 && <EmptyState title={t('conflict.noConflicts')} message={t('engMessage.everythingYouSentWasSavedWithout')} action={{ label: t('conflict.openSync'), onClick: () => navigateTo('/field/sync') }} />}
      {rows.map((c) => <Conflict key={c.id} c={c} title={titleOf(c)} online={!offline} onDone={(d) => { setDone(d); q.refetch(); }} />)}
      {rows.length > 0 && <p className="muted small"><Link to="/field/sync"><Truncate text={t('conflict.openSync')} /></Link></p>}
    </section>
  );
}
