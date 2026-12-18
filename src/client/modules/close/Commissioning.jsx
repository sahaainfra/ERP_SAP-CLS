import { CloseTable, Progress, recordedBy, statusColumn } from './CloseTable.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Card } from '../../platform/design/Card.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import { useDraft } from '../../platform/forms/useDraft.js';
import { useT } from '../../platform/i18n/index.js';
import { useSession } from '../core/api/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from '../eng/common.js';
import { FormErrors, check } from '../fin/masterParts.jsx';
import { ID, dateOk, istToday, summary } from '../fin/pageParts.jsx';
import { TONE, post, qs, read } from './common.js';
import { SignFields, atField, holds, len, moved, useAct, useSign } from './parts.jsx';

// Part 26.01: testing, pre-commissioning and commissioning. The overview (completion by system and the systems register), a system
// (tags and check sheets, test packs, punch items, readiness and certificates), the test packs and the certificates. Every figure comes
// from the API; the API checks every rule again.
// P702–P704: the register offers a new system only to who may make one (tnc.manage) and keeps the form as a server draft; every form of the
// register and of a system checks what the server checks (the code, the name, a failure's note, the witness and the test date), says it in a
// summary that takes the focus and at the field, puts the server's refusals (a code or tag already used, a certificate not ready) there too and
// keeps what was typed. Each test pack is recorded with its own witness and date. A system that does not exist, or that is outside the
// reader's projects, says so with the way back to the register. The test pack report states its scope (projects, status, test, dates, as of
// today), totals by result that add up to the packs shown, and an empty result that offers to clear the filters.
const DISCIPLINES = ['GENERAL', 'CIVIL', 'MECHANICAL', 'ELECTRICAL', 'INSTRUMENTATION', 'PIPING', 'HVAC', 'FIRE', 'PLUMBING'];
const PACK_TYPES = ['HYDROTEST', 'PNEUMATIC', 'LOOP_CHECK', 'INSULATION', 'FUNCTION', 'PERFORMANCE', 'OTHER'];
const PACK_STATUSES = ['PLANNED', 'PASSED', 'FAILED', 'CANCELLED'];
const CODE = /^[A-Za-z0-9._/-]+$/;
const pct = (s) => (s.total ? `${s.passed} / ${s.total}` : '—');
const Badge = ({ t, status }) => <StatusBadge status={TONE[status] ?? 'DRAFT'} label={t(`st.${status}`)} size="sm" />;
const systemPath = (id) => `/close/commissioning/system?id=${id}`;

function Guard({ q, t, title, children, missing }) {
  if (q.error?.status === 403) return <NoPermission what={title} permission="tnc.view" />;
  if (q.isPending) return <section className="fin-page fin-masters close-tnc"><PageHeader title={title} /><Skeleton label={title} rows={6} /></section>;
  if (q.error?.status === 404 && missing) return missing;
  if (q.error) return <section className="fin-page fin-masters close-tnc"><PageHeader title={title} /><ErrorState error={q.error} onRetry={q.refetch} /></section>;
  return children(q.data, t);
}

