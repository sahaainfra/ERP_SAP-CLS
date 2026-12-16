import Truncate from '../../../platform/design/Truncate.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { useMemo, useState } from 'react';
import { useT } from '../../../platform/i18n/index.js';

const NEXT = { none: 'allow', allow: 'deny', deny: 'none' };

/**
 * The permission matrix of a role: for each module, a grid of entities (rows) by actions (columns). A cell is Allow, Deny or empty.
 * A deny beats an allow from any other role the person holds. `grants` maps a permission key to 'allow' or 'deny'; with `editable` a
 * click moves a cell through empty, allow and deny, and `onChange` gets the new map. Marked cells are sensitive permissions.
 */
export default function PermissionMatrix({ registry, grants, editable = false, onChange }) {
  const t = useT('iam');
  const LABEL = { allow: t('query.allow'), deny: t('query.deny'), none: '-' };
  const [module, setModule] = useState('');
  const [q, setQ] = useState('');
  const modules = useMemo(() => [...new Set(registry.map((p) => p.module))].sort(), [registry]);
  const shown = registry.filter((p) => (!module || p.module === module) && (!q || p.key.includes(q.toLowerCase()) || p.description.toLowerCase().includes(q.toLowerCase())));
  const byModule = useMemo(() => {
    const out = new Map();
    for (const p of shown) {
      if (!out.has(p.module)) out.set(p.module, { actions: new Set(), entities: new Map() });
      const m = out.get(p.module);
      m.actions.add(p.action);
      if (!m.entities.has(p.entity)) m.entities.set(p.entity, new Map());
      m.entities.get(p.entity).set(p.action, p);
    }
    return [...out.entries()];
  }, [shown]);
  const allowed = [...grants.values()].filter((v) => v === 'allow').length;
  const denied = [...grants.values()].filter((v) => v === 'deny').length;
  const set = (key) => {
    const next = new Map(grants);
    const state = NEXT[grants.get(key) ?? 'none'];
    if (state === 'none') next.delete(key);
    else next.set(key, state);
    onChange(next);
  };
  const setAll = (mod, state) => {
    const next = new Map(grants);
    for (const p of registry.filter((x) => x.module === mod)) {
      if (state === 'none') next.delete(p.key);
      else next.set(p.key, state);
    }
    onChange(next);
  };

  return (
    <div>
      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('permissionMatrix.searchPermissions')}</span><input type="search" placeholder={t('permissionMatrix.searchPermissions')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="field field-inline"><span className="sr-only">{t('permissionMatrix.module')}</span>
          <select aria-label={t('permissionMatrix.module')} value={module} onChange={(e) => setModule(e.target.value)}>
            <option value="">{t('permissionMatrix.allModules')}</option>
            {modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <span className="muted" data-testid="matrix-summary">{t('permissionMatrix.allowedDeniedOfPermissions', { allowed: allowed ?? '', denied: denied ?? '', registryCount: registry.length ?? '' })}</span>
      </div>
      {byModule.length === 0 && <EmptyState title={t('permissionMatrix.noPermissionsMatch')} message={t('permissionMatrix.clearTheSearchTo')} />}
      {byModule.map(([mod, m]) => {
        const actions = [...m.actions].sort();
        return (
          <section key={mod} aria-label={t('permissionMatrix.modulePermissions', { name: mod })} className="card">
            <h3>{mod}{editable && <> <button type="button" className="btn btn-small" onClick={() => setAll(mod, 'allow')}><Truncate text={t('permissionMatrix.allowAll')} /></button> <button type="button" className="btn btn-small" onClick={() => setAll(mod, 'none')}><Truncate text={t('permissionMatrix.clearAll')} /></button></>}</h3>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('permissionMatrix.permissionsOfEntitiesBy', { mod: mod ?? '' })}</caption>
                <thead><tr><th>{t('permissionMatrix.entity')}</th>{actions.map((a) => <th key={a}>{a.replace(/_/g, ' ')}</th>)}</tr></thead>
                <tbody>
                  {[...m.entities.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([entity, cells]) => (
                    <tr key={entity}>
                      <th scope="row">{entity}</th>
                      {actions.map((a) => {
                        const p = cells.get(a);
                        if (!p) return <td key={a} data-label={a} className="muted">·</td>;
                        const state = grants.get(p.key) ?? 'none';
                        const text = `${LABEL[state]}${p.sensitive ? ' *' : ''}`;
                        return (
                          <td key={a} data-label={a.replace(/_/g, ' ')}>
                            {editable ? (
                              <button type="button" className={`btn btn-small${state === 'allow' ? ' btn-primary' : ''}`} aria-label={t('permissionMatrix.changeCell', { key: p.key, value: state === 'none' ? t('permissionMatrix.notGranted') : LABEL[state] })} aria-pressed={state !== 'none'} data-testid={`cell-${p.key}`} onClick={() => set(p.key)} title={p.description}><Truncate text={text} /></button>
                            ) : (
                              <span className={`chip ${state === 'allow' ? 'chip-pass' : state === 'deny' ? 'chip-fail' : 'chip-never'}`} title={p.description} data-testid={`cell-${p.key}`}>{text}</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
      <p className="muted small">{t('permissionMatrix.aSensitivePermissionA')}</p>
    </div>
  );
}
