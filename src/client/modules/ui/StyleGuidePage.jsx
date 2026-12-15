import { useMemo, useState } from 'react';
import Icon, { ICON_KEYS, SIZES } from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { QueryState, downloadCsv, usePageTitle } from '../core/pages/ui.jsx';
import { useStyleGuide } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { Card } from '../../platform/design/Card.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Isolated typography examples for the style guide. Keep the full and compact
// money displays tied to the same amount.
const sampleAmount = 123456789;
const fitExamples = [
  { label: 'parts.attendance', shortLabel: 'parts.attendance.short', kind: 'people', value: 142 },
  { label: 'parts.vendor', shortLabel: 'parts.vendor.short', kind: 'money', amount: sampleAmount, value: '₹ ' + sampleAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 }) },
  { label: 'parts.activities', shortLabel: 'parts.activities.short', kind: 'progress', value: 85, unit: '%' },
  { label: 'parts.attendanceHi', kind: 'people', tint: 'teal', value: 318 },
];

function TextFit() {
  const t = useT('common');
  return (
    <Card title={t('parts.fit')} icon="erp.action.info" testid="text-fit" className="text-fit">
      <KpiRow label={t('parts.fit')}>
        {fitExamples.map(({ label, shortLabel, ...props }) => (
          <KpiTile key={label} label={t(label)} shortLabel={shortLabel && t(shortLabel)} {...props} />
        ))}
      </KpiRow>
      <Truncate text={t('parts.attendance')} />
      <Truncate text={t('parts.activities')} />
      <Truncate text={t('parts.vendor')} />
      <Truncate lang="hi" text={t('parts.attendanceHi')} />
      <Truncate lang="te" text={t('parts.attendanceTe')} />
      <div className="fit-document">{t('parts.document')} <code>{'CLS-2026-DPR-00000012345'}</code></div>
    </Card>
  );
}

const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['high-contrast', 'High contrast']];
const kebab = (k) => k.replace(/\./g, '-');
const groupOf = (k) => k.split('.')[0];
const SAMPLE_STATUSES = ['DRAFT', 'SUBMITTED', 'IN_REVIEW', 'APPROVED', 'COMPLETED', 'RETURNED', 'AT_RISK', 'REJECTED', 'OVERDUE', 'CRITICAL', 'CANCELLED'];

/** One small screen drawn with the tokens, inside a container that carries a theme, so the three themes sit side by side. */
function ThemeSample({ theme, label }) {
  const t = useT('uix');
  return (
    <div className="theme-preview" data-theme={theme} data-testid={`preview-${theme}`}>
      <strong>{label}</strong>
      <div className="card">
        <h3>{t('styleGuide.runningBillRa07')}</h3>
        <p>{t('styleGuide.primaryText')}{' '}<span className="muted">{t('styleGuide.secondaryText')}</span> <a href="#preview">{t('styleGuide.aLink')}</a></p>
        <p><StatusBadge status="SUBMITTED" /> <StatusBadge status="APPROVED" /> <StatusBadge status="OVERDUE" /></p>
        <div className="actions"><button type="button" className="btn btn-primary" data-sample><Icon name="erp.action.approve" size={16} />{t('styleGuide.approve')}</button><button type="button" className="btn" data-sample><Icon name="erp.action.return" size={16} />{t('styleGuide.return')}</button></div>
      </div>
    </div>
  );
}

