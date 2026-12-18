import { useEffect, useState, useRef } from 'react';
import { ClipboardList, CheckCheck, Scale, MessagesSquare, Plus } from 'lucide-react';
import { api } from '../../platform/api/index.js';
import { useLang, useT, setLang } from '../../platform/i18n/index.js';
import { Link } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './WorkDesk.css';

const tabs = ['monitor', 'approvals', 'rates', 'chat'];
const icons = [ClipboardList, CheckCheck, Scale, MessagesSquare];
const steps = ['authorize', 'stock', 'budget', 'recommend', 'spend', 'order', 'receive', 'match'];
const done = (r) => !r.holder;
const late = (r) => !done(r) && r.kind !== 'chat' && r.due < Date.now();
const hours = (ms) => Math.floor(ms / 3600000);
const date = (ms) =>
  new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const money = (value) => '₹' + value.toLocaleString('en-IN');
const url = '/ui/agentic';
function matches(r, tab, me) {
  if (tab === 'monitor') return r.kind === 'task';
  if (tab === 'approvals')
    return (
      (r.holder === me.id && (r.state === 'review' || (r.kind === 'material' && r.state !== 'returned'))) ||
      (done(r) && r.history.some((h) => h.actor === me.id))
    );
  if (tab === 'rates') return r.kind === 'material';
  return r.kind === tab;
}
async function photo(file) {
  if (!file?.size) return;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.55, 0.32, 0.18]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length < 43000) return data;
  }
  throw Error();
}
export default function WorkDesk() {
  const t = useT('shell');
  return (
    <>
      <PageHeader id="work-desk-title" title={t('work.management')} srOnly />
      <WorkQueue />
    </>
  );
}

