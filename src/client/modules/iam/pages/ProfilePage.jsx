import WorkShortcut from '../../ui/WorkShortcut.jsx';
import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import '../iam.css';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, authHeaders } from '../../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../../platform/files/upload.js';
import { Field, Link, usePageTitle } from '../../core/pages/ui.jsx';
import { useMe } from '../api/index.js';
import { useUpdateMe } from '../api/users.js';
import { LANGUAGES, UserStatusChip, typeLabel } from '../components/userCommon.jsx';
import AppearancePanel from '../../ui/AppearancePanel.jsx';
import FormatPanel from '../../ui/FormatPanel.jsx';
import { useFeatureFlag } from '../../core/api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import { fieldId, useForm } from '../../../platform/forms/useForm.js';
import { ErrorSummary } from '../../../platform/forms/layout.jsx';
import { useUnsavedGuard } from '../../../platform/forms/guard.js';
import './ProfilePage.css';

const CHANNELS = [['email', 'Email'], ['sms', 'Text message'], ['whatsapp', 'WhatsApp'], ['inApp', 'In the application']];
const transport = browserTransport(authHeaders);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function useFileUrl(fileId) {
  return useQuery({ queryKey: ['iam', 'file-url', fileId], queryFn: async () => (await api.get(`/core/files/${fileId}/url`)).data.url, enabled: Boolean(fileId), staleTime: 4 * 60_000, retry: false });
}

/** A picture kept in the document service: choose it, it is scanned, then it becomes the photo or the signature on prints. */
function PictureField({ label, kind, userId, fileId, onChange, hint, busy }) {
  const t = useT('iam');
  const url = useFileUrl(fileId);
  const input = useRef(null);
  const [state, setState] = useState('');
  const [problem, setProblem] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const attach = async (file) => {
    if (state || busy || (!file && !pendingFile)) return;
    setProblem('');
    try {
      let stored = pendingFile;
      if (file) {
        setPendingFile(null);
        setState('Uploading...');
        stored = await uploadFile(file, { transport, entity: 'iam_user_profile', entityId: userId });
        setPendingFile(stored);
      }
      setState(t('feedback.scanning'));
      let status = stored.scanStatus;
      for (let i = 0; i < 40 && status === 'PENDING'; i += 1) {
        await wait(500);
        status = (await api.get(`/core/files/${stored.id}`)).data.scanStatus;
      }
      if (status === 'PENDING') throw new Error(t('feedback.slowScan'));
      if (status !== 'CLEAN') {
        setPendingFile(null);
        throw new Error(t('feedback.unsafe'));
      }
      setState(t('profile.saving'));
      await onChange(stored.id);
      setPendingFile(null);
    } catch (err) {
      setProblem(err.message);
    } finally {
      setState('');
      if (input.current) input.current.value = '';
    }
  };
  const remove = async () => {
    setProblem('');
    setPendingFile(null);
    setState(t('profile.saving'));
    try {
      await onChange(null);
    } catch (err) {
      setProblem(err.message);
    } finally {
      setState('');
    }
  };
  return (
    <div className="field" data-testid={`picture-${kind}`}>
      <span>{label}</span>
      {fileId && url.isError ? <QueryState query={url} what={label} permission={t('query.aSignedInAccount')} /> : fileId && url.data ? <img src={url.data} alt={t('profile.yourImage', { kind: t(kind === 'photo' ? 'detail.photo' : 'detail.signature') })} className="profile-picture" /> : <p className="muted">{fileId ? t('profile.loadingThePicture') : t('detail.emptyPicture', { kind: t(kind === 'photo' ? 'detail.photo' : 'detail.signature') })}</p>}
      <input disabled={Boolean(state) || busy} ref={input} type="file" accept={kind === 'photo' ? 'image/png,image/jpeg,image/webp' : 'image/png,image/jpeg'} aria-label={t('profile.chooseImage', { kind: t(kind === 'photo' ? 'detail.photo' : 'detail.signature') })} onChange={(e) => e.target.files?.[0] && attach(e.target.files[0])} />
      {fileId && <button type="button" className="btn btn-small" disabled={Boolean(state) || busy} onClick={remove}><Truncate text={t('profile.removeThe', { kind: t(kind === 'photo' ? 'detail.photo' : 'detail.signature') })} /></button>}
      <span className="muted small">{hint}</span>
      {state && <span role="status">{state}</span>}
      {problem && <span className="field-error" role="alert">{problem}</span>}
      {problem && pendingFile && <button type="button" className="btn" disabled={Boolean(state) || busy} onClick={() => attach(null)}><Truncate text={t('profile.retryAttachment')} /></button>}
    </div>
  );
}

