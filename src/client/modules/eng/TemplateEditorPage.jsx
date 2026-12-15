import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { previewPdf, useCatalogue, useCreateTemplate, useDiscardTemplate, useSubmitTemplate, useTemplate, useTemplates, useTplRecords, useUpdateTemplate, useValidate } from '../../platform/templates/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { PdfPages } from './DocumentViewer.jsx';
import { TEMPLATE_STATUS, templateLink } from './templates-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Template Editor (part 04.11, section 7.2): the HTML and the style of a format, a picker of the variables the document type allows (nothing else can be used), a check against that catalogue as you type, and a
// live preview drawn by the server with the sample record or a real record. A draft is saved, then sent for approval; an active template is changed by making a new version of it.
const empty = { docType: '', code: '', name: '', html: '', css: '', orientation: 'portrait', changeNote: '', effectiveFrom: '', brand: { address: '', phone: '', email: '', footerNote: '', logo: '' } };
const params = () => new URLSearchParams(globalThis.location?.search ?? '');
const FILTERS = 'money · inr · qty · rate · int · pct · date · datetime · upper · lower · words · wordsHi · mask';

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export default function TemplateEditorPage({ session }) {
  return <Editor key={JSON.stringify([session.companyId, session.user, params().get('id'), params().get('new')])} session={session} />;
}