export function Commissioning() {
  const t = useT('close'); useT('fin'); usePageTitle(t('cm.title'));
  const session = useSession(); const canMake = holds(session, 'tnc.manage');
  const search = useSearch(); const projectId = search.get('projectId') ?? '';
  const q = useQuery({ queryKey: ['close', 'tnc', 'dashboard', projectId], queryFn: () => read(`/commissioning/dashboard${qs({ projectId })}`), retry: false });
  const opts = useQuery({ queryKey: ['close', 'tnc', 'options'], queryFn: () => read('/commissioning/options'), retry: false });
  const [adding, setAdding] = useState(() => search.get('new') === '1');
  const projects = opts.data?.projects ?? [];
  const scope = projectId ? projects.find((p) => String(p.id) === projectId) : null;
  return <Guard q={q} t={t} title={t('cm.title')}>{(d) => <section className="fin-page fin-masters close-tnc" aria-labelledby="cm-h" data-testid="close-commissioning">
    <PageHeader id="cm-h" title={t('cm.title')} subtitle={t('cm.subtitle')} actions={canMake ? <button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls={adding ? 'cm-new' : undefined} onClick={() => setAdding(!adding)} data-testid="cm-add">{t('cm.add')}</button> : null} />
    <div className="actions-row" role="group" aria-label={t('cm.filter')}>
      <Field name="cm-project" label={t('f.project')}><select id="cm-project" value={projectId} onChange={(e) => navigateTo(`/close/commissioning${qs({ projectId: e.target.value })}`)} data-testid="cm-project">
        <option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}
      </select></Field>
    </div>
    <p className="muted" data-testid="cm-scope">{scope ? t('cm.scopeOne', { project: `${scope.code} ${scope.name}`, n: d.totals.systems }) : t('cm.scopeAll', { n: d.totals.systems, p: projects.length })}</p>
    {adding && canMake && <NewSystem t={t} projects={projects} projectId={projectId} onClose={() => setAdding(false)} onDone={(s) => navigateTo(systemPath(s.id))} />}
    <KpiRow testid="cm-tiles" label={t('cm.title')}>
      <KpiTile testid="cm-k-systems" label={t('cm.kSystems')} kind="count" value={String(d.totals.systems)}>{['MC', 'RFC', 'RFSU'].map((s) => `${s} ${d.totals.byStage[s]}`).join(' · ')}</KpiTile>
      {['A', 'B', 'C'].map((c) => <KpiTile key={c} testid={`cm-k-${c}`} label={t(`cm.kClass${c}`)} kind="quality" value={d.totals.sheetsPassedPct[c] == null ? '—' : `${d.totals.sheetsPassedPct[c]} %`} tone={d.totals.sheetsPassedPct[c] === 100 ? 'success' : 'warning'}>{t('cm.kSheets')}</KpiTile>)}
      <KpiTile testid="cm-k-punch" label={t('cm.kPunchA')} kind="count" value={String(d.totals.punchesOpenA)} tone={d.totals.punchesOpenA ? 'error' : 'success'}>{t('cm.kPunchBody')}</KpiTile>
      <KpiTile testid="cm-k-packs" label={t('cm.kPacks')} kind="count" value={`${d.totals.packsPassed} / ${d.totals.packs}`} to={`/close/test-packs${qs({ projectId })}`}>{t('cm.kPacksBody')}</KpiTile>
    </KpiRow>
    <Card title={t('cm.systems')} testid="cm-systems">
      {!d.systems.length ? <EmptyState compact title={projectId ? t('cm.noneHere') : t('cm.none')} message={projectId ? t('cm.noneHereBody') : t('cm.noneBody')} action={projectId ? <Link className="btn" to="/close/commissioning">{t('f.allProjects')}</Link> : null} /> : <div className="table-scroll"><table className="data-table" data-testid="cm-table">
        <caption className="sr-only">{t('cm.systems')}</caption>
        <thead><tr><th scope="col">{t('f.system')}</th><th scope="col">{t('f.project')}</th><th scope="col">{t('f.discipline')}</th><th scope="col">{t('f.stage')}</th><th scope="col">{t('f.classA')}</th><th scope="col">{t('f.classB')}</th><th scope="col">{t('f.classC')}</th><th scope="col">{t('f.punchesOpen')}</th><th scope="col">{t('f.packs')}</th></tr></thead>
        <tbody>{d.systems.map((s) => <tr key={s.id} data-testid="cm-row" data-code={s.code}>
          <td data-label={t('f.system')}><Link to={systemPath(s.id)}>{s.code}</Link> <Truncate className="muted small" text={s.name} lines={2} /></td>
          <td data-label={t('f.project')}>{s.project}</td><td data-label={t('f.discipline')}>{t(`disc.${s.discipline}`)}</td><td data-label={t('f.stage')}><Badge t={t} status={s.stage} /></td>
          <td data-label={t('f.classA')}>{pct(s.progress.sheets.A)}</td><td data-label={t('f.classB')}>{pct(s.progress.sheets.B)}</td><td data-label={t('f.classC')}>{pct(s.progress.sheets.C)}</td><td data-label={t('f.punchesOpen')}>{s.progress.punchesOpen}</td><td data-label={t('f.packs')}>{`${s.progress.packs.passed} / ${s.progress.packs.total}`}</td>
        </tr>)}</tbody>
      </table></div>}
    </Card>
  </section>}</Guard>;
}

