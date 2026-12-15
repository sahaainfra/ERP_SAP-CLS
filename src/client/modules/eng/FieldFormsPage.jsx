import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { ErrorSummary } from '../../platform/forms/index.js';
import { fieldId } from '../../platform/forms/useForm.js';
import { formatDateTime } from '../../platform/format.js';
import { useLang, labelIn, useT } from '../../platform/i18n/index.js';
import { enqueue, isWaiting, sync, useOffline } from '../../platform/offline/engine.js';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { CMD_STATUS } from './offline-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Field Forms (Mobile, part 04.15, FR-08): the forms that can be filled in with no connection. The list comes from the registry (what the person may use, and which forms wait for their part); a form is checked with the
// rules kept on the phone, saved in the encrypted queue and sent when there is a connection. Photos are made smaller and sent after the record.
const params = () => new URLSearchParams(window.location.search);

function Capture({ form, off }) {
  const t = useT('eng');
  const [values, setValues] = useState({});
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState([]);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const language = useLang();
  const projects = off.masters.projects ?? [];
  const label = (f) => labelIn(f, language);
  const set = (k, v) => setValues((cur) => ({ ...cur, [k]: v }));
  // the rules on the phone write "Label: message"; the field shows the message under its own label and the summary names the field once
  const strip = (e) => { const f = form.fields.find((x) => x.key === e.field); return f && e.message.startsWith(`${f.label}: `) ? e.message.slice(f.label.length + 2) : e.message; };
  const err = (k) => { const e = errors.find((x) => x.field === k); return e ? strip(e) : undefined; };
  const fieldErrors = Object.fromEntries(errors.filter((e) => e.field !== '_' && form.fields.some((f) => f.key === e.field)).reduce((a, e) => (a.some(([k]) => k === e.field) ? a : [...a, [e.field, strip(e)]]), []));
  const summaryError = errors.length ? { form: errors.some((e) => e.field === '_') && !Object.keys(fieldErrors).length ? err('_') : t('fieldForms.notSaved') } : null;
  const labelOf = (k) => { const f = form.fields.find((x) => x.key === k); return f ? label(f) : k; };
  const submit = async (e) => {
    e.preventDefault(); setErrors([]); setSaved(null); setBusy(true);
    try {
      const cmd = await enqueue({ type: form.code, values: { ...values, projectId: values.projectId ? Number(values.projectId) : undefined }, label: `${form.label}: ${values.title ?? ''}`.trim(), photos });
      setSaved(cmd); setValues({}); setPhotos([]); e.target.reset();
    } catch (er) { setErrors(er.errors?.length ? er.errors : [{ field: '_', message: er.message }]); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="card form-grid field-form" noValidate aria-label={form.label} data-testid="field-form">
      <h2>{labelIn(form, language)}</h2>
      <ErrorSummary formError={summaryError} errors={fieldErrors} labelOf={labelOf} />
      {form.fields.some((f) => f.required) && <p className="muted small" id="ff-required-note">{t('fieldForms.requiredNote')}</p>}
      {off.locked && <p role="alert" className="error">{t('fieldForms.theOfflineCopyHas')}</p>}
      {form.fields.map((f) => (
        <label className="field" key={f.key}><span>{label(f)}{f.required ? <span aria-hidden="true"> *</span> : ''}</span>
          {f.type === 'project' ? (
            <select id={fieldId(f.key)} value={values[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} aria-invalid={err(f.key) ? true : undefined} aria-describedby={err(f.key) ? `ff-err-${f.key}` : undefined} data-testid={`ff-${f.key}`}><option value="">{t('fieldForms.chooseTheProject')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select>
          ) : <input id={fieldId(f.key)} value={values[f.key] ?? ''} inputMode={f.type === 'money' ? 'decimal' : 'text'} maxLength={f.max ?? 40} onChange={(e) => set(f.key, e.target.value)} aria-required={f.required ? true : undefined} aria-invalid={err(f.key) ? true : undefined} aria-describedby={err(f.key) ? `ff-err-${f.key}` : undefined} data-testid={`ff-${f.key}`} />}
          {err(f.key) && <span className="field-error" id={`ff-err-${f.key}`}>{err(f.key)}</span>}
        </label>
      ))}
      <label className="field"><span>{t('fieldForms.photosOptional')}</span>
        <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setPhotos([...e.target.files])} data-testid="ff-photos" />
        {photos.length > 0 && <span className="muted small" data-testid="ff-photo-count">{t('fieldForms.photoSWillBe', { photosCount: photos.length ?? '' })}</span>}
      </label>
      <ActionBar><button type="submit" className="btn btn-primary btn-large" disabled={busy || off.locked} data-testid="ff-save"><Truncate text={off.online ? t('fieldForms.saveAndSend') : t('fieldForms.saveOnThisPhone')} /></button></ActionBar>
      {saved && <p role="status" className="notice" data-testid="ff-saved">{off.online ? t('fieldForms.savedItIsBeing') : t('fieldForms.savedOnThisPhone')}</p>}
    </form>
  );
}

export default function FieldFormsPage() {
  const t = useT('eng');
  const cmdStatusLabels = useEngLabels(CMD_STATUS);
  usePageTitle(t('fieldForms.fieldForms'));
  const off = useOffline();
  const [code, setCode] = useState(() => params().get('form'));
  // the browser's Back and Forward follow the form in the address
  useEffect(() => { const back = () => setCode(params().get('form')); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const choose = (c) => { window.history.pushState(null, '', c ? `/field/forms?form=${c}` : '/field/forms'); setCode(c); };
  const form = off.forms.find((f) => f.code === code && f.available);
  const waiting = off.queue.filter(isWaiting).length;
  const missing = Boolean(code) && off.ready && !form;
  const mine = useMemo(() => [...off.queue].reverse().slice(0, 8), [off.queue]);
  return (
    <section aria-labelledby="ff-title" className="field-forms eng-workspace" data-testid="field-forms">
      <PageHeader id="ff-title" title={t('fieldForms.fieldForms')} />
      <ul className="field-status" aria-label={t('fieldForms.connection')}>
        <li data-testid="ff-online" data-online={off.online}><Icon name={off.online ? 'erp.state.sync' : 'erp.action.offline'} size={18} /> {off.online ? t('fieldForms.online') : t('fieldForms.offlineFormsAreSaved')}</li>
        <li data-testid="ff-queue" data-count={waiting}><Icon name="erp.action.inbox" size={18} /> {waiting === 0 ? t('fieldForms.nothingIsWaitingTo') : t('fieldForms.waitingToBeSent', { count: waiting })} · <Link to="/field/sync"><Truncate text={t('fieldForms.syncStatus')} /></Link></li>
      </ul>
      {!off.supported && <p role="alert" className="error">{t('fieldForms.thisBrowserCannotKeep')}</p>}
      {off.supported && !off.ready && !off.revoked && <p className="muted" role="status">{t('fieldForms.preparingTheOfflineCopy')}</p>}
      {off.revoked && <p role="alert" className="error" data-testid="ff-revoked">{t('fieldForms.thisDeviceWasRevoked')}</p>}
      {missing && <p role="status" className="notice" data-testid="ff-missing">{t('fieldForms.formNotAvailable')}</p>}
      {form ? (
        <>
          <p><button type="button" className="btn" onClick={() => choose(null)}><Truncate text={t('fieldForms.allForms')} /></button></p>
          <Capture form={form} off={off} />
        </>
      ) : off.ready && (
        <ul className="field-tiles" aria-label={t('fieldForms.forms')}>
          {off.forms.map((f) => (
            <li key={f.code}>
              {f.available && f.route
                ? <a href={f.route} onClick={(e) => { e.preventDefault(); navigateTo(f.route); }} data-testid={`form-${f.code}`}><Icon name="erp.field.field" size={32} /><strong><Truncate text={f.label} /></strong></a>
                : f.available
                ? <a href={`/field/forms?form=${f.code}`} onClick={(e) => { e.preventDefault(); choose(f.code); }} data-testid={`form-${f.code}`}><Icon name="erp.field.field" size={32} /><strong><Truncate text={f.label} /></strong></a>
                : <span className="is-disabled" data-testid={`form-${f.code}`} aria-disabled="true"><Icon name="erp.field.field" size={32} /><strong><Truncate text={f.label} /></strong><span className="muted small">{f.planned ? t('fieldForms.availableWithPart', { module: f.module }) : t('fieldForms.youMayNotUse')}</span></span>}
            </li>
          ))}
        </ul>
      )}
      {off.ready && off.forms.length === 0 && <EmptyState title={t('fieldForms.noFormsYet')} message={t('engMessage.connectOnceSoTheFormsAnd')} />}
      {mine.length > 0 && (
        <>
          <h2><Truncate text={t('fieldForms.waitingAndRecent')} lines={2} /></h2>
          <ul className="op-comments" aria-label={t('fieldForms.queuedForms')}>
            {mine.map((c) => <li key={c.id} data-testid="ff-item"><strong><Truncate text={c.label} /></strong> <StatusBadge status={(cmdStatusLabels[c.status] ?? cmdStatusLabels.PENDING)[0]} label={(cmdStatusLabels[c.status] ?? cmdStatusLabels.PENDING)[1]} /> <span className="muted small">{formatDateTime(c.createdAt)}{c.files?.length ? ` · ${c.files.length} photo(s)` : ''}</span>{c.error && <p className="field-error">{c.error}</p>}</li>)}
          </ul>
          {off.online && <button type="button" className="btn" onClick={() => sync({ force: true })} disabled={off.syncing} data-testid="ff-send-now"><Truncate text={off.syncing ? t('syncStatus.sending') : t('fieldForms.sendNow')} /></button>}
        </>
      )}
    </section>
  );
}