function WorkQueue() {
  const lang = useLang(),
    t = useT('desk');
  const query = new URLSearchParams(window.location.search);
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [tab, setTab] = useState('monitor'),
    [filter, setFilter] = useState('all'),
    [search, setSearch] = useState(''),
    [owner, setOwner] = useState(''),
    [scope, setScope] = useState('all');
  const [site, setSite] = useState(query.get('site') || ''),
    [id, setId] = useState(query.get('id')),
    [create, setCreate] = useState('');
  const [aging, setAging] = useState(false),
    [formSite, setFormSite] = useState('');
  const list = useRef(),
    scroll = useRef(0);
  useEffect(() => {
    document.title = 'SiteDesk Work · ERP';
    const params = new URLSearchParams(window.location.search);
    const suffix = params.get('id') || params.get('site') ? '?' + params : '';
    api
      .get(url + suffix)
      .then(async (result) => {
        const target = result.data.rows.find((r) => r.id === params.get('id'));
        if (target) setTab(target.kind === 'task' ? 'monitor' : target.kind === 'material' ? 'rates' : target.kind);
        const full = params.get('site') ? await api.get(url) : result;
        setData(full.data);
      })
      .catch(() => setError('denied'));
  }, []);
  if (!data)
    return (
      <p role="status">
        {t(error || 'loading')} · <Link to="/work">{t('back')}</Link>
      </p>
    );
  const { me, people, rows } = data;
  const name = (key) => people[key] || t(key || 'done');
  const project = (s) => t('project') + ' ' + s.toUpperCase();
  const selected = rows.find((r) => r.id === id);
  const pool = rows.filter((r) => !site || site === r.site);
  const count = (k) => pool.filter((r) => matches(r, k, me) && !done(r) && (k !== 'chat' || r.unread));
  const today = new Date().toDateString();
  const visible = pool
    .filter(
      (r) =>
        matches(r, tab, me) &&
        (!owner || owner === r.owner) &&
        (scope === 'all' ||
          (scope === 'mine'
            ? r.holder === me.id
            : r.creator === me.id || r.history.some((h) => h.action === 'delegate' && h.actor === me.id))) &&
        (filter === 'updates'
          ? r.unread
          : filter === 'done'
            ? done(r)
            : filter === 'all'
              ? !done(r) || tab === 'chat'
              : filter === 'overdue'
                ? late(r)
                : !done(r) && new Date(r.due).toDateString() === today) &&
        [r.title, r.id, r.location, name(r.owner), name(r.holder), project(r.site)]
          .join(' ')
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      tab === 'chat'
        ? b.created - a.created
        : aging
          ? a.since - b.since
          : Number(late(b)) - Number(late(a)) || Number(b.holder === me.id) - Number(a.holder === me.id) || a.due - b.due,
    );
  function open(key, kind = '') {
    if (!id && !create) scroll.current = list.current?.scrollTop || 0;
    const opened = rows.find((r) => r.id === key);
    if (opened?.unread && !kind) {
      api
        .post(url, { id: key, version: opened.version, action: 'read' })
        .then(() => {
          setData((current) => ({
            ...current,
            rows: current.rows.map((r) => (r.id === key && r.version === opened.version ? { ...r, unread: false } : r)),
          }));
        })
        .catch(() => setError('stale'));
    }
    setId(key);
    setCreate(kind);
    setError('');
    setFormSite(rows.find((r) => r.id === key)?.site || site || me.sites[0]);
    const params = new URLSearchParams();
    if (site) params.set('site', site);
    if (key) params.set('id', key);
    window.history.replaceState(window.history.state, '', '/agentic' + (params.size ? '?' + params : ''));
    if (!key && !kind)
      requestAnimationFrame(() => {
        if (list.current) list.current.scrollTop = scroll.current;
      });
  }
  function switchTab(key) {
    setTab(key);
    setFilter(key === 'chat' && count('chat').length ? 'updates' : 'all');
    setScope('all');
    setOwner('');
    setSearch('');
    open(null);
  }
  const canCreate =
    ['SE', 'PM', 'CM', 'PROCIC'].includes(me.role) &&
    tab !== 'approvals' &&
    (tab !== 'rates' || me.id === 'eng' + me.sites[0]);
  async function submit(event) {
    event.preventDefault();
    const action = event.nativeEvent.submitter?.value;
    if (!action || busy) return;
    if (action === 'follow') {
      open(id, 'task');
      return;
    }
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (
        [
          'return',
          'reject',
          'block',
          'help',
          'progress',
          'reply',
          'comment',
          'hold',
          'recommend',
          'stock',
          'budget',
          'delegate',
        ].includes(action) &&
        !body.note?.trim()
      )
        return setError('reason');
      if (['submit', 'receive', 'correct', 'stock'].includes(action) && !body.proof?.trim() && !body.file?.size)
        return setError('evidence');
      if(action==='receive'&&(!body.received||!body.invoice)||action==='correct'&&!body.invoice||action==='delegate'&&!body.until)return setError('invalid');
      if (!window.confirm(t(action) + ' · ' + (body.title || selected.title) + '?')) return;
      body.image = await photo(body.file);
      delete body.file;
      const payload = create
        ? { kind: create, site: formSite, version: rows.length, source: selected?.id, sourceVersion: selected?.version }
        : { id, version: selected.version };
      const result = await api.post(url, { ...body, ...payload, action });
      setData(result.data);
      if (create) {
        setTab(create === 'material' ? 'rates' : create === 'task' ? 'monitor' : create);
        open(result.data.rows.at(-1).id);
      }
    } catch (e) {
      setError(e.status === 409 ? 'stale' : 'invalid');
    } finally {
      setBusy(false);
    }
  }
  const isOpen = Boolean(selected || create);
  const input = (key, type = 'text', value = '', required = true) => (
    <label key={key}>
      {t(key)}
      <input
        name={key}
        type={type}
        defaultValue={value}
        required={required}
        step={type === 'number' ? 'any' : undefined}
        min={type === 'number' ? '0.001' : undefined}
        maxLength={1000}
      />
    </label>
  );
  const choice = (key, values, display = name) => (
    <label>
      {t(key)}
      <select name={key}>
        {values.map((v) => (
          <option key={v} value={v}>
            {display(v)}
          </option>
        ))}
      </select>
    </label>
  );
  const detail = selected;
  const actions = create ? ['create'] : detail?.actions || [];
  const plans = pool.filter((r) => r.kind === 'plan');
  return (
    <div className={'workdesk ' + (isOpen ? 'opened' : '')}>
      <header>
        <div>
          <strong>{t('brand')}</strong> · {name(me.id)} · {me.role}
          <small>
            {new Date().toLocaleDateString(lang + '-IN', { dateStyle: 'medium' })} ·{' '}
            {site ? project(site) : me.sites.map(project).join(' / ')}
          </small>
        </div>
        <nav>
          <button className="phoneMenu" onClick={() => document.querySelector('.sh-burger')?.click()}>
            {t('menu')}
          </button>
          <Link to="/home">{t('home')}</Link>
          {isOpen ? <button onClick={() => open(null)}>{t('back')}</button> : <Link to="/work">{t('back')}</Link>}
          <select aria-label={t('language')} value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="en">{t('english')}</option>
            <option value="hi">हिन्दी</option>
            <option value="te">తెలుగు</option>
          </select>
        </nav>
      </header>
      <div className="summaries">
        {tabs.map((key, i) => {
          const group = count(key),
            Icon = icons[i];
          return (
            <button key={key} aria-pressed={tab === key} onClick={() => switchTab(key)}>
              <Icon size={18} />
              {t(key)}
              <span>
                <b>{group.length}</b> {t(['open', 'pending', 'requests', 'updates'][i])}
              </span>
              {i < 2 && (
                <em>
                  {group.filter(late).length} {t('overdue')}
                </em>
              )}
            </button>
          );
        })}
      </div>
      <section className="tools">
        <button aria-pressed={tab === 'plan'} onClick={() => switchTab('plan')}>
          {t('plan')}
        </button>
        {me.sites.length > 1 && (
          <select
            aria-label={t('project')}
            value={site}
            onChange={(e) => {
              setSite(e.target.value);
              setOwner('');
              setId(null);
              setCreate('');
              window.history.replaceState(null, '', '/agentic' + (e.target.value ? '?site=' + e.target.value : ''));
            }}
          >
            <option value="">{t('portfolio')}</option>
            {me.sites.map((s) => (
              <option key={s} value={s}>
                {project(s)} · {rows.filter((r) => r.site === s && late(r)).length} {t('overdue')}
              </option>
            ))}
          </select>
        )}
        <Link to="/tasks">{t('tasks')}</Link>
        <Link to="/approvals">{t('inbox')}</Link>
        <Link to="/workflow/delegations">{t('delegations')}</Link>
        {canCreate && (
          <button
            className="primary"
            onClick={() => open(null, tab === 'monitor' ? 'task' : tab === 'rates' ? 'material' : tab)}
          >
            <Plus size={16} />
            {t('create')}
          </button>
        )}
      </section>
      {tab === 'plan' && (
        <div className="tools">
          {['week', 'month'].map((k, i) => {
            const recent = plans.filter((r) => r.created >= Date.now() - (i ? 30 : 7) * 86400000);
            return (
              <b key={k}>
                {t(k)} ·{' '}
                {Array.from(new Set(recent.map((r) => r.unit)))
                  .map((unit) => {
                    const same = recent.filter((r) => r.unit === unit);
                    return (
                      same.reduce((sum, r) => sum + r.actual, 0) +
                      ' / ' +
                      same.reduce((sum, r) => sum + r.quantity, 0) +
                      ' ' +
                      unit
                    );
                  })
                  .join(' · ')}
              </b>
            );
          })}
        </div>
      )}
      {me.sites.length > 1 && !site && (
        <section className="tools">
          {me.sites.map((s) => {
            const group = count(tab).filter((r) => r.site === s);
            return (
              <button
                key={s}
                onClick={() => {
                  setSite(s);
                  setOwner('');
                  setId(null);
                  setCreate('');
                  window.history.replaceState(null, '', '/agentic?site=' + s);
                }}
              >
                {project(s)} · {group.length} {t('open')} · {group.filter(late).length} {t('overdue')}{' '}
                {tab === 'rates' && money(group.reduce((sum, r) => sum + r.quotes[r.supplier ?? 0].total, 0))}
              </button>
            );
          })}
        </section>
      )}
      <div className="workspace">
        <section className="queue">
          <div className="tools">
            {(tab === 'chat' ? ['updates', 'all'] : ['all', 'overdue', 'today', 'done']).map((k) => (
              <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {t(k)}
              </button>
            ))}
            <input
              aria-label={t('search')}
              placeholder={t('search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {tab === 'monitor' && (
              <select aria-label={t('scope')} value={scope} onChange={(e) => setScope(e.target.value)}>
                {['all', 'mine', 'delegated'].map((k) => (
                  <option key={k} value={k}>
                    {t(k)}
                  </option>
                ))}
              </select>
            )}
            <select aria-label={t('owner')} value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">{t('owner')}</option>
              {[...new Set(pool.map((r) => r.owner))].map((key) => (
                <option key={key} value={key}>
                  {name(key)}
                </option>
              ))}
            </select>
            <button aria-pressed={aging} onClick={() => setAging(!aging)}>
              {t('aging')}
            </button>
          </div>
          <div ref={list} className="records">
            {!visible.length && <p>{t('empty')}</p>}
            {visible.map((r) => (
              <button key={r.id} aria-pressed={id === r.id} onClick={() => open(r.id)}>
                <small>
                  {project(r.site)} · {r.id} · {date(r.kind === 'chat' ? r.created : r.due)}
                </small>
                <strong>{r.title}</strong>
                <span className={late(r) ? 'late' : done(r) ? 'complete' : ''}>
                  {late(r) && t('overdue') + ' · '}
                  {t(r.state)}
                </span>
                <small>
                  {name(r.owner)} → {name(r.holder)} · {hours(Date.now() - r.since)} {t('hours')} ·{' '}
                  {t(r.actions[0] === 'comment' ? r.state : r.actions[0] || r.state)}
                </small>
              </button>
            ))}
          </div>
        </section>
        {isOpen && (
          <aside key={create + id + (detail?.version || 0)}>
            <form onSubmit={submit}>
              <div className="tools">
                <strong>{create ? t(create) : detail.id + ' · ' + detail.title}</strong>
                <button type="button" onClick={() => open(null)}>
                  {t('back')}
                </button>
              </div>
              {create ? (
                <div className="fields">
                  <label>
                    {t('project')}
                    <select disabled={!!selected} value={formSite} onChange={(e) => setFormSite(e.target.value)}>
                      {me.sites.map((s) => (
                        <option value={s} key={s}>
                          {project(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {input('title', 'text', selected?.title)}
                  {create === 'chat' &&
                    choice(
                      'link',
                      [
                        '',
                        ...pool.filter((r) => r.site === formSite && ['task', 'material'].includes(r.kind)).map((r) => r.id),
                      ],
                      (key) => key || '—',
                    )}
                  {create !== 'chat' && input('quantity', 'number')}
                  {create === 'material' && <b>{t('steel')}</b>}
                  {['task', 'plan'].includes(create) && (
                    <>
                      {input('location')}
                      {input('unit')}
                      {choice('owner', ['eng' + formSite, 'field' + formSite])}
                      {choice('reviewer', ['pm' + formSite, 'lead' + formSite])}
                      {choice('priority', ['normal', 'high', 'urgent'], t)}
                      {input('due', 'datetime-local')}
                      {input('required')}
                      {create === 'plan' && ['crew', 'needed', 'cost', 'materialCost'].map((k) => input(k, 'number'))}
                    </>
                  )}
                </div>
              ) : (
                <>
                  <p>
                    {project(detail.site)} · {detail.location} {detail.quantity} {detail.unit} · {t(detail.state)}{' '}
                    {detail.priority && t(detail.priority)}
                  </p>
                  <p>
                    {t('owner')} · {name(detail.owner)} → {name(detail.holder)} · {hours(Date.now() - detail.since)}{' '}
                    {t('hours')} / {hours(Date.now() - detail.created)} {t('total')}
                  </p>
                  {detail.required && (
                    <p>
                      {t('required')} · {detail.required} · {t('reviewer')} · {name(detail.reviewer)}
                    </p>
                  )}
                  {detail.until && (
                    <p>
                      {t('until')} · {date(detail.until)}
                    </p>
                  )}
                  {detail.source && rows.some((r) => r.id === detail.source) && (
                    <button type="button" onClick={() => open(detail.source)}>
                      {detail.source}
                    </button>
                  )}
                  {detail.kind === 'plan' && (
                    <>
                      <p>
                        {t('supervisor')} · {name(detail.supervisor)} · {t('foreman')} · {name(detail.foreman)}
                      </p>
                      <p className={detail.crew !== detail.needed ? 'late' : ''}>
                        {t('crew')} {detail.crew}/{detail.needed} ·{' '}
                        {t(detail.crew < detail.needed ? 'short' : detail.crew > detail.needed ? 'excess' : 'balanced')}
                      </p>
                      <p>
                        {t('actual')} {detail.actual}/{detail.quantity} {detail.unit} · {t('cost')}{' '}
                        {money(detail.cost * detail.actual)} · {t('impact')}{' '}
                        {money((detail.actual - detail.quantity) * detail.materialCost)}
                      </p>
                      {actions.includes('progress') && input('actual', 'number', detail.actual)}
                    </>
                  )}
                  {detail.quotes && (
                    <>
                      <p>
                        {t('budget')} · {money(detail.budget)}{' '}
                        {detail.invoice && (
                          <>
                            {' '}
                            · {t('invoice')} {money(detail.invoice)} · {t('received')} {detail.received}
                          </>
                        )}
                      </p>
                      <div className="quotes">
                        {detail.quotes.map((q, i) => (
                          <div key={i}>
                            <b>
                              {i === detail.supplier ? '✓ ' : ''}
                              {q.supplier}
                            </b>
                            {['quantity', 'rate', 'freight', 'tax', 'total', 'days', 'variance'].map((k) => (
                              <small key={k}>
                                {t(k)}
                                <br />
                                <b>{['quantity', 'days'].includes(k) ? q[k] : money(q[k])}</b>
                              </small>
                            ))}
                            <small>
                              {t('impact')} {money(q.total - detail.budget)}
                            </small>
                          </div>
                        ))}
                      </div>
                      <details>
                        <summary>{t('workflow')}</summary>
                        {steps.map((key, i) => (
                          <p key={key}>
                            {t(key)} → {name(detail.route[i])}
                          </p>
                        ))}
                      </details>
                      {actions.includes('recommend') && choice('supplier', [0, 1, 2], (i) => detail.quotes[i].supplier)}
                      {actions.includes('revise') && input('quantity', 'number', detail.quantity)}
                      {actions.includes('receive') && input('received', 'number', '', false)}
                      {(actions.includes('receive') || actions.includes('correct')) && input('invoice', 'number', '', false)}
                    </>
                  )}
                  {actions.includes('delegate') && (
                    <details>
                      <summary>{t('delegate')}</summary>
                      {choice('delegate', [
                        detail.owner === 'eng' + detail.site ? 'field' + detail.site : 'eng' + detail.site,
                      ])}
                      {input('until', 'datetime-local', '', false)}
                    </details>
                  )}
                </>
              )}
              {actions.length > 0 && (
                <>
                  <div className="fields">
                    {input('note', 'text', '', false)}
                    {input('proof', 'text', '', false)}
                    <label>
                      {t('file')}
                      <input type="file" name="file" accept="image/jpeg,image/png" />
                    </label>
                  </div>
                  <div className="tools">
                    {actions.map((key) => (
                      <button
                        disabled={busy}
                        className={key === actions[0] ? 'primary' : ''}
                        key={key}
                        type="submit"
                        value={key}
                      >
                        {t(key)}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {error && (
                <p role="alert" className="late">
                  {t(error)}
                </p>
              )}
            </form>
            {!create && (
              <>
                <strong>{t('activity')}</strong>
                {detail.history.map((h, i) => (
                  <article key={i}>
                    <small>
                      {date(h.at)} · {name(h.actor)} · {t(h.action)} · {hours(h.elapsed)} {t('hours')}
                    </small>
                    {h.from && t(h.from) + ' → '}
                    {t(h.to)} · {name(h.holder)}
                    <div>
                      {h.action === 'follow' && rows.some((r) => r.id === h.note) ? (
                        <button onClick={() => open(h.note)}>{h.note}</button>
                      ) : h.action === 'escalate' ? (
                        name(h.note)
                      ) : (
                        h.note
                      )}{' '}
                      {h.proof}
                    </div>
                    {h.supplier != null && h.action === 'recommend' && <b>{detail.quotes[h.supplier].supplier}</b>}
                    {h.action === 'revise' && (
                      <b>
                        {h.quantity} {detail.unit}
                      </b>
                    )}
                    {h.actual != null && (
                      <b>
                        {h.actual} {detail.unit}
                      </b>
                    )}
                    {h.invoice != null && <b> · {money(h.invoice)}</b>}
                    {h.image && <img src={h.image} alt={t('proof')} />}
                  </article>
                ))}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