const EMPTY_SYSTEM = { projectId: '', code: '', name: '', discipline: 'GENERAL' };
function NewSystem({ t, projects, projectId, onClose, onDone }) {
  const tf = useT('fin'); const { error, setError, busy, go } = useAct();
  const [v, setV] = useState({ ...EMPTY_SYSTEM, projectId }); const [dirty, setDirty] = useState(false);
  const draft = useDraft({ formCode: 'close.new_system', values: v, dirty, title: v.name || v.code, projectId: v.projectId || null });
  const set = (k, x) => { setDirty(true); setV((s) => ({ ...s, [k]: x })); };
  const resume = () => { const saved = draft.resume(); if (saved) { setV({ ...EMPTY_SYSTEM, ...saved }); setDirty(true); setError(null); } };
  const labels = { projectId: t('f.project'), code: t('f.code'), name: t('f.name'), discipline: t('f.discipline') };
  const save = async (e) => {
    e.preventDefault();
    if (!check(setError, { projectId: !ID.test(v.projectId) && t('v.project'), code: !(len(v.code, 1, 40) && CODE.test(v.code.trim())) && t('v.code'), name: !len(v.name, 3, 200) && t('v.name') }, summary(tf))) return;
    const s = await go(() => post('/commissioning/systems', { projectId: Number(v.projectId), code: v.code.trim(), name: v.name.trim(), discipline: v.discipline }));
    if (s) { setDirty(false); await draft.discard(); onDone(s); }
  };
  const shown = atField(error, 409, 'code');
  return <Card title={t('cm.add')} testid="cm-new">
    <DraftBanner draft={draft} onResume={resume} onDiscard={draft.discard} />
    <form className="form-grid" id="cm-new" onSubmit={save} onBlur={draft.onBlur} noValidate aria-label={t('cm.add')}>
      <FormErrors error={shown} labels={labels} testid="ns-errors" />
      <Field name="projectId" label={t('f.project')} error={shown}><select id="ns-project" name="projectId" value={v.projectId} onChange={(e) => set('projectId', e.target.value)} data-testid="ns-project"><option value="">{t('f.choose')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
      <Field name="code" label={t('f.code')} error={shown} hint={t('u.code')}><input id="ns-code" name="code" maxLength={40} autoComplete="off" value={v.code} onChange={(e) => set('code', e.target.value)} data-testid="ns-code" /></Field>
      <Field name="name" label={t('f.name')} error={shown} hint={t('u.name')}><input id="ns-name" name="name" maxLength={200} value={v.name} onChange={(e) => set('name', e.target.value)} data-testid="ns-name" /></Field>
      <Field name="discipline" label={t('f.discipline')} error={shown}><select id="ns-disc" name="discipline" value={v.discipline} onChange={(e) => set('discipline', e.target.value)} data-testid="ns-disc">{DISCIPLINES.map((x) => <option key={x} value={x}>{t(`disc.${x}`)}</option>)}</select></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="ns-save">{busy ? t('saving') : t('save')}</button><button type="button" className="btn" onClick={onClose} data-testid="ns-cancel">{t('cancel')}</button></div>
    </form>
  </Card>;
}

export function CommissioningSystem() {
  const t = useT('close'); useT('fin'); const search = useSearch(); const id = search.get('id');
  const q = useQuery({ queryKey: ['close', 'tnc', 'system', id], queryFn: () => read(`/commissioning/systems/${id}`), retry: false, enabled: Boolean(id) && ID.test(id) });
  usePageTitle(q.data ? `${q.data.code} ${q.data.name}` : t('sys.title'));
  const back = <Link className="btn" to="/close/commissioning" data-testid="sys-back">{t('sys.back')}</Link>;
  if (!id || !ID.test(id)) return <section className="fin-page fin-masters close-tnc" aria-labelledby="sys-h" data-testid="close-system" data-state="none"><PageHeader id="sys-h" title={t('sys.title')} /><EmptyState title={t('sys.pick')} message={t('sys.pickBody')} action={back} /></section>;
  const missing = <section className="fin-page fin-masters close-tnc" aria-labelledby="sys-h" data-testid="tnc-missing"><PageHeader id="sys-h" title={t('sys.title')} /><EmptyState title={t('sys.missing')} message={t('sys.missingBody')} action={back} /></section>;
  return <Guard q={q} t={t} title={t('sys.title')} missing={missing}>{(s) => <section className="fin-page fin-masters close-tnc" aria-labelledby="sys-h" data-testid="close-system" data-stage={s.stage}>
    <PageHeader id="sys-h" title={`${s.code} ${s.name}`} subtitle={`${s.project} · ${t(`disc.${s.discipline}`)}`} status={<Badge t={t} status={s.stage} />} actions={<Link className="btn" to={`/close/commissioning${qs({ projectId: s.projectId })}`} data-testid="sys-back">{t('sys.back')}</Link>} />
    {!s.can.manage && !s.can.record && <p className="muted" role="note" data-testid="sys-readonly">{t('sys.readOnly')}</p>}
    <Readiness t={t} s={s} />
    <Tags t={t} s={s} />
    <Packs t={t} s={s} />
    <Punches t={t} s={s} />
  </section>}</Guard>;
}

function Readiness({ t, s }) {
  const { error, busy, go } = useAct();
  return <Card title={t('sys.readiness')} subtitle={t('sys.readinessBody')} testid="sys-readiness">
    <Progress label={t('sys.readiness')} done={s.readiness.filter(r => r.ready).length} total={s.readiness.length} />
    <FormErrors error={error} testid="sys-ready-errors" />
    <ul className="plain-list">{s.readiness.map((r) => { const cert = s.certificates.filter((c) => c.kind === r.kind && c.status !== 'REJECTED' && c.status !== 'CANCELLED').at(-1); return <li key={r.kind} data-testid={`sys-ready-${r.kind}`} data-ready={r.ready ? 'yes' : 'no'}>
      <strong>{t(`kind.${r.kind}`)}</strong> {cert ? <Badge t={t} status={cert.status} /> : <StatusBadge status={r.ready ? 'APPROVED' : 'REJECTED'} label={r.ready ? t('sys.ready') : t('sys.notReady')} size="sm" />}
      <Truncate className="small muted" text={cert?.issuedBy ? t('step.issuedBy', { name: cert.issuedBy })
        : cert?.requestedBy ? t('step.requestedBy', { name: cert.requestedBy }) : t('step.noOwner')} />
      {!cert && !r.ready && <ul className="small">{r.blockers.map((b) => <li key={b}>{b}</li>)}</ul>}
      {!cert && r.ready && s.can.request && <button type="button" className="btn btn-small btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => go(() => post(`/commissioning/systems/${s.id}/certificates`, { kind: r.kind }))} data-testid={`sys-request-${r.kind}`}>{t('sys.request')}</button>}
    </li>; })}</ul>
  </Card>;
}

function Tags({ t, s }) {
  const tf = useT('fin'); const add = useAct(); const rec = useAct();
  const [v, setV] = useState({ tagNo: '', description: '' }); const [notes, setNotes] = useState({});
  const addTag = async (e) => {
    e.preventDefault();
    if (!check(add.setError, { tagNo: !len(v.tagNo, 1, 60) && t('v.tag'), description: !len(v.description, 3, 300) && t('v.description') }, summary(tf))) return;
    const x = await add.go(() => post(`/commissioning/systems/${s.id}/tags`, { tagNo: v.tagNo.trim(), description: v.description.trim(), sheets: ['A', 'B', 'C'].map((c) => ({ sheetClass: c, title: t(`sheet.default${c}`) })) }), t('sys.tagAdded'));
    if (x) setV({ tagNo: '', description: '' });
  };
  const record = async (c, result) => {
    const note = (notes[c.id] ?? '').trim();
    if (result === 'FAILED' && !check(rec.setError, { [`note-${c.id}`]: note.length < 5 && t('v.failNote') }, summary(tf))) return;
    const x = await rec.go(() => post(`/commissioning/sheets/${c.id}/record`, { result, ...(note ? { note } : {}) }));
    if (x) setNotes((n) => ({ ...n, [c.id]: '' })); else rec.setError((e) => moved(e, { note: `note-${c.id}` }));
  };
  const recError = rec.error;
  const addError = atField(add.error, 409, 'tagNo');
  const sheets = useMemo(() => s.tags.flatMap(g => g.sheets.map(c => ({ ...c, tagNo: g.tagNo }))), [s.tags]);
  const columns = useMemo(() => [
    { key: 'tagNo', label: t('f.tag') },
    { key: 'sheetClass', label: t('f.class') },
    { key: 'title', label: t('f.sheet') },
    statusColumn(t, 'st.', ['OPEN', 'PASSED', 'FAILED']),
    { key: 'doneBy', label: t('step.owner'), value: c => recordedBy(t, c) },
    { key: 'note', label: t('f.note') },
  ], [t]);
  const noteLabels = Object.fromEntries(s.tags.flatMap((g) => g.sheets.map((c) => [`note-${c.id}`, `${g.tagNo} ${c.sheetClass}: ${t('f.note')}`])));
  return <Card title={t('sys.tags')} testid="sys-tags">
    <Progress label={t('sys.tags')} done={sheets.filter(c => c.status === 'PASSED').length} total={sheets.length} />
    {s.can.record && <p className="muted small" id="sys-note-hint">{t('sys.noteHint')}</p>}
    <FormErrors error={recError} labels={noteLabels} testid="sys-sheet-errors" />
    {!s.tags.length ? <EmptyState compact title={t('sys.noTags')} message={t('sys.noTagsBody')} /> : <CloseTable complete title={t('sys.tags')} testid="sys-sheet-table" rows={sheets} columns={columns} actions={s.can.record && t('f.record')}>
      {c => { const msg = recError?.fields?.[`note-${c.id}`]; return <tr key={c.id} data-testid="sys-sheet" data-class={c.sheetClass} data-status={c.status}>
        <td data-label={t('f.tag')}>{c.tagNo}</td><td data-label={t('f.class')}>{c.sheetClass}</td><td data-label={t('f.sheet')}>{c.title}</td><td data-label={t('f.status')}><Badge t={t} status={c.status} /></td><td data-label={t('step.owner')}><Truncate text={recordedBy(t, c)} lines={2} /></td><td data-label={t('f.note')}><Truncate text={c.note ?? ''} lines={2} /></td>
        {s.can.record && <td data-label={t('f.record')}>{c.status !== 'PASSED' && <div className="actions-row">
          <input name={`note-${c.id}`} aria-label={`${c.tagNo} ${c.sheetClass}: ${t('f.note')}`} aria-describedby={msg ? `err-note-${c.id}` : 'sys-note-hint'} aria-invalid={msg ? true : undefined} maxLength={1000} value={notes[c.id] ?? ''} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} data-testid={`sheet-note-${c.id}`} />
          <button type="button" className="btn btn-small btn-primary" disabled={rec.busy} onClick={() => record(c, 'PASSED')} data-testid={`sheet-pass-${c.id}`}>{t('pass')}</button>
          <button type="button" className="btn btn-small" disabled={rec.busy} onClick={() => record(c, 'FAILED')} data-testid={`sheet-fail-${c.id}`}>{t('fail')}</button>
          {msg && <span className="field-error" id={`err-note-${c.id}`}>{msg}</span>}
        </div>}</td>}
      </tr>; }}
    </CloseTable>}
    {s.can.manage && <form className="form-grid" onSubmit={addTag} noValidate aria-label={t('sys.addTag')} data-testid="sys-tag-form">
      <FormErrors error={addError} labels={{ tagNo: t('f.tag'), description: t('f.description') }} testid="tag-errors" />{add.note && <p role="status" data-testid="tag-note">{add.note}</p>}
      <Field name="tagNo" label={t('f.tag')} error={addError} hint={t('u.tag')}><input id="tag-no" name="tagNo" maxLength={60} autoComplete="off" value={v.tagNo} onChange={(e) => setV({ ...v, tagNo: e.target.value })} data-testid="tag-no" /></Field>
      <Field name="description" label={t('f.description')} error={addError} hint={t('sys.tagHint')}><input id="tag-desc" name="description" maxLength={300} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} data-testid="tag-desc" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={add.busy} aria-busy={add.busy || undefined} data-testid="tag-add">{t('sys.addTag')}</button></div>
    </form>}
  </Card>;
}

