import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './NotificationPreferences.css';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { usePreferences, useSavePreferences, useSendTest } from '../../platform/notifications/api.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { CATEGORY } from './NotificationsPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// My Notification Preferences (part 04.06, section 7.2): for each kind of notification the channels it may use, the quiet hours in which only urgent ones come through at once, how the
// rest are gathered (at once, hourly or daily), and the language of the messages. Security and statutory notices always reach the centre and the e-mail.
const CHANNEL = { IN_APP: 'engChoice.InTheCentre', EMAIL: 'templateEditor.eMail', SMS: 'engChoice.TextMessage', WHATSAPP: 'ruleBuilder.whatsapp', PUSH: 'engChoice.PushOnMyPhone' };
const DIGEST = { INSTANT: 'engChoice.AtOnce', HOURLY: 'engChoice.AnHourlyDigest', DAILY: 'engChoice.ADailyDigest' };

export default function NotificationPreferencesPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user]);
  return <PersonalPreferences key={scope} scope={scope} />;
}

function PersonalPreferences({ scope }) {
  const t = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const categoryLabels = useEngLabels(CATEGORY);
  const digestLabels = useEngLabels(DIGEST);
  usePageTitle(t('notificationPreferences.notificationPreferences'));
  const q = usePreferences(scope);
  const save = useSavePreferences();
  const test = useSendTest();
  const qc = useQueryClient();
  const language = useMutation({ mutationFn: (value) => api.patch('/ui/preferences', { language: value }), onSuccess: () => qc.invalidateQueries({ queryKey: ['ntf'] }) });
  const [edits, setEdits] = useState({});
  const [version, setVersion] = useState(undefined);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const [languageChoice, setLanguageChoice] = useState(null);
  const d = q.data;
  if (!d && q.isError) return <ErrorState title={t('notificationPreferences.yourPreferencesCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  if (!d) return <Skeleton label={t('notificationPreferences.loadingYourPreferences')} rows={5} />;

  const changed = Object.keys(edits).length > 0;
  const busy = save.isPending || test.isPending || language.isPending;
  const edit = (key, value, saved) => {
    if (!changed) setVersion(d.version);
    setEdits(current => {
      const next = { ...current, [key]: value };
      if (value === saved) delete next[key];
      return next;
    });
    setNotice('');
    if (!conflict) setError(null);
  };
  const savedQuiet = d.quietHours ?? { start: '22:00', end: '07:00' };
  const quietOn = edits.quietOn ?? Boolean(d.quietHours);
  const digest = edits.digest ?? d.digest;
  const submit = (e) => {
    e.preventDefault();
    if (!changed || busy || conflict) return;
    setError(null);
    setNotice('');
    const categories = Object.fromEntries(d.categoryList.map(k => [k, Object.fromEntries(d.channels.map(c => [c, edits[k + '.' + c] ?? d.categories[k][c]]))]));
    const quietHours = quietOn ? { ...savedQuiet, start: edits.start ?? savedQuiet.start, end: edits.end ?? savedQuiet.end } : null;
    save.mutate({ categories, digest, quietHours, version }, {
      onSuccess: (saved) => {
        qc.setQueryData(['ntf', 'preferences', scope], saved);
        setEdits({});
        setNotice(t('notificationPreferences.saved'));
      },
      onError: (err) => { setError(errorInfo(err)); setConflict(err.status === 409); },
    });
  };
  const review = async () => {
    const latest = await q.refetch();
    if (latest.isError) { setError(errorInfo(latest.error)); return; }
    setVersion(latest.data.version);
    setConflict(false);
    setError(null);
    setNotice(t('notificationPreferences.reviewHint'));
  };
  const changeLanguage = (value) => {
    setLanguageChoice(value);
    setNotice('');
    language.mutate(value, { onSuccess: () => setLanguageChoice(null) });
  };
  const sendTest = () => {
    setNotice('');
    test.mutate(undefined, { onSuccess: () => setNotice(t('notificationPreferences.testSent')) });
  };
  return (
    <section className="eng-workspace" aria-labelledby="np-title" data-testid="notification-preferences">
      <PageHeader id="np-title" title={t('notificationPreferences.notificationPreferences')} />
      {language.isPending && <p role="status">{t('workflowEditor.saving')}</p>}
      {notice && <p role="status" className="notice" data-testid="np-notice">{notice}</p>}
      <form className="form-grid" onSubmit={submit} aria-label={t('notificationPreferences.notificationPreferences2')}>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('notificationPreferences.channelsByKind')}>
            <table className="grid">
              <thead><tr><th>{t('notificationPreferences.kind')}</th>{d.channels.map((c) => <th key={c} scope="col">{channelLabels[c]}</th>)}</tr></thead>
              <tbody>{d.categoryList.map((k) => (
                <tr key={k} data-testid={`np-row-${k}`}>
                  <th scope="row" data-label={t('notificationPreferences.kind')}>{categoryLabels[k]}{d.mandatory.includes(k) && <><br /><span className="muted small">{t('notificationPreferences.alwaysReachesTheCentre')}</span></>}</th>
                  {d.channels.map((c) => {
                    const forced = d.mandatory.includes(k) && (c === 'IN_APP' || c === 'EMAIL');
                    return <td key={c} data-label={channelLabels[c]}><label className="np-target"><input type="checkbox" aria-label={`${categoryLabels[k]}: ${channelLabels[c]}`} checked={forced || Boolean(edits[k + '.' + c] ?? d.categories[k][c])} disabled={forced || save.isPending} onChange={(e) => edit(k + '.' + c, e.target.checked, d.categories[k][c])} /></label></td>;
                  })}
                </tr>))}</tbody>
            </table>
        </div>
        <fieldset disabled={save.isPending}>
          <legend>{t('notificationPreferences.quietHoursAndDigest')}</legend>
          <label className="check"><input type="checkbox" checked={quietOn} onChange={(e) => edit('quietOn', e.target.checked, Boolean(d.quietHours))} />{' '}{t('notificationPreferences.holdBackMessagesBy')}</label>
          {quietOn && (
            <div className="wf-inline">
              <Field label={t('notificationPreferences.from')} name="quietHours.start" error={error}><input type="time" required value={edits.start ?? savedQuiet.start} onChange={(e) => edit('start', e.target.value, savedQuiet.start)} /></Field>
              <Field label={t('notificationPreferences.until')} name="quietHours.end" error={error}><input type="time" required value={edits.end ?? savedQuiet.end} onChange={(e) => edit('end', e.target.value, savedQuiet.end)} /></Field>
            </div>
          )}
          <Field label={t('notificationPreferences.otherMessagesAreSent')} name="digest" error={error}>
            <select value={digest} onChange={(e) => edit('digest', e.target.value, d.digest)}>{Object.entries(digestLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
        </fieldset>
        <Field label={t('notificationPreferences.languageOfTheMessages')} name="language" error={error} hint={t('engHint.theSameChoiceAsTheLanguage')}>
          <select disabled={busy} value={languageChoice ?? d.language} onChange={(e) => changeLanguage(e.target.value)}><option value="en">{t('notificationPreferences.english')}</option><option value="hi">{t('notificationPreferences.हनदHindi')}</option><option value="te">{t('notificationPreferences.telugu')}</option></select>
        </Field>
        {language.isError && <ErrorState title={t('notificationPreferences.languageFailed')} error={language.error} onRetry={() => changeLanguage(languageChoice)} />}
        {test.isError && <ErrorState title={t('notificationPreferences.testFailed')} error={test.error} onRetry={() => sendTest()} />}
        {conflict && <button type="button" className="btn" disabled={q.isFetching} onClick={review}><Truncate text={t('notificationPreferences.reviewLatest')} /></button>}
        {error && <div role="alert" className="error" data-testid="np-error"><p>{error.form}</p>{Object.entries(error.fields ?? {}).map(([k, m]) => <p key={k} className="small">{m}</p>)}{error.correlationId && <p className="small">{t('notificationPreferences.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
        <ActionBar>
          <button type="submit" className="btn btn-primary" disabled={busy || conflict || !changed}><Truncate text={save.isPending ? t('workflowEditor.saving') : t('notificationPreferences.save')} /></button>
          <button type="button" className="btn" disabled={busy} onClick={sendTest}><Truncate text={test.isPending ? t('notificationPreferences.sending') : t('notificationPreferences.sendMeATest')} /></button>
        </ActionBar>
      </form>
    </section>
  );
}
