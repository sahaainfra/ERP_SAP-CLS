import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import '../iam.css';
import { useEffect, useRef, useState } from 'react';
import { Field, FormDialog, can, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
import { useOrgTree, useOrgUpdate } from '../api/org.js';
import { StatusChip } from '../components/OrgList.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './OrgChartPage.css';

const VIEWS = [['departments', 'orgChart.departments'], ['branches', 'orgChart.branchesAndRegions'], ['projects', 'orgChart.projectsAndSites'], ['locations', 'orgChart.locations']];
const flatten = (nodes, depth = 0) => nodes.flatMap((n) => [{ ...n, depth }, ...flatten(n.children ?? [], depth + 1)]);
const descendantIds = (node) => [node.id, ...(node.children ?? []).flatMap(descendantIds)];

/** Keep the nodes that match the search, and the ancestors that lead to them. */
function prune(nodes, q) {
  if (!q) return nodes;
  return nodes.flatMap((n) => {
    const kids = prune(n.children ?? [], q);
    const hit = [n.code, n.name, n.headName ?? ''].some((v) => v.toLowerCase().includes(q));
    return hit || kids.length ? [{ ...n, children: hit ? n.children : kids }] : [];
  });
}

function DeptNode({ node, canMove, closed, toggle, drag, setDrag, onDrop, onMove, searching }) {
  const t = useT('iam');
  const kids = node.children ?? [];
  const isOpen = searching || !closed.has(node.id);
  const blocked = drag && descendantIds(drag).includes(node.id);
  return (
    <li role="treeitem" aria-expanded={kids.length ? isOpen : undefined} data-testid={`chart-${node.code}`}>
      <div
        className={`chart-node${drag?.id === node.id ? ' chart-dragging' : ''}`}
        draggable={canMove && !searching}
        onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(node.id)); setDrag(node); }}
        onDragEnd={() => setDrag(null)}
        onDragOver={(e) => { if (drag && !blocked) e.preventDefault(); }}
        onDrop={(e) => { e.preventDefault(); if (drag && !blocked) onDrop(drag, node); }}
      >
        {kids.length > 0 ? <button type="button" className="btn btn-small" onClick={() => toggle(node.id)} aria-label={t(isOpen ? 'orgChart.collapseNode' : 'orgChart.expandNode', { name: node.name })}><Truncate text={isOpen ? '−' : '+'} /></button> : <span className="chart-leaf" />}
        <strong>{node.code}</strong> <span>{node.name}</span>
        <span className="muted small">{node.kind === 'DIVISION' ? t('orgChart.division') : t('orgChart.department')}{node.headName ? t('detail.head', { name: node.headName }) : ''}</span>
        {node.status !== 'ACTIVE' && <StatusChip status={node.status} />}
        {canMove && <button type="button" className="btn btn-small" onClick={() => onMove(node)} aria-label={t('orgChart.moveNode', { code: node.code })}><Truncate text={t('orgChart.move')} /></button>}
      </div>
      {kids.length > 0 && isOpen && (
        <ul role="group">{kids.map((k) => <DeptNode key={k.id} node={k} canMove={canMove} closed={closed} toggle={toggle} drag={drag} setDrag={setDrag} onDrop={onDrop} onMove={onMove} searching={searching} />)}</ul>
      )}
    </li>
  );
}

function Plain({ nodes, label }) {
  const t = useT('iam');
  return (
    <ul className="chart-plain" aria-label={label}>
      {nodes.map((n) => (
        <li key={n.id}><strong>{n.code}</strong> {n.name} {n.status && n.status !== 'ACTIVE' && <StatusChip status={n.status} />}
          {(n.children?.length ?? 0) > 0 && <Plain nodes={n.children} label={t('orgChart.childNodes', { name: n.name })} />}
          {(n.sites?.length ?? 0) > 0 && <Plain nodes={n.sites} label={t('orgChart.nodeSites', { name: n.name })} />}
        </li>
      ))}
    </ul>
  );
}

