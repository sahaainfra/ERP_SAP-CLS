import { useEffect, useState } from 'react';
import { useCompanySettings, useSaveCompanySettings } from '../api/index.js';
import { GST_STATES } from '../../../../shared/gst.js';
import { Field, QueryState, can, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const DATE_FORMATS = ['DD-MMM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export default function CompanySettingsPage({ session }) {
  const t = useT('core');
  usePageTitle(t('companySettings.companySettings'));
  const query = useCompanySettings();
  const save = useSaveCompanySettings();
  const editable = can(session, 'core.settings.configure');
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (query.data) setForm({ ...query.data, address: { ...query.data.address }, gstins: query.data.gstins.map((g) => ({ ...g })), reason: '' });
  }, [query.data]);

  const set = (name) => (e) => setForm((f) => ({ ...f, [name]: e.target.value }));
  const setAddress = (name) => (e) => setForm((f) => ({ ...f, address: { ...f.address, [name]: e.target.value } }));
  const setGstin = (i, name) => (e) => setForm((f) => ({ ...f, gstins: f.gstins.map((g, j) => (j === i ? { ...g, [name]: e.target.value } : g)) }));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice('');
    const body = {
      legalName: form.legalName,
      tradeName: form.tradeName || null,
      address: form.address,
      pan: form.pan || null,
      cin: form.cin || null,
      gstins: form.gstins.filter((g) => g.gstin || g.stateCode),
      currency: form.currency,
      timezone: form.timezone,
      dateFormat: form.dateFormat,
      numberFormat: form.numberFormat,
      fyStartMonth: Number(form.fyStartMonth),
      reason: form.reason,
      ...(query.data.persisted ? { version: query.data.version } : {}),
    };
    try {
      await save.mutateAsync(body);
      setNotice('Saved. The change is in the audit trail.');
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('companySettings.breadcrumb')} className="breadcrumb">{t('companySettings.administrationConfigurationCompanySettings')}</nav>
      <PageHeader id="page-title" title={t('companySettings.companySettings')} subtitle={t('companySettings.legalIdentityTaxRegistrations')} />
      <QueryState query={query} what="company settings" permission="core.settings.view" />
      {form && (
        <form onSubmit={submit} className="form-grid" aria-label={t('companySettings.companySettings2')}>
          <fieldset disabled={!editable}>
            <legend>{t('companySettings.identity')}</legend>
            <Field label={t('companySettings.legalName')} name="legalName" error={error}><input value={form.legalName} onChange={set('legalName')} required minLength={2} /></Field>
            <Field label={t('companySettings.tradeName')} name="tradeName" error={error}><input value={form.tradeName ?? ''} onChange={set('tradeName')} /></Field>
            <Field label={t('companySettings.pan')} name="pan" error={error} hint="10 characters, for example AAPCS1234F"><input value={form.pan ?? ''} onChange={set('pan')} maxLength={10} autoCapitalize="characters" /></Field>
            <Field label={t('companySettings.cin')} name="cin" error={error} hint="21 characters, for example U45200MH2010PTC123456"><input value={form.cin ?? ''} onChange={set('cin')} maxLength={21} autoCapitalize="characters" /></Field>
          </fieldset>

          <fieldset disabled={!editable}>
            <legend>{t('companySettings.registeredAddress')}</legend>
            <Field label={t('companySettings.addressLine1')} name="address.line1" error={error}><input value={form.address.line1 ?? ''} onChange={setAddress('line1')} /></Field>
            <Field label={t('companySettings.addressLine2')} name="address.line2" error={error}><input value={form.address.line2 ?? ''} onChange={setAddress('line2')} /></Field>
            <Field label={t('companySettings.city')} name="address.city" error={error}><input value={form.address.city ?? ''} onChange={setAddress('city')} /></Field>
            <Field label={t('companySettings.state')} name="address.stateCode" error={error}>
              <select value={form.address.stateCode ?? ''} onChange={setAddress('stateCode')}>
                <option value="">{t('companySettings.selectAState')}</option>
                {GST_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
              </select>
            </Field>
            <Field label={t('companySettings.pinCode')} name="address.pincode" error={error}><input value={form.address.pincode ?? ''} onChange={setAddress('pincode')} inputMode="numeric" maxLength={6} /></Field>
          </fieldset>

          <fieldset disabled={!editable}>
            <legend>{t('companySettings.gstRegistrations')}</legend>
            {form.gstins.length === 0 && <p className="muted">{t('companySettings.noGstinAddedYet')}</p>}
            {form.gstins.map((g, i) => (
              <div className="row" key={i}>
                <Field label={`State of GSTIN ${i + 1}`} name={`gstins.${i}.stateCode`} error={error}>
                  <select value={g.stateCode} onChange={setGstin(i, 'stateCode')}>
                    <option value="">{t('companySettings.select')}</option>
                    {GST_STATES.map((s) => <option key={s.code} value={s.code}>{s.code} - {s.name}</option>)}
                  </select>
                </Field>
                <Field label={`GSTIN ${i + 1}`} name={`gstins.${i}.gstin`} error={error}>
                  <input value={g.gstin} onChange={setGstin(i, 'gstin')} maxLength={15} autoCapitalize="characters" />
                </Field>
                <button type="button" className="btn" onClick={() => setForm((f) => ({ ...f, gstins: f.gstins.filter((_, j) => j !== i) }))}>{t('companySettings.remove')}</button>
              </div>
            ))}
            <button type="button" className="btn" onClick={() => setForm((f) => ({ ...f, gstins: [...f.gstins, { stateCode: '', gstin: '' }] }))}>{t('companySettings.addGstin')}</button>
          </fieldset>

          <fieldset disabled={!editable}>
            <legend>{t('companySettings.formats')}</legend>
            <Field label={t('companySettings.currency')} name="currency" error={error}><input value={form.currency} onChange={set('currency')} maxLength={3} /></Field>
            <Field label={t('companySettings.timeZone')} name="timezone" error={error}><input value={form.timezone} onChange={set('timezone')} /></Field>
            <Field label={t('companySettings.dateFormat')} name="dateFormat" error={error}>
              <select value={form.dateFormat} onChange={set('dateFormat')}>{DATE_FORMATS.map((f) => <option key={f}>{f}</option>)}</select>
            </Field>
            <Field label={t('companySettings.numberFormat')} name="numberFormat" error={error}>
              <select value={form.numberFormat} onChange={set('numberFormat')}>
                <option value="indian">{t('companySettings.indian1234567')}</option>
                <option value="international">{t('companySettings.international1234567')}</option>
              </select>
            </Field>
            <Field label={t('companySettings.financialYearStartsIn')} name="fyStartMonth" error={error}>
              <select value={form.fyStartMonth} onChange={set('fyStartMonth')}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select>
            </Field>
          </fieldset>

          {editable && (
            <>
              <Field label={t('companySettings.reasonForThisChange')} name="reason" error={error}>
                <textarea value={form.reason} onChange={set('reason')} rows="2" required minLength={5} maxLength={500} />
              </Field>
              {error?.form && (
                <p className="field-error" role="alert">
                  {error.form}{error.correlationId && <>{' '}{t('companySettings.correlationId')}{' '}<code>{error.correlationId}</code>)</>}
                </p>
              )}
              <div className="actions"><button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? t('companySettings.saving') : t('companySettings.saveSettings')}</button></div>
            </>
          )}
          {!editable && <p className="muted">{t('companySettings.yourRoleCanRead')}</p>}
          <p role="status" className="notice">{notice}</p>
        </form>
      )}
    </section>
  );
}
