import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PURPOSES, dayIST, eg } from './api.js';
import { checkNewTransmittal } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { FormSummary, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Transmittals (part 11.01, FR-03): outgoing and incoming; a new one picks its drawings from the register (the current revision of each).
// P337: the list's search, sort, page, size and filters in the address, the project kept (a reload, a shared link and Back from a transmittal return to the same rows; the old `projectId=` link still
// opens the project); New only with the right to create; the new transmittal checked before sending (the project, the party of 2 to 160, a due date, at least one drawing) in a summary linked to the field,
// the values and picks kept (Create was greyed out without saying why); the drawings to pick a labelled group with 44 px rows; Create saying it is working and sent once; the register and dashboard
// linked for the same project. Which revisions may go for construction (IFC only) and the rows are the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'tx-f-project', direction: 'tx-f-direction', party: 'tx-f-party', contact: 'tx-f-contact', purpose: 'tx-f-purpose', dueOn: 'tx-f-due', coverNote: 'tx-f-cover', items: 'tx-pick' };
export default function TransmittalsPage() {
  const t = useT('engg');
  usePageTitle(t('tx.listTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const params = useSearch(); const fp = Number(params.get('filter[projectId]') ?? params.get('projectId')) || null;
  const act = useAct('engg'); const { error, busy } = act;
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ projectId: fp ?? '', direction: 'OUT', party: '', contact: '', purpose: 'FOR_APPROVAL', coverNote: '', dueOn: dayIST(14), picked: {} });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, ...(k === 'projectId' ? { picked: {} } : {}) }));
  const dq = useQuery({ queryKey: ['engg', 'pick', f.projectId], queryFn: () => eg.drawings(f.projectId), enabled: open && Boolean(f.projectId), retry: false });
  const rows = (dq.data ?? []).filter((r) => r.currentRevisionId && (f.purpose !== 'FOR_CONSTRUCTION' || r.statusCode === 'IFC'));
  const ids = rows.filter((r) => f.picked[r.id]).map((r) => r.id);
  const label = { projectId: t('f.project'), direction: t('tx.direction'), party: t('tx.party'), contact: t('tx.contact'), purpose: t('tx.purpose'), dueOn: t('tx.due'), coverNote: t('tx.cover'), items: t('tx.pick') };
  const create = async (e) => {
    e.preventDefault();
    const bad = checkNewTransmittal(f, ids.length); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const items = rows.filter((r) => f.picked[r.id]).map((r) => ({ drawingId: r.id, revisionId: r.currentRevisionId, copies: 1 }));
    const r = await act.run('create', () => eg.createTransmittal({ projectId: Number(f.projectId), direction: f.direction, party: f.party.trim(), contact: f.contact.trim() || null, purpose: f.purpose, coverNote: f.coverNote.trim() || null, dueOn: f.dueOn || null, items }));
    if (r?.id) navigateTo(`/engg/transmittal?id=${r.id}`, { force: true });
  };
  return (
    <section aria-labelledby="tx-list-h" data-testid="eg-transmittals" className="hr-cls bd-pages">
      <PageHeader id="tx-list-h" srOnly title={t('tx.listTitle')} />
      <div className="actions-row no-print">
        {perms.includes('engg.transmittal.create') && <button type="button" className="btn btn-primary" onClick={() => { act.setError(null); setOpen(!open); }} aria-expanded={open} data-testid="tx-new">{t('tx.new')}</button>}
        <span className="hr-links" data-testid="tx-links"><Link to={fp ? `/engg/drawings?filter[projectId]=${fp}` : '/engg/drawings'}>{t('nav.drawings')}</Link> · <Link to={fp ? `/engg/dashboard?projectId=${fp}` : '/engg/dashboard'}>{t('dash.title')}</Link></span>
      </div>
      {open && (
        <form className="mdm-panel" aria-label={t('tx.new')} data-testid="tx-new-form" onSubmit={create} noValidate>
          <h2>{t('tx.new')}</h2>
          <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'tx-f-party', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="tx-error" />
          <div className="form-grid">
            <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="tx-f-project" />
            <Field label={t('tx.direction')} name="direction"><select id="tx-f-direction" value={f.direction} onChange={(e) => set('direction', e.target.value)} data-testid="tx-f-direction"><option value="OUT">{t('dir.OUT')}</option><option value="IN">{t('dir.IN')}</option></select></Field>
            <Field label={t('tx.party')} name="party"><input id="tx-f-party" value={f.party} onChange={(e) => set('party', e.target.value)} required maxLength={160} data-testid="tx-f-party" /></Field>
            <Field label={t('tx.contact')} name="contact"><input id="tx-f-contact" value={f.contact} onChange={(e) => set('contact', e.target.value)} maxLength={160} /></Field>
            <Field label={t('tx.purpose')} name="purpose"><select id="tx-f-purpose" value={f.purpose} onChange={(e) => set('purpose', e.target.value)} data-testid="tx-f-purpose">{PURPOSES.filter((p) => f.direction === 'OUT' || p !== 'FOR_CONSTRUCTION').map((p) => <option key={p} value={p}>{t(`purpose.${p}`)}</option>)}</select></Field>
            <Field label={t('tx.due')} name="dueOn"><input id="tx-f-due" type="date" value={f.dueOn} onChange={(e) => set('dueOn', e.target.value)} data-testid="tx-f-due" /></Field>
            <Field label={t('tx.cover')} name="coverNote"><textarea id="tx-f-cover" value={f.coverNote} onChange={(e) => set('coverNote', e.target.value)} rows={2} maxLength={2000} data-testid="tx-f-cover" /></Field>
          </div>
          <fieldset id="tx-pick" data-testid="tx-pick" className="eg-pick"><legend>{t('tx.pick')}{ids.length > 0 ? ` · ${t('tx.picked', { n: ids.length })}` : ''}</legend>
            {!f.projectId ? <p className="muted">{t('f.chooseProject')}</p> : dq.isPending ? <p className="muted">{t('cls.refreshing')}</p> : dq.isError ? <p className="field-error" role="alert">{dq.error?.message}</p> : rows.length === 0 ? <p className="muted" data-testid="tx-nothing">{t('tx.nothingToPick')}</p> : (
              <ul>{rows.map((r) => <li key={r.id}><label><input type="checkbox" checked={Boolean(f.picked[r.id])} onChange={(e) => setF((x) => ({ ...x, picked: { ...x.picked, [r.id]: e.target.checked } }))} data-testid={`tx-pick-${r.drawingNo}`} /> <span>{r.drawingNo} · {r.title} · {t('f.revision')} {r.revision} {r.statusCode}</span></label></li>)}</ul>
            )}
          </fieldset>
          <div className="actions"><button type="button" className="btn" onClick={() => setOpen(false)}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'create'} data-testid="tx-create">{busy === 'create' ? t('cls.working') : t('tx.create')}</button></div>
        </form>
      )}
      <ListReport listCode="engg.transmittals" endpoint="/engg/transmittals" title={t('tx.listTitle')} session={session.data} address rowHref={(r) => `/engg/transmittal?id=${r.id}`} onOpen={(r) => navigateTo(`/engg/transmittal?id=${r.id}`)} cardFields={['docNo', 'party', 'purpose', 'statusLabel']} statusKey="statusLabel"
        empty={{ title: t('tx.emptyTitle'), text: t('tx.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
