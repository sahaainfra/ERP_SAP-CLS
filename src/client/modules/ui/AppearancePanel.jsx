import { Field, QueryState } from '../core/pages/ui.jsx';
import { useT } from '../../platform/i18n/index.js';
import { useAppearanceForm } from './useAppearanceForm.js';

const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['high-contrast', 'High contrast']];
const DENSITIES = [['comfortable', 'Comfortable: larger rows and controls, for touch screens'], ['compact', 'Compact: more rows on the screen, for a mouse and keyboard']];
const LANGUAGES = [['en', 'English'], ['hi', 'हिन्दी (Hindi)'], ['te', 'తెలుగు (Telugu)']];

/**
 * Appearance (part 03.01): theme, density, the language of the screens and the page to open after signing in. A choice shows at
 * once as a preview; Save keeps it on the server, so it follows the person to any device; Cancel goes back to what was saved.
 */
export default function AppearancePanel({ session }) {
  const t = useT('uix');
  const { prefs, form, preview, setForm, pages, teluguOn, dirty, error, notice, save, submit, cancel, reload } =
    useAppearanceForm(session, 'Your appearance was saved. It applies on every device you sign in to.');

  return (
    <form
      className="card"
      aria-labelledby="appearance-title"
      data-testid="appearance"
      onSubmit={submit}
    >
      <h2 id="appearance-title">{t('appearancePanel.appearance')}</h2>
      <QueryState query={prefs} what="your appearance settings" permission="a signed-in account" />
      {form && (
        <>
          <div className="form-grid">
            <fieldset className="field">
              <legend>{t('appearancePanel.theme')}</legend>
              {THEMES.map(([v, l]) => <label key={v}><input type="radio" name="appearance-theme" value={v} checked={form.theme === v} onChange={() => preview({ ...form, theme: v })} /> {l}</label>)}
            </fieldset>
            <fieldset className="field">
              <legend>{t('appearancePanel.density')}</legend>
              {DENSITIES.map(([v, l]) => <label key={v}><input type="radio" name="appearance-density" value={v} checked={form.density === v} onChange={() => preview({ ...form, density: v })} /> {l}</label>)}
            </fieldset>
            <Field label={t('appearancePanel.languageOfTheScreens')} name="language" error={error} hint="Pages in Hindi use the Devanagari typeface and pages in Telugu the Telugu one; text not yet translated stays in English.">
              <select name="appearance-language" value={form.language} onChange={(e) => preview({ ...form, language: e.target.value })}>{LANGUAGES.filter(([v]) => v !== 'te' || teluguOn || form.language === 'te').map(([v, l]) => <option key={v} value={v} lang={v}>{l}</option>)}</select>
            </Field>
            <Field label={t('appearancePanel.openAfterSigningIn')} name="startPage" error={error}>
              <select name="appearance-start" value={form.startPage} onChange={(e) => setForm({ ...form, startPage: e.target.value })}>
                <option value="">{t('appearancePanel.theFirstPageI')}</option>
                {pages.map((r) => <option key={r.path} value={r.path}>{r.label}</option>)}
              </select>
            </Field>
          </div>
          <p role="status" className="notice" data-testid="appearance-notice">{notice}</p>
          {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('appearancePanel.correlationId')}{' '}<code>{error.correlationId}</code>)</>}{error.status === 409 && <> <button type="button" className="btn btn-small" onClick={reload}>{t('appearancePanel.reload')}</button></>}</p>}
          <div className="actions">
            <button type="button" className="btn" disabled={!dirty} onClick={cancel}>{t('appearancePanel.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={save.isPending || !dirty}>{save.isPending ? t('appearancePanel.saving') : t('appearancePanel.saveAppearance')}</button>
          </div>
        </>
      )}
    </form>
  );
}