function Packs({ t, s }) {
  const tf = useT('fin'); const add = useAct(); const rec = useAct();
  const [v, setV] = useState({ packType: 'HYDROTEST', procedureRef: '' }); const [w, setW] = useState({});
  const of = (id) => w[id] ?? { witnessedBy: '', testedOn: '' };
  const setOf = (id, k, x) => setW((all) => ({ ...all, [id]: { ...of(id), [k]: x } }));
  const addPack = async (e) => {
    e.preventDefault();
    if (!check(add.setError, { procedureRef: !len(v.procedureRef, 2, 120) && t('v.procedure') }, summary(tf))) return;
    const x = await add.go(() => post(`/commissioning/systems/${s.id}/test-packs`, { packType: v.packType, procedureRef: v.procedureRef.trim() }), t('sys.packAdded'));
    if (x) setV({ packType: 'HYDROTEST', procedureRef: '' });
  };
  const record = async (p, result) => {
    const x = of(p.id); const today = istToday();
    const problems = { [`witness-${p.id}`]: !len(x.witnessedBy, 2, 120) && t('v.witness'), [`date-${p.id}`]: (!dateOk(x.testedOn) && t('v.testedOn')) || (x.testedOn > today && t('v.testedFuture', { today })) };
    if (!check(rec.setError, problems, summary(tf))) return;
    const done = await rec.go(() => post(`/commissioning/test-packs/${p.id}/record`, { result, witnessedBy: x.witnessedBy.trim(), testedOn: x.testedOn }));
    if (done) setW((all) => { const n = { ...all }; delete n[p.id]; return n; });
    else rec.setError((e) => moved(e, { witnessedBy: `witness-${p.id}`, testedOn: `date-${p.id}` }));
  };
  const labels = Object.fromEntries(s.testPacks.flatMap((p) => [[`witness-${p.id}`, `${p.docNo}: ${t('f.witness')}`], [`date-${p.id}`, `${p.docNo}: ${t('f.testedOn')}`]]));
  const msg = (name) => rec.error?.fields?.[name];
  return <Card title={t('sys.packs')} testid="sys-packs">
    <FormErrors error={rec.error} labels={labels} testid="pack-errors" />
    {!s.testPacks.length ? <EmptyState compact title={t('tp.none')} message={t('tp.noneBody')} /> : <PackTable t={t} rows={s.testPacks} actions={s.can.record ? (p) => p.status !== 'PASSED' && p.status !== 'CANCELLED' && <div className="actions-row">
      <input name={`witness-${p.id}`} aria-label={`${p.docNo}: ${t('f.witness')}`} placeholder={t('f.witness')} maxLength={120} aria-invalid={msg(`witness-${p.id}`) ? true : undefined} value={of(p.id).witnessedBy} onChange={(e) => setOf(p.id, 'witnessedBy', e.target.value)} data-testid={`pack-witness-${p.id}`} />
      <input name={`date-${p.id}`} type="date" max={istToday()} aria-label={`${p.docNo}: ${t('f.testedOn')}`} aria-invalid={msg(`date-${p.id}`) ? true : undefined} value={of(p.id).testedOn} onChange={(e) => setOf(p.id, 'testedOn', e.target.value)} data-testid={`pack-date-${p.id}`} />
      <button type="button" className="btn btn-small btn-primary" disabled={rec.busy} onClick={() => record(p, 'PASSED')} data-testid={`pack-pass-${p.id}`}>{t('pass')}</button>
      <button type="button" className="btn btn-small" disabled={rec.busy} onClick={() => record(p, 'FAILED')} data-testid={`pack-fail-${p.id}`}>{t('fail')}</button>
    </div> : null} />}
    {s.can.manage && <form className="form-grid" onSubmit={addPack} noValidate aria-label={t('sys.addPack')} data-testid="sys-pack-form">
      <FormErrors error={add.error} labels={{ procedureRef: t('f.procedure'), packType: t('f.packType') }} testid="pack-add-errors" />{add.note && <p role="status" data-testid="pack-note">{add.note}</p>}
      <Field name="packType" label={t('f.packType')} error={add.error}><select id="pack-type" name="packType" value={v.packType} onChange={(e) => setV({ ...v, packType: e.target.value })} data-testid="pack-type">{PACK_TYPES.map((x) => <option key={x} value={x}>{t(`pack.${x}`)}</option>)}</select></Field>
      <Field name="procedureRef" label={t('f.procedure')} error={add.error} hint={t('u.procedure')}><input id="pack-proc" name="procedureRef" maxLength={120} value={v.procedureRef} onChange={(e) => setV({ ...v, procedureRef: e.target.value })} data-testid="pack-proc" /></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={add.busy} aria-busy={add.busy || undefined} data-testid="pack-add">{t('sys.addPack')}</button></div>
    </form>}
  </Card>;
}

