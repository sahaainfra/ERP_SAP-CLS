import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { DUP_STATUS, mdm } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Duplicate Candidates (Administration, part 06.01, FR-02): the pairs of records that look alike (same PAN, GSTIN or mobile, or a similar name), highest score first. Compare shows the two side by side, field by field, with the
// differences marked; the person chooses which record survives and asks for the merge (approved by the steward, and the accounts manager for vendors and clients), or says they are different. A merge never deletes: the merged
// record stays and refers to the survivor (BR-01).
export default function DuplicatesPage() {
  const t = useT('mdm');
  usePageTitle(t('duplicates.duplicateCandidates'));
  const qc = useQueryClient();
  const [f, setF] = useState(() => ({ type: new URLSearchParams(window.location.search).get('type') ?? 'PARTNER', status: 'OPEN', minScore: '' }));
  const q = useQuery({ queryKey: ['mdm', 'dups', f], queryFn: () => mdm.duplicates(f), retry: false, placeholderData: (p) => p });
  const [pair, setPair] = useState(null);
  const [survivor, setSurvivor] = useState('a');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const dlg = useRef(null);
  const [busy, setBusy] = useState('');
  const [justification, setJustification] = useState('');
  const [reason, setReason] = useState('');
  const [dismissing, setDismissing] = useState(false);
  const [scoreInput, setScoreInput] = useState('');
  const invalidScore = scoreInput !== '' && (!Number.isInteger(Number(scoreInput)) || Number(scoreInput) < 0 || Number(scoreInput) > 100);
  if (q.error?.status === 403) return <NoPermission what="the duplicates report" permission="mdm.governance.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('duplicates.loadingTheDuplicateCandidates')} rows={4} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, ...p }));
  const refresh = () => qc.invalidateQueries({ queryKey: ['mdm'] });
  const openPair = (p) => { setJustification(''); setReason(''); setDismissing(false); setPair(p); setSurvivor(p.a.dqScore >= p.b.dqScore ? 'a' : 'b'); setError(null); setNote(null); dlg.current?.showModal(); };
  const scan = async () => {
    if (busy) return;
    setBusy('scan'); setNote(null); setError(null);
    try {
      const result = await mdm.scan(f.type);
      setNote(t('duplicates.scanResult', { found: result.found }));
      await refresh();
    } catch (e) { setError(errorInfo(e)); }
    finally { setBusy(''); }
  };
  const decide = async (e) => {
    e.preventDefault();
    if (busy || !pair || (dismissing ? reason.trim().length < 5 : justification.trim().length < 10)) return;
    setBusy('decision'); setError(null);
    try {
      if (dismissing) {
        await mdm.dismiss(pair.id, reason.trim());
        setNote(t('duplicates.dismissed'));
      } else {
        const keep = pair[survivor];
        const drop = pair[survivor === 'a' ? 'b' : 'a'];
        const result = await mdm.merge({ candidateId: pair.id, type: pair.masterType, fromId: drop.id, toId: keep.id, justification: justification.trim() });
        setNote(t('duplicates.mergeRequested', { from: drop.code, to: keep.code, id: result.changeRequestId }));
      }
      dlg.current?.close();
      await refresh();
    } catch (err) {
      setError(errorInfo(err));
      if (err.status === 409) await refresh();
    } finally { setBusy(''); }
  };
  return (
    <section aria-labelledby="mdu-title" data-testid="mdm-duplicates">
      <PageHeader id="mdu-title" title={t('duplicates.duplicateCandidates')} actions={<>{d.canMerge && <button type="button" className="btn" disabled={Boolean(busy)} onClick={scan} data-testid="mdu-scan">{t(busy === 'scan' ? 'duplicates.scanning' : 'duplicates.scanNow')}</button>}</>} subtitle={t('duplicates.anIdenticalPanOr')} />
      <form className="srch-form" aria-label={t('duplicates.filterTheCandidates')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('duplicates.status')} name="status" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="mdu-status"><option value="">{t('duplicates.all')}</option>{Object.entries(DUP_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={t('duplicates.scoreAtLeast')} name="minScore" error={null}><input type="number" min="0" max="100" value={scoreInput} aria-invalid={invalidScore} aria-describedby={invalidScore ? 'mdu-score-hint' : undefined} onChange={(e) => {
          setScoreInput(e.target.value);
          if (e.target.validity.valid) set({ minScore: e.target.value });
        }} /></Field>
        {invalidScore && <p id="mdu-score-hint" role="status">{t('duplicates.scoreRange')}</p>}
      </form>
      {note && <p role="status" className="mdm-banner" data-testid="mdu-note">{note}</p>}
      {error?.form && !pair && <p className="field-error" role="alert">{error.form}</p>}
      {d.rows.length === 0 ? <EmptyState title={t('duplicates.noCandidate')} message="No pair of records looks alike. The hourly scan and every new record are checked." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('duplicates.duplicateCandidates2')}><table className="grid"><thead><tr><th className="num">{t('duplicates.score')}</th><th>{t('duplicates.record')}</th><th>{t('duplicates.looksLike')}</th><th>{t('duplicates.why')}</th><th>{t('duplicates.status')}</th><th><span className="sr-only">{t('duplicates.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((p) => (
            <tr key={p.id} data-testid="mdu-row">
              <td className="num" data-label="Score"><span className={`mdm-score mdm-score-${p.score >= 95 ? 'error' : 'warning'}`}>{p.score}</span></td>
              <th scope="row" data-label="Record">{p.a.code} {p.a.name}<div className="muted small">{p.a.status.toLowerCase()}</div></th>
              <td data-label="Looks like">{p.b.code} {p.b.name}<div className="muted small">{p.b.status.toLowerCase()}</div></td>
              <td data-label="Why">{p.rule}</td>
              <td data-label="Status"><StatusBadge status={DUP_STATUS[p.status][0]} label={DUP_STATUS[p.status][1]} />{p.resolution && <div className="muted small">{p.resolution}</div>}</td>
              <td><button type="button" className="btn btn-small btn-primary" disabled={Boolean(busy) || q.isPlaceholderData || invalidScore} onClick={() => openPair(p)} data-testid="mdu-compare">{t('duplicates.compare')}</button></td>
            </tr>))}</tbody></table></div>
      )}
      <dialog ref={dlg} onClose={() => { setPair(null); setError(null); }} onCancel={(e) => { if (busy) e.preventDefault(); }} className="dialog dialog-wide" aria-labelledby="mdu-cmp" data-testid="mdu-dialog">
        {pair && <form onSubmit={decide} aria-busy={Boolean(busy)}>
          <h2 id="mdu-cmp">{t('duplicates.compareAnd', { code: pair.a.code ?? '', code2: pair.b.code ?? '' })}</h2>
          {pair.status === 'OPEN' && <fieldset className="mdm-survivor" disabled={!d.canMerge || dismissing || Boolean(busy)}>
            <legend>{t('duplicates.recordToKeep')}</legend>
            {['a', 'b'].map(s => <label className="check" key={s}><input type="radio" name="survivor" checked={survivor === s} onChange={() => setSurvivor(s)} data-testid={`mdu-keep-${s}`} /> {t('duplicates.keep', { code: pair[s].code })}</label>)}
          </fieldset>}
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('duplicates.sideBySide')}><table className="grid mdm-cmp"><thead><tr><th>{t('duplicates.field')}</th><th scope="col">{pair.a.code}</th><th scope="col">{pair.b.code}</th></tr></thead>
            <tbody>
              <tr><th scope="row">{t('duplicates.qualityScore')}</th><td data-label={pair.a.code}>{pair.a.dqScore}</td><td data-label={pair.b.code}>{pair.b.dqScore}</td></tr>
              {pair.fields.map((x) => { const same = (pair.a.data[x.key] ?? '') === (pair.b.data[x.key] ?? ''); return <tr key={x.key} className={same ? '' : 'mdm-diff'} data-testid="mdu-field"><th scope="row">{x.label}{!same && <span className="sr-only">{' '}{t('duplicates.different')}</span>}</th><td data-label={pair.a.code}>{pair.a.data[x.key] ?? '—'}</td><td data-label={pair.b.code}>{pair.b.data[x.key] ?? '—'}</td></tr>; })}
            </tbody></table></div>
          {pair.status === 'OPEN' && d.canMerge ? <>
            {dismissing ? <Field label={t('duplicates.dismissReason')} name="reason" error={error}>
              <textarea autoFocus name="reason" rows="2" required minLength={5} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} disabled={Boolean(busy)} />
            </Field> : <>
              <p className="muted small">{t('duplicates.willBeMergedInto', { code: pair[survivor === 'a' ? 'b' : 'a'].code ?? '', code2: pair[survivor].code ?? '', code3: pair[survivor].code ?? '' })}.</p>
              <Field label={t('duplicates.justificationRequiredMin10')} name="justification" error={error}><textarea name="justification" rows="2" required minLength={10} maxLength={500} value={justification} onChange={e => setJustification(e.target.value)} disabled={Boolean(busy)} data-testid="mdu-why" /></Field>
            </>}
            {error?.form && <p className="field-error" role="alert" data-testid="mdu-error">{error.form}</p>}
            <div className="actions">
              <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => dlg.current?.close()}>{t('duplicates.cancel')}</button>
              {dismissing ? <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setDismissing(false); setError(null); }}>{t('duplicates.backToComparison')}</button>
                : <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setDismissing(true); setError(null); }} data-testid="mdu-different">{t('duplicates.notADuplicate')}</button>}
              <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || (dismissing ? reason.trim().length < 5 : justification.trim().length < 10)} data-testid={dismissing ? 'mdu-dismiss' : 'mdu-merge'}>
                {t(busy === 'decision' ? 'duplicates.saving' : dismissing ? 'duplicates.notADuplicate' : 'duplicates.askToMerge')}
              </button>
            </div>
          </> : <div className="actions"><button type="button" className="btn" onClick={() => dlg.current?.close()}>{t('duplicates.close')}</button></div>}
        </form>}
      </dialog>
    </section>
  );
}
