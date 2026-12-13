import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authHeaders } from '../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { useT } from '../../platform/i18n/index.js';
import { Field } from '../core/pages/ui.jsx';
import { useGlRunner } from '../fin/JournalsPage.jsx';
import { check } from '../fin/masterParts.jsx';
import { dateOk, istToday, summary } from '../fin/pageParts.jsx';
import { post } from './common.js';

// Shared by the closeout pages (P702–P708): the role's grants, the checks every form repeats, an action that refreshes the closeout queries after
// it worked, and the client's signature of a certificate or a handover (who signed, when, and the signed copy, uploaded once and kept for a retry).
const transport = browserTransport(authHeaders);
export const holds = (session, p) => Boolean(session.data?.permissions?.includes(p));
export const len = (v, min, max) => { const n = String(v ?? '').trim().length; return n >= min && n <= max; };
/** A server message for one field, moved to the field the page draws (a row's note or witness carries the row's id). */
export const moved = (error, map) => (error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [map[k] ?? k, v])) } : error);
/** A refusal without a field (409: a code, a tag or a whole-project handover already there) put at the field it is about. */
export const atField = (error, status, name) => (error?.status === status && !error.fields ? { ...error, fields: { [name]: error.form } } : error);

/** One action of a page: the shared runner (error, busy, note) and the closeout queries refreshed after it worked. */
export function useAct() {
  const cache = useQueryClient(); const r = useGlRunner();
  const go = async (fn, done) => { const x = await r.run(fn, done); if (x != null) await cache.invalidateQueries({ queryKey: ['close'] }); return x; };
  const reload = () => { r.setError(null); return cache.invalidateQueries({ queryKey: ['close'] }); };
  return { ...r, go, reload };
}

const EMPTY = { signatory: '', signedOn: '', file: null };
const ACCEPT = /^(application\/pdf|image\/)/;
/**
 * The client's signature: `path` is the API call that records it (…/client-sign), `entity` and `entityId` the record the signed copy is filed
 * against. The checks are the server's (a signatory of 2 to 120 characters, a day that has come, a signed copy); the copy is uploaded first and
 * its id kept, so a refusal of the signature does not upload it again. `phase` says what runs (upload, then sign).
 */
export function useSign({ t, path, entity, entityId, onDone }) {
  const tf = useT('fin'); const act = useAct(); const [v, setV] = useState(EMPTY); const [phase, setPhase] = useState(null);
  const stored = useRef(null);
  const set = (k, x) => setV((s) => ({ ...s, [k]: x }));
  const submit = async (e) => {
    e.preventDefault();
    const today = istToday();
    const problems = {
      signatory: !len(v.signatory, 2, 120) && t('sign.v.signatory'),
      signedOn: (!dateOk(v.signedOn) && t('sign.v.signedOn')) || (v.signedOn > today && t('sign.v.future', { today })),
      file: (!v.file && t('sign.v.file')) || (v.file && !ACCEPT.test(v.file.type || '') && t('sign.v.fileType')),
    };
    if (!check(act.setError, problems, summary(tf))) return;
    const key = `${v.file.name}|${v.file.size}|${v.file.lastModified}`;
    const done = await act.go(async () => {
      if (stored.current?.key !== key) {
        setPhase('upload');
        try { stored.current = { key, id: (await uploadFile(v.file, { transport, entity, entityId })).id }; } catch (err) { throw Object.assign(err instanceof Error ? err : new Error(String(err)), { details: [{ field: 'file', message: t('sign.v.upload') }] }); }
      }
      setPhase('sign');
      return post(path, { signatory: v.signatory.trim(), signedOn: v.signedOn, fileId: stored.current.id });
    });
    setPhase(null);
    if (done) { setV(EMPTY); stored.current = null; onDone?.(done); return; }
    // the server's names: fileId is the signed copy; the readiness blockers are already in the message
    act.setError((er) => { const m = moved(er, { fileId: 'file' }); if (m?.fields) { const { readiness, ...rest } = m.fields; return { ...m, fields: Object.keys(rest).length ? rest : null, ready: readiness != null }; } return m; });
  };
  return { ...act, v, set, phase, submit };
}
/** The three fields of the client's signature; the page draws the form around them (its id prefix keeps the test ids of each page). */
export function SignFields({ t, s, prefix }) {
  const today = istToday();
  return <>
    <Field name="signatory" label={t('f.signatory')} error={s.error} hint={t('sign.u.signatory')}><input id={`${prefix}-signatory`} name="signatory" maxLength={120} autoComplete="off" value={s.v.signatory} onChange={(e) => s.set('signatory', e.target.value)} data-testid={`${prefix}-signatory`} /></Field>
    <Field name="signedOn" label={t('f.signedOn')} error={s.error} hint={t('sign.u.signedOn', { today })}><input id={`${prefix}-date`} name="signedOn" type="date" max={today} value={s.v.signedOn} onChange={(e) => s.set('signedOn', e.target.value)} data-testid={`${prefix}-date`} /></Field>
    <Field name="file" label={t('f.signedCopy')} error={s.error} hint={s.v.file ? t('sign.u.chosen', { name: s.v.file.name }) : t('sign.u.file')}><input id={`${prefix}-file`} name="file" type="file" accept=".pdf,image/*" onChange={(e) => s.set('file', e.target.files?.[0] ?? null)} data-testid={`${prefix}-file`} /></Field>
    {s.phase && <p role="status" className="muted" data-testid={`${prefix}-phase`}>{s.phase === 'upload' ? t('sign.uploading') : t('sign.signing')}</p>}
  </>;
}