function personalValues(user) {
  return {
    displayName: user.displayName ?? '',
    language: user.language ?? 'en',
    notifications: Object.fromEntries(CHANNELS.map(([key]) => [key, Boolean(user.preferences?.notifications?.[key])])),
  };
}

function personalChanges(base, draft) {
  const changes = {};
  if (base.displayName !== draft.displayName.trim()) changes.displayName = draft.displayName.trim();
  if (base.language !== draft.language) changes.language = draft.language;
  const notifications = Object.fromEntries(CHANNELS.filter(([key]) => base.notifications[key] !== draft.notifications[key])
    .map(([key]) => [key, draft.notifications[key]]));
  if (Object.keys(notifications).length) changes.preferences = { notifications };
  return changes;
}

function PersonalSettings({ user, refresh, patch, busy }) {
  const t = useT('iam');
  const form = useForm({ initial: personalValues(user) });
  const base = useRef(user);
  const [reviewed, setReviewed] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const { dirty, reset } = form;
  useUnsavedGuard(dirty);
  useEffect(() => {
    if (user.version === base.current.version) return;
    const current = personalValues(user);
    // A photo or signature update advances the version without changing the personal settings.
    if (dirty && JSON.stringify(current) !== JSON.stringify(personalValues(base.current))) return;
    base.current = user;
    if (!dirty) reset(current);
  }, [dirty, reset, user]);

  const submit = async e => {
    e.preventDefault();
    if (!dirty || busy || form.formError?.status === 409) return;
    if (!form.values.displayName.trim()) {
      form.setErrors({ displayName: t('profile.enterName') });
      form.setFormError({ form: t('profile.checkSettings') });
      return;
    }
    const changes = personalChanges(personalValues(base.current), form.values);
    if (!Object.keys(changes).length) {
      reset(personalValues(user));
      return;
    }
    try {
      const result = await patch(changes, t('feedback.profile'), base.current.version);
      base.current = { ...user, ...changes, ...result };
      reset(personalValues(base.current));
      setReviewed(false);
    } catch (err) {
      form.showServerError(err);
    }
  };

  const review = async () => {
    setReviewing(true);
    const latest = await refresh();
    setReviewing(false);
    if (latest.isError) {
      form.setFormError({ status: 409, form: latest.error.message });
      return;
    }
    const changes = personalChanges(personalValues(base.current), form.values);
    const current = personalValues(latest.data);
    base.current = latest.data;
    reset(current);
    if ('displayName' in changes) form.set('displayName', changes.displayName);
    if ('language' in changes) form.set('language', changes.language);
    for (const [key, value] of Object.entries(changes.preferences?.notifications ?? {})) form.set(`notifications.${key}`, value);
    setReviewed(true);
  };

  return (
    <form
      className="card"
      aria-labelledby="personal-title"
      noValidate
      onSubmit={submit}
    >
      <ErrorSummary errors={form.errors} formError={form.formError} labelOf={key => key === 'displayName' ? t('profile.fullName') : key} />
      {form.formError?.status === 409 && <button type="button" className="btn" disabled={busy || reviewing} onClick={review}><Truncate text={t('profile.review')} /></button>}
      {reviewed && <p role="status">{t('profile.reviewed')}</p>}
      <h2 id="personal-title"><Truncate lines={2} text={t('profile.personalSettings')} /></h2>
      <fieldset disabled={busy || reviewing} className="form-grid profile-fields">
        <Field label={t('profile.fullName')} name="displayName" error={{ fields: form.errors }}><input name="displayName" required maxLength={120} id={fieldId('displayName')} value={form.values.displayName} onChange={e => form.set('displayName', e.target.value)} /></Field>
        <Field label={t('profile.preferredLanguage')} name="language" error={{ fields: form.errors }} hint={t('labels.forMessagesNotificationsAndPrintedDocumentsThe')}>
          <select name="language" id={fieldId('language')} value={form.values.language} onChange={e => form.set('language', e.target.value)}>{LANGUAGES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}</select>
        </Field>
        <fieldset className="field"><legend>{t('profile.notifyMeBy')}</legend>
          {CHANNELS.map(([k, l]) => <label key={k}><input type="checkbox" name={`n_${k}`} checked={form.values.notifications[k]} onChange={e => form.set(`notifications.${k}`, e.target.checked)} /> {iamLabel(t, l)}</label>)}
          <span className="muted small">{t('profile.whichMessagesUseThese')}</span>
        </fieldset>
      </fieldset>
      <ActionBar><button type="submit" className="btn btn-primary" disabled={busy || !form.dirty || Boolean(form.formError?.status === 409)}><Truncate text={busy ? t('profile.saving') : t('profile.save')} /></button></ActionBar>
    </form>
  );
}

