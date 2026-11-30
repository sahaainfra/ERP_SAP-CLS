// PACK-34 (ff.site.pack34): the daily progress report to share from the phone (WhatsApp or any app the phone offers), in the language of the person
// sharing it. The PDF is drawn by the shaped renderer of the document service (eng/tpl-pdf.js) in English or Hindi; a Telugu PDF needs a shaping engine
// the server does not have yet (D-893), so Telugu is shared as text, which the phone draws itself. Labels are here; the facts are as entered. The server
// never sends anything anywhere: the phone shares it (ADR-795).

export const SHARE_LANGS = ['en', 'hi', 'te']; // the text; the PDF is en or hi

export const DPR_LABELS = {
  en: { title: 'Daily progress report', notApproved: 'NOT AN APPROVED REPORT', site: 'Site', date: 'Date', by: 'Report of', weather: 'Weather', rain: 'rain', work: 'Work done', activity: 'Activity', location: 'Location', qty: 'Quantity', unit: 'Unit', pct: '% of WA', labour: 'Labour', category: 'Category', contractor: 'Contractor', trade: 'Trade', headcount: 'Headcount', manDays: 'Man-days', materials: 'Materials consumed', item: 'Item', equipment: 'Equipment', worked: 'Worked h', idle: 'Idle h', breakdown: 'Breakdown h', notes: 'Observations', photos: 'Photos', none: 'None.', approvedBy: 'Approved by', preparedBy: 'Prepared by', late: 'sent late' },
  hi: { title: 'दैनिक प्रगति रिपोर्ट', notApproved: 'स्वीकृत रिपोर्ट नहीं', site: 'साइट', date: 'तारीख', by: 'रिपोर्ट', weather: 'मौसम', rain: 'वर्षा', work: 'किया गया कार्य', activity: 'गतिविधि', location: 'स्थान', qty: 'मात्रा', unit: 'इकाई', pct: 'WA का %', labour: 'श्रमिक', category: 'श्रेणी', contractor: 'ठेकेदार', trade: 'काम', headcount: 'संख्या', manDays: 'मानव-दिवस', materials: 'उपयोग की गई सामग्री', item: 'सामग्री', equipment: 'उपकरण', worked: 'काम के घंटे', idle: 'खाली घंटे', breakdown: 'खराबी के घंटे', notes: 'टिप्पणियाँ', photos: 'फ़ोटो', none: 'कोई नहीं।', approvedBy: 'स्वीकृत', preparedBy: 'तैयार किया', late: 'देर से भेजी गई' },
  te: { title: 'రోజువారీ పురోగతి నివేదిక', notApproved: 'ఆమోదించిన నివేదిక కాదు', site: 'సైట్', date: 'తేదీ', by: 'నివేదిక', weather: 'వాతావరణం', rain: 'వర్షం', work: 'చేసిన పని', activity: 'పని', location: 'స్థలం', qty: 'పరిమాణం', unit: 'యూనిట్', pct: 'WA లో %', labour: 'కార్మికులు', category: 'వర్గం', contractor: 'కాంట్రాక్టర్', trade: 'వృత్తి', headcount: 'మంది', manDays: 'మనిషి-రోజులు', materials: 'వాడిన సామగ్రి', item: 'సామగ్రి', equipment: 'యంత్రాలు', worked: 'పని గంటలు', idle: 'ఖాళీ గంటలు', breakdown: 'చెడిపోయిన గంటలు', notes: 'పరిశీలనలు', photos: 'ఫోటోలు', none: 'ఏమీ లేవు.', approvedBy: 'ఆమోదించినవారు', preparedBy: 'తయారుచేసినవారు', late: 'ఆలస్యంగా పంపారు' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** The HTML of the shared report (the subset the shaped renderer draws). `v` is the detailed view of the report; `co` the company's legal name. */
export function dprShareHtml(v, co, lang = 'en') {
  const t = DPR_LABELS[lang] ?? DPR_LABELS.en; const n = (x) => (x == null ? '' : String(x));
  const tr = (c, h = false) => `<tr>${c.map((x) => `<${h ? 'th' : 'td'}>${esc(x)}</${h ? 'th' : 'td'}>`).join('')}</tr>`;
  const tbl = (head, rows) => (rows.length ? `<table>${tr(head, true)}${rows.map((x) => tr(x)).join('')}</table>` : `<p>${esc(t.none)}</p>`);
  return `<header><p>${esc(co)} · ${esc(t.title)} ${esc(v.docNo)}</p></header>`
    + (v.status === 'APPROVED' ? '' : `<p><strong>${esc(t.notApproved)}</strong></p>`)
    + `<h1>${esc(t.title)}</h1><p>${esc(v.docNo)} · ${esc(v.projectCode)} ${esc(v.projectName)}</p>`
    + `<p>${esc(t.site)}: ${esc(v.siteCode)} ${esc(v.siteName)} · ${esc(t.date)}: ${esc(v.dprDate)} · ${esc(t.by)}: ${esc(v.supervisor)}${v.late ? ` · ${esc(t.late)}` : ''}</p>`
    + `<p>${esc(t.weather)}: ${esc(v.weather ?? '—')}${v.rainMm != null ? `, ${esc(t.rain)} ${esc(v.rainMm)} mm` : ''}</p>${v.summary ? `<p>${esc(v.summary)}</p>` : ''}`
    + `<h2>${esc(t.work)}</h2>${tbl([t.activity, t.location, t.qty, t.unit, t.pct], v.work.map((x) => [`${n(x.waNo)} ${n(x.activity)}`, x.location, x.qty, x.uom, x.pctOfWa]))}`
    + `<h2>${esc(t.labour)}</h2>${tbl([t.category, t.contractor, t.trade, t.headcount, t.manDays], v.labour.map((x) => [x.categoryLabel, x.contractor, x.trade, x.headcount, x.manDays]))}`
    + `<h2>${esc(t.materials)}</h2>${tbl([t.item, t.qty, t.unit], v.materials.map((x) => [x.item, x.qty, x.uom]))}`
    + `<h2>${esc(t.equipment)}</h2>${tbl([t.equipment, t.worked, t.idle, t.breakdown], v.equipment.map((x) => [x.label, x.hoursWorked, x.hoursIdle, x.hoursBreakdown]))}`
    + `<h2>${esc(t.notes)}</h2>${tbl([t.category, t.notes], v.notes.map((x) => [x.typeLabel, x.text]))}`
    + `<p>${esc(t.photos)}: ${v.photos.length}</p>`
    + `<footer><p>${v.approvedAt ? `${esc(t.approvedBy)}: ${esc(v.approvedBy)} · ${esc(String(v.approvedAt).slice(0, 10))}` : `${esc(t.preparedBy)}: ${esc(v.requestedBy ?? '')}`}</p></footer>`;
}

export const SHARE_CSS = 'h1 { font-size: 15pt; } h2 { font-size: 11pt; margin-top: 8pt; } p { font-size: 9pt; } table { width: 100%; border-collapse: collapse; } th, td { border: 0.5pt solid #9ca3af; padding: 2pt; font-size: 8pt; } th { background: #f3f4f6; }';

/** The report as a short message (WhatsApp, SMS): the facts of the day, one line per section, in the language asked for. */
export function dprShareText(v, lang = 'en') {
  const t = DPR_LABELS[lang] ?? DPR_LABELS.en; const sum = (list, k) => list.reduce((n, x) => n + (Number(x[k]) || 0), 0); const r1 = (x) => Math.round(x * 10) / 10;
  const lines = [`${t.title} ${v.docNo}${v.status === 'APPROVED' ? '' : ` (${t.notApproved})`}`, `${v.projectCode} ${v.projectName} · ${t.site} ${v.siteCode} · ${t.date} ${v.dprDate}`, `${t.weather}: ${v.weather ?? '—'}${v.rainMm != null ? `, ${t.rain} ${v.rainMm} mm` : ''}`];
  if (v.work.length) lines.push(`${t.work}:`, ...v.work.slice(0, 15).map((x) => `• ${x.activity ?? x.waNo}: ${x.qty} ${x.uom ?? ''}`.trim()));
  lines.push(`${t.labour}: ${sum(v.labour, 'headcount')} ${t.headcount} · ${r1(sum(v.labour, 'manDays'))} ${t.manDays}`);
  if (v.materials.length) lines.push(`${t.materials}:`, ...v.materials.slice(0, 10).map((x) => `• ${x.item}: ${x.qty} ${x.uom ?? ''}`.trim()));
  if (v.equipment.length) lines.push(`${t.equipment}: ${v.equipment.map((x) => `${x.label} ${x.hoursWorked} h`).join(', ')}`);
  if (v.notes.length) lines.push(`${t.notes}:`, ...v.notes.slice(0, 5).map((x) => `• ${x.text}`));
  lines.push(`${t.photos}: ${v.photos.length}`, v.approvedAt ? `${t.approvedBy}: ${v.approvedBy}` : `${t.preparedBy}: ${v.requestedBy ?? ''}`);
  return lines.join('\n').slice(0, 4000);
}