export default function OrgChartPage({ session }) {
  const tt = useT('iam');
  usePageTitle(tt('orgChart.organisationChart'));
  const tree = useOrgTree();
  const update = useOrgUpdate('departments');
  const [view, setView] = useState('departments');
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState(new Set());
  const [drag, setDrag] = useState(null);
  const [undo, setUndo] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [moving, setMoving] = useState(null);
  const dialog = useRef(null);
  const parentSelect = useRef(null);
  const [parentChoice, setParentChoice] = useState('');
  useEffect(() => {
    if (!moving || !parentSelect.current) return;
    const select = parentSelect.current;
    // Preserve the live choice while recording the saved parent for the shared discard guard.
    const choice = select.value;
    for (const option of select.options) option.defaultSelected = option.value === String(moving.parentId ?? '');
    select.value = choice;
    select.focus();
  }, [moving]);
  const [draftError, setDraftError] = useState(null);
  const oneWrite = useOneAtATime();
  useEffect(() => {
    const element = dialog.current;
    const clear = () => { setMoving(null); setDraftError(null); };
    element.addEventListener('close', clear);
    return () => element.removeEventListener('close', clear);
  }, []);
  const canMove = can(session, 'org.hr.manage');
  const t = tree.isError ? undefined : tree.data;
  const query = q.trim().toLowerCase();
  const departments = t ? prune(t.departments, query) : [];

  const matches = n => `${n.code} ${n.name}`.toLowerCase().includes(query);
  const otherNodes = !t || view === 'departments' ? [] : view === 'branches' ? prune(t.branches, query)
    : view === 'projects' ? t.projects.filter(p => matches(p) || p.sites.some(matches))
    : t.locations.filter(matches);

  const toggle = (id) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const all = flatten(t?.departments ?? []);
  const current = moving && all.find(n => n.id === moving.id);
  const excluded = new Set(current ? descendantIds(current) : []);
  const parents = all.filter(n => !excluded.has(n.id));
  async function refreshMove(node) {
    const select = parentSelect.current;
    const fresh = await tree.refetch();
    if (!dialog.current?.open || parentSelect.current !== select || fresh.isError) return;
    const latest = flatten(fresh.data.departments).find(n => n.id === node.id);
    if (latest) {
      setMoving(latest);
      setDraftError({ form: tt('orgChart.reviewChange') });
    } else {
      setDraftError({ form: tt('orgChart.unitUnavailable') });
    }
  }
  const move = oneWrite(async (node, parentId, fromForm = false) => {
    const showError = fromForm ? setDraftError : setError;
    showError(null);
    if (!t || !canMove || !node) return false;
    if ((node.parentId ?? null) === parentId) {
      if (fromForm) showError({ form: tt('orgChart.chooseDifferent'), fields: { parentId: tt('orgChart.currentParent') } });
      return false;
    }
    if (fromForm && (!current || (parentId !== null && !parents.some(n => n.id === parentId)))) {
      showError({ form: tt('orgChart.invalidParent') });
      return false;
    }
    try {
      const out = await update.mutateAsync({ id: node.id, parentId, version: node.version });
      setUndo({ id: node.id, parentId: node.parentId ?? null, version: out.version, name: node.name });
      setNotice(tt('feedback.moved', { name: node.name }));
      return true;
    } catch (err) {
      const info = errorInfo(err);
      showError(info.fields?.code ? { ...info, form: err.message } : info);
      if (info.fields?.version) {
        if (fromForm) await refreshMove(node);
        else {
          setError({ ...info, form: err.message });
          await tree.refetch();
        }
      }
      return false;
    }
  });
  const doUndo = oneWrite(async () => {
    if (!t || !canMove || !undo) return;
    setError(null);
    try {
      await update.mutateAsync({ id: undo.id, parentId: undo.parentId, version: undo.version });
      setUndo(null);
      setNotice(tt('feedback.undoMove', { name: undo.name }));
    } catch (err) {
      const info = errorInfo(err);
      setError(info.fields?.version ? { ...info, form: err.message } : info);
      if (info.fields?.version) {
        setUndo(null);
        await tree.refetch();
      }
    }
  });
  function switchTab(event) {
    const i = VIEWS.findIndex(([key]) => key === view);
    const last = VIEWS.length - 1;
    const next = { ArrowLeft: (i + last) % VIEWS.length, ArrowRight: (i + 1) % VIEWS.length, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setView(VIEWS[next][0]);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }

  return (
    <section className="iam-page org-chart-page" aria-labelledby="page-title">
      <nav aria-label={tt('orgChart.breadcrumb')} className="breadcrumb">{tt('orgChart.administrationOrganisationChart')}</nav>
      <PageHeader id="page-title" title={tt('orgChart.organisationChart')} actions={<><div className="actions"><button type="button" className="btn btn-primary" disabled={!t} onClick={() => window.print()}><Truncate text={tt('orgChart.printOrSaveAs')} /></button></div></>} subtitle={<>{t?.company ? `${t.company.name}. ` : ''}{tt('orgChart.divisionsAndDepartmentsWith')}{' '}{canMove ? tt('orgChart.dragADepartmentOnto') + " " : ''}{tt('orgChart.personLevelReportingLines')}</>} />
      <div onKeyDown={switchTab} role="tablist" aria-label={tt('orgChart.chartViews')} className="actions">
        {VIEWS.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`ctab-${id}`} aria-controls="org-chart-panel" tabIndex={view === id ? 0 : -1} aria-selected={view === id} className={`btn${view === id ? ' btn-primary' : ''}`} onClick={() => setView(id)}><Truncate text={tt(label)} /></button>
        ))}
      </div>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{tt('orgChart.searchTheChart')}</span><input type="search" placeholder={tt('orgChart.searchCodeNameOr')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        {view === 'departments' && <button type="button" className="btn" onClick={() => setClosed(new Set())}><Truncate text={tt('orgChart.expandAll')} /></button>}
        {view === 'departments' && <button type="button" className="btn" onClick={() => setClosed(new Set(flatten(t?.departments ?? []).filter((n) => n.children?.length).map((n) => n.id)))}><Truncate text={tt('orgChart.collapseAll')} /></button>}
        {t && canMove && undo && <button disabled={update.isPending} type="button" className="btn" onClick={doUndo}><Truncate text={tt('orgChart.undoMove')} /></button>}
      </div>
      <p role="status" className="notice" data-testid="chart-notice">{notice}</p>
      {error && <p className="field-error" role="alert">{error.form}</p>}
      <QueryState query={tree} what={tt('query.theOrganisationChart')} permission="org.view" />
      {t && (
        <div id="org-chart-panel" role="tabpanel" aria-labelledby={`ctab-${view}`} className="chart">
          {view === 'departments' && (departments.length === 0
            ? <EmptyState title={query ? tt('orgChart.nothingMatches') : tt('orgChart.noDepartmentsYet')} message={query ? tt('orgChart.tryAnotherSearch') : tt('orgChart.addDivisionsAndDepartments')} />
            : (
              <>
                <ul role="tree" aria-label={tt('orgChart.departments')} className="chart-tree">
                  {departments.map((n) => <DeptNode key={n.id} node={n} canMove={canMove} closed={closed} toggle={toggle} drag={drag} setDrag={setDrag} searching={Boolean(query)} onDrop={(d, target) => move(d, target.id)} onMove={(node) => { if (update.isPending) return; setMoving(all.find((d) => d.id === node.id)); setParentChoice(String(node.parentId ?? '')); setError(null); setDraftError(null); dialog.current?.showModal(); }} />)}
                </ul>
                {canMove && drag && <div className="chart-root-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); move(drag, null); }}>{tt('orgChart.dropHereToMake')}</div>}
              </>
            ))}
          {view !== 'departments' && (otherNodes.length
            ? <Plain nodes={otherNodes} label={tt(VIEWS.find(([key]) => key === view)[1])} />
            : <EmptyState title={query ? tt('orgChart.nothingMatches') : tt({ branches: 'orgChart.noBranchesYet', projects: 'orgChart.noProjectsYet', locations: 'orgChart.noLocationsYet' }[view])} />)}

        </div>
      )}
      <FormDialog dialogRef={dialog} title={tt('detail.namedAction', { action: tt('orgChart.move'), name: moving?.code ?? '' })} reason={false} submitLabel={tt('orgChart.move')} error={draftError} busy={update.isPending || tree.isFetching} canSubmit={Boolean(current && canMove)}
        onSubmit={async () => {
          const v = parentChoice;
          if (await move(moving, v ? Number(v) : null, true)) dialog.current?.close();
        }}>
        {moving && tree.isError && <QueryState query={{ ...tree, refetch: () => refreshMove(moving) }} what={tt('query.theOrganisationChart')} permission="org.view" />}
        {current && <p className="muted">{tt('orgChart.savedParent', { name: all.find(n => n.id === current.parentId)?.name ?? tt('orgChart.topLevel') })}</p>}
        <Field label={tt('orgChart.newParent')} name="parentId" error={draftError} hint={tt('labels.leaveEmptyToMakeItATop')}>
          <select ref={parentSelect} key={moving?.id ?? 'closed'} name="parentId" value={parentChoice} onChange={e => setParentChoice(e.target.value)}>
            {parentChoice && !parents.some(n => String(n.id) === parentChoice) && <option value={parentChoice} disabled>{tt('orgChart.invalidParent')}</option>}
            <option value="">{tt('orgChart.topLevel')}</option>
            {parents.map((d) => <option key={d.id} value={d.id}>{`${'— '.repeat(d.depth)}${d.code} ${d.name}`}</option>)}
          </select>
        </Field>
      </FormDialog>
    </section>
  );
}
