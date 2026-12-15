import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { trn } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import FormSummary from './FormSummary.jsx';
import AsOf from './AsOf.jsx';
import { shownTab, useAddressTab } from './hrAddress.js';

// Training Set-up (HR, part 07.10): the courses (what is taught, internal or external, who must take it and how long it stays valid, the pass mark, the certificate it gives), the types of certificate and licence (validity, the days of warning,
// the posts that need one before a posting) and the skills of the matrix. HR keeps them; every change is audited.
// P239: the three lists are tabs, the open tab in the address (`tab=courses|types|skills`); each form has its own problems, said in a summary at the top before anything is sent (each line moves
// to its field) with the values kept, as they are when the server refuses; saving shows it is working and cannot be pressed twice; the lists are dated in India time; 44 px; en, hi and te.
const csv = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const CODE = /^[A-Z][A-Z0-9_-]{1,29}$/;
const whole = (x, min, max = Infinity) => x === '' || x == null || (Number.isInteger(Number(x)) && Number(x) >= min && Number(x) <= max);
/** What is wrong with a course before it is sent. Returns { field: code }. */
export function checkCourse(c) {
  const out = {};
  if (!CODE.test(c.code ?? '')) out.code = 'code';
  if ((c.title ?? '').trim().length < 3) out.title = 'title';
  if (!whole(c.validityMonths, 1, 120)) out.validityMonths = 'validity';
  if (!whole(c.passScore, 0, 100)) out.passScore = 'pass';
  return out;
}
/** What is wrong with a certificate type before it is sent. Returns { field: code }. */
export function checkCertType(x) {
  const out = {};
  if (!CODE.test(x.code ?? '')) out.code = 'code';
  if ((x.name ?? '').trim().length < 3) out.name = 'name';
  if (!whole(x.validityMonths, 1, 240)) out.validityMonths = 'validity';
  if (!whole(x.alertDays === '' ? '30' : x.alertDays, 0, 365)) out.alertDays = 'alert';
  return out;
}
/** What is wrong with a skill before it is sent. Returns { field: code }. */
export function checkSkill(x) {
  const out = {};
  if (!CODE.test(x.code ?? '')) out.code = 'code';
  if ((x.name ?? '').trim().length < 3) out.name = 'name';
  return out;
}
const TABS = ['courses', 'types', 'skills'];
export default function TrainingSetupPage() {
  const t = useT('trn');
  const columns = useMemo(() => [
    { key: 'code', label: t('setup.code') },
    { key: 'title', label: t('s.course') },
    { key: 'mode', label: t('s.mode'), value: row => t(`mode.${row.mode}`) },
    { key: 'mandatoryFor', label: t('setup.mandatory'), value: row => row.mandatoryFor?.all ? t('setup.everyone') : [...(row.mandatoryFor?.designationCodes ?? []), ...(row.mandatoryFor?.departmentCodes ?? []), ...(row.mandatoryFor?.tradeCodes ?? [])].join(', ') },
    { key: 'validityMonths', label: t('setup.validity'), type: 'number' },
  ], [t]);
  usePageTitle(t('setup.title'));
  const qc = useQueryClient();
  const courses = useQuery({ queryKey: ['trn', 'courses'], queryFn: trn.courses, retry: false });
  const types = useQuery({ queryKey: ['trn', 'cert-types'], queryFn: trn.certTypes, retry: false });
  const skills = useQuery({ queryKey: ['trn', 'skill-defs'], queryFn: trn.skillDefs, retry: false });
  const [tab0, setTab] = useAddressTab('courses');
  const tab = shownTab(tab0, TABS.map((k) => [k]));
  const [note, setNote] = useState(null); const [busy, setBusy] = useState(null);
  const [errors, setErrors] = useState({ courses: null, types: null, skills: null });
  const [c, setC] = useState({ code: '', title: '', titleHi: '', category: 'SAFETY', mode: 'INTERNAL', all: false, designations: '', departments: '', trades: '', validityMonths: '', passScore: '', certTypeCode: '' });
  const [ct, setCt] = useState({ code: '', name: '', nameHi: '', validityMonths: '', alertDays: '30', designations: '', trades: '' });
  const [sk, setSk] = useState({ code: '', name: '', nameHi: '', trade: '' });
  if (courses.error?.status === 403) return <NoPermission what={t('setup.title')} permission="hr.session.view" />;
  /** One form's save: its own check first, then the server; its problems stay on its own form. */
  const save = async (form, local, fn, done, reset) => {
    if (busy) return;
    setNote(null);
    if (Object.keys(local).length) { setErrors({ ...errors, [form]: { form: t('sf.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`su.check.${m}`)])) } }); return; }
    setBusy(form); setErrors({ ...errors, [form]: null });
    try { await fn(); setNote(done); reset(); qc.invalidateQueries({ queryKey: ['trn'] }); } catch (e) { setErrors((x) => ({ ...x, [form]: errorInfo(e) })); } finally { setBusy(null); }
  };
  const summary = (form, ids, labels) => { const error = errors[form]; return <div className="hr-full" data-testid={`su-${form}-error`}><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [ids[k] ?? Object.values(ids)[0], labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('sf.reference')} testid={`su-${form}-summary`} /></div>; };
  const saveBtn = (form, testid) => <ActionBar><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === form} data-testid={testid}><Truncate text={busy === form ? t('sf.saving') : t('act.save')} /></button></ActionBar>;
  const ce = errors.courses; const te = errors.types; const se = errors.skills;
  return (
    <section aria-labelledby="su-title" data-testid="training-setup" className="hr-cls hr-workspace">
      <PageHeader id="su-title" title={t('setup.title')} />
      <div role="tablist" aria-label={t('setup.title')} className="op-tabs">
        {TABS.map((k) => <button key={k} type="button" role="tab" id={`su-tab-${k}`} aria-selected={tab === k} aria-controls={`su-panel-${k}`} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => { setTab(k); setNote(null); }} data-testid={`su-tab-${k}`}><Truncate text={t(`setup.${k === 'types' ? 'certTypes' : k}`)} /></button>)}
      </div>
      {note && <p className="mdm-banner" role="status" data-testid="su-note">{note}</p>}
      {tab === 'courses' && (
        <div role="tabpanel" id="su-panel-courses" aria-labelledby="su-tab-courses">
          <h2 className={courses.data?.length ? 'sr-only' : undefined}>{t('setup.courses')}</h2>
          {courses.isError ? <ErrorState error={courses.error} onRetry={courses.refetch} /> : courses.isPending ? <Skeleton label={t('setup.courses')} rows={2} /> : (
            <>
              <AsOf query={courses} t={t} testid="su-asof" />
              {(courses.data ?? []).length === 0 ? <EmptyState title={t('setup.noCourses')} message={t('setup.noCoursesHint')} /> : (
                <PlainTable title={t('setup.courses')} rows={courses.data} testId="su-courses" columns={columns}>
                  {(x) => <tr key={x.id} data-testid="su-course-row" data-code={x.code}><th scope="row" data-label={t('setup.code')}>{x.code}</th><td data-label={t('s.course')}><Truncate text={x.title} /></td><td data-label={t('s.mode')}>{t(`mode.${x.mode}`)}</td><td data-label={t('setup.mandatory')}>{x.mandatoryFor?.all ? t('setup.everyone') : [...(x.mandatoryFor?.designationCodes ?? []), ...(x.mandatoryFor?.departmentCodes ?? []), ...(x.mandatoryFor?.tradeCodes ?? [])].join(', ') || '—'}</td><td data-label={t('setup.validity')}>{x.validityMonths ? t('setup.months', { n: x.validityMonths }) : '—'}</td></tr>}
                </PlainTable>
              )}
            </>
          )}
          <form className="mdm-panel mdm-fields" noValidate aria-label={t('setup.newCourse')} data-testid="su-course-form" onSubmit={(e) => { e.preventDefault(); save('courses', checkCourse(c), () => trn.saveCourse({ code: c.code, title: c.title.trim(), titleHi: c.titleHi.trim() || null, category: c.category, mode: c.mode, mandatoryFor: { ...(c.all ? { all: true } : {}), ...(csv(c.designations).length ? { designationCodes: csv(c.designations) } : {}), ...(csv(c.departments).length ? { departmentCodes: csv(c.departments) } : {}), ...(csv(c.trades).length ? { tradeCodes: csv(c.trades) } : {}) }, validityMonths: c.validityMonths ? Number(c.validityMonths) : null, passScore: c.passScore ? Number(c.passScore) : null, certTypeCode: c.certTypeCode || null }), t('setup.saved'), () => setC({ ...c, code: '', title: '', titleHi: '' })); }}>
            <h3><Truncate text={t('setup.newCourse')} lines={2} /></h3>
            {summary('courses', { code: 'su-f-c-code', title: 'su-f-c-title', titleHi: 'su-f-c-titlehi', validityMonths: 'su-f-c-validity', passScore: 'su-f-c-pass', certTypeCode: 'su-f-c-cert' }, { code: t('setup.code'), title: t('s.course'), titleHi: t('setup.titleHi'), validityMonths: t('setup.validity'), passScore: t('setup.passScore'), certTypeCode: t('setup.certGives') })}
            <Field label={t('setup.code')} name="code" error={ce} hint={t('setup.codeHint')}><input id="su-f-c-code" value={c.code} maxLength={30} onChange={(e) => setC({ ...c, code: e.target.value.toUpperCase() })} required data-testid="su-c-code" /></Field>
            <Field label={t('s.course')} name="title" error={ce}><input id="su-f-c-title" value={c.title} maxLength={150} onChange={(e) => setC({ ...c, title: e.target.value })} required data-testid="su-c-title" /></Field>
            <Field label={t('setup.titleHi')} name="titleHi" error={ce}><input id="su-f-c-titlehi" value={c.titleHi} maxLength={150} onChange={(e) => setC({ ...c, titleHi: e.target.value })} data-testid="su-c-titlehi" /></Field>
            <Field label={t('setup.category')} name="category" error={ce}><select value={c.category} onChange={(e) => setC({ ...c, category: e.target.value })} data-testid="su-c-category">{['SAFETY', 'TECHNICAL', 'STATUTORY', 'SOFT', 'OTHER'].map((k) => <option key={k} value={k}>{t(`cat.${k}`)}</option>)}</select></Field>
            <Field label={t('s.mode')} name="mode" error={ce}><select value={c.mode} onChange={(e) => setC({ ...c, mode: e.target.value })} data-testid="su-c-mode"><option value="INTERNAL">{t('mode.INTERNAL')}</option><option value="EXTERNAL">{t('mode.EXTERNAL')}</option></select></Field>
            <label className="check"><input type="checkbox" checked={c.all} onChange={(e) => setC({ ...c, all: e.target.checked })} data-testid="su-c-all" /> {t('setup.everyone')}</label>
            <Field label={t('setup.designations')} name="designations" error={ce} hint={t('setup.csvHint')}><input value={c.designations} onChange={(e) => setC({ ...c, designations: e.target.value })} data-testid="su-c-desig" /></Field>
            <Field label={t('setup.trades')} name="trades" error={ce} hint={t('setup.csvHint')}><input value={c.trades} onChange={(e) => setC({ ...c, trades: e.target.value })} data-testid="su-c-trades" /></Field>
            <Field label={t('setup.validity')} name="validityMonths" error={ce}><input id="su-f-c-validity" type="number" min="1" inputMode="numeric" value={c.validityMonths} onChange={(e) => setC({ ...c, validityMonths: e.target.value })} data-testid="su-c-validity" /></Field>
            <Field label={t('setup.passScore')} name="passScore" error={ce}><input id="su-f-c-pass" type="number" min="0" max="100" inputMode="numeric" value={c.passScore} onChange={(e) => setC({ ...c, passScore: e.target.value })} data-testid="su-c-pass" /></Field>
            <Field label={t('setup.certGives')} name="certTypeCode" error={ce}><select id="su-f-c-cert" value={c.certTypeCode} onChange={(e) => setC({ ...c, certTypeCode: e.target.value })} data-testid="su-c-cert"><option value="">—</option>{(types.data ?? []).map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select></Field>
            {saveBtn('courses', 'su-c-save')}
          </form>
        </div>
      )}
      {tab === 'types' && (
        <div role="tabpanel" id="su-panel-types" aria-labelledby="su-tab-types">
          <h2><Truncate text={t('setup.certTypes')} lines={2} /></h2>
          {types.isError ? <ErrorState error={types.error} onRetry={types.refetch} /> : types.isPending ? <Skeleton label={t('setup.certTypes')} rows={2} /> : (
            <>
              <AsOf query={types} t={t} testid="su-asof" />
              {(types.data ?? []).length === 0 ? <p className="muted">{t('setup.noTypes')}</p> : <ul className="mdm-list" data-testid="su-types">{types.data.map((x) => <li key={x.id} data-code={x.code}><strong>{x.code}</strong> {x.name} · {x.validityMonths ? t('setup.months', { n: x.validityMonths }) : '—'} · {t('setup.alert', { n: x.alertDays })}{(x.requiredFor?.designationCodes ?? []).length ? ` · ${t('setup.neededBy')} ${x.requiredFor.designationCodes.join(', ')}` : ''}{(x.requiredFor?.tradeCodes ?? []).length ? ` · ${x.requiredFor.tradeCodes.join(', ')}` : ''}</li>)}</ul>}
            </>
          )}
          <form className="mdm-panel mdm-fields" noValidate aria-label={t('setup.newType')} data-testid="su-type-form" onSubmit={(e) => { e.preventDefault(); save('types', checkCertType(ct), () => trn.saveCertType({ code: ct.code, name: ct.name.trim(), nameHi: ct.nameHi.trim() || null, validityMonths: ct.validityMonths ? Number(ct.validityMonths) : null, alertDays: Number(ct.alertDays || 30), requiredFor: { ...(csv(ct.designations).length ? { designationCodes: csv(ct.designations) } : {}), ...(csv(ct.trades).length ? { tradeCodes: csv(ct.trades) } : {}) }, mandatory: true }), t('setup.saved'), () => setCt({ ...ct, code: '', name: '', nameHi: '' })); }}>
            <h3><Truncate text={t('setup.newType')} lines={2} /></h3>
            {summary('types', { code: 'su-f-t-code', name: 'su-f-t-name', nameHi: 'su-f-t-namehi', validityMonths: 'su-f-t-validity', alertDays: 'su-f-t-alert' }, { code: t('setup.code'), name: t('cert.type'), nameHi: t('setup.titleHi'), validityMonths: t('setup.validity'), alertDays: t('setup.alertDays') })}
            <Field label={t('setup.code')} name="code" error={te} hint={t('setup.codeHint')}><input id="su-f-t-code" value={ct.code} maxLength={30} onChange={(e) => setCt({ ...ct, code: e.target.value.toUpperCase() })} required data-testid="su-t-code" /></Field>
            <Field label={t('cert.type')} name="name" error={te}><input id="su-f-t-name" value={ct.name} maxLength={100} onChange={(e) => setCt({ ...ct, name: e.target.value })} required data-testid="su-t-name" /></Field>
            <Field label={t('setup.titleHi')} name="nameHi" error={te}><input id="su-f-t-namehi" value={ct.nameHi} maxLength={100} onChange={(e) => setCt({ ...ct, nameHi: e.target.value })} data-testid="su-t-namehi" /></Field>
            <Field label={t('setup.validity')} name="validityMonths" error={te}><input id="su-f-t-validity" type="number" min="1" inputMode="numeric" value={ct.validityMonths} onChange={(e) => setCt({ ...ct, validityMonths: e.target.value })} data-testid="su-t-validity" /></Field>
            <Field label={t('setup.alertDays')} name="alertDays" error={te}><input id="su-f-t-alert" type="number" min="0" inputMode="numeric" value={ct.alertDays} onChange={(e) => setCt({ ...ct, alertDays: e.target.value })} data-testid="su-t-alert" /></Field>
            <Field label={t('setup.neededByDesignations')} name="designations" error={te} hint={t('setup.csvHint')}><input value={ct.designations} onChange={(e) => setCt({ ...ct, designations: e.target.value })} data-testid="su-t-desig" /></Field>
            <Field label={t('setup.neededByTrades')} name="trades" error={te} hint={t('setup.csvHint')}><input value={ct.trades} onChange={(e) => setCt({ ...ct, trades: e.target.value })} data-testid="su-t-trades" /></Field>
            {saveBtn('types', 'su-t-save')}
          </form>
        </div>
      )}
      {tab === 'skills' && (
        <div role="tabpanel" id="su-panel-skills" aria-labelledby="su-tab-skills">
          <h2><Truncate text={t('setup.skills')} lines={2} /></h2>
          {skills.isError ? <ErrorState error={skills.error} onRetry={skills.refetch} /> : skills.isPending ? <Skeleton label={t('setup.skills')} rows={2} /> : (
            <>
              <AsOf query={skills} t={t} testid="su-asof" />
              {(skills.data ?? []).length === 0 ? <p className="muted">{t('setup.noSkills')}</p> : <ul className="mdm-list" data-testid="su-skills">{skills.data.map((x) => <li key={x.id} data-code={x.code}><strong>{x.code}</strong> {x.name}{x.trade ? ` · ${x.trade}` : ''}</li>)}</ul>}
            </>
          )}
          <form className="mdm-panel mdm-fields" noValidate aria-label={t('setup.newSkill')} data-testid="su-skill-form" onSubmit={(e) => { e.preventDefault(); save('skills', checkSkill(sk), () => trn.saveSkillDef({ code: sk.code, name: sk.name.trim(), nameHi: sk.nameHi.trim() || null, trade: sk.trade.trim() || null }), t('setup.saved'), () => setSk({ ...sk, code: '', name: '', nameHi: '' })); }}>
            <h3><Truncate text={t('setup.newSkill')} lines={2} /></h3>
            {summary('skills', { code: 'su-f-s-code', name: 'su-f-s-name', nameHi: 'su-f-s-namehi', trade: 'su-f-s-trade' }, { code: t('setup.code'), name: t('skill.skill'), nameHi: t('setup.titleHi'), trade: t('skill.trade') })}
            <Field label={t('setup.code')} name="code" error={se} hint={t('setup.codeHint')}><input id="su-f-s-code" value={sk.code} maxLength={30} onChange={(e) => setSk({ ...sk, code: e.target.value.toUpperCase() })} required data-testid="su-s-code" /></Field>
            <Field label={t('skill.skill')} name="name" error={se}><input id="su-f-s-name" value={sk.name} maxLength={100} onChange={(e) => setSk({ ...sk, name: e.target.value })} required data-testid="su-s-name" /></Field>
            <Field label={t('setup.titleHi')} name="nameHi" error={se}><input id="su-f-s-namehi" value={sk.nameHi} maxLength={100} onChange={(e) => setSk({ ...sk, nameHi: e.target.value })} data-testid="su-s-namehi" /></Field>
            <Field label={t('skill.trade')} name="trade" error={se}><input id="su-f-s-trade" value={sk.trade} maxLength={40} onChange={(e) => setSk({ ...sk, trade: e.target.value })} data-testid="su-s-trade" /></Field>
            {saveBtn('skills', 'su-s-save')}
          </form>
        </div>
      )}
      <p className="small hr-links"><Link to="/training"><Truncate text={t('cal.title')} /></Link><Link to="/training/skills"><Truncate text={t('skill.title')} /></Link></p>
    </section>
  );
}