function Editor({ session }) {
  const tt = useT('eng');
  const templateStatusLabels = useEngLabels(TEMPLATE_STATUS);
  const id = Number(params().get('id')) || null;
  const isNew = params().get('new') === '1';
  usePageTitle(tt('templateEditor.templateEditor'));
  const q = useTemplate(id);
  const lib = useTemplates({ limit: 1 });
  const [f, setF] = useState(empty);
  const [baseline, setBaseline] = useState(null);
  const seededType = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [problems, setProblems] = useState(null);
  const [live, setLive] = useState(true);
  const [recordId, setRecordId] = useState('');
  const [group, setGroup] = useState('');
  const [pdf, setPdf] = useState({ url: null, buffer: null, pages: 0, error: null, busy: false });
  const area = useRef(null);
  const create = useCreateTemplate();
  const update = useUpdateTemplate();
  const submit = useSubmitTemplate();
  const discard = useDiscardTemplate();
  const validate = useValidate();
  const cat = useCatalogue(f.docType);
  const records = useTplRecords({ docType: f.docType, limit: 50 });
  const docTypes = lib.data?.docTypes ?? [];

  useEffect(() => {
    if (q.data && !baseline) {
      const t = q.data;
      const fields = { docType: t.docType, code: t.code, name: t.name, html: t.html, css: t.css, orientation: t.orientation, changeNote: t.changeNote ?? '', effectiveFrom: t.effectiveFrom ?? '', brand: { address: '', phone: '', email: '', footerNote: '', logo: '', ...t.brand } };
      setF(fields);
      setBaseline({ fields, version: t.rowVersion });
    }
  }, [q.data, baseline]);
  // a new template starts from the standard format of its type
  useEffect(() => {
    if (isNew && cat.data && seededType.current !== f.docType && f.docType === cat.data.code) {
      seededType.current = f.docType;
      setF((x) => ({ ...x, html: cat.data.standard.html, css: cat.data.standard.css, name: x.name || cat.data.standard.name, code: x.code || `${f.docType}_CUSTOM` }));
    }
  }, [isNew, cat.data, f.html, f.docType]);

  const t = q.data;
  const editable = isNew ? can(session, 'tpl.template.edit') : Boolean(t && t.status === 'DRAFT' && !t.shared && t.canEdit);
  const dHtml = useDebounced(f.html, 600);
  const dCss = useDebounced(f.css, 600);
  const dType = f.docType;
  const check = () => {
    if (!dType || !dHtml) return;
    validate.mutate({ docType: dType, html: dHtml, css: dCss }, {
      onSuccess: result => setProblems({ ...result, html: dHtml, css: dCss, docType: dType }),
      onError: () => setProblems(null),
    });
  };
  useEffect(check, [dType, dHtml, dCss]);

  const runPreview = async () => {
    setPdf((p) => ({ ...p, busy: true, error: null }));
    try {
      const out = await previewPdf({ ...(id && !isNew ? { templateId: id } : {}), docType: f.docType, html: f.html, css: f.css, orientation: f.orientation, brand: Object.fromEntries(Object.entries(f.brand).filter(([, v]) => v)), ...(recordId ? { recordId: Number(recordId) } : {}) });
      const buffer = await out.blob.arrayBuffer();
      setPdf((p) => { if (p.url) URL.revokeObjectURL(p.url); return { url: URL.createObjectURL(out.blob), buffer, pages: out.pages, error: null, busy: false }; });
    } catch (e) { setPdf((p) => ({ ...p, busy: false, error: e.message })); }
  };
  const ready = problems?.ok === true && problems.html === f.html && problems.css === f.css && problems.docType === f.docType;
  const dirty = isNew || (baseline && JSON.stringify(f) !== JSON.stringify(baseline.fields));
  const writing = create.isPending || update.isPending || submit.isPending || discard.isPending;
  const dReady = useDebounced(ready, 800);
  useEffect(() => {
    if (live && dReady && f.docType && f.html) runPreview();
  }, [live, dReady, dHtml, dCss, recordId, f.orientation]);
  useEffect(() => () => { if (pdf.url) URL.revokeObjectURL(pdf.url); }, [pdf.url]);

  const vars = useMemo(() => (cat.data?.variables ?? []).filter((v) => (group === '' ? !v.group : v.group === group)), [cat.data, group]);
  const insert = (text) => {
    const el = area.current;
    const at = el ? [el.selectionStart, el.selectionEnd] : [f.html.length, f.html.length];
    setF((x) => ({ ...x, html: x.html.slice(0, at[0]) + text + x.html.slice(at[1]) }));
    setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(at[0] + text.length, at[0] + text.length); } }, 0);
  };
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const setBrand = (patch) => setF((x) => ({ ...x, brand: { ...x.brand, ...patch } }));
  const logo = (file) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 150_000) { setError({ form: tt('engMessage.logo'), fields: {} }); return; }
    const r = new FileReader();
    r.onload = () => setBrand({ logo: String(r.result) });
    r.readAsDataURL(file);
  };
  const brand = () => Object.fromEntries(Object.entries(f.brand).filter(([, v]) => v));
  const save = (e) => {
    e?.preventDefault();
    if (!ready || !editable || !dirty || writing) return;
    setError(null); setNotice('');
    const body = { name: f.name, html: f.html, css: f.css, orientation: f.orientation, brand: brand(), changeNote: f.changeNote || undefined, effectiveFrom: f.effectiveFrom || null };
    if (isNew) create.mutate({ ...body, docType: f.docType, code: f.code }, { onSuccess: (r) => { setNotice(tt('engMessage.draft')); navigateTo(templateLink(r.id)); }, onError: (er) => setError(errorInfo(er)) });
    else update.mutate({ id, ...body, rowVersion: baseline.version }, { onSuccess: (r) => { setBaseline({ fields: f, version: r.rowVersion }); setNotice(tt('engMessage.draft')); }, onError: (er) => setError(errorInfo(er)) });
  };
  const send = () => { setError(null); submit.mutate(id, { onSuccess: (r) => setNotice(tt('engMessage.owner', { value: r.owner })), onError: (er) => setError(errorInfo(er)) }); };
  const newVersion = () => {
    setError(null);
    create.mutate({ docType: t.docType, code: t.code, name: t.name, html: t.html, css: t.css, orientation: t.orientation, brand: Object.fromEntries(Object.entries(t.brand).filter(([, v]) => v)), changeNote: `New version of ${t.code} (version ${t.version})` }, { onSuccess: (r) => navigateTo(templateLink(r.id)), onError: (er) => setError(errorInfo(er)) });
  };
  const drop = () => { setError(null); discard.mutate(id, { onSuccess: () => navigateTo('/admin/templates'), onError: (er) => setError(errorInfo(er)) }); };

  if (!can(session, 'tpl.template.view')) return <NoPermission what={tt('engWhat.theTemplateEditor')} permission="tpl.template.view" />;
  if (id && q.isPending) return <Skeleton label={tt('templateEditor.loadingTheTemplate')} rows={5} />;
  if (id && q.isError) return <ErrorState title={tt('templateEditor.theTemplateCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  if (!id && !isNew) return (<section className="eng-workspace" aria-labelledby="te-title" data-testid="template-editor"><PageHeader id="te-title" title={tt('templateEditor.templateEditor')} /><EmptyState title={tt('templateEditor.noTemplateChosen')} message={tt('engMessage.openATemplateFromTheLibrary')} action={{ label: tt('engDetail.openLibrary'), onClick: () => navigateTo('/admin/templates') }} /></section>);
  return (
    <section className="eng-workspace" aria-labelledby="te-title" data-testid="template-editor">
      <p className="muted small"><Link to="/admin/templates"><Truncate text={tt('templateEditor.templates')} /></Link> › {isNew ? tt('templateEditor.newTemplate') : f.code}</p>
      <PageHeader id="te-title" title={isNew ? tt('templateEditor.newTemplate') : tt('engDetail.version', { a: f.code, b: t.version })} />
      {t && <p><StatusBadge status={templateStatusLabels[t.status][0]} label={templateStatusLabels[t.status][1]} />{t.shared && <span className="muted">{' '}{tt('templateEditor.aStandardFormatOf')}</span>}{t.approvedBy && <span className="muted">{' '}{tt('templateEditor.approvedBy', { approvedBy: t.approvedBy ?? '' })}{t.approvedAt ? ` on ${formatDate(t.approvedAt)}` : ''}.</span>}{t.instanceId && t.status === 'IN_REVIEW' && <> <Link to={`/workflow/instance?id=${t.instanceId}`}><Truncate text={tt('templateEditor.openTheApproval')} /></Link></>}</p>}
      {notice && <p role="status" className="notice" data-testid="te-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="te-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <div className="tpl-editor">
        <form className="form-grid" onSubmit={save} aria-label={tt('templateEditor.theTemplate')}>
          <fieldset disabled={!editable || writing} className="form-section">
            <legend>{tt('templateEditor.theTemplate')}</legend>
            <Field label={tt('templateEditor.documentType')} name="docType" error={error}>
              <select required value={f.docType} disabled={!isNew} onChange={(e) => set({ docType: e.target.value, html: '', css: '', code: '' })}><option value="">{tt('templateEditor.chooseTheDocument')}</option>{docTypes.map((d) => <option key={d.code} value={d.code}>{d.label}</option>)}</select>
            </Field>
            <Field label={tt('templateEditor.code')} name="code" error={error} hint={tt('engHint.capitalLettersDigitsAndUnderscoresUse')}><input required value={f.code} disabled={!isNew} maxLength={40} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
            <Field label={tt('templateEditor.name')} name="name" error={error}><input required value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label={tt('templateEditor.page')} name="orientation" error={error}><select value={f.orientation} onChange={(e) => set({ orientation: e.target.value })}><option value="portrait">{tt('templateEditor.a4Portrait')}</option><option value="landscape">{tt('templateEditor.a4Landscape')}</option></select></Field>
            <Field label={tt('templateEditor.takesEffectFrom')} name="effectiveFrom" error={error} hint={tt('engHint.leaveEmptyToUseItFrom')}><input type="date" value={f.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} /></Field>
            <Field label={tt('templateEditor.whatChanged')} name="changeNote" error={error}><input value={f.changeNote} maxLength={500} onChange={(e) => set({ changeNote: e.target.value })} /></Field>
          </fieldset>
          <fieldset disabled={!editable || writing} className="form-section">
            <legend>{tt('templateEditor.letterheadOfTheCompany')}</legend>
            <Field label={tt('templateEditor.address')} name="brand.address" error={error}><input value={f.brand.address} maxLength={300} onChange={(e) => setBrand({ address: e.target.value })} /></Field>
            <Field label={tt('templateEditor.phone')} name="brand.phone" error={error}><input value={f.brand.phone} maxLength={40} onChange={(e) => setBrand({ phone: e.target.value })} /></Field>
            <Field label={tt('templateEditor.eMail')} name="brand.email" error={error}><input value={f.brand.email} maxLength={120} onChange={(e) => setBrand({ email: e.target.value })} /></Field>
            <Field label={tt('templateEditor.footerNote')} name="brand.footerNote" error={error}><input value={f.brand.footerNote} maxLength={200} onChange={(e) => setBrand({ footerNote: e.target.value })} /></Field>
            <Field label={tt('templateEditor.logoPngOrJpeg')} name="brand.logo" error={error}><input type="file" accept="image/png,image/jpeg" onChange={(e) => logo(e.target.files?.[0])} />{f.brand.logo && <button type="button" className="btn btn-small" onClick={() => setBrand({ logo: '' })}><Truncate text={tt('templateEditor.removeTheLogo')} /></button>}</Field>
          </fieldset>
          <div className="form-section">
            <h2><Truncate text={tt('templateEditor.variables')} lines={2} /></h2>
            <p className="muted small">{tt('templateEditor.clickAVariableTo')}{' '}<code>{'{{grandTotal | money}}'}</code>{tt('templateEditor.filters', { FILTERS: FILTERS ?? '' })}.</p>
            <label className="field"><span>{tt('templateEditor.show')}</span><select value={group} onChange={(e) => setGroup(e.target.value)} data-testid="var-group"><option value="">{tt('templateEditor.theDocument')}</option>{Object.entries(cat.data?.groups ?? {}).map(([k, l]) => <option key={k} value={k}>{tt('templateEditor.insideALoop', { l: l ?? '' })}</option>)}</select></label>
            {group && editable && <button type="button" className="btn btn-small" disabled={writing} onClick={() => insert(`{{#each ${group}}}\n\n{{/each}}`)}>{tt('templateEditor.insertALoopOver')}{' '}{cat.data?.groups[group]}</button>}
            {editable && <button type="button" className="btn btn-small" disabled={writing} onClick={() => insert('{{#if variable}}\n\n{{else}}\n\n{{/if}}')}><Truncate text={tt('templateEditor.insertACondition')} /></button>}
            {cat.isPending && f.docType && <Skeleton label={tt('templateEditor.loadingTheVariables')} rows={2} />}
            <ul tabIndex={0} className="tpl-vars" data-testid="var-list">{vars.map((v) => <li key={v.path}><button type="button" className="btn btn-small" disabled={!editable || writing} title={`${v.label} (${v.type})`} onClick={() => insert(`{{${v.path}}}`)}>{v.path}</button> <span className="muted small"><Truncate text={v.label} lines={2} /></span></li>)}</ul>
            {f.docType && vars.length === 0 && !cat.isPending && <EmptyState compact title={tt('templateEditor.noVariableInThis')} />}
          </div>
          <Field label={tt('templateEditor.htmlOfTheTemplate')} name="html" error={error}>
            <textarea ref={area} className="code-editor" rows="18" spellCheck="false" value={f.html} readOnly={!editable || writing} data-testid="html-editor" onChange={(e) => set({ html: e.target.value })} />
          </Field>
          <Field label={tt('templateEditor.styleCss')} name="css" error={error}><textarea className="code-editor" rows="8" spellCheck="false" value={f.css} readOnly={!editable || writing} data-testid="css-editor" onChange={(e) => set({ css: e.target.value })} /></Field>
          <div role="status" aria-live="polite" data-testid="check-result">
            {validate.isError && <ErrorState error={validate.error} onRetry={check} />}
            {ready && <p className="notice">{tt('templateEditor.theTemplatePassesThe', { variablesCount: problems.variables.length ?? '' })}</p>}
            {problems && !problems.ok && (<div className="error" role="alert"><p>{tt('templateEditor.problemSWithThe', { problemsCount: problems.problems.length ?? '' })}</p><ul>{problems.problems.slice(0, 20).map((p, i) => <li key={i}>{tt('templateEditor.line', { line: p.line ?? '' })}: {p.message}</li>)}</ul></div>)}
            {problems?.warnings?.length > 0 && <ul className="muted small">{problems.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
          </div>
          <ActionBar>
            {editable && <button type="submit" className="btn btn-primary" disabled={writing || !ready || !dirty}><Truncate text={tt('templateEditor.saveDraft')} /></button>}
            {editable && !isNew && dirty && <p className="muted small">{tt('templateEditor.saveBeforeApproval')}</p>}
            {editable && !isNew && <button type="button" className="btn" disabled={writing || !ready || dirty} onClick={send}><Truncate text={tt('templateEditor.sendForApproval')} /></button>}
            {editable && !isNew && <button type="button" className="btn" disabled={writing} onClick={() => { if (globalThis.confirm(tt('engMessage.discard'))) drop(); }}><Truncate text={tt('templateEditor.discardTheDraft')} /></button>}
            {!isNew && t && !editable && t.canEdit && !['IN_REVIEW'].includes(t.status) && <button type="button" className="btn btn-primary" disabled={create.isPending} onClick={newVersion} data-testid="new-version"><Truncate text={tt('templateEditor.makeANewVersion')} /></button>}
            <button type="button" className="btn" onClick={() => navigateTo('/admin/templates')}><Truncate text={tt('templateEditor.backToTheLibrary')} /></button>
          </ActionBar>
        </form>
        <aside className="tpl-preview" aria-label={tt('templateEditor.preview')} data-testid="preview-panel">
          <h2><Truncate text={tt('templateEditor.preview')} lines={2} /></h2>
          <div className="srch-form">
            <label className="field"><span>{tt('templateEditor.data')}</span><select value={recordId} onChange={(e) => setRecordId(e.target.value)} data-testid="preview-record"><option value="">{tt('templateEditor.theSampleRecordOf')}</option>{(records.data?.rows ?? []).map((r) => <option key={r.id} value={r.id}>{r.docNo}{r.sample ? " " + tt('templateEditor.sample') : ''}</option>)}</select></label>
            <label className="field"><span><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />{' '}{tt('templateEditor.updateAsIType')}</span></label>
            <button type="button" className="btn" onClick={runPreview} disabled={pdf.busy || !f.docType || !f.html} data-testid="preview-now"><Truncate text={tt('templateEditor.previewNow')} /></button>
          </div>
          {pdf.busy && <Skeleton label={tt('templateEditor.drawingThePreview')} rows={2} />}
          {pdf.error && <p role="alert" className="error" data-testid="preview-error">{pdf.error}</p>}
          {pdf.url && <><p className="muted small" data-testid="preview-pages">{tt('templateEditor.pageSWatermarkedPreview', { pages: pdf.pages ?? '' })}{' '}<a href={pdf.url} target="_blank" rel="noopener noreferrer"><Truncate text={tt('templateEditor.openInANew')} /></a></p><div tabIndex={0} role="region" aria-label={tt('templateEditor.preview')} className="tpl-frame" data-testid="preview-frame"><PdfPages buffer={pdf.buffer} render={(p) => <img key={p.n} src={p.url} width={p.width} height={p.height} alt={tt('engDetail.previewPage', { a: p.n })} data-testid={`preview-page-${p.n}`} className="tpl-page" />} /></div></>}
          {!pdf.url && !pdf.busy && !pdf.error && <p className="muted">{tt('templateEditor.thePreviewAppearsWhen')}</p>}
          {t?.versions?.length > 1 && (<><h3><Truncate text={tt('templateEditor.versions')} lines={2} /></h3><ul>{t.versions.map((v) => <li key={v.id}><Link to={templateLink(v.id)}><Truncate text={tt('templateEditor.version', { version: v.version ?? '' })} /></Link> <StatusBadge status={templateStatusLabels[v.status][0]} label={templateStatusLabels[v.status][1]} /></li>)}</ul></>)}
        </aside>
      </div>
    </section>
  );
}