function PackTable({ t, rows, actions, links = false, caption }) {
  const columns = useMemo(() => [
    { key: 'docNo', label: t('f.docNo') },
    { key: 'system', label: t('f.system') },
    { key: 'packType', label: t('f.packType'), value: p => t(`pack.${p.packType}`) },
    { key: 'procedureRef', label: t('f.procedure') },
    statusColumn(t, 'st.', ['PLANNED', 'PASSED', 'FAILED', 'CANCELLED']),
    { key: 'witnessedBy', label: t('f.witness'), value: p => [p.witnessedBy, p.witnessParty].filter(Boolean).join(' · ') },
    { key: 'testedOn', label: t('f.testedOn'), type: 'date' },
  ], [t]);
  return <CloseTable testid="pack-table" title={caption ?? t('sys.packs')} rows={rows} columns={columns} complete={!links} actions={actions && t('f.record')}>
    {p => <tr key={p.id} data-testid="pack-row" data-status={p.status}>
      <td data-label={t('f.docNo')}>{p.docNo}</td><td data-label={t('f.system')}>{links ? <Link to={systemPath(p.systemId)}>{p.system}</Link> : p.system}</td><td data-label={t('f.packType')}>{t(`pack.${p.packType}`)}</td><td data-label={t('f.procedure')}>{p.procedureRef}</td><td data-label={t('f.status')}><Badge t={t} status={p.status} /></td><td data-label={t('f.witness')}>{[p.witnessedBy, p.witnessParty].filter(Boolean).join(' · ')}</td><td data-label={t('f.testedOn')}>{p.testedOn ?? ''}</td>
      {actions && <td data-label={t('f.record')}>{actions(p)}</td>}
    </tr>}
  </CloseTable>;
}

