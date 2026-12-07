import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { DISCIPLINES, eg } from './api.js';
import { FileView, ProjectSelect } from './parts.jsx';
import { AsOf, FormSummary, useAct, whenIST, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './engg-cls.css';

// Current Drawings for my site (part 11.01, FR-04, BR-01): only the current issued-for-construction revision of each drawing, with my controlled copy to acknowledge. The last list is kept on the phone so it can be read with no connection;
// the drawing files themselves are opened while there is a connection.
// P339: read in India time with Refresh; the project and discipline in the address (a reload, a shared link and Back from a drawing return to the same list); the kept list said with its time in India time;
// acknowledging one copy at a time, saying it is working and what went wrong (in a summary with the reference); the cards a stable list from the tokens (inline styles before); 44 px targets. Which
// revision is current, the closed files of superseded revisions and who holds a copy stay the server's.
const CACHE = 'erp.engg.site.v1';
const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE) ?? 'null'); } catch { return null; } };
const writeCache = (v) => { try { localStorage.setItem(CACHE, JSON.stringify(v)); } catch { /* the list is still shown */ } };
export default function SiteDrawingsPage() {
  const t = useT('engg');
  usePageTitle(t('site.title'));
  const sp = new URLSearchParams(window.location.search);
  const [projectId, setP0] = useState(sp.get('projectId') ?? ''); const setProjectId = (v) => { setP0(v); writeParam('projectId', v); };
  const [discipline, setD0] = useState(sp.get('discipline') ?? ''); const setDiscipline = (v) => { setD0(v); writeParam('discipline', v); };
  const act = useAct('engg'); const { error, note, busy } = act; const [open, setOpen] = useState(null);
  const qs = `?${[projectId && `projectId=${projectId}`, discipline && `discipline=${discipline}`].filter(Boolean).join('&')}`;
  const q = useQuery({ queryKey: ['engg', 'site', projectId, discipline], queryFn: () => eg.site(qs === '?' ? '' : qs), retry: false });
  useEffect(() => { if (q.data && !projectId && !discipline) writeCache({ at: new Date().toISOString(), rows: q.data }); }, [q.data, projectId, discipline]);
  if (q.error?.status === 403) return <NoPermission what={t('site.title')} permission="engg.drawing.view" />;
  const cached = q.isError && !q.error?.status ? readCache() : null;
  if (q.isError && !cached) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rows = q.data ?? cached?.rows ?? [];
  const ack = (r) => act.run(`ack-${r.copyId}`, () => eg.ack(r.copyId), t('site.acked', { no: r.drawingNo }));
  return (
    <section aria-labelledby="site-h" data-testid="eg-site" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="site-h" title={t('site.title')} subtitle={t('site.rule')} />
      {cached ? <p className="mdm-banner" role="status" data-testid="site-cached">{t('site.cached', { at: whenIST(cached.at) })}</p> : <AsOf query={q} t={t} testid="site-asof" />}
      <div className="form-grid no-print">
        <ProjectSelect value={projectId} onChange={setProjectId} allowAll testId="site-project" />
        <Field label={t('col.discipline')} name="discipline"><select id="site-discipline" value={discipline} onChange={(e) => setDiscipline(e.target.value)} data-testid="site-discipline"><option value="">{t('f.all')}</option>{DISCIPLINES.map((k) => <option key={k} value={k}>{t(`disc.${k}`)}</option>)}</select></Field>
      </div>
      <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="site-error" />
      {note && <p className="mdm-banner" role="status" data-testid="site-note">{note}</p>}
      {q.isPending ? <Skeleton label={t('site.title')} rows={4} /> : rows.length === 0 ? <EmptyState title={t('site.emptyTitle')} text={t('site.emptyBody')} /> : (
        <ul className="eg-cards" data-testid="site-list">
          {rows.map((r) => (
            <li key={r.drawingId} className="mdm-panel" data-testid={`site-${r.drawingNo}`} data-revision={r.revision} data-copy={r.copyStatus ?? ''}>
              <h2 className="eg-card-title">{r.drawingNo} · {r.title} <StatusBadge status="APPROVED" label={`${t('site.rev')} ${r.revision} · ${t(`code.${r.statusCode}`)}`} /></h2>
              <p className="muted">{r.project} · {r.discipline}{r.issuedOn ? ` · ${t('rev.issuedOn')} ${r.issuedOn}` : ''}</p>
              {r.changeNote && <p>{r.changeNote}</p>}
              <p data-testid={`site-copy-${r.drawingNo}`}>{r.copyStatusLabel}</p>
              <div className="actions-row">
                {r.copyId && !r.acknowledged && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === `ack-${r.copyId}`} onClick={() => ack(r)} data-testid={`site-ack-${r.drawingNo}`}>{busy === `ack-${r.copyId}` ? t('cls.working') : t('site.ack')}</button>}
                {r.file && <button type="button" className="btn" onClick={() => setOpen(open === r.drawingId ? null : r.drawingId)} aria-expanded={open === r.drawingId} data-testid={`site-open-${r.drawingNo}`}>{open === r.drawingId ? t('act.close') : t('site.open')}</button>}
              </div>
              {open === r.drawingId && <FileView file={r.file} testId={`site-file-${r.drawingNo}`} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
