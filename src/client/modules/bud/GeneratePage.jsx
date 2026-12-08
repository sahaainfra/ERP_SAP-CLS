import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { bd, inr } from './api.js';
import { checkGenerate } from './checks.js';
import { ProjectSelect, useSearch } from './parts.jsx';
import { AsOf, FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';

// Generate Budget from Baseline (part 12.01, FR-01): the preview shows what the signed-off baseline pack and the BOQ norms give, what is missing and how the totals compare with the baseline cost; only then is the budget generated.
// P358: the project in the address (a reload, a shared link and Back return to it; the list leads here with it); the preview read in India time with Refresh and its waiting line in the person's language
// (it was English only); the rates typed for unrated resources checked (not negative) before they are applied, and the applied rates said; the form checked before sending (the project, a name of at most
// 200) in a summary linked to the field with the values kept; Generate asked first with the project and the total and greyed out with the reason said (the issues, no lines); Generate saying it is working
// and sent once; the preview's tables labelled with row headers; 44 px targets. The pack, the BOQ, the norms, the totals and the issues stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'gen-project', name: 'gen-name', rates: 'gen-rate-0', targetMarginPct: 'gen-name' };
export default function GeneratePage() {
  const t = useT('bud');
  usePageTitle(t('gen.title'));
  const [projectId, setProject0] = useState(Number(useSearch().get('projectId')) || '');
  const setProjectId = (v) => { setProject0(v); writeParam('projectId', v ? String(v) : '', ''); };
  const [rates, setRates] = useState({}); const [applied, setApplied] = useState([]); const [name, setName] = useState('');
  const act = useAct('bud'); const { error, note, busy } = act;
  const q = useQuery({ queryKey: ['bud', 'preview', projectId, applied], queryFn: () => (applied.length ? bd.previewWith({ projectId: Number(projectId), rates: applied }) : bd.preview(projectId)), enabled: Boolean(projectId), retry: false });
  const p = q.data;
  const label = { projectId: t('f.project'), name: t('gen.name'), rates: t('f.rate'), targetMarginPct: t('gen.name') };
  const apply = () => {
    const bad = checkGenerate(projectId, name, rates); if (bad.rates) { act.setError(mineOf(t, { rates: bad.rates })); return; }
    act.setError(null);
    const next = Object.entries(rates).filter(([, v]) => v !== '' && Number(v) >= 0).map(([k, v]) => { const [type, ...d] = k.split('|'); return { type, description: d.join('|'), rate: Number(v) }; });
    setApplied(next); act.setNote(t('gen.applied', { n: next.length }));
  };
  const blocked = !p ? null : p.issues.length > 0 ? t('gen.blockedIssues', { n: p.issues.length }) : !p.linesCount ? t('gen.blockedLines') : null;
  const generate = async (e) => {
    e.preventDefault();
    const bad = checkGenerate(projectId, name, rates); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (blocked || !p) return;
    if (!act.ask(t('gen.ask', { project: p.projectCode ?? '', total: inr(p.totals.total) }))) return;
    const b = await act.run('generate', () => bd.generate({ projectId: Number(projectId), name: name.trim() || null, rates: applied }));
    if (b?.id) navigateTo(`/bud/budget?id=${b.id}`, { force: true });
  };
  return (
    <section aria-labelledby="gen-h" data-testid="bd-generate" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      <PageHeader id="gen-h" title={t('gen.title')} subtitle={t('gen.intro')} />
      <span className="hr-links no-print" data-testid="gen-links"><Link to={projectId ? `/bud/budgets?filter[projectId]=${projectId}` : '/bud/budgets'}>{t('list.title')}</Link></span>
      {q.isLoading && <Skeleton label={t('gen.loading')} rows={2} />}{q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      <form className="mdm-panel" onSubmit={generate} data-testid="gen-form" aria-label={t('gen.title')} noValidate>
        <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'gen-name', label[k.split('.')[0]] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="gen-error" />
        {note && <p className="mdm-banner" role="status" data-testid="gen-note">{note}</p>}
        <div className="form-grid">
          <ProjectSelect value={projectId} onChange={(v) => { setProjectId(v ? Number(v) : ''); setApplied([]); setRates({}); act.setNote(null); }} required testId="gen-project" id="gen-project" />
          <Field label={t('gen.name')} name="name"><input id="gen-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} data-testid="gen-name" /></Field>
        </div>
        {p && <AsOf query={q} t={t} testid="gen-asof" />}
        {p && (
          <div data-testid="gen-preview" data-can={p.canGenerate ? '1' : '0'}>
            <p className="muted" data-testid="gen-sources">{t('gen.pack')}: {p.pack ? `${p.pack.docNo} (${t('gen.packNo', { n: p.pack.packNo })})` : '—'} · {t('gen.boq')}: {p.boqVersion ? `${p.boqVersion.docNo} v${p.boqVersion.versionNo}` : '—'} · {t('gen.contract')}: ₹ {inr(p.contractValue)}</p>
            {p.issues.length > 0 && <ul className="field-error" role="alert" data-testid="gen-issues">{p.issues.map((i) => <li key={i.code + i.text}>{i.text}</li>)}</ul>}
            <table className="data-table" data-testid="gen-totals"><caption className="sr-only">{t('gen.totals')}</caption><tbody>
              {[['direct', p.totals.direct], ['overhead', p.totals.overhead], ['contingency', p.totals.contingency], ['reserve', p.totals.reserve], ['total', p.totals.total], ['baselineCost', p.totals.baselineCost], ['difference', p.totals.differenceToBaseline]].map(([k, v]) => <tr key={k}><th scope="row">{t(`gen.t.${k}`)}</th><td className="num" data-testid={`gen-t-${k}`}>₹ {inr(v)}</td></tr>)}
            </tbody></table>
            {p.unrated.length > 0 && (
              <div className="mdm-panel" data-testid="gen-unrated">
                <h2>{t('gen.unrated', { n: p.unratedCount })}</h2>
                <div className="form-grid">
                  {p.unrated.map((u, i) => { const k = `${u.type}|${u.description}`; return <Field key={k} label={`${t(`type.${u.type}`)}: ${u.description}${u.uom ? ` (${u.uom})` : ''}`} name={`rate${i}`}><input id={`gen-rate-${i}`} type="number" inputMode="decimal" min="0" step="0.01" value={rates[k] ?? ''} onChange={(e) => setRates({ ...rates, [k]: e.target.value })} data-testid="gen-rate" /></Field>; })}
                </div>
                <div className="actions"><button type="button" className="btn" disabled={Boolean(busy) || q.isFetching} aria-busy={q.isFetching} onClick={apply} data-testid="gen-apply">{q.isFetching ? t('cls.working') : t('gen.apply')}</button></div>
              </div>
            )}
            <div className="table-scroll" role="region" aria-label={t('gen.lines', { n: p.linesCount })} tabIndex={0}><table className="data-table" data-testid="gen-lines"><caption>{t('gen.lines', { n: p.linesCount })}</caption>
              <thead><tr><th scope="col">{t('f.resource')}</th><th scope="col">{t('f.kind')}</th><th scope="col">{t('f.wbs')}</th><th scope="col">{t('f.costCode')}</th><th scope="col">{t('f.uom')}</th><th scope="col" className="num">{t('f.qty')}</th><th scope="col" className="num">{t('f.rate')}</th><th scope="col" className="num">{t('f.amount')}</th></tr></thead>
              <tbody>{p.lines.map((l, i) => <tr key={i} data-unrated={l.unrated ? '1' : '0'}><th scope="row">{l.resourceName}</th><td>{t(`kind.${l.lineKind}`)}</td><td>{l.wbs ?? '—'}</td><td>{l.costCode ?? '—'}</td><td>{l.uom ?? ''}</td><td className="num">{l.qty}</td><td className="num">{inr(l.rate)}</td><td className="num">{inr(l.amount)}</td></tr>)}</tbody></table></div>
          </div>
        )}
        {blocked && <p className="muted" id="gen-why" data-testid="gen-blocked">{blocked}</p>}
        <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy) || Boolean(blocked)} aria-describedby={blocked ? 'gen-why' : undefined} aria-busy={busy === 'generate'} data-testid="gen-go">{busy === 'generate' ? t('cls.working') : t('gen.go')}</button></div>
      </form>
    </section>
  );
}
