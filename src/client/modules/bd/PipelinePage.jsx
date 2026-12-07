import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { OPEN_STAGES, REGIONS, SECTORS, bd, inrShort } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { bdFiltersOf } from './checks.js';
import { AsOf, FormSummary, writeParam } from './cls.js';

// Opportunity Pipeline (business development, part 08.01, FR-05): the opportunities in a column for each stage with the value and the weighted value of the column. An opportunity moves by drag and drop or by the "Move to" list (a keyboard can reach it);
// the server decides: a stage that pursues a tender needs the go-ahead, a win does not come from here. The probability of the new stage applies.
// P267: the filters are in the address (kept on reload, Back and a shared link) with Clear; a move asks first (from which stage to which, with the probability of the new stage), one move at a time
// (every card's list waits while one is sent, the moved card says it is moving); what the server refuses is said above the board with its reference and the card stays where it was; "Read on …"
// (India time) with Refresh; the links only to pages the person may open; 44 px targets.
const FIELD = { stage: 'opp.stage', probability: 'opp.probability', expectedTenderDate: 'opp.expectedTender', expectedAwardDate: 'opp.expectedAward', version: 'cls.version' };
export default function PipelinePage() {
  const t = useT('bd');
  usePageTitle(t('pipe.title'));
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const read = () => bdFiltersOf(window.location.search, { sectors: SECTORS, regions: REGIONS });
  const [f, setF0] = useState(read);
  useEffect(() => { const back = () => setF0(read()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setF = (next) => { setF0(next); for (const k of ['sector', 'region', 'owner']) writeParam(k, next[k]); };
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [over, setOver] = useState(null);
  const [moving, setMoving] = useState(null); const busyRef = useRef(false);
  const q = useQuery({ queryKey: ['bd', 'board', f], queryFn: () => bd.board(f), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('pipe.title')} permission="bd.opportunity.view" />;
  /** One move at a time, asked first. */
  const move = async (item, from, stage) => {
    if (busyRef.current || stage === from) return;
    if (!window.confirm(t('pipe.moveAsk', { name: item.name, from: t(`stage.${from}`), to: t(`stage.${stage}`) }))) return;
    busyRef.current = true; setMoving(item.id); setError(null); setNote(null);
    try { await bd.oppAct(item.id, 'track', { stage, version: item.rowVersion }); setNote(t('pipe.moved', { name: item.name, stage: t(`stage.${stage}`) })); await qc.invalidateQueries({ queryKey: ['bd'] }); } catch (e) { setError(errorInfo(e)); } finally { busyRef.current = false; setMoving(null); }
  };
  const any = Boolean(f.sector || f.region || f.owner);
  const links = [['bd.opportunity.view', '/bd/opportunities', t('opps.title')], ['bd.forecast.view', '/bd', t('dash.title')], ['bd.lead.view', '/bd/leads', t('leads.title')]].filter(([p]) => perms.includes(p));
  const d = q.data; const open = d ? d.columns.filter((c) => OPEN_STAGES.includes(c.stage)) : [];
  const total = open.reduce((a, c) => ({ count: a.count + c.count, value: a.value + c.value, weighted: a.weighted + c.weighted }), { count: 0, value: 0, weighted: 0 });
  return (
    <section aria-labelledby="pp-title" data-testid="pipeline" className="hr-cls bd-pages">
      <PageHeader id="pp-title" title={t('pipe.title')} />
      <form className="srch-form mdm-fields no-print" aria-label={t('pipe.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('lead.sector')} name="sector" error={null}><select value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })} data-testid="pp-sector"><option value="">{t('filter.all')}</option>{SECTORS.map((k) => <option key={k} value={k}>{t(`sector.${k}`)}</option>)}</select></Field>
        <Field label={t('lead.region')} name="region" error={null}><select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} data-testid="pp-region"><option value="">{t('filter.all')}</option>{REGIONS.map((k) => <option key={k} value={k}>{t(`region.${k}`)}</option>)}</select></Field>
        <LookupField id="pp-owner" label={t('lead.owner')} lookup="bd/owners" valueKey="code" value={f.owner} onChange={(x) => setF({ ...f, owner: x })} />
        {any && <div className="actions"><button type="button" className="btn" onClick={() => setF({ sector: '', region: '', owner: '' })} data-testid="pp-clear">{t('cls.clear')}</button></div>}
      </form>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => ['pp-board', FIELD[k] ? t(FIELD[k]) : k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="pp-error" />
      {note && <p className="mdm-banner" role="status" data-testid="pp-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('pipe.title')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (
        <>
          <AsOf query={q} t={t} testid="pp-asof" />
          <dl className="op-figures" data-testid="pp-summary"><div><dt>{t('dash.open')}</dt><dd data-testid="pp-count">{total.count}</dd></div><div><dt>{t('dash.pipeline')}</dt><dd data-testid="pp-value">{inrShort(total.value)}</dd></div><div><dt>{t('dash.weighted')}</dt><dd data-testid="pp-weighted">{inrShort(total.weighted)}</dd></div></dl>
          <div className="bd-board" role="region" aria-label={t('pipe.board')} tabIndex={0} data-testid="pp-board">
            {d.columns.map((c) => (
              <div key={c.stage} className={`bd-col${over === c.stage ? ' is-over' : ''}`} data-testid="pp-col" data-stage={c.stage}
                onDragOver={(e) => { if (d.canMove && OPEN_STAGES.includes(c.stage)) { e.preventDefault(); setOver(c.stage); } }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); const raw = e.dataTransfer.getData('text/plain'); const item = d.columns.flatMap((x) => x.items).find((x) => String(x.id) === raw); const from = d.columns.find((x) => x.items.includes(item))?.stage; if (item && item.id && OPEN_STAGES.includes(c.stage) && from !== c.stage) move(item, from, c.stage); }}>
                <h2>{t(`stage.${c.stage}`)} <span className="muted small" data-testid="pp-col-count">{c.count}</span></h2>
                <p className="muted small">{inrShort(c.value)}{OPEN_STAGES.includes(c.stage) ? ` · ${t('dash.weighted')} ${inrShort(c.weighted)}` : ''}</p>
                {c.items.length === 0 ? <p className="muted small">{t('pipe.emptyColumn')}</p> : (
                  <ul>{c.items.map((i) => (
                    <li key={i.id} className="bd-card" data-testid="pp-card" data-id={i.id} aria-busy={moving === i.id} draggable={d.canMove && !moving && OPEN_STAGES.includes(c.stage)} onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i.id))}>
                      <Link to={`/bd/opportunity?id=${i.id}`}><strong>{i.name}</strong></Link>
                      {moving === i.id && <span className="muted small" role="status" data-testid="pp-moving"> {t('cls.working')}</span>}
                      <div className="muted small">{i.docNo} · {i.client}</div>
                      <div>{inrShort(i.estValue)} · {i.probability}%{i.expectedAward ? ` · ${i.expectedAward}` : ''}</div>
                      <div className="muted small">{i.owner} {i.goAheadPending && <StatusBadge status="AT_RISK" label={t('pipe.goAheadPending')} />}</div>
                      {d.canMove && OPEN_STAGES.includes(c.stage) && <label className="small">{t('pipe.moveTo')} <select aria-label={`${t('pipe.moveTo')} ${i.name}`} value={c.stage} disabled={Boolean(moving)} onChange={(e) => move(i, c.stage, e.target.value)} data-testid="pp-move">{OPEN_STAGES.map((k) => <option key={k} value={k}>{t(`stage.${k}`)}</option>)}</select></label>}
                    </li>))}</ul>)}
                {c.more > 0 && <p className="muted small">{t('pipe.more', { n: c.more })}</p>}
              </div>))}
          </div>
        </>)}
      {links.length > 0 && <p className="small hr-links" data-testid="pp-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
