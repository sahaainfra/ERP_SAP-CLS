import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import SectionNav from '../components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { useCompanySettings, useSaveCompanySettings } from '../api/index.js';
import { GST_STATES } from '../../../../shared/gst.js';
import { Field, QueryState, can, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './company-settings.css';

const DATE_FORMATS = ['DD-MMM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function CompanySettingsPage({ session }) {
  const t = useT('core');
  usePageTitle(t('companySettings.companySettings'));
  const query = useCompanySettings();
  const settings = query.data;
  const editable = can(session, 'core.settings.configure');
  return (
    <section data-setup-page="" className="company-settings" aria-labelledby="page-title">
      <nav aria-label={t('companySettings.breadcrumb')} className="breadcrumb">{t('companySettings.administrationConfigurationCompanySettings')}</nav>
      <PageHeader id="page-title" title={t('companySettings.companySettings')} subtitle={t('companySettings.legalIdentityTaxRegistrations')} />
      <QueryState query={query} what={t('ui.companySettings')} permission="core.settings.view" />
      {settings && String(settings.companyId) === String(session.companyId) && ![401, 403, 404].includes(query.error?.status) && (
        <SettingsForm key={`${settings.companyId}-${editable}`} settings={settings} editable={editable} refetch={query.refetch} />
      )}
    </section>
  );
}

function settingsValues(form) {
  return {
    legalName: form.legalName.trim(),
    tradeName: form.tradeName?.trim() || null,
    address: Object.fromEntries(Object.entries(form.address).map(([key, value]) => [key, value.trim()])),
    pan: form.pan?.trim().toUpperCase() || null,
    cin: form.cin?.trim().toUpperCase() || null,
    logoFileId: form.logoFileId,
    gstins: form.gstins.filter((g) => g.gstin || g.stateCode).map((g) => ({ ...g, gstin: g.gstin.trim().toUpperCase() })),
    currency: form.currency.trim().toUpperCase(),
    timezone: form.timezone,
    dateFormat: form.dateFormat,
    numberFormat: form.numberFormat,
    fyStartMonth: Number(form.fyStartMonth),
  };
}

function SettingsForm({ settings: fetched, editable, refetch }) {
  const t = useT('core');
  const save = useSaveCompanySettings();
  const [lastSaved, setLastSaved] = useState(null);
  const settings = lastSaved && lastSaved.version > fetched.version ? lastSaved : fetched;
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const summary = useRef(null);
  const [refreshing, setRefreshing] = useState(false);
  const form = draft ?? { ...settings, reason: '' };
  const original = draft?.original ?? settings;
  const values = settingsValues(form);
  const changed = JSON.stringify(values) !== JSON.stringify(settingsValues(original));
  const busy = save.isPending || refreshing;
  const setForm = (update) => {
    setNotice('');
    if (error?.links?.length) setError(null);
    setDraft((previous) => update(previous ?? { ...settings, original: settings, reason: '' }));
  };
  useEffect(() => {
    if (error) summary.current?.focus();
  }, [error]);

  const reload = async () => {
    setRefreshing(true);
    try {
      const current = await refetch({ throwOnError: true });
      if (current.data) {
        setDraft(null);
        setError(null);
        setNotice(t('companySettings.reloaded'));
      }
    } catch (err) {
      setError({ ...errorInfo(err), conflict: true });
    } finally {
      setRefreshing(false);
    }
  };

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const setAddress = (name) => (e) => setForm((f) => ({ ...f, address: { ...f.address, [name]: e.target.value } }));
  const setGstin = (i, name) => (e) => setForm((f) => ({ ...f, gstins: f.gstins.map((g, j) => (j === i ? { ...g, [name]: e.target.value } : g)) }));

  const submit = async (e) => {
    e.preventDefault();
    if (!editable || busy || !changed || error?.conflict) return;
    setError(null);
    setNotice('');
    const formElement = e.currentTarget;
    const body = { ...values, reason: form.reason, ...(original.persisted ? { version: original.version } : {}) };
    try {
      const saved = await save.mutateAsync(body);
      setLastSaved(saved);
      setDraft(null);
      setNotice('Saved. The change is in the audit trail.');
    } catch (err) {
      const info = errorInfo(err);
      // The API indexes submitted registrations after blank rows have been omitted.
      const indexes = form.gstins.map((row, i) => row.gstin || row.stateCode ? i : null).filter((i) => i !== null);
      const fields = Object.fromEntries(Object.entries(info.fields).map(([key, message]) => [
        key.replace(/^gstins\.(\d+)\./, (_, i) => `gstins.${indexes[i]}.`), message,
      ]));
      const links = Object.keys(fields).flatMap((name) => {
        const control = formElement.elements.namedItem(name);
        if (!control) return [];
        return [{ name, label: control.labels[0].firstElementChild.textContent }];
      });
      setError({ ...info, fields, links, form: err.status === 409 ? err.message : info.form, conflict: err.status === 409 });
    }
  };

  return (
    <form onSubmit={submit} className="form-grid" aria-label={t('companySettings.companySettings2')} aria-busy={busy}>
      <SectionNav />
      <fieldset disabled={!editable || busy}>
        <legend>{t('companySettings.identity')}</legend>
        <Field label={t('companySettings.legalName')} name="legalName" error={error}><input name="legalName" value={form.legalName} onChange={set('legalName')} required minLength={2} /></Field>
        <Field label={t('companySettings.tradeName')} name="tradeName" error={error}><input name="tradeName" value={form.tradeName ?? ''} onChange={set('tradeName')} /></Field>
        <Field label={t('companySettings.pan')} name="pan" error={error} hint={t('ui.10CharactersForExampleAapcs1234f')}><input name="pan" value={form.pan ?? ''} onChange={set('pan')} maxLength={10} autoCapitalize="characters" /></Field>
        <Field label={t('companySettings.cin')} name="cin" error={error} hint={t('ui.21CharactersForExampleU45200mh2010ptc123456')}><input name="cin" value={form.cin ?? ''} onChange={set('cin')} maxLength={21} autoCapitalize="characters" /></Field>
      </fieldset>

      <fieldset disabled={!editable || busy}>
        <legend>{t('companySettings.registeredAddress')}</legend>
        <Field label={t('companySettings.addressLine1')} name="address.line1" error={error}><input name="address.line1" value={form.address.line1 ?? ''} onChange={setAddress('line1')} /></Field>
        <Field label={t('companySettings.addressLine2')} name="address.line2" error={error}><input name="address.line2" value={form.address.line2 ?? ''} onChange={setAddress('line2')} /></Field>
        <Field label={t('companySettings.city')} name="address.city" error={error}><input name="address.city" value={form.address.city ?? ''} onChange={setAddress('city')} /></Field>
        <Field label={t('companySettings.state')} name="address.stateCode" error={error}>
          <select name="address.stateCode" value={form.address.stateCode ?? ''} onChange={setAddress('stateCode')}>
            <option value="">{t('companySettings.selectAState')}</option>
            {GST_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
          </select>
        </Field>
        <Field label={t('companySettings.pinCode')} name="address.pincode" error={error}><input name="address.pincode" value={form.address.pincode ?? ''} onChange={setAddress('pincode')} inputMode="numeric" maxLength={6} /></Field>
      </fieldset>

      <fieldset disabled={!editable || busy}>
        <legend>{t('companySettings.gstRegistrations')}</legend>
        {form.gstins.length === 0 && <p className="muted">{t('companySettings.noGstinAddedYet')}</p>}
        {form.gstins.map((g, i) => (
          <div className="row" key={i}>
            <Field label={`State of GSTIN ${i + 1}`} name={`gstins.${i}.stateCode`} error={error}>
              <select name={`gstins.${i}.stateCode`} value={g.stateCode} onChange={setGstin(i, 'stateCode')}>
                <option value="">{t('companySettings.select')}</option>
                {GST_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
            </Field>
            <Field label={`GSTIN ${i + 1}`} name={`gstins.${i}.gstin`} error={error}>
              <input name={`gstins.${i}.gstin`} value={g.gstin} onChange={setGstin(i, 'gstin')} maxLength={15} autoCapitalize="characters" />
            </Field>
            <button type="button" className="btn" onClick={() => setForm((f) => ({ ...f, gstins: f.gstins.filter((_, j) => j !== i) }))}><Truncate text={t('companySettings.remove')} /></button>
          </div>
        ))}
        <button type="button" className="btn" onClick={() => setForm((f) => ({ ...f, gstins: [...f.gstins, { stateCode: '', gstin: '' }] }))}><Truncate text={t('companySettings.addGstin')} /></button>
      </fieldset>

      <fieldset disabled={!editable || busy}>
        <legend>{t('companySettings.formats')}</legend>
        <Field label={t('companySettings.currency')} name="currency" error={error}><input name="currency" value={form.currency} onChange={set('currency')} maxLength={3} /></Field>
        <Field label={t('companySettings.timeZone')} name="timezone" error={error}><input name="timezone" value={form.timezone} onChange={set('timezone')} /></Field>
        <Field label={t('companySettings.dateFormat')} name="dateFormat" error={error}>
          <select name="dateFormat" value={form.dateFormat} onChange={set('dateFormat')}>{DATE_FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
        </Field>
        <Field label={t('companySettings.numberFormat')} name="numberFormat" error={error}>
          <select name="numberFormat" value={form.numberFormat} onChange={set('numberFormat')}>
            <option value="indian">{t('companySettings.indian1234567')}</option>
            <option value="international">{t('companySettings.international1234567')}</option>
          </select>
        </Field>
        <Field label={t('companySettings.financialYearStartsIn')} name="fyStartMonth" error={error}>
          <select name="fyStartMonth" value={form.fyStartMonth} onChange={set('fyStartMonth')}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
        </Field>
      </fieldset>

      {editable && (
        <>
          <Field label={t('companySettings.reasonForThisChange')} name="reason" error={error}>
            <textarea name="reason" disabled={busy} value={form.reason} onChange={set('reason')} rows="2" required minLength={5} maxLength={500} />
          </Field>
          {error?.form && (
            <div className="field-error" role="alert" ref={summary} tabIndex={-1}>
              {error.form}{error.correlationId && <>{' '}{t('companySettings.correlationId')}{' '}<code>{error.correlationId}</code>)</>}
              {error.links?.length > 0 && (
                <ul>{error.links.map(({ name, label }) => (
                  <li key={name}><button type="button" className="btn" onClick={(event) => event.currentTarget.form.elements.namedItem(name)?.focus()}>{label}</button></li>
                ))}</ul>
              )}
              {error.conflict && <button type="button" className="btn" disabled={busy} onClick={reload}><Truncate text={t('companySettings.reload')} /></button>}
            </div>
          )}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={busy || !changed || error?.conflict}>{save.isPending ? t('companySettings.saving') : t('companySettings.saveSettings')}</button></ActionBar>
        </>
      )}
      {!editable && <p className="muted">{t('companySettings.yourRoleCanRead')}</p>}
      <p role="status" className="notice">{save.isPending ? t('companySettings.saving') : notice}</p>
    </form>
  );
}
