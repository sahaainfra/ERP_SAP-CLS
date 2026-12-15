import { useCallback, useId, useRef, useState } from 'react';
import { DENSE_POINTS, arcPath, areaPath, bands, chartSummary, chartTable, dayFraction, formatCount, heatFill, linePath, nearestIndex, niceTicks, seriesColour, sliceAngles, tipStyle, toCsv } from './scale.js';
import { downloadCsv } from '../../modules/core/pages/ui.jsx';
import { MAX_VISIBLE_SERIES, chartTheme, formatAxis, formatValue, isEmptyChart } from './theme.js';
import Truncate from '../design/Truncate.jsx';
import { EmptyState } from '../feedback/states.jsx';
import { useLowBandwidthSaves } from '../device/lowBandwidth.js';
import { useFlagOn } from '../shell/api.js';
import { useT } from '../i18n/index.js';

// The chart library (part 03.07, FR-08). Every chart is drawn in SVG from the design tokens (--erp-chart-1..8 and the status colours, so
// light and dark themes both work), has a tooltip on hover and focus, a legend, the same data as a table (the accessible alternative),
// and exports to CSV and PNG. A mark that has an address (`drill`) is a link: click, Enter or Space opens it.
// A bar or stacked series may name its own `colour` (a status token, for a RAG chart); otherwise the series palette applies.
const W = 480;
const H = 240;
const PAD = { l: 64, r: 10, t: 12, b: 34 };
const short = (s, n = 12) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const TEXT = chartTheme.labelColour;

function Mark({ label, drill, onDrill, setTip, children }) {
  const go = drill && onDrill ? () => onDrill(drill) : null;
  const show = (e) => setTip({ label, x: e.clientX, y: e.clientY });
  const showFocus = (e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label, x: r.left + r.width / 2, y: r.top }); };
  return (
    <g
      className={go ? 'ch-mark is-link' : 'ch-mark'} tabIndex={go ? 0 : undefined} role={go ? 'link' : undefined} aria-label={go ? label : undefined} data-drill={drill || undefined}
      onMouseMove={show} onMouseLeave={() => setTip(null)} onFocus={go ? showFocus : undefined} onBlur={() => setTip(null)} onClick={go ?? undefined}
      onKeyDown={go ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } } : undefined}
    >
      {children}
    </g>
  );
}

function Axes({ ticks, plotW, y }) {
  return (
    <g aria-hidden="true">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={PAD.l + plotW} y1={y(t)} y2={y(t)} stroke={chartTheme.grid} strokeWidth="1" vectorEffect="non-scaling-stroke" />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize={chartTheme.labelSize} fill={TEXT}>{formatAxis(t)}</text>
        </g>
      ))}
    </g>
  );
}