function Punches({ t, s }) {
  const tf = useT('fin'); const { error, setError, note, busy, go } = useAct();
  const opts = useQuery({ queryKey: ['close', 'tnc', 'options', s.projectId], queryFn: () => read(`/commissioning/options${qs({ projectId: s.projectId })}`), enabled: s.can.manage, retry: false });
  const [snagId, setSnagId] = useState('');
  const linked = new Set(s.punches.map((p) => p.id));
  const free = (opts.data?.snags ?? []).filter((x) => !linked.has(x.id));
  const link = async (e) => {
    e.preventDefault();
    if (!check(setError, { snagId: !ID.test(snagId) && t('v.snag') }, summary(tf))) return;
    if (await go(() => post(`/commissioning/systems/${s.id}/punches`, { snagId: Number(snagId) }), t('sys.punchLinked'))) setSnagId('');
  };
  const shown = atField(error, 409, 'snagId');
  return <Card title={t('sys.punches')} subtitle={t('sys.punchesBody')} testid="sys-punches">
    {!s.punches.length ? <EmptyState compact title={t('sys.noPunches')} message={t('sys.noPunchesBody')} /> : <ul className="plain-list">{s.punches.map((p) => <li key={p.id} data-testid="sys-punch" data-class={p.punchClass}>{p.docNo} · {t('f.class')} {p.punchClass} <Badge t={t} status={p.status} /> <span className="small">{p.description}</span></li>)}</ul>}
    {s.can.manage && <form className="form-grid" onSubmit={link} noValidate aria-label={t('sys.linkPunch')} data-testid="sys-punch-form">
      <FormErrors error={shown} labels={{ snagId: t('sys.linkPunch') }} testid="punch-errors" />{note && <p role="status" data-testid="punch-note">{note}</p>}
      <Field name="snagId" label={t('sys.linkPunch')} error={shown} hint={free.length ? null : t('sys.noFreeSnags')}><select id="punch-snag" name="snagId" value={snagId} onChange={(e) => setSnagId(e.target.value)} data-testid="punch-snag"><option value="">{t('f.choose')}</option>{free.map((x) => <option key={x.id} value={x.id}>{x.docNo} · {x.punchClass} · {x.description}</option>)}</select></Field>
      <div className="actions-row ff-actionbar"><button type="submit" className="btn" disabled={busy} aria-busy={busy || undefined} data-testid="punch-link">{t('sys.link')}</button></div>
    </form>}
  </Card>;
}

