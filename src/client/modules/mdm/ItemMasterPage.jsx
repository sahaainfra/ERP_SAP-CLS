import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import ListReport from '../../platform/list/ListReport.jsx';
import { useSession } from '../core/api/index.js';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { items } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ItemMasterPage.css';

// Item Master (Administration, part 06.03): the category tree beside the List Report of items (search, filters by type, category and status, sort, saved views, column chooser, 25/50/100 a page, export
// XLSX/CSV/PDF with the rate hidden from people who may not see it). A category narrows the list to itself and its sub-categories. "New item" opens the wizard; bulk entry goes through the Import Center.
// P159: the category, and the list's search, sort, page and filters, are in the address (Back from an item opens the list as it was); the chosen category is said above the list with a way to clear it;
// 44 px targets in the tree; on a phone the tree folds into a "Categories" disclosure above the list.
export default function ItemMasterPage() {
  const t = useT('mdm');
  usePageTitle(t('itemMaster.itemMaster'));
  const session = useSession();
  const cats = useQuery({ queryKey: ['mdm', 'items', 'categories'], queryFn: items.categories, retry: false });
  const [cat, setCat] = useState(() => Number(new URLSearchParams(window.location.search).get('category')) || null);
  const [fold, setFold] = useState(false);
  // the list as left (category, search, sort, page), so the Item page's link back opens it the same way
  const remember = () => { try { window.sessionStorage.setItem('erp.items.list', `${window.location.pathname}${window.location.search}`); } catch { /* storage refused: the link opens the plain list */ } };
  // the category follows into the address (the list's own keys are kept), and Back or a shared link brings it back
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (cat) p.set('category', String(cat)); else p.delete('category');
    const url = `${window.location.pathname}${p.toString() ? `?${p}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [cat]);
  useEffect(() => { const back = () => setCat(Number(new URLSearchParams(window.location.search).get('category')) || null); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const rows = cats.data?.rows ?? [];
  const below = (id) => { const out = [id]; for (let i = 0; i < out.length; i += 1) for (const c of rows) if (c.parentId === out[i]) out.push(c.id); return out; };
  const tree = (parent, depth) => rows.filter((c) => c.parentId === parent).map((c) => (
    <li key={c.id}>
      <button type="button" className={`btn btn-small item-tree-node${cat === c.id ? ' btn-primary' : ''}`} style={{ marginInlineStart: `${depth}rem` }} aria-pressed={cat === c.id} onClick={() => pick(cat === c.id ? null : c.id)} data-testid="im-cat">{c.name} <span className="muted small">({c.items})</span></button>
      {rows.some((x) => x.parentId === c.id) && <ul className="item-tree">{tree(c.id, depth + 1)}</ul>}
    </li>
  ));
  const chosen = rows.find((c) => c.id === cat);
  const pick = (id) => { setCat(id); setFold(false); };
  const subs = chosen ? below(cat).length - 1 : 0;
  const unknown = cat && cats.data && !chosen;
  return (
    <section aria-labelledby="im-title" data-testid="item-master" onClickCapture={remember}>
      <PageHeader id="im-title" srOnly title={t('itemMaster.itemMaster')} />
      <div className="item-master">
        <nav aria-label={t('itemMaster.categories')} className="item-tree-pane">
          <button type="button" className="btn item-tree-toggle" aria-expanded={fold} aria-controls="im-tree" onClick={() => setFold(!fold)} data-testid="im-cats-toggle">{fold ? t('itemMaster.hideCategories') : t('itemMaster.showCategories')}{chosen ? ` · ${chosen.name}` : ''}</button>
          <div id="im-tree" className={`item-tree-body${fold ? ' is-open' : ''}`}>
          <h2 className="small">{t('itemMaster.categories')}</h2>
          <button type="button" className={`btn btn-small${cat == null ? ' btn-primary' : ''}`} aria-pressed={cat == null} onClick={() => pick(null)} data-testid="im-cat-all">{t('itemMaster.allCategories')}</button>
          <ul className="item-tree">{tree(null, 0)}</ul>
          </div>
          <p className="small item-links"><Link to="/admin/items/categories">{t('itemMaster.categoriesAttributeTemplates')}</Link> · <Link to="/import">{t('itemMaster.importOrExport')}</Link>{cats.data && session.data?.permissions?.includes('mdm.item.migrate') ? <> · <Link to="/admin/items/migration">{t('itemMaster.itemMigration')}</Link></> : null}</p>
        </nav>
        <div className="item-list-pane">
          {chosen && <p className="mdm-banner item-scope" role="status" data-testid="im-scope">{subs ? t('itemMaster.scopeWithSubs', { name: chosen.name, n: subs, items: chosen.items }) : t('itemMaster.scope', { name: chosen.name, items: chosen.items })}{' '}<button type="button" className="btn btn-small" onClick={() => setCat(null)} data-testid="im-scope-clear">{t('itemMaster.allCategories')}</button></p>}
          {unknown && <p className="mdm-banner" role="alert" data-testid="im-scope-unknown">{t('itemMaster.unknownCategory')}{' '}<button type="button" className="btn btn-small" onClick={() => setCat(null)}>{t('itemMaster.allCategories')}</button></p>}
          <ListReport listCode="mdm.items" endpoint="/mdm/items/register" title={t('itemMaster.itemMaster')} session={session.data}
            rowHref={(r) => `/admin/items/item?id=${r.id}`} onOpen={(r) => { remember(); navigateTo(`/admin/items/item?id=${r.id}`); }}
            cardFields={['code', 'name', 'type', 'status', 'baseUom']} statusKey="status" dateKey="updatedAt"
            contextFilters={cat && (chosen || !cats.data) ? [{ key: 'categoryId', op: 'in', value: below(cat).join(',') }] : []} address
            newAction={{ label: 'New item', onClick: () => navigateTo(`/admin/items/new${cat ? `?category=${cat}` : ''}`) }}
            empty={{ title: 'No item here yet', text: 'Ask for a new item with the wizard, or import a list of items through the Import Center.' }} />
        </div>
      </div>
    </section>
  );
}
