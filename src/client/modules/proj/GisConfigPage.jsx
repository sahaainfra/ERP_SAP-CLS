import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { CFG_TONE, GIS_LTYPES, fetchProjFile, gs } from './api.js';
import { checkLayer, checkOverlay } from './checks.js';
import ProjectPicker from './ProjectPicker.jsx';
import { useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './proj-cls.css';

// Layers and Overlays (part 10.07, FR-02, FR-06, AC-04): the custom layers (GeoJSON or KML pasted or typed) and the georeferenced plan overlays of a project. Every new or changed layer and overlay is a proposal: the live map keeps the approved content
// until the project manager, not the maker, approves the change; each change is audited and has its history.
// P331: read in India time with Refresh; a layer (a name of 2 to 120, the content, GeoJSON that parses) and an overlay (an image address, the four corners in range with the south-west below and left of
// the north-east, an opacity of 5 to 100) checked before sending in a summary linked to the field, the values kept (Propose was greyed out without saying why); sending, deleting asked first with the name;
// withdrawing and cancelling ask why on the page (a dismissed browser prompt sent nothing and said nothing); one action at a time, each saying it is working; exports saying what went wrong (a failure was
// silent); both tables labelled scroll regions; 44 px targets. Who may propose, send or approve stays the server's (`can`, and the project manager approves).
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const LAYER_ID = { name: 'gisc-f-name', ltype: 'gisc-f-type', format: 'gisc-f-format', content: 'gisc-f-content' };
const OV_ID = { name: 'gisc-o-name', imageUrl: 'gisc-o-url', s: 'gisc-o-s', w: 'gisc-o-w', n: 'gisc-o-n', e: 'gisc-o-e', opacity: 'gisc-o-opacity', bounds: 'gisc-o-s' };
export default function GisConfigPage() {
  const t = useT('proj');
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const projectId = Number(useSearch().get('projectId')) || null;
  usePageTitle(t('gis.configTitle'));
  const ly = useQuery({ queryKey: ['proj', 'gislayers', projectId], queryFn: () => gs.layers(projectId), enabled: Boolean(projectId), retry: false });
  const ov = useQuery({ queryKey: ['proj', 'gisoverlays', projectId], queryFn: () => gs.overlays(projectId), enabled: Boolean(projectId), retry: false });
  const act = useAct('proj'); const { error, note, busy } = act;
  const [at, setAt] = useState(null); // which form the summary belongs to: 'layer', 'overlay' or null (the page)
  const [f, setF] = useState({ name: '', ltype: 'BOUNDARY', format: 'geojson', content: '' });
  const [o, setO] = useState({ name: '', imageUrl: '', s: '', w: '', n: '', e: '', opacity: '70' });
  const head = (
    <header>
      <PageHeader id="gisc-h" title={t('gis.configTitle')} />
      <div className="actions-row no-print"><ProjectPicker route="/proj/gis-config" projectId={projectId} testId="gisc-project" /><span className="hr-links"><Link to={projectId ? `/proj/map?projectId=${projectId}` : '/proj/map'}>{t('gis.mapTitle')}</Link></span></div>
    </header>
  );
  if (!projectId) return <section aria-labelledby="gisc-h" data-testid="gis-config" className="hr-cls bd-pages">{head}<p className="muted" data-testid="gisc-choose">{t('gis.chooseProject')}</p></section>;
  if (ly.error?.status === 403) return <NoPermission what={t('gis.configTitle')} permission="proj.gis.view" />;
  if (ly.isPending || ov.isPending) return <Skeleton label={t('gis.configTitle')} rows={5} />;
  if (ly.isError) return <ErrorState error={ly.error} onRetry={ly.refetch} />;
  const w = (key, text) => (busy === key ? t('cls.working') : text);
  const send = (key, fn, done, where = null) => { setAt(where); return act.run(key, fn, done); };
  const addLayer = async (e) => {
    e.preventDefault(); setAt('layer');
    const bad = checkLayer(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await send('layer', () => gs.importLayer({ projectId, name: f.name.trim(), ltype: f.ltype, format: f.format, content: f.content }), t('gis.layerProposed'), 'layer')) setF({ ...f, name: '', content: '' });
  };
  const addOverlay = async (e) => {
    e.preventDefault(); setAt('overlay');
    const bad = checkOverlay(o); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    if (await send('overlay', () => gs.createOverlay({ projectId, name: o.name.trim(), imageUrl: o.imageUrl.trim(), bounds: [[Number(o.s), Number(o.w)], [Number(o.n), Number(o.e)]], opacity: Number(o.opacity) }), t('gis.overlayProposed'), 'overlay')) setO({ ...o, name: '', imageUrl: '' });
  };
  // the reason panel: `asking` is "<kind>:<action>:<id>" (kind layer or overlay, action withdraw or cancel)
  const [askKind, askAction, askId] = String(act.asking ?? '').split(':');
  const askRow = askKind === 'layer' ? ly.data.find((r) => String(r.id) === askId) : askKind === 'overlay' ? (ov.data ?? []).find((r) => String(r.id) === askId) : null;
  const actions = (kind, doAct, remove, r) => {
    const base = `gisc-${kind}`;
    return (
      <span className="hr-links">
        {r.can.submit && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `submit-${kind}-${r.id}`} onClick={() => { if (act.ask(t('gis.submitAsk', { name: r.name }))) send(`submit-${kind}-${r.id}`, () => doAct(r.id, 'submit'), t('gis.sent')); }} data-testid={`${base}-submit-${r.id}`}>{w(`submit-${kind}-${r.id}`, t('act.submit'))}</button>}
        {r.can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason(`${kind}:withdraw:${r.id}`); }} data-testid={`${base}-withdraw-${r.id}`}>{t('act.withdraw')}</button>}
        {r.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setAt(null); act.reason(`${kind}:cancel:${r.id}`); }} data-testid={`${base}-cancel-${r.id}`}>{t('act.cancel')}</button>}
        {r.can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `delete-${kind}-${r.id}`} onClick={() => { if (act.ask(t('gis.deleteAsk', { name: r.name }))) send(`delete-${kind}-${r.id}`, () => remove(r.id), t('gis.deleted')); }} data-testid={`${base}-delete-${r.id}`}>{w(`delete-${kind}-${r.id}`, t('act.delete'))}</button>}
      </span>
    );
  };
  const summary = (where, ids, labels, testid) => (at === where ? <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [ids[k] ?? ids.name, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid={testid} /> : null);
  const layerLabels = { name: t('gis.col.name'), ltype: t('f.type'), format: t('gis.format'), content: t('gis.content') };
  const ovLabels = { name: t('gis.col.name'), imageUrl: t('gis.imageUrl'), s: t('gis.south'), w: t('gis.west'), n: t('gis.north'), e: t('gis.east'), opacity: t('gis.opacity'), bounds: t('gis.south') };
  const asked = askRow ? { withdraw: [t('act.withdraw'), t('gis.withdrawn')], cancel: [t('act.cancel'), t('gis.cancelled')] }[askAction] : null;
  return (
    <section aria-labelledby="gisc-h" data-testid="gis-config" className="hr-cls bd-pages" aria-busy={Boolean(busy)}>
      {head}
      <AsOf query={ly} t={t} testid="gisc-asof" />
      {at === null && <FormSummary title={error?.form ?? ''} items={[]} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="gisc-error" />}
      {note && <p className="mdm-banner" role="status" data-testid="gisc-note">{note}</p>}
      {asked && <ReasonPanel title={`${asked[0]}: ${askRow.name}`} label={t('obj.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form}
        onSend={async (x) => Boolean(await act.run(act.asking, () => (askKind === 'layer' ? gs.layerAct : gs.overlayAct)(askRow.id, askAction, { reason: x }), asked[1], act.setAskError))} onClose={act.stop} testid="gisc-reason" />}
      <p className="muted">{t('gis.configHelp')}</p>
      <div className="mdm-panel" data-testid="gisc-layers"><h2 id="gisc-layers-h">{t('gis.layers')}</h2>
        {ly.data.length === 0 ? <p className="muted" data-testid="gisc-layers-empty">{t('gis.layersEmpty')}</p> : (
          <div className="table-wrap" role="region" aria-labelledby="gisc-layers-h" tabIndex={0}>
            <table className="data-table"><thead><tr><th scope="col">{t('gis.col.name')}</th><th scope="col">{t('f.type')}</th><th scope="col">{t('gis.col.status')}</th><th scope="col">{t('gis.features', { n: '' })}</th><th scope="col"><span className="sr-only">{t('act.actions')}</span></th></tr></thead>
              <tbody>{ly.data.map((r) => (
                <tr key={r.id} data-testid={`gisc-layer-${r.name}`} data-status={r.status} data-live={r.live ? '1' : '0'}><th scope="row">{r.name}{r.hasPending && r.live ? ` · ${t('gis.changePending')}` : ''}</th><td>{r.ltypeLabel}</td><td><StatusBadge status={CFG_TONE[r.status]} label={r.statusLabel} /></td><td>{r.live ? r.features : '—'}{r.pendingFeatures != null ? ` → ${r.pendingFeatures}` : ''}</td>
                  <td>{actions('layer', gs.layerAct, gs.removeLayer, r)}{r.can.export && ['geojson', 'kml'].map((fmt) => <button key={fmt} type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === `x-${r.id}-${fmt}`} aria-label={t('gis.layerExportAs', { name: r.name, fmt: fmt.toUpperCase() })} onClick={() => send(`x-${r.id}-${fmt}`, () => fetchProjFile(`/gis/layers/${r.id}/export?format=${fmt}`, { name: `${r.name}.${fmt}`, t }), null)} data-testid={`gisc-layer-export-${r.id}-${fmt}`}>{w(`x-${r.id}-${fmt}`, fmt.toUpperCase())}</button>)}</td></tr>
              ))}</tbody></table>
          </div>
        )}
        {perms.includes('proj.gis.import') && (
          <form aria-label={t('gis.addLayer')} data-testid="gisc-layer-form" onSubmit={addLayer} noValidate><h3>{t('gis.addLayer')}</h3>
            {summary('layer', LAYER_ID, layerLabels, 'gisc-layer-error')}
            <div className="form-grid">
              <Field label={t('gis.col.name')} name="name"><input required id="gisc-f-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} data-testid="gisc-f-name" /></Field>
              <Field label={t('f.type')} name="ltype"><select id="gisc-f-type" value={f.ltype} onChange={(e) => setF({ ...f, ltype: e.target.value })} data-testid="gisc-f-type">{GIS_LTYPES.map((k) => <option key={k} value={k}>{t(`gis.lt.${k}`)}</option>)}</select></Field>
              <Field label={t('gis.format')} name="format"><select id="gisc-f-format" value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })} data-testid="gisc-f-format"><option value="geojson">{t('gisConfig.geojson')}</option><option value="kml">{t('gisConfig.kml')}</option></select></Field>
              <Field label={t('gis.content')} name="content" hint={t('gis.contentHint')}><textarea required id="gisc-f-content" value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} rows={6} maxLength={45000} data-testid="gisc-f-content" /></Field>
            </div>
            <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'layer'} data-testid="gisc-f-save">{w('layer', t('gis.propose'))}</button></div>
          </form>
        )}
      </div>
      <div className="mdm-panel" data-testid="gisc-overlays"><h2 id="gisc-overlays-h">{t('gis.overlays')}</h2>
        {(ov.data ?? []).length === 0 ? <p className="muted" data-testid="gisc-overlays-empty">{t('gis.overlaysEmpty')}</p> : (
          <div className="table-wrap" role="region" aria-labelledby="gisc-overlays-h" tabIndex={0}>
            <table className="data-table"><thead><tr><th scope="col">{t('gis.col.name')}</th><th scope="col">{t('gis.col.status')}</th><th scope="col">{t('gis.opacity')}</th><th scope="col"><span className="sr-only">{t('act.actions')}</span></th></tr></thead>
              <tbody>{ov.data.map((r) => <tr key={r.id} data-testid={`gisc-overlay-${r.name}`} data-status={r.status}><th scope="row">{r.name}</th><td><StatusBadge status={CFG_TONE[r.status]} label={r.statusLabel} /></td><td>{r.opacity}%</td><td>{actions('overlay', gs.overlayAct, gs.removeOverlay, r)}</td></tr>)}</tbody></table>
          </div>
        )}
        {perms.includes('proj.gis.create') && (
          <form aria-label={t('gis.addOverlay')} data-testid="gisc-overlay-form" onSubmit={addOverlay} noValidate><h3>{t('gis.addOverlay')}</h3>
            {summary('overlay', OV_ID, ovLabels, 'gisc-overlay-error')}
            <div className="form-grid">
              <Field label={t('gis.col.name')} name="name"><input required id="gisc-o-name" value={o.name} onChange={(e) => setO({ ...o, name: e.target.value })} maxLength={120} data-testid="gisc-o-name" /></Field>
              <Field label={t('gis.imageUrl')} name="imageUrl" hint={t('gis.imageHint')}><input required id="gisc-o-url" value={o.imageUrl} onChange={(e) => setO({ ...o, imageUrl: e.target.value })} data-testid="gisc-o-url" /></Field>
              {[['s', 'gis.south'], ['w', 'gis.west'], ['n', 'gis.north'], ['e', 'gis.east']].map(([k, l]) => <Field key={k} label={t(l)} name={k}><input required id={`gisc-o-${k}`} value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })} inputMode="decimal" data-testid={`gisc-o-${k}`} /></Field>)}
              <Field label={t('gis.opacity')} name="opacity"><input id="gisc-o-opacity" inputMode="numeric" value={o.opacity} onChange={(e) => setO({ ...o, opacity: e.target.value })} data-testid="gisc-o-opacity" /></Field>
            </div>
            <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'overlay'} data-testid="gisc-o-save">{w('overlay', t('gis.propose'))}</button></div>
          </form>
        )}
      </div>
    </section>
  );
}