function Cartesian({ kind, data, width, onDrill, setTip, denseOk = false }) {
  const plotW = width - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const n = data.categories.length;
  const stacked = kind === 'stacked';
  const sums = data.categories.map((_, i) => data.series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const top = stacked ? Math.max(...sums, 0) : Math.max(...data.series.flatMap((s) => s.values), 0);
  const { max, ticks } = niceTicks(top, 4, data.series.every((x) => x.values.every(Number.isInteger)));
  const y = (v) => PAD.t + plotH - (v / max) * plotH;
  const cols = bands(n, plotW, kind === 'bar' || stacked ? 0.3 : 0);
  const centre = (i) => PAD.l + cols[i].x + cols[i].w / 2;
  const drillOf = (s, i) => s.drill?.[i] ?? data.drill;
  const unit = data.unit ? ` ${data.unit}` : '';
  const longest = data.categories.reduce((len, c) => Math.max(len, String(c).length), 0);
  const labelWidth = Math.max(48, Math.min(10, longest) * 8);
  const skip = Math.ceil(n / Math.max(1, Math.floor(plotW / labelWidth)));
  // PACK-12: a long line (an S-curve of thousands of days) is drawn as its lines only, with one pointer layer for the tooltip: no mark per
  // point (thousands of nodes and handlers). Only when no point is a link; the table gives every figure.
  const dense = denseOk && (kind === 'line' || kind === 'area') && n > DENSE_POINTS && !data.drill && data.series.every((s) => !s.drill);
  const pointer = (e) => {
    const svg = e.currentTarget.ownerSVGElement; const ctm = svg?.getScreenCTM?.();
    if (!ctm) return;
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const i = nearestIndex(pt.matrixTransform(ctm.inverse()).x, PAD.l, plotW, n);
    const parts = data.series.map((s) => (s.values[i] == null ? null : `${s.name} ${formatValue(s.values[i])}${unit}`)).filter(Boolean);
    setTip({ label: `${data.categories[i]}: ${parts.join(', ')}`, x: e.clientX, y: e.clientY });
  };
  return (
    <>
      <Axes ticks={ticks} plotW={plotW} y={y} />
      {data.categories.map((c, i) => (i % skip === 0 ? <text key={c} x={centre(i)} y={H - PAD.b + 16} textAnchor="middle" fontSize={chartTheme.labelSize} fill={TEXT} aria-hidden="true">{short(c, 10)}</text> : null))}
      {(kind === 'bar' || stacked) && data.categories.map((c, i) => {
        const topIndex = stacked ? data.series.findLastIndex((s) => s.values[i]) : -1;
        let base = 0;
        return data.series.map((s, si) => {
          const v = s.values[i] ?? 0;
          const slot = stacked ? cols[i].w : cols[i].w / data.series.length;
          const x = PAD.l + cols[i].x + (stacked ? 0 : slot * si);
          const y0 = stacked ? y(base + v) : y(v);
          const h = (stacked ? y(base) : y(0)) - y0;
          base += v;
          return v === 0 ? null : (
            <Mark key={`${c}-${si}`} label={`${c}, ${s.name}: ${formatValue(v)}${unit}`} drill={drillOf(s, i)} onDrill={onDrill} setTip={setTip}>
              <rect x={x} y={y0} width={Math.max(1, slot)} height={Math.max(1, h)} fill={s.colour}
                style={!stacked || si === topIndex ? { clipPath: chartTheme.barClip } : undefined} />
            </Mark>
          );
        });
      })}
      {(kind === 'line' || kind === 'area') && data.series.map((s) => {
        // a missing value (null) is a gap in the line, not a zero (S-curves: the actual stops at the data date, the forecast starts there)
        const pts = s.values.map((v, i) => (v == null ? null : [centre(i), y(v)]));
        const last = pts.findLastIndex(Boolean);
        const runs = []; for (const p of pts) { if (p) { if (runs.at(-1)?.open) runs.at(-1).pts.push(p); else runs.push({ open: true, pts: [p] }); } else if (runs.at(-1)) runs.at(-1).open = false; }
        return (
          <g key={s.name}>
            {kind === 'area' && runs.map((r, ri) => <path key={`a${ri}`} d={areaPath(r.pts, PAD.t + plotH)} fill={s.colour} fillOpacity="0.18" aria-hidden="true" />)}
            {runs.map((r, ri) => <path key={`l${ri}`} d={linePath(r.pts)} fill="none" stroke={s.colour} strokeWidth={chartTheme.lineWidth} vectorEffect="non-scaling-stroke" strokeLinejoin="round" aria-hidden="true" />)}
            {dense && last >= 0 && <circle cx={pts[last][0]} cy={pts[last][1]} r="4" fill={s.colour} />}
            {!dense && pts.map((pt, i) => pt && (
              <Mark key={data.categories[i]} label={`${data.categories[i]}, ${s.name}: ${formatValue(s.values[i])}${unit}`} drill={drillOf(s, i)} onDrill={onDrill} setTip={setTip}>
                <circle cx={pt[0]} cy={pt[1]} r={i === last ? 4 : 6} fill={i === last ? s.colour : 'transparent'} />
              </Mark>
            ))}
          </g>
        );
      })}
      {dense && <rect x={PAD.l} y={PAD.t} width={plotW} height={plotH} fill="transparent" onPointerMove={pointer} onPointerLeave={() => setTip(null)} data-testid="chart-pointer" aria-hidden="true" />}
    </>
  );
}

function Donut({ data, onDrill, setTip }) {
  const t = useT('plat');
  const angles = sliceAngles(data.slices.map((s) => s.value));
  const total = data.slices.reduce((a, s) => a + s.value, 0);
  return (
    <g transform="translate(120 120)">
      {data.slices.map((s, i) => (
        <Mark key={s.label} label={`${s.label}: ${formatValue(s.value)} (${Math.round(angles[i].share * 100)}%)`} drill={s.drill} onDrill={onDrill} setTip={setTip}>
          <path d={arcPath(0, 0, 100, 62, angles[i].a0, angles[i].a1)} fill={s.colour} stroke="var(--erp-color-bg-surface)" strokeWidth="2" />
        </Mark>
      ))}
      <text y="2" textAnchor="middle" fontSize={chartTheme.valueSize} fontWeight="700" fill="var(--erp-color-text-primary)" aria-hidden="true">{formatValue(total)}</text>
      <text y="22" textAnchor="middle" fontSize={chartTheme.labelSize} fill={TEXT} aria-hidden="true">{data.unit ?? t('chart.total')}</text>
    </g>
  );
}

const RAG = { green: 'var(--erp-color-status-success-solid)', amber: 'var(--erp-color-status-warning-solid)', red: 'var(--erp-color-status-error-solid)' };
const RAG_WORD = { green: 'On target', amber: 'Close to target', red: 'Below target' };

function Gauge({ data }) {
  const frac = Math.min(1, Math.max(0, (data.value - (data.min ?? 0)) / ((data.max ?? 100) - (data.min ?? 0))));
  const tFrac = data.target === null || data.target === undefined ? null : Math.min(1, Math.max(0, (data.target - (data.min ?? 0)) / ((data.max ?? 100) - (data.min ?? 0))));
  const at = (f, r) => { const a = -Math.PI + f * Math.PI; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const [tx1, ty1] = tFrac === null ? [0, 0] : at(tFrac, 62);
  const [tx2, ty2] = tFrac === null ? [0, 0] : at(tFrac, 108);
  return (
    <g transform="translate(120 128)">
      <path d={arcPath(0, 0, 100, 70, -Math.PI / 2, Math.PI / 2)} fill="var(--erp-color-bg-surface-sunken)" />
      {frac > 0 && <path d={arcPath(0, 0, 100, 70, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI)} fill={RAG[data.status] ?? seriesColour(0)} />}
      {tFrac !== null && <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} stroke="var(--erp-color-text-primary)" strokeWidth="3" />}
      <text y="-8" textAnchor="middle" fontSize={chartTheme.valueSize} fontWeight="700" fill="var(--erp-color-text-primary)">{formatValue(data.value)}{data.unit}</text>
      <text y="14" textAnchor="middle" fontSize={chartTheme.labelSize} fill={TEXT}>{data.target === null || data.target === undefined ? '' : `Target ${formatValue(data.target)}${data.unit}`}</text>
    </g>
  );
}

function Heatmap({ data, onDrill, setTip }) {
  const left = 70;
  const top = 26;
  const cw = (W - left - 8) / data.cols.length;
  const ch = Math.min(28, (H - top - 8) / Math.max(1, data.rows.length));
  const max = Math.max(...data.cells.map((c) => c.value), 0);
  return (
    <g>
      {data.cols.map((c, ci) => <text key={c} x={left + ci * cw + cw / 2} y={16} textAnchor="middle" fontSize={chartTheme.labelSize} fill={TEXT} aria-hidden="true">{short(c, 12)}</text>)}
      {data.rows.map((r, ri) => <text key={r} x={left - 6} y={top + ri * ch + ch / 2 + 4} textAnchor="end" fontSize={chartTheme.labelSize} fill={TEXT} aria-hidden="true">{short(r, 10)}</text>)}
      {data.cells.map((c) => (
        <Mark key={`${c.row}-${c.col}`} label={`${data.rows[c.row]}, ${data.cols[c.col]}: ${formatValue(c.value)}${data.unit ? ` ${data.unit}` : ''}`} drill={c.value > 0 ? c.drill : null} onDrill={onDrill} setTip={setTip}>
          <rect x={left + c.col * cw + 1} y={top + c.row * ch + 1} width={cw - 2} height={ch - 2} rx={chartTheme.barRadius} fill={heatFill(c.value, max)} />
          <text x={left + c.col * cw + cw / 2} y={top + c.row * ch + ch / 2 + 4} textAnchor="middle" fontSize={chartTheme.labelSize} fill={max > 0 && c.value / max > 0.85 ? 'var(--erp-color-text-on-primary)' : 'var(--erp-color-text-primary)'}>{formatValue(c.value)}</text>
        </Mark>
      ))}
    </g>
  );
}

const GANTT_STATUS = { Draft: 3, Submitted: 0 };
function Gantt({ data, onDrill, setTip }) {
  const left = 86;
  const start = data.rows.map((r) => r.start).sort()[0];
  const end = data.rows.map((r) => r.end).sort().at(-1);
  const rowH = Math.min(26, (H - 40) / Math.max(1, data.rows.length));
  const w = W - left - 10;
  return (
    <g>
      <text x={left} y={H - 12} fontSize={chartTheme.labelSize} fill={TEXT} aria-hidden="true">{start}</text>
      <text x={W - 10} y={H - 12} fontSize={chartTheme.labelSize} textAnchor="end" fill={TEXT} aria-hidden="true">{end}</text>
      {data.rows.map((r, i) => {
        const x0 = left + dayFraction(r.start, start, end) * w;
        const x1 = left + dayFraction(r.end, start, end) * w;
        return (
          <Mark key={`${r.label}-${i}`} label={`${r.label}: ${r.start} to ${r.end}${r.status ? `, ${r.status.toLowerCase()}` : ''}`} drill={r.drill} onDrill={onDrill} setTip={setTip}>
            <text x={left - 6} y={12 + i * rowH + rowH / 2} textAnchor="end" fontSize={chartTheme.labelSize} fill={TEXT}>{short(r.label, 12)}</text>
            <rect x={x0} y={12 + i * rowH + 3} width={Math.max(6, x1 - x0)} height={rowH - 6} rx={chartTheme.barRadius} fill={seriesColour(GANTT_STATUS[r.status] ?? 1)} />
          </Mark>
        );
      })}
    </g>
  );
}

/** Points on two measures (part 166.5): x across, y up; each point is a mark with its label, a link when it has an address. */
function Scatter({ data, onDrill, setTip }) {
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xs = data.points.map((p) => Number(p.x) || 0);
  const ys = data.points.map((p) => Number(p.y) || 0);
  // the axes start at 0, or at the lowest point when one is below 0 (a negative margin)
  const axis = (vs) => { const n = niceTicks(Math.max(...vs, 1)); const lo = Math.min(0, ...vs); return { ticks: lo < 0 ? [lo, ...n.ticks] : n.ticks, lo, hi: n.max }; };
  const ax = axis(xs);
  const ay = axis(ys);
  const xt = ax.ticks;
  const yt = ay.ticks;
  const [x0, x1] = [ax.lo, ax.hi];
  const [y0, y1] = [ay.lo, ay.hi];
  const x = (v) => PAD.l + ((v - x0) / (x1 - x0 || 1)) * plotW;
  const y = (v) => PAD.t + plotH - ((v - y0) / (y1 - y0 || 1)) * plotH;
  return (
    <g>
      <Axes ticks={yt} plotW={plotW} y={y} />
      <g aria-hidden="true">
        {xt.map((t) => <text key={t} x={x(t)} y={PAD.t + plotH + 16} textAnchor="middle" fontSize={chartTheme.labelSize} fill={TEXT}>{formatAxis(t)}</text>)}
        {data.xLabel && <text x={PAD.l + plotW} y={H - 4} textAnchor="end" fontSize={chartTheme.labelSize} fill={TEXT}>{data.xLabel}</text>}
      </g>
      {data.points.map((p, i) => (
        <Mark key={`${p.label}-${i}`} label={`${p.label}: ${data.xLabel ?? 'x'} ${formatValue(Number(p.x) || 0)}, ${data.yLabel ?? 'y'} ${formatValue(Number(p.y) || 0)}`} drill={p.drill} onDrill={onDrill} setTip={setTip}>
          <circle cx={x(Number(p.x) || 0)} cy={y(Number(p.y) || 0)} r="6" fill={seriesColour(p.series ?? 0)} fillOpacity="0.85" stroke="var(--erp-color-bg-surface)" strokeWidth="1.5" />
        </Mark>
      ))}
    </g>
  );
}

function legendItems(type, data) {
  if (type === 'donut') return data.slices.map((s, i) => ({ label: s.label, value: s.value, colour: seriesColour(i) }));
  if (type === 'gantt') {
    const statuses = new Set(data.rows.map((r) => r.status ?? 'Open'));
    return [...statuses].map((label) => ({ label, colour: seriesColour(GANTT_STATUS[label] ?? 1) }));
  }
  return (data.series ?? []).map((s, i) => ({ label: s.name, colour: s.colour ?? seriesColour(i) }));
}

// Only the drawing is filtered. The accessible table and CSV always contain the original figures.
function visibleData(type, data, items, visible) {
  if (type === 'gantt') {
    const statuses = new Set(visible.map((i) => items[i].label));
    return { ...data, rows: data.rows.filter((row) => statuses.has(row.status ?? 'Open')) };
  }
  const key = type === 'donut' ? 'slices' : 'series';
  if (!data[key]) return data;
  const series = data[key].flatMap((s, i) => visible.includes(i) ? [{ ...s, colour: items[i].colour }] : []);
  return { ...data, [key]: series };
}

function Legend({ type, data, items, visible, onToggle }) {
  const t = useT('plat');
  if (type === 'gauge') return <p className="ch-legend muted small"><span className="ch-rag" style={{ background: RAG[data.status] }} aria-hidden="true" />{RAG_WORD[data.status] ?? ''}{data.decided ? `, from ${data.decided} decided approval${data.decided === 1 ? '' : 's'}` : ''}</p>;
  if (type === 'heatmap') return <p className="ch-legend muted small">{t('chart.darkerMeansMore')}</p>;
  if (items.length === 0) return null;
  return (
    <ul className="ch-legend" aria-label={t('chart.legend')}>
      {items.map((item, i) => {
        const shown = visible.includes(i);
        const last = shown && visible.length === 1;
        return (
          <li key={i}>
            <button type="button" aria-pressed={shown} aria-disabled={last || undefined} onClick={() => { if (!last) onToggle(i); }}>
              <span className="ch-swatch" style={{ background: item.colour }} aria-hidden="true" />
              <Truncate text={item.label} />
              {item.value !== undefined && <strong>{formatValue(item.value)}</strong>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Draw an SVG as a PNG: the colours the page resolves from its tokens are written into the copy, so it looks the same away from the page. */
export async function exportPng(svg, filename) {
  const style = getComputedStyle(svg);
  const copy = svg.cloneNode(true);
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  copy.setAttribute('width', String(svg.viewBox.baseVal.width));
  copy.setAttribute('height', String(svg.viewBox.baseVal.height));
  copy.setAttribute('font-family', style.fontFamily);
  const bg = style.getPropertyValue('--erp-color-bg-surface').trim() || 'Canvas';
  const resolve = (t) => t.replace(/var\((--[\w-]+)(?:, var\((--[\w-]+)\))?\)/g, (_, name, fallback) =>
    style.getPropertyValue(name).trim() || (fallback && style.getPropertyValue(fallback).trim()) || 'currentColor');
  const markup = resolve(new XMLSerializer().serializeToString(copy)).replace('>', `><rect width="100%" height="100%" fill="${bg}"/>`);
  const img = new Image();
  const loaded = new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  await loaded;
  const canvas = document.createElement('canvas');
  canvas.width = svg.viewBox.baseVal.width * 2;
  canvas.height = svg.viewBox.baseVal.height * 2;
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/png'); });
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}

/**
 * One chart. `type` is bar, stacked, line, area, donut, gauge, heatmap or gantt; `data` is what the widget's endpoint returned.
 * `onDrill(address)` is called for a mark that has one.
 */
export default function Chart({ type, data, title, onDrill, exportName = 'chart', tableSwitch = false }) {
  const t = useT('plat');
  const id = useId();
  const svgRef = useRef(null);
  // Fit the plot to a narrow widget without scaling down the axis labels.
  const [width, setWidth] = useState(W);
  const cartesian = Boolean(data?.series);
  const attachSvg = useCallback((svg) => {
    svgRef.current = svg;
    if (!cartesian) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(280, Math.min(W, Math.round(entry.contentRect.width))));
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, [cartesian]);
  const [tip, setTip] = useState(null);
  const [selection, setSelection] = useState(null);
  const saves = useLowBandwidthSaves(); // low-bandwidth mode with ff.perf.p16604 (part 166.4, FR-03): the table first, the chart on request
  const [drawAnyway, setDrawAnyway] = useState(false);
  const [asTable, setAsTable] = useState(false); // "Show as table" (part 166.5, FR-04): the same figures as a table in place of the drawing
  const pack12 = useFlagOn('ff.charts.pack12'); const tc = useT('common');
  const [tableOpen, setTableOpen] = useState(false); // PACK-12: the "View as table" rows are drawn when it is opened, not with every chart
  // nothing to draw: the empty state of the chart theme, not an empty frame with axes (part 166.2, U-08)
  if (isEmptyChart(type, data)) return <figure className="ch ch-empty" data-chart={type} data-testid="chart-empty"><EmptyState compact title={title ? `No data for ${title}` : t('chart.noDataToChart')} message="Change the filters or the period to see figures here." /></figure>;
  const table = chartTable(type, data);
  const pointCount = table.rows.length;
  const items = legendItems(type, data);
  const identity = JSON.stringify([type, title, items.map((item) => item.label)]);
  const limit = data.series ? MAX_VISIBLE_SERIES : items.length;
  const visible = selection?.identity === identity ? selection.indices : items.slice(0, limit).map((_, i) => i);
  const toggle = (index) => {
    const indices = visible.includes(index) ? visible.filter((i) => i !== index) : [...visible, index].slice(-limit);
    setSelection({ identity, indices });
    setTip(null);
  };
  const legend = <Legend type={type} data={data} items={items} visible={visible} onToggle={toggle} />;
  const drawing = visibleData(type, data, items, visible);
  const body = type === 'donut' ? <Donut data={drawing} onDrill={onDrill} setTip={setTip} />
    : type === 'gauge' ? <Gauge data={drawing} />
      : type === 'heatmap' ? <Heatmap data={drawing} onDrill={onDrill} setTip={setTip} />
        : type === 'gantt' ? <Gantt data={drawing} onDrill={onDrill} setTip={setTip} />
          : type === 'scatter' ? <Scatter data={drawing} onDrill={onDrill} setTip={setTip} />
            : <Cartesian kind={type} width={width} data={drawing} onDrill={onDrill} setTip={setTip} denseOk={pack12} />;
  // PACK-12: the accessible summary says what the chart shows, not only how many rows it has
  const summaryText = (() => {
    if (!pack12) return null;
    const sm = chartSummary(type, drawing); const u = data?.unit ? ` ${data.unit}` : ''; const f = (v) => `${formatValue(v)}${u}`;
    const out = [];
    if (sm.kind === 'series') {
      out.push(tc('chart.sum.points', { n: formatCount(sm.n), from: sm.from, to: sm.to }));
      for (const x of sm.series) if (x.first !== null) out.push(tc('chart.sum.series', { name: x.name, first: f(x.first), last: f(x.last), max: f(x.max), at: x.maxAt }));
    } else if (sm.kind === 'slices' && sm.top) out.push(tc('chart.sum.slices', { count: sm.count, label: sm.top.label, value: f(sm.top.value), total: f(sm.total) }));
    else if (sm.kind === 'gauge') out.push(tc('chart.sum.gauge', { value: f(sm.value) }) + (sm.target !== null ? ` ${tc('chart.sum.target', { target: f(sm.target) })}` : ''));
    else out.push(tc('chart.sum.rows', { n: formatCount(sm.n) }));
    return `${title}. ${out.join(' ')} ${tableSwitch ? tc('chart.sum.switch') : tc('chart.sum.table')}`;
  })();
  // PACK-12: the table's scrolling box can be reached and scrolled by keyboard (axe scrollable-region-focusable), and is named
  const tableRegion = { tabIndex: 0, role: 'region', 'aria-label': tc('chart.table', { title: title ?? '' }) };
  const needTable = !pack12 || tableOpen || asTable || (saves && !drawAnyway); // PACK-12: no table elements for a chart nobody reads as a table
  const rowsTable = needTable && (
    <table>
      <caption className="sr-only">{title}</caption>
      <thead><tr>{table.columns.map((c, i) => <th key={`${c}-${i}`} scope="col">{c}</th>)}</tr></thead>
      <tbody>{table.rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => (ci === 0 ? <th key={ci} scope="row">{String(c)}</th> : <td key={ci} className={typeof c === 'number' ? 'num' : undefined}>{typeof c === 'number' ? formatValue(c) : String(c ?? '')}</td>))}</tr>)}</tbody>
    </table>
  );
  if (saves && !drawAnyway) {
    return (
      <figure className="ch ch-as-table" data-chart={type} data-testid="chart-as-table">
        <div className="table-scroll" data-no-cards="" {...tableRegion}>{rowsTable}</div>
        <figcaption className="ch-foot">
          <span className="muted">{t('chart.shownAsATable')}</span>
          <span className="ch-export">
            <button type="button" className="btn btn-small" onClick={() => setDrawAnyway(true)}>{t('chart.drawTheChart')}</button>
            <button type="button" className="btn btn-small" onClick={() => downloadCsv(`${exportName}.csv`, `\uFEFF${toCsv(table)}`)}>{t('chart.csv')}</button>
          </span>
        </figcaption>
      </figure>
    );
  }
  const box = type === 'donut' ? '0 0 240 240' : type === 'gauge' ? '0 0 240 150' : `0 0 ${cartesian ? width : W} ${H}`;
  const exports = (
    <span className="ch-export">
      <button type="button" className="btn btn-small" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)} data-testid="chart-show-table">{asTable ? t('chart.showAsChart') : t('chart.showAsTable')}</button>
      <button type="button" className="btn btn-small" onClick={() => downloadCsv(`${exportName}.csv`, `\uFEFF${toCsv(table)}`)}>{t('chart.csv')}</button>
      {!asTable && <button type="button" className="btn btn-small" onClick={() => exportPng(svgRef.current, `${exportName}.png`)}>{t('chart.png')}</button>}
    </span>
  );
  if (tableSwitch && asTable) {
    return (
      <figure className="ch ch-as-table" data-chart={type} data-testid="chart-table-view">
        <div className="table-scroll" data-no-cards="" {...tableRegion}>{rowsTable}</div>
        <figcaption className="ch-foot">{exports}</figcaption>
      </figure>
    );
  }
  if (tableSwitch) {
    return (
      <figure className="ch ch-v5" data-chart={type}>
        <svg ref={attachSvg} viewBox={box} role="group" aria-roledescription="chart" aria-labelledby={`${id}-t`} focusable="false" className="ch-svg">
          <title id={`${id}-t`}>{summaryText ?? `${title}. ${pointCount} ${pointCount === 1 ? 'row' : 'rows'}; "Show as table" gives the same figures as a table.`}</title>
          {body}
        </svg>
        {tip && <div className="ch-tip" role="status" style={tipStyle(tip)}>{tip.label}</div>}
        {legend}
        <figcaption className="ch-foot">{exports}</figcaption>
      </figure>
    );
  }
  return (
    <figure className="ch" data-chart={type}>
      <svg ref={attachSvg} viewBox={box} role="group" aria-roledescription="chart" aria-labelledby={`${id}-t`} focusable="false" className="ch-svg">
        <title id={`${id}-t`}>{summaryText ?? `${title}. ${pointCount} ${pointCount === 1 ? 'row' : 'rows'}; the same figures are in the table below.`}</title>
        {body}
      </svg>
      {tip && <div className="ch-tip" role="status" style={tipStyle(tip)}>{tip.label}</div>}
      {legend}
      <figcaption className="ch-foot">
        <details className="ch-table" onToggle={(e) => setTableOpen(e.currentTarget.open)}>
          <summary>{t('chart.viewAsTable')}</summary>
          {(!pack12 || tableOpen) && <div className="table-scroll" data-no-cards="" {...tableRegion}>{rowsTable}</div>}
        </details>
        <span className="ch-export">
          <button type="button" className="btn btn-small" onClick={() => downloadCsv(`${exportName}.csv`, `\uFEFF${toCsv(table)}`)}>{t('chart.csv')}</button>
          <button type="button" className="btn btn-small" onClick={() => exportPng(svgRef.current, `${exportName}.png`)}>{t('chart.png')}</button>
        </span>
      </figcaption>
    </figure>
  );
}