// P704: the report's filters are in the address (Back and a shared link give the same report): project and status are asked of the server,
// the test and the test dates are applied to its answer. A date range that cannot be read, or ends before it starts, is said at the filter and
// not applied.
const FILTERS = ['projectId', 'status', 'packType', 'from', 'to'];
export function TestPacks() {
  const t = useT('close'); usePageTitle(t('tp.title'));
  const search = useSearch(); const f = Object.fromEntries(FILTERS.map((k) => [k, search.get(k) ?? '']));
  const q = useQuery({ queryKey: ['close', 'tnc', 'packs', f.projectId, f.status], queryFn: () => read(`/commissioning/test-packs${qs({ projectId: f.projectId, status: f.status })}`), retry: false });
  const opts = useQuery({ queryKey: ['close', 'tnc', 'options'], queryFn: () => read('/commissioning/options'), retry: false });
  const setF = (k, v) => navigateTo(`/close/test-packs${qs({ ...f, [k]: v })}`);
  const fromBad = f.from && !dateOk(f.from); const toBad = f.to && !dateOk(f.to); const order = !fromBad && !toBad && f.from && f.to && f.from > f.to;
  const dates = !fromBad && !toBad && !order;
  return <Guard q={q} t={t} title={t('tp.title')}>{(all) => {
    const rows = all.filter((p) => (!f.packType || p.packType === f.packType) && (!dates || ((!f.from || (p.testedOn && p.testedOn >= f.from)) && (!f.to || (p.testedOn && p.testedOn <= f.to)))));
    const by = Object.fromEntries(PACK_STATUSES.map((st) => [st, rows.filter((p) => p.status === st).length]));
    const projects = opts.data?.projects ?? []; const project = projects.find((p) => String(p.id) === f.projectId);
    const any = FILTERS.some((k) => f[k]);
    const scope = [project ? `${project.code} ${project.name}` : t('tp.allProjects', { n: projects.length }), f.status ? t(`st.${f.status}`) : t('tp.allStatuses'), f.packType ? t(`pack.${f.packType}`) : t('tp.allTests'), dates && (f.from || f.to) ? t('tp.tested', { from: f.from || '…', to: f.to || '…' }) : t('tp.anyDate')].join(' · ');
    return <section className="fin-page fin-masters close-tnc" aria-labelledby="tp-h" data-testid="close-test-packs">
      <PageHeader id="tp-h" title={t('tp.title')} subtitle={t('tp.subtitle')} actions={<Link className="btn" to={`/close/commissioning${qs({ projectId: f.projectId })}`} data-testid="tp-register">{t('tp.register')}</Link>} />
      <div className="filters" role="group" aria-label={t('tp.filters')} data-testid="tp-filters">
        <label>{t('f.project')}<select value={f.projectId} onChange={(e) => setF('projectId', e.target.value)} data-testid="tp-project"><option value="">{t('f.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label>{t('f.status')}<select value={f.status} onChange={(e) => setF('status', e.target.value)} data-testid="tp-status"><option value="">{t('tp.allStatuses')}</option>{PACK_STATUSES.map((st) => <option key={st} value={st}>{t(`st.${st}`)}</option>)}</select></label>
        <label>{t('f.packType')}<select value={f.packType} onChange={(e) => setF('packType', e.target.value)} data-testid="tp-type"><option value="">{t('tp.allTests')}</option>{PACK_TYPES.map((x) => <option key={x} value={x}>{t(`pack.${x}`)}</option>)}</select></label>
        <label>{t('tp.from')}<input type="date" value={f.from} aria-invalid={fromBad || order ? true : undefined} aria-describedby={fromBad || order ? 'tp-date-error' : undefined} onChange={(e) => setF('from', e.target.value)} data-testid="tp-from" /></label>
        <label>{t('tp.to')}<input type="date" value={f.to} aria-invalid={toBad || order ? true : undefined} aria-describedby={toBad || order ? 'tp-date-error' : undefined} onChange={(e) => setF('to', e.target.value)} data-testid="tp-to" /></label>
        {any && <button type="button" className="btn" onClick={() => navigateTo('/close/test-packs')} data-testid="tp-clear">{t('tp.clear')}</button>}
      </div>
      {!dates && <p className="field-error" role="alert" id="tp-date-error" data-testid="tp-date-error">{order ? t('tp.v.order') : t('tp.v.date')}</p>}
      <p className="muted" data-testid="tp-scope">{t('tp.scope', { scope, today: istToday() })}</p>
      <KpiRow testid="tp-totals" label={t('tp.totals')}>
        <KpiTile testid="tp-k-total" label={t('tp.kTotal')} kind="count" value={String(rows.length)}>{t('tp.kTotalBody')}</KpiTile>
        <KpiTile testid="tp-k-passed" label={t('st.PASSED')} kind="count" value={String(by.PASSED)} tone="success">{t('tp.unit')}</KpiTile>
        <KpiTile testid="tp-k-failed" label={t('st.FAILED')} kind="count" value={String(by.FAILED)} tone={by.FAILED ? 'error' : 'success'}>{t('tp.unit')}</KpiTile>
        <KpiTile testid="tp-k-planned" label={t('st.PLANNED')} kind="count" value={String(by.PLANNED)} tone={by.PLANNED ? 'warning' : 'success'}>{t('tp.kPlannedBody')}</KpiTile>
        {by.CANCELLED > 0 && <KpiTile testid="tp-k-cancelled" label={t('st.CANCELLED')} kind="count" value={String(by.CANCELLED)}>{t('tp.unit')}</KpiTile>}
      </KpiRow>
      <p className="sr-only" role="status" data-testid="tp-summary">{t('tp.summary', { n: rows.length, passed: by.PASSED, failed: by.FAILED, planned: by.PLANNED, cancelled: by.CANCELLED })}</p>
      {all.length >= 500 && <p className="muted" role="note" data-testid="tp-capped">{t('tp.capped')}</p>}
      {!all.length && !any ? <EmptyState title={t('tp.none')} message={t('tp.noneBody')} />
        : !rows.length ? <EmptyState title={t('tp.noMatch')} message={t('tp.noMatchBody')} action={<button type="button" className="btn" onClick={() => navigateTo('/close/test-packs')} data-testid="tp-clear-empty">{t('tp.clear')}</button>} />
          : <Card title={t('tp.title')}><PackTable t={t} rows={rows} links caption={t('tp.caption', { scope })} /></Card>}
    </section>;
  }}</Guard>;
}

// P705: the certificates are read by everyone with tnc.view and signed for the client by who holds tnc.certificate.sign (the project manager). The
// status and the kind are filters in the address. Recording the signature opens its own form under the list: who signed, when (a day that has
// come) and the signed copy, checked as the server checks them, said in a summary and at the fields, with the upload and the signing shown as they
// run. A certificate changed meanwhile offers Reload; a system that is no longer ready says why. What was typed is kept after any refusal.
const CE_STATUSES = ['SUBMITTED', 'APPROVED', 'ISSUED', 'REJECTED', 'CANCELLED'];
const KINDS = ['MC', 'RFC', 'RFSU'];
export function Certificates() {
  const t = useT('close'); useT('fin'); usePageTitle(t('ce.title'));
  const session = useSession(); const canSign = holds(session, 'tnc.certificate.sign');
  const search = useSearch(); const status = search.get('status') ?? ''; const kind = search.get('kind') ?? '';
  const q = useQuery({ queryKey: ['close', 'tnc', 'certs', status, kind], queryFn: () => read(`/commissioning/certificates${qs({ status, kind })}`), retry: false, placeholderData: keepPreviousData });
  const [signing, setSigning] = useState(null); const [issued, setIssued] = useState(null);
  const setF = (k, v) => { setSigning(null); navigateTo(`/close/certificates${qs({ status, kind, [k]: v })}`); };
  return <Guard q={q} t={t} title={t('ce.title')}>{(rows) => {
    const waiting = rows.filter((c) => c.status === 'APPROVED').length; const any = Boolean(status || kind);
    const open = rows.find((c) => c.id === signing && c.status === 'APPROVED');
    return <section className="fin-page fin-masters close-tnc" aria-labelledby="ce-h" aria-busy={q.isPlaceholderData || undefined} data-testid="close-certificates">
      <PageHeader id="ce-h" title={t('ce.title')} subtitle={t('ce.subtitle')} actions={<Link className="btn" to="/close/commissioning" data-testid="ce-register">{t('tp.register')}</Link>} />
      <div className="filters" role="group" aria-label={t('ce.filters')}>
        <label>{t('f.status')}<select value={status} onChange={(e) => setF('status', e.target.value)} data-testid="ce-status"><option value="">{t('ce.allStatuses')}</option>{CE_STATUSES.map((x) => <option key={x} value={x}>{t(`st.${x}`)}</option>)}</select></label>
        <label>{t('f.certificate')}<select value={kind} onChange={(e) => setF('kind', e.target.value)} data-testid="ce-kind"><option value="">{t('ce.allKinds')}</option>{KINDS.map((x) => <option key={x} value={x}>{t(`kind.${x}`)}</option>)}</select></label>
        {any && <button type="button" className="btn" onClick={() => { setSigning(null); navigateTo('/close/certificates'); }} data-testid="ce-clear">{t('tp.clear')}</button>}
      </div>
      <p className="muted" data-testid="ce-scope">{t('ce.scope', { n: rows.length, waiting })}{waiting > 0 && !canSign ? ` ${t('ce.whoSigns')}` : ''}</p>
      {issued && <p role="status" data-testid="ce-done">{t('ce.issued', { doc: issued.docNo, system: issued.system?.code ?? '' })}</p>}
      {!rows.length ? <EmptyState title={any ? t('ce.noMatch') : t('ce.none')} message={any ? t('tp.noMatchBody') : t('ce.noneBody')} action={any ? <button type="button" className="btn" onClick={() => navigateTo('/close/certificates')} data-testid="ce-clear-empty">{t('tp.clear')}</button> : null} />
        : <Card title={t('ce.title')}><div className="table-scroll"><table className="data-table" data-testid="ce-table">
          <caption className="sr-only">{t('ce.title')}</caption>
          <thead><tr><th scope="col">{t('f.docNo')}</th><th scope="col">{t('f.certificate')}</th><th scope="col">{t('f.system')}</th><th scope="col">{t('f.status')}</th><th scope="col">{t('f.client')}</th>{canSign && <th scope="col">{t('f.actions')}</th>}</tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id} data-testid="ce-row" data-kind={c.kind} data-status={c.status}>
            <td data-label={t('f.docNo')}>{c.docNo}</td><td data-label={t('f.certificate')}>{t(`kind.${c.kind}`)}</td><td data-label={t('f.system')}>{c.system ? <Link to={systemPath(c.systemId)}>{c.system.code}</Link> : ''}</td><td data-label={t('f.status')}><Badge t={t} status={c.status} /></td><td data-label={t('f.client')}>{c.clientSignatory ? `${c.clientSignatory} · ${c.clientSignedOn}` : ''}</td>
            {canSign && <td data-label={t('f.actions')}>{c.status === 'APPROVED' && <button type="button" className="btn btn-small" aria-expanded={signing === c.id} aria-controls={signing === c.id ? 'ce-sign-form' : undefined} onClick={() => { setIssued(null); setSigning(signing === c.id ? null : c.id); }} data-testid={`ce-sign-${c.id}`}>{t('ce.sign')}</button>}</td>}
          </tr>)}</tbody>
        </table></div></Card>}
      {canSign && open && <CertSign key={open.id} t={t} c={open} onClose={() => setSigning(null)} onDone={(x) => { setSigning(null); setIssued(x); }} />}
    </section>;
  }}</Guard>;
}

