import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import { useState } from 'react';
import { can, usePageTitle } from '../../core/pages/ui.jsx';
import { useOrgTree } from '../api/org.js';
import OrgList, { StatusChip, labelOf } from '../components/OrgList.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import { formatDateTime } from '../../../platform/format.js';
import './OrganisationPage.css';

const TYPES = [['COST', 'Cost centre'], ['PROFIT', 'Profit centre']];
const LINKS = [['DEPARTMENT', 'Department'], ['PROJECT', 'Project'], ['SITE', 'Site']];

const COLUMNS = [
  { key: 'code', label: 'Code', sort: 'code' }, { key: 'name', label: 'Name', sort: 'name' }, { key: 'type', label: 'Kind', render: (r) => labelOf(TYPES, r.type), text: (r) => r.type, sort: 'type' },
  { key: 'parentCode', label: 'Parent' }, { key: 'linkedType', label: 'Mapped to', render: (r) => (r.linkedType ? `${labelOf(LINKS, r.linkedType)}: ${r.linkedName ?? r.linkedId}` : ''), text: (r) => (r.linkedType ? `${r.linkedType}: ${r.linkedName ?? r.linkedId}` : '') },
  { key: 'status', label: 'Status', sort: 'status' },
];
const FIELDS = [
  { name: 'code', label: 'Code', type: 'text', required: true, max: 30 }, { name: 'name', label: 'Name', type: 'text', required: true, max: 160 },
  { name: 'type', label: 'Kind', type: 'select', options: TYPES, required: true, default: 'COST' }, { name: 'parentId', label: 'Parent', type: 'ref', ref: 'cost-centres' },
  { name: 'linkedType', label: 'Mapped to', type: 'link' },
];

const Branch = ({ nodes }) => (
  <ul className="chart-plain">
    {nodes.map((n) => (
      <li key={n.id} data-testid={`cc-${n.code}`}>
        <strong>{n.code}</strong> {n.name} <span className="chip chip-not_applicable"><Truncate text={labelOf(TYPES, n.type)} /></span> {n.linkedType && <span className="muted small">{labelOf(LINKS, n.linkedType)} #{n.linkedId}</span>} {n.status !== 'ACTIVE' && <StatusChip status={n.status} />}
        {n.children.length > 0 && <Branch nodes={n.children} />}
      </li>
    ))}
  </ul>
);

function countCentres(nodes) {
  return nodes.reduce((total, node) => total + 1 + countCentres(node.children), 0);
}

function Hierarchy({ scope, canManage }) {
  const t = useT('iam');
  const tree = useOrgTree();
  const nodes = tree.isSuccess ? tree.data.costCentres : null;
  return (
    <>
      <QueryState query={tree} what={t('query.theHierarchy')} permission="org.view" />
      {nodes && <p role="status" className="organisation-summary">
        {scope} · {t('organisation.allRecords')} · {t('organisation.matching', { total: countCentres(nodes) })} · {t('organisation.updated', { time: formatDateTime(new Date(tree.dataUpdatedAt).toISOString()) })}
      </p>}
      {nodes && (nodes.length === 0 ? <EmptyState title={t('costCentres.noCostOrProfit')} message={canManage && (t('costCentres.addTheFirstOne'))} /> : <Branch nodes={nodes} />)}
    </>
  );
}

export default function CostCentresPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('costCentres.costProfitCentres'));
  const [view, setView] = useState('list');
  const scope = t('organisation.companyScope', { id: session.companyId });
  const canManage = can(session, 'org.costcentre.manage');
  function moveTab(event) {
    const other = view === 'list' ? 'hierarchy' : 'list';
    const next = { ArrowLeft: other, ArrowRight: other, Home: 'list', End: 'hierarchy' }[event.key];
    if (!next) return;
    event.preventDefault();
    setView(next);
    event.currentTarget.querySelector(`#cctab-${next}`).focus();
  }
  return (
    <section className="iam-page organisation-report" aria-labelledby="page-title">
      <nav aria-label={t('costCentres.breadcrumb')} className="breadcrumb">{t('costCentres.administrationOrganisationCostProfit')}</nav>
      <PageHeader id="page-title" title={t('costCentres.costProfitCentres')} />
      <div onKeyDown={moveTab} role="tablist" aria-label={t('costCentres.views')} className="actions">
        {[['list', 'List'], ['hierarchy', 'Hierarchy']].map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`cctab-${id}`} aria-controls="cost-centres-panel" tabIndex={view === id ? 0 : -1} aria-selected={view === id} className={`btn${view === id ? ' btn-primary' : ''}`} onClick={() => setView(id)}><Truncate text={iamLabel(t, label)} /></button>
        ))}
      </div>
      <div id="cost-centres-panel" role="tabpanel" aria-labelledby={`cctab-${view}`}>
        {view === 'list'
          ? <OrgList reportScope={scope} entity="cost-centres" title={t('costCentres.costCentres')} noun={t('labels.costCentreLower')} columns={COLUMNS} fields={FIELDS} canManage={canManage} filters={[{ name: 'type', label: 'Kind', options: TYPES }, { name: 'linkedType', label: 'Mapped to', options: LINKS }]} hint={t('labels.costAndProfitCentresFormAHierarchy')} />
          : <Hierarchy scope={scope} canManage={canManage} />}
      </div>
    </section>
  );
}