/** My Profile: personal details, language, appearance (part 03.01), notifications, photo and the signature used on printed documents. */
export default function ProfilePage({ session }) {
  const t = useT('iam');
  usePageTitle(t('profile.myProfile'));
  const appearance = useFeatureFlag('ff.ui.p0301');
  const me = useMe();
  const save = useUpdateMe();
  const writing = useRef(false);
  const [notice, setNotice] = useState('');
  const u = me.data;

  const patch = async (body, ok, version = u.version) => {
    if (writing.current) throw new Error(t('profile.saving'));
    writing.current = true;
    setNotice('');
    try {
      const result = await save.mutateAsync({ ...body, version });
      setNotice(ok);
      return result;
    } catch (err) {
      if (err.status === 409 && ('photoFileId' in body || 'signatureFileId' in body)) await me.refetch();
      throw err;
    } finally {
      writing.current = false;
    }
  };

  return (
    <section className="iam-page account-profile" aria-labelledby="page-title">
      <nav aria-label={t('profile.breadcrumb')} className="breadcrumb">{t('profile.accountMyProfile')}</nav>
      <PageHeader id="page-title" title={t('profile.myProfile')} />
      <WorkShortcut />
      <QueryState query={me} what={t('query.yourProfile')} permission={t('query.aSignedInAccount')} />
      {u && (
        <>
          <p className="muted"><UserStatusChip status={u.lifecycle ?? 'ACTIVE'} /> {typeLabel(u.userType)}{' '}{t('profile.account')}{u.username ? ` · ${u.username}` : ''}</p>
          <p role="status" className="notice" data-testid="profile-notice">{notice}</p>

          <PersonalSettings key={u.id ?? u.username} user={u} refresh={me.refetch} patch={patch} busy={save.isPending} />

          {appearance && <AppearancePanel session={session} />}
          {appearance && <FormatPanel />}

          <div className="card">
            <h2><Truncate lines={2} text={t('profile.yourDetails')} /></h2>
            <p className="muted">{t('profile.yourEmailMobileNumber')}</p>
            <dl className="facts">
              {[['Email', u.email], ['Mobile', u.mobile], ['Employee code', u.employeeCode], ['Department', u.departmentName], ['Home project', u.projectName], ['Roles', u.roles?.length ? u.roles.join(', ') : iamLabel(t, 'None yet')]].map(([k, v]) => <div key={k}><dt>{iamLabel(t, k)}</dt><dd>{v || <span className="muted">{t('profile.notSet')}</span>}</dd></div>)}
            </dl>
          </div>

          <div className="card">
            <h2><Truncate lines={2} text={t('profile.photoAndSignature')} /></h2>
            <div className="form-grid" key={u.id}>
              <PictureField busy={save.isPending} label={t('profile.photo')} kind="photo" userId={u.id} fileId={u.photoFileId} hint={t('labels.pngJPEGOrWebP')} onChange={(id) => patch({ photoFileId: id }, id ? t('feedback.photo') : t('feedback.removedPhoto'))} />
              <PictureField busy={save.isPending} label={t('profile.signatureImage')} kind="signature" userId={u.id} fileId={u.signatureFileId} hint={t('labels.aPNGOrJPEGOfYourSignature')} onChange={(id) => patch({ signatureFileId: id }, id ? t('feedback.signature') : t('feedback.removedSignature'))} />
            </div>
          </div>

          <div className="card">
            <h2><Truncate lines={2} text={t('profile.security')} /></h2>
            <p><Link to="/account/security">{t('profile.passwordAndSecondStep')}</Link> · <Link to="/account/sessions">{t('profile.mySessionsAndDevices')}</Link></p>
          </div>
        </>
      )}
    </section>
  );
}