function CertSign({ t, c, onClose, onDone }) {
  const s = useSign({ t, path: `/commissioning/certificates/${c.id}/client-sign`, entity: 'tnc_certificates', entityId: c.id, onDone });
  const labels = { signatory: t('f.signatory'), signedOn: t('f.signedOn'), file: t('f.signedCopy') };
  return <Card title={t('ce.signOf', { doc: c.docNo, system: c.system?.code ?? '' })} testid="ce-sign-card">
    <form className="form-grid" id="ce-sign-form" onSubmit={s.submit} noValidate aria-label={t('ce.signOf', { doc: c.docNo, system: c.system?.code ?? '' })} data-testid="ce-sign-form">
      <FormErrors error={s.error} labels={labels} testid="ce-sign-errors" action={s.error?.status === 409 ? <button type="button" className="btn" onClick={() => { s.reload(); onClose(); }} data-testid="ce-reload">{t('ce.reload')}</button> : null} />
      <p className="muted small">{t('ce.signLead')}</p>
      <SignFields t={t} s={s} prefix="ce" />
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={s.busy} aria-busy={s.busy || undefined} data-testid="ce-sign-save">{s.busy ? t('sign.working') : t('ce.issue')}</button><button type="button" className="btn" onClick={onClose} data-testid="ce-sign-cancel">{t('cancel')}</button></div>
    </form>
  </Card>;
}