/** The living style guide (part 03.01, FR-07): every token, the three themes, the densities, the contrast report and the icon registry. */
export default function StyleGuidePage() {
  const tt = useT('uix');
  usePageTitle(tt('styleGuide.designSystem'));
  const q = useStyleGuide();
  const [theme, setTheme] = useState('');
  const [onlyFail, setOnlyFail] = useState(false);
  const [iconQ, setIconQ] = useState('');
  const [iconGroup, setIconGroup] = useState('');
  const d = q.isSuccess ? q.data : undefined;
  const t = d?.tokens;
  const rows = (d?.contrast.rows ?? []).filter((r) => (!theme || r.theme === theme) && (!onlyFail || !r.aa));
  const icons = useMemo(() => ICON_KEYS.filter((i) => (!iconGroup || i.group === iconGroup) && (!iconQ || `${i.key} ${i.meaning}`.toLowerCase().includes(iconQ.toLowerCase()))), [iconQ, iconGroup]);
  const colourGroups = t ? [...new Set(Object.keys(t.color.light).map(groupOf))] : [];

  return (
    <section className="style-guide" aria-labelledby="page-title">
      <nav aria-label={tt('styleGuide.breadcrumb')} className="breadcrumb">{tt('styleGuide.administrationDesignSystem')}</nav>
      <PageHeader id="page-title" title={tt('styleGuide.designSystem')} subtitle={<>{tt('styleGuide.theDesignTokensThemes')}<code>src/shared/design/design-tokens.json</code>{tt('styleGuide.changingATokenIs')}{d && <>{' '}{d.openToAll ? tt('styleGuide.environmentAccess', { environment: d.environment }) : tt('styleGuide.inProductionOnlyPeople')}</>}</>} />
      <TextFit />
      <QueryState query={q} what="the design tokens" permission="ui.styleguide.view" />
      {t && (
        <>
          <div className="toolbar">
            <button type="button" className="btn" onClick={() => downloadCsv('design-tokens.json', JSON.stringify(t, null, 2), 'application/json')}><Icon name="erp.action.export" size={16} />{tt('styleGuide.exportTheTokens')}</button>
          </div>

          <h2>{tt('styleGuide.themes')}</h2>
          <div className="theme-previews">{THEMES.map(([v, l]) => <ThemeSample key={v} theme={v} label={l} />)}</div>

          <h2>{tt('styleGuide.contrast')}</h2>
          <KpiRow data-testid="contrast-summary">
            <div className={`tile ${d.contrast.failures.length ? 'tile-bad' : 'tile-ok'}`}><span>{tt('styleGuide.textPairsBelowWcag')}</span><strong>{d.contrast.failures.length}</strong><span className="muted small">{tt('styleGuide.ofPairsInThree', { rowsCount: d.contrast.rows.length ?? '' })}</span></div>
            {THEMES.map(([v, l]) => <div key={v} className="tile"><span>{tt('styleGuide.meetsAaa', { l: l ?? '' })}</span><strong>{d.contrast.aaaShare[v]}%</strong></div>)}
          </KpiRow>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{tt('styleGuide.theme')}</span><select aria-label={tt('styleGuide.contrastTheme')} value={theme} onChange={(e) => setTheme(e.target.value)}><option value="">{tt('styleGuide.everyTheme')}</option>{THEMES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="contrast-failure-filter"><input type="checkbox" checked={onlyFail} onChange={(e) => setOnlyFail(e.target.checked)} />{' '}{tt('styleGuide.onlyPairsThatFail')}</label>
          </div>
          <p className="muted small" role="status">{tt('styleGuide.contrastCount', { shown: rows.length, total: d.contrast.rows.length })}</p>
          {rows.length === 0 ? <div className="state"><h3>{tt('styleGuide.noPairs')}</h3><p>{onlyFail && !theme && d.contrast.rows.length > 0 ? tt('styleGuide.everyTextPairMeets') : tt('styleGuide.nothingMatches')}</p></div> : (
            <div className="table-wrap"><table data-testid="contrast-table"><caption className="sr-only">{tt('styleGuide.contrastOfTextAnd')}</caption>
              <thead><tr><th>{tt('styleGuide.theme')}</th><th>{tt('styleGuide.text')}</th><th>{tt('styleGuide.background')}</th><th>{tt('styleGuide.sample')}</th><th className="num">{tt('styleGuide.ratio')}</th><th>{tt('styleGuide.aa')}</th><th>{tt('styleGuide.aaa')}</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={`${r.theme}${r.fg}${r.bg}`}>
                  <td data-label="Theme">{r.theme}</td><td data-label="Text"><code>{r.fg}</code></td><td data-label="Background"><code>{r.bg}</code></td>
                  <td data-label="Sample"><span data-theme={r.theme} style={/border/.test(r.fg) ? { border: `3px solid var(--erp-color-${kebab(r.fg)})`, color: 'var(--erp-color-text-primary)', background: `var(--erp-color-${kebab(r.bg)})`, padding: '2px 8px', display: 'inline-block' } : { color: `var(--erp-color-${kebab(r.fg)})`, background: `var(--erp-color-${kebab(r.bg)})`, padding: '2px 8px', display: 'inline-block' }}>{tt('styleGuide.aa123')}</span></td>
                  <td data-label="Ratio" className="num">{r.ratio.toFixed(2)}:1</td>
                  <td data-label="AA"><StatusBadge status={r.aa ? 'PASS' : 'FAIL'} label={r.aa ? tt('styleGuide.pass') : tt('styleGuide.fail')} /></td>
                  <td data-label="AAA">{r.aaa ? tt('styleGuide.yes') : tt('styleGuide.no')}</td>
                </tr>
              ))}</tbody></table></div>
          )}

          <h2>{tt('styleGuide.colours')}</h2>
          {colourGroups.map((g) => (
            <section key={g} aria-label={`${g} colours`}>
              <h3>{g}</h3>
              <div className="swatches">{Object.keys(t.color.light).filter((k) => groupOf(k) === g).map((k) => (
                <div key={k} className="swatch" data-testid={`swatch-${k}`}>
                  <div className="swatch-chip" style={{ background: `var(--erp-color-${kebab(k)})` }} />
                  <p><code>--erp-color-{kebab(k)}</code></p>
                  <p className="muted">{THEMES.map(([v]) => t.color[v][k]).join(' / ')}</p>
                </div>
              ))}</div>
            </section>
          ))}
          <h3>{tt('styleGuide.chartPaletteColourBlind')}</h3>
          <div className="swatches">{t.chart.categorical.light.map((c, i) => <div key={c} className="swatch"><div className="swatch-chip" style={{ background: `var(--erp-chart-${i + 1})` }} /><p><code>--erp-chart-{i + 1}</code></p><p className="muted">{c} / {t.chart.categorical.dark[i]}</p></div>)}</div>
          <p className="muted small">{t.chart.rules}</p>

          <h2>{tt('styleGuide.status')}</h2>
          <p className="muted">{tt('styleGuide.oneMeaningPerTone')}</p>
          <p data-testid="status-samples">{SAMPLE_STATUSES.map((s) => <span key={s}><StatusBadge status={s} /> </span>)}</p>

          <h2>{tt('styleGuide.typography')}</h2>
          <p className="muted">{tt('styleGuide.ibmPlexSansIbm')}</p>
          {Object.entries(t.typography.scale).map(([k, s]) => (
            <p key={k} className="type-sample" style={{ font: `var(--erp-type-${k})` }}>{k} · {s.size}/{s.lineHeight} · {s.weight}{tt('styleGuide.measurementBookMb114')}</p>
          ))}
          <p className="type-sample" lang="hi" style={{ font: 'var(--erp-type-body-lg)', fontFamily: 'var(--erp-font-indic)' }}>{tt('styleGuide.हनदम')}</p>
          <p className="type-sample"><code>PO/2026-27/0042 · 0123456789</code></p>

          <h2>{tt('styleGuide.density')}</h2>
          <div className="theme-previews">
            {[['comfortable', 'Comfortable'], ['compact', 'Compact']].map(([v, l]) => (
              <div key={v} data-density={v} data-testid={`density-${v}`}>
                <strong>{tt('styleGuide.rowsPxControlsPx', { l: l ?? '', row: t.density[v].row ?? '', control: t.density[v].control ?? '' })}</strong>
                <div className="table-wrap"><table><caption className="sr-only">{tt('styleGuide.rows', { l: l ?? '' })}</caption><thead><tr><th>{tt('styleGuide.item')}</th><th className="num">{tt('styleGuide.qty')}</th></tr></thead><tbody><tr><td data-label="Item">{tt('styleGuide.cementOpc53')}</td><td data-label="Qty" className="num">120.000</td></tr><tr><td data-label="Item">{tt('styleGuide.tmt12Mm')}</td><td data-label="Qty" className="num">4.500</td></tr></tbody></table></div>
                <p><input aria-label={`${l} sample field`} defaultValue="Sample" /> <button type="button" className="btn" data-sample>{tt('styleGuide.button')}</button></p>
              </div>
            ))}
          </div>

          <h2>{tt('styleGuide.spacingRadiusElevationMotion')}</h2>
          <div className="table-wrap"><table><caption className="sr-only">{tt('styleGuide.spacing')}</caption><thead><tr><th>{tt('styleGuide.space')}</th><th>{tt('styleGuide.value')}</th><th>{tt('styleGuide.scale')}</th></tr></thead>
            <tbody>{Object.entries(t.space).map(([k, v]) => <tr key={k}><td data-label="Space"><code>--erp-space-{k}</code></td><td data-label="Value">{tt('styleGuide.px', { v: v ?? '' })}</td><td data-label="Scale"><span className="bar" style={{ width: `var(--erp-space-${k})` }} /></td></tr>)}</tbody></table></div>
          <p>{Object.entries(t.radius).map(([k, v]) => <span key={k} className="elev" style={{ borderRadius: `var(--erp-radius-${k})`, border: '1px solid var(--erp-color-border-strong)', margin: '0 8px 8px 0', textAlign: 'center' }}><code>{k} {v}</code></span>)}</p>
          <p>{Object.keys(t.elevation).map((k) => <span key={k} className="elev" style={{ boxShadow: `var(--erp-elevation-${k})`, margin: '0 16px 16px 0', textAlign: 'center' }}><code>elevation {k}</code></span>)}</p>
          <div className="table-wrap"><table><caption className="sr-only">{tt('styleGuide.motionAndLayers')}</caption><thead><tr><th>{tt('styleGuide.token')}</th><th>{tt('styleGuide.value')}</th></tr></thead>
            <tbody>
              {Object.entries(t.motion).map(([k, v]) => <tr key={k}><td data-label="Token"><code>--erp-motion-{kebab(k)}</code></td><td data-label="Value">{v}</td></tr>)}
              {Object.entries(t.zIndex).map(([k, v]) => <tr key={k}><td data-label="Token"><code>--erp-z-{k}</code></td><td data-label="Value">{v}</td></tr>)}
              {Object.entries(t.breakpoint).map(([k, v]) => <tr key={k}><td data-label="Token"><code>breakpoint {k}</code></td><td data-label="Value">{tt('styleGuide.px', { v: v ?? '' })}</td></tr>)}
            </tbody></table></div>

          <h2>{tt('styleGuide.icons')}</h2>
          <p className="muted">{tt('styleGuide.oneOutlineSetOn', { grid: d.icons.grid ?? '', stroke: d.icons.stroke ?? '', v: SIZES.join(', ') })}{' '}<code>{'<Icon name="erp.action.approve" />'}</code>.</p>
          <p>{SIZES.map((s) => <span key={s} style={{ marginRight: 'var(--erp-space-5)' }}><Icon name="erp.cx.crane" size={s} label={`Crane at ${s} pixels`} /> {s}{tt('styleGuide.px2')}</span>)}</p>
          <div className="toolbar">
            <label className="field field-inline"><span className="sr-only">{tt('styleGuide.searchIcons')}</span><input type="search" placeholder={tt('styleGuide.searchIcons')} value={iconQ} onChange={(e) => setIconQ(e.target.value)} /></label>
            <label className="field field-inline"><span className="sr-only">{tt('styleGuide.iconGroup')}</span><select aria-label={tt('styleGuide.iconGroup')} value={iconGroup} onChange={(e) => setIconGroup(e.target.value)}><option value="">{tt('styleGuide.everyGroup')}</option>{[...new Set(ICON_KEYS.map((i) => i.group))].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
            <span className="muted" role="status">{tt('styleGuide.icons2', { iconsCount: icons.length ?? '' })}</span>
          </div>
          {icons.length === 0 ? <div className="state"><h3>{tt('styleGuide.noIcons')}</h3><p>{tt('styleGuide.nothingMatchesThatSearch')}</p></div> : (
            <ul className="icon-grid" data-testid="icon-grid">{icons.map((i) => <li key={i.key} data-testid={`icon-${i.key}`}><Icon name={i.key} size={24} /><code>{i.key}</code><span className="muted small">{i.meaning}</span></li>)}</ul>
          )}
        </>
      )}
    </section>
  );
}
