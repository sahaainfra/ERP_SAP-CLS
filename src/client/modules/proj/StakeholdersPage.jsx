import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { CHANNELS, FREQS, SKINDS, fetchProjFile, tm } from './api.js';
import { checkComm, checkStakeholder } from './checks.js';
import { AsOf, FormSummary, useAct, useAddressTab } from '../bd/cls.js';
import ProjectPicker from './ProjectPicker.jsx';
import { Tabs, useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stakeholders (part 10.05, FR-02, FR-03): the register of the people and organisations around a project (client, consultant, authorities, funders...) with their influence and interest, and the communication matrix: what is reported to whom, how often and
// by which channel. E-mail and phone are shown to those who hold the right to see contact details.
// P320: the tab in the address; read in India time with Refresh; one action at a time, each saying it is working; a stakeholder and a line of the matrix checked before sending (the organisation, the name,
// a valid e-mail, what is reported) in a summary linked to the field, the values kept; deleting a stakeholder or a line of the matrix asked first with what it touches (a line was deleted at once); Excel
// saying it is working and what went wrong (a failure was silent); the tables labelled scroll regions; 44 px targets. Contact details stay the server's to show.
const LV = ['LOW', 'MEDIUM', 'HIGH'];
const TABS = ['register', 'matrix'];
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const S_FIELD = { skind: 'stk-f-kind', organisation: 'stk-f-org', name: 'stk-f-name', roleTitle: 'stk-f-role', influence: 'stk-f-influence', interest: 'stk-f-interest', email: 'stk-f-email', phone: 'stk-f-phone' };
const C_FIELD = { info: 'comm-f-info', stakeholderId: 'comm-f-stakeholder', audience: 'comm-f-audience', frequency: 'comm-f-frequency', channel: 'comm-f-channel', ownerUser: 'comm-owner' };
export default function StakeholdersPage() {
  const t = useT('proj');
  usePageTitle(t('stk.title'));
  const projectId = Number(useSearch().get('projectId')) || null;
  const q = useQuery({ queryKey: ['proj', 'stakeholders', projectId], queryFn: () => tm.stakeholders(projectId), enabled: Boolean(projectId), retry: false });
  const mq = useQuery({ queryKey: ['proj', 'comm', projectId], queryFn: () => tm.matrix(projectId), enabled: Boolean(projectId), retry: false });
  const [tab0, setTab] = useAddressTab('register'); const tab = TABS.includes(tab0) ? tab0 : 'register'; const [open, setOpen] = useState(null); const act = useAct('proj'); const { error, note, busy } = act;
  const [s, setS] = useState({ skind: 'CLIENT', organisation: '', name: '', roleTitle: '', influence: 'MEDIUM', interest: 'MEDIUM', email: '', phone: '' });
  const [c, setC] = useState({ info: '', stakeholderId: '', audience: '', frequency: 'WEEKLY', channel: 'REPORT', ownerUser: '' });
  const head = <><PageHeader id="stk-h" title={t('stk.title')} subtitle={t('stk.intro')} /><ProjectPicker route="/proj/stakeholders" projectId={projectId} testId="stk-project" /></>;
  if (!projectId) return <section aria-labelledby="stk-h" data-testid="stk-none" className="hr-cls bd-pages">{head}</section>;
  if (q.error?.status === 403) return <NoPermission what={t('stk.title')} permission="proj.stakeholder.view" />;
  if (q.isPending || mq.isPending) return <Skeleton label={t('stk.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const m = mq.data;
  const run = (fn, done, key = 'work') => act.run(key, fn, done);
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const file = (path, name, key) => run(() => fetchProjFile(path, { name, t }), t('bl.downloaded'), key);
  const sLabel = { skind: t('f.type'), organisation: t('stk.organisation'), name: t('f.name'), roleTitle: t('stk.roleTitle'), influence: t('stk.influence'), interest: t('stk.interest'), email: t('stk.email'), phone: t('stk.phone') };
  const cLabel = { info: t('comm.info'), stakeholderId: t('comm.stakeholder'), audience: t('comm.audience'), frequency: t('comm.frequency'), channel: t('comm.channel'), ownerUser: t('comm.owner') };
  const summary = (fields, labels, testid) => <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, msg]) => [fields[k] ?? Object.values(fields)[0], labels[k] ?? k, msg])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} />;
  const toggle = (k) => { act.setError(null); setOpen(open === k ? null : k); };
  const saveS = async (e) => {
    e.preventDefault();
    const bad = checkStakeholder(s); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run(() => tm.addStakeholder({ projectId, ...s, organisation: s.organisation.trim(), name: s.name.trim(), roleTitle: s.roleTitle.trim() || null, email: s.email.trim() || null, phone: s.phone.trim() || null }), t('stk.added'), 'stk-save')) { setOpen(null); setS({ ...s, organisation: '', name: '', roleTitle: '', email: '', phone: '' }); }
  };
  const saveC = async (e) => {
    e.preventDefault();
    const bad = checkComm(c); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await run(() => tm.addComm({ projectId, info: c.info.trim(), stakeholderId: c.stakeholderId ? Number(c.stakeholderId) : null, audience: c.audience.trim() || null, frequency: c.frequency, channel: c.channel, ownerUser: c.ownerUser || null }), t('comm.added'), 'comm-save')) { setOpen(null); setC({ ...c, info: '', audience: '' }); }
  };
  return (
    <section aria-labelledby="stk-h" data-testid="stakeholders" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      {head}
      <AsOf query={q} t={t} testid="stk-asof" />
      {!open && summary({}, {}, 'stk-error')}
      {note && <p className="mdm-banner" role="status" data-testid="stk-note">{note}</p>}
      {busy && <p className="muted small" role="status">{t('cls.working')}</p>}
      <Tabs tabs={TABS} active={tab} onChange={(k) => { setOpen(null); act.setError(null); setTab(k); }} label={t('stk.title')} />
      {tab === 'register' && (
        <div data-testid="stk-register">
          <div className="actions-row no-print">
            {d.can.manage && <button type="button" className="btn btn-primary" onClick={() => toggle('s')} aria-expanded={open === 's'} data-testid="stk-add">{t('stk.add')}</button>}
            {d.can.export && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'stk-xlsx'} onClick={() => file(`/stakeholders/export?projectId=${projectId}&format=xlsx`, 'stakeholders.xlsx', 'stk-xlsx')} data-testid="stk-xlsx">{w('stk-xlsx', t('bl.xlsx'))}</button>}
          </div>
          {open === 's' && (
            <form className="mdm-panel" noValidate aria-label={t('stk.add')} data-testid="stk-form" onSubmit={saveS}>
              <h2>{t('stk.add')}</h2>
              {summary(S_FIELD, sLabel, 'stk-form-error')}
              <div className="form-grid">
                <Field label={t('f.type')} name="skind" error={error}><select value={s.skind} onChange={(e) => setS({ ...s, skind: e.target.value })} id="stk-f-kind" data-testid="stk-f-kind">{SKINDS.map((k) => <option key={k} value={k}>{t(`stk.kind.${k}`)}</option>)}</select></Field>
                <Field label={t('stk.organisation')} name="organisation" error={error}><input value={s.organisation} onChange={(e) => setS({ ...s, organisation: e.target.value })} required maxLength={200} id="stk-f-org" data-testid="stk-f-org" /></Field>
                <Field label={t('f.name')} name="name" error={error}><input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} required maxLength={160} id="stk-f-name" data-testid="stk-f-name" /></Field>
                <Field label={t('stk.roleTitle')} name="roleTitle" error={error}><input value={s.roleTitle} onChange={(e) => setS({ ...s, roleTitle: e.target.value })} maxLength={120} id="stk-f-role" /></Field>
                <Field label={t('stk.influence')} name="influence" error={error}><select value={s.influence} onChange={(e) => setS({ ...s, influence: e.target.value })} id="stk-f-influence" data-testid="stk-f-influence">{LV.map((k) => <option key={k} value={k}>{t(`stk.level.${k}`)}</option>)}</select></Field>
                <Field label={t('stk.interest')} name="interest" error={error}><select value={s.interest} onChange={(e) => setS({ ...s, interest: e.target.value })} id="stk-f-interest" data-testid="stk-f-interest">{LV.map((k) => <option key={k} value={k}>{t(`stk.level.${k}`)}</option>)}</select></Field>
                <Field label={t('stk.email')} name="email" error={error}><input type="email" value={s.email} onChange={(e) => setS({ ...s, email: e.target.value })} maxLength={160} id="stk-f-email" data-testid="stk-f-email" /></Field>
                <Field label={t('stk.phone')} name="phone" error={error}><input value={s.phone} onChange={(e) => setS({ ...s, phone: e.target.value })} maxLength={30} id="stk-f-phone" /></Field>
              </div>
              <div className="actions"><button type="button" className="btn" onClick={() => toggle('s')}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'stk-save'} data-testid="stk-save">{w('stk-save', t('bl.save'))}</button></div>
            </form>
          )}
          {d.rows.length === 0 ? <div className="mdm-banner" data-testid="stk-empty"><strong>{t('stk.emptyTitle')}</strong> {t('stk.emptyText')}</div> : (
            <div className="table-wrap" role="region" aria-label={t('stk.title')} tabIndex={0} data-testid="stk-table"><table className="data-table"><caption>{t('stk.title')}</caption>
              <thead><tr><th scope="col">{t('f.type')}</th><th scope="col">{t('stk.organisation')}</th><th scope="col">{t('f.name')}</th><th scope="col">{t('stk.influence')}</th><th scope="col">{t('stk.interest')}</th><th scope="col">{t('stk.engage')}</th><th scope="col">{t('stk.email')}</th><th scope="col">{t('stk.phone')}</th><th scope="col" className="no-print">{t('wbs.actions')}</th></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.id} data-testid="stk-row" data-name={r.name} className={r.status === 'INACTIVE' ? 'muted' : ''}>
                  <td>{r.kindLabel}</td><td>{r.organisation}</td><th scope="row">{r.name}{r.roleTitle ? <span className="muted small"> · {r.roleTitle}</span> : null}{r.status === 'INACTIVE' ? ` · ${t('wbs.inactive')}` : ''}</th><td>{r.influenceLabel}</td><td>{r.interestLabel}</td><td><StatusBadge status={r.quadrant === 'MANAGE_CLOSELY' ? 'REJECTED' : r.quadrant === 'MONITOR' ? 'DRAFT' : 'IN_REVIEW'} label={t(`stk.quad.${r.quadrant}`)} /></td>
                  <td data-testid="stk-email">{r.contactVisible ? (r.email ?? '—') : t('stk.hidden')}</td><td>{r.contactVisible ? (r.phone ?? '—') : t('stk.hidden')}</td>
                  <td className="no-print">{d.can.manage && <><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `st-${r.id}`} onClick={() => run(() => tm.updateStakeholder(r.id, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE', version: r.rowVersion }), t('wbs.saved'), `st-${r.id}`)} data-testid={`stk-status-${r.id}`}>{r.status === 'ACTIVE' ? t('wbs.deactivate') : t('wbs.activate')}</button><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `del-${r.id}`} onClick={() => { if (act.ask(t('stk.deleteAsk', { name: r.name, organisation: r.organisation }))) run(() => tm.removeStakeholder(r.id), t('stk.deleted'), `del-${r.id}`); }} data-testid={`stk-delete-${r.id}`}>{t('act.delete')}</button></>}</td>
                </tr>))}</tbody></table></div>
          )}
        </div>
      )}
      {tab === 'matrix' && (
        <div data-testid="comm-matrix">
          <p className="muted small">{t('comm.intro')}</p>
          <ul className="op-figures">{m.byFrequency.filter((x) => x.count).map((x) => <li key={x.frequency}>{t(`comm.freq.${x.frequency}`)}: <strong>{x.count}</strong></li>)}</ul>
          <div className="actions-row no-print">
            {m.can.manage && <button type="button" className="btn btn-primary" onClick={() => toggle('c')} aria-expanded={open === 'c'} data-testid="comm-add">{t('comm.add')}</button>}
            {m.can.export && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'comm-xlsx'} onClick={() => file(`/comm-matrix/export?projectId=${projectId}&format=xlsx`, 'communication-matrix.xlsx', 'comm-xlsx')} data-testid="comm-xlsx">{w('comm-xlsx', t('bl.xlsx'))}</button>}
          </div>
          {open === 'c' && (
            <form className="mdm-panel" noValidate aria-label={t('comm.add')} data-testid="comm-form" onSubmit={saveC}>
              <h2>{t('comm.add')}</h2>
              {summary(C_FIELD, cLabel, 'comm-form-error')}
              <div className="form-grid">
                <Field label={t('comm.info')} name="info" error={error}><input value={c.info} onChange={(e) => setC({ ...c, info: e.target.value })} required maxLength={300} id="comm-f-info" data-testid="comm-f-info" /></Field>
                <Field label={t('comm.stakeholder')} name="stakeholderId" error={error}><select value={c.stakeholderId} onChange={(e) => setC({ ...c, stakeholderId: e.target.value })} id="comm-f-stakeholder" data-testid="comm-f-stakeholder"><option value="">—</option>{d.rows.filter((r) => r.status === 'ACTIVE').map((r) => <option key={r.id} value={r.id}>{r.name} · {r.organisation}</option>)}</select></Field>
                <Field label={t('comm.audience')} name="audience" error={error}><input value={c.audience} onChange={(e) => setC({ ...c, audience: e.target.value })} maxLength={160} id="comm-f-audience" /></Field>
                <Field label={t('comm.frequency')} name="frequency" error={error}><select value={c.frequency} onChange={(e) => setC({ ...c, frequency: e.target.value })} id="comm-f-frequency" data-testid="comm-f-frequency">{FREQS.map((k) => <option key={k} value={k}>{t(`comm.freq.${k}`)}</option>)}</select></Field>
                <Field label={t('comm.channel')} name="channel" error={error}><select value={c.channel} onChange={(e) => setC({ ...c, channel: e.target.value })} id="comm-f-channel">{CHANNELS.map((k) => <option key={k} value={k}>{t(`comm.chan.${k}`)}</option>)}</select></Field>
                <LookupField id="comm-owner" label={t('comm.owner')} lookup="proj/people" valueKey="code" value={c.ownerUser} onChange={(v) => setC({ ...c, ownerUser: v })} />
              </div>
              <div className="actions"><button type="button" className="btn" onClick={() => toggle('c')}>{t('act.close')}</button><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'comm-save'} data-testid="comm-save">{w('comm-save', t('bl.save'))}</button></div>
            </form>
          )}
          {m.rows.length === 0 ? <div className="mdm-banner" data-testid="comm-empty"><strong>{t('comm.emptyTitle')}</strong> {t('comm.emptyText')}</div> : (
            <div className="table-wrap" role="region" aria-label={t('comm.title')} tabIndex={0} data-testid="comm-table"><table className="data-table"><caption>{t('comm.title')}</caption>
              <thead><tr><th scope="col">{t('comm.info')}</th><th scope="col">{t('comm.to')}</th><th scope="col">{t('comm.frequency')}</th><th scope="col">{t('comm.channel')}</th><th scope="col">{t('comm.owner')}</th><th scope="col" className="no-print">{t('wbs.actions')}</th></tr></thead>
              <tbody>{m.rows.map((r) => <tr key={r.id} data-testid="comm-row"><th scope="row">{r.info}</th><td>{r.audience ?? '—'}</td><td>{r.frequencyLabel}</td><td>{r.channelLabel}</td><td>{r.ownerUser ?? '—'}</td><td className="no-print">{m.can.manage && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `cdel-${r.id}`} onClick={() => { if (act.ask(t('comm.deleteAsk', { info: r.info, frequency: r.frequencyLabel }))) run(() => tm.removeComm(r.id), t('stk.deleted'), `cdel-${r.id}`); }} data-testid={`comm-delete-${r.id}`}>{t('act.delete')}</button>}</td></tr>)}</tbody></table></div>
          )}
        </div>
      )}
      <p className="small hr-links"><Link to={`/proj/team?projectId=${projectId}`}>{t('team.title')}</Link> · <Link to="/proj/meetings">{t('mtg.listTitle')}</Link></p>
    </section>
  );
}
