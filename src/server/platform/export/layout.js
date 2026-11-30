// PACK-36: an A4 portrait document with the company's letterhead, drawn with shaped text (shaped.js), so a purchase order, an RA bill, a
// payslip or a daily progress report prints the same way in English, Hindi or Telugu, names and the rupee sign included. The layout: letterhead
// (legal name, GSTIN, PAN, address) on every page, the title and number, a grid of fields, one table whose rows break across pages with the
// header repeated, totals, notes, signature blocks, and "page x of y". A document that is not approved carries the words NOT APPROVED. ADR-797.
import { createShapedPdf, fit, measure } from './shaped.js';

export const LAYOUT_LANGS = ['en', 'hi', 'te'];
const L = {
  en: { page: 'Page', of: 'of', gstin: 'GSTIN', pan: 'PAN', no: 'No.', date: 'Date', notApproved: 'NOT APPROVED', sign: 'Authorised signatory', printed: 'Printed on' },
  hi: { page: 'पृष्ठ', of: 'में से', gstin: 'जीएसटीआईएन', pan: 'पैन', no: 'संख्या', date: 'तारीख', notApproved: 'स्वीकृत नहीं', sign: 'अधिकृत हस्ताक्षरकर्ता', printed: 'मुद्रण तिथि' },
  te: { page: 'పేజీ', of: 'లో', gstin: 'జీఎస్టీఐఎన్', pan: 'పాన్', no: 'సంఖ్య', date: 'తేదీ', notApproved: 'ఆమోదించబడలేదు', sign: 'అధీకృత సంతకందారు', printed: 'ముద్రించిన తేదీ' },
};
export const layoutLabels = (lang) => L[lang] ?? L.en;

/** Lines of a text that fit a width: broken at spaces, and inside a word only between whole letters. */
export function wrap(text, width, opts) {
  const out = [];
  for (const para of String(text ?? '').split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, opts) <= width) { line = next; continue; }
      if (line) out.push(line);
      if (measure(word, opts) <= width) { line = word; continue; }
      let rest = word; // a word longer than the column
      while (rest && measure(rest, opts) > width) { const part = fit(rest, width, opts).replace(/…$/, ''); if (!part) break; out.push(part); rest = rest.slice(part.length); }
      line = rest;
    }
    out.push(line);
  }
  return out.length ? out : [''];
}

/**
 * The document as a PDF buffer.
 * @param {{ lang?: string, letterhead: { legalName: string, gstin?: string|null, pan?: string|null, address?: string|null, lines?: string[] },
 *   title: string, docNo?: string, date?: string, approved?: boolean, fields?: [string, string][],
 *   table?: { heading?: string, empty?: string, columns: { key: string, label: string, width: number, align?: string, wrap?: boolean }[], rows: any[] },
 *   tables?: { heading?: string, empty?: string, columns: { key: string, label: string, width: number, align?: string, wrap?: boolean }[], rows: any[] }[],
 *   totals?: any[][], notes?: string[], signatures?: string[], printedOn?: string }} doc
 */
export function renderA4(doc) {
  const t = layoutLabels(doc.lang); const W = 595; const H = 842; const M = 36; const usable = W - 2 * M; const BOTTOM = M + 28;
  const pdf = createShapedPdf({ width: W, height: H, title: `${doc.title}${doc.docNo ? ` ${doc.docNo}` : ''}` });
  const grey = [0.42, 0.45, 0.5]; const shade = [0.93, 0.94, 0.96];
  let page; let y;
  const head = () => {
    page = pdf.addPage(); y = H - M;
    const lh = doc.letterhead;
    page.text(M, y, lh.legalName, { size: 14, bold: true, maxWidth: usable }); y -= 13;
    const ids = [lh.gstin ? `${t.gstin} ${lh.gstin}` : '', lh.pan ? `${t.pan} ${lh.pan}` : ''].filter(Boolean).join('   ');
    for (const l of [lh.address ?? '', ids, ...(lh.lines ?? [])].filter(Boolean)) { page.text(M, y, l, { size: 8, color: grey, maxWidth: usable }); y -= 10; }
    page.line(M, y, W - M, y, { width: 1 }); y -= 18;
    if (doc.approved === false) page.text(W - M, H - M, t.notApproved, { size: 10, bold: true, color: [0.75, 0.1, 0.1], align: 'right' });
  };
  head();
  page.text(W / 2, y, doc.title, { size: 13, bold: true, align: 'center', maxWidth: usable }); y -= 16;
  const idLine = [doc.docNo ? `${t.no} ${doc.docNo}` : '', doc.date ? `${t.date} ${doc.date}` : ''].filter(Boolean).join('   ');
  if (idLine) { page.text(W / 2, y, idLine, { size: 9, align: 'center' }); y -= 16; }
  // fields: two pairs a row
  const fields = doc.fields ?? []; const half = usable / 2; const lw = 92;
  for (let i = 0; i < fields.length; i += 2) {
    let rowH = 12;
    [fields[i], fields[i + 1]].forEach((f, k) => {
      if (!f) return; const x = M + k * half; const lines = wrap(f[1] ?? '', half - lw - 8, { size: 8.5 });
      page.text(x, y, f[0], { size: 8, color: grey, maxWidth: lw - 4 }); lines.forEach((l, j) => page.text(x + lw, y - j * 11, l, { size: 8.5 })); rowH = Math.max(rowH, lines.length * 11 + 1);
    });
    y -= rowH;
  }
  y -= 6;
  // the tables: each with its heading; rows break across pages with the header repeated
  for (const tb of doc.tables ?? (doc.table ? [doc.table] : [])) {
    const cols = tb.columns; const total = cols.reduce((a, c) => a + c.width, 0); const ws = cols.map((c) => (c.width / total) * usable);
    if (tb.heading) { if (y < BOTTOM + 40) head(); page.text(M, y, tb.heading, { size: 10, bold: true, maxWidth: usable }); y -= 14; }
    const header = () => {
      const lines = cols.map((c, i) => wrap(c.label, ws[i] - 6, { size: 7.5, bold: true })); const h = Math.max(...lines.map((l) => l.length)) * 9 + 6;
      page.rect(M, y - h + 9, usable, h, { fill: shade });
      let x = M; cols.forEach((c, i) => { lines[i].forEach((l, j) => page.text(c.align === 'right' ? x + ws[i] - 3 : x + 3, y - j * 9, l, { size: 7.5, bold: true, align: c.align === 'right' ? 'right' : 'left' })); x += ws[i]; });
      y -= h;
    };
    if (!tb.rows.length) { page.text(M, y, tb.empty ?? '—', { size: 8, color: grey }); y -= 16; continue; }
    if (y < BOTTOM + 40) head();
    header();
    for (const r of tb.rows) {
      const cells = cols.map((c, i) => (c.wrap ? wrap(r[c.key] ?? '', ws[i] - 6, { size: 8, bold: Boolean(r._bold) }) : [fit(r[c.key] ?? '', ws[i] - 6, { size: 8, bold: Boolean(r._bold) })]));
      const h = Math.max(...cells.map((l) => l.length)) * 10 + 4;
      if (y - h < BOTTOM) { head(); header(); }
      let x = M; cols.forEach((c, i) => { cells[i].forEach((l, j) => page.text(c.align === 'right' ? x + ws[i] - 3 : x + 3, y - j * 10, l, { size: 8, bold: Boolean(r._bold), align: c.align === 'right' ? 'right' : 'left' })); x += ws[i]; });
      y -= h; page.line(M, y + 7, W - M, y + 7, { width: 0.25, color: [0.8, 0.82, 0.85] });
    }
    y -= 10;
  }
  // totals, right-aligned
  for (const [label, value, bold] of doc.totals ?? []) {
    if (y < BOTTOM + 14) head();
    page.text(W - M - 110, y, label, { size: 9, bold: Boolean(bold), align: 'right', maxWidth: usable - 120 }); page.text(W - M, y, value, { size: 9, bold: Boolean(bold), align: 'right' }); y -= 13;
  }
  // notes
  if ((doc.notes ?? []).length) y -= 4;
  for (const n of doc.notes ?? []) for (const l of wrap(n, usable, { size: 8 })) { if (y < BOTTOM) head(); page.text(M, y, l, { size: 8 }); y -= 10; }
  // signatures at the foot of the last page
  const sigs = doc.signatures ?? [t.sign];
  if (y < BOTTOM + 60) head();
  const sw = usable / sigs.length; sigs.forEach((s, i) => { const x = M + i * sw; page.line(x + 8, BOTTOM + 30, x + sw - 8, BOTTOM + 30, { width: 0.5 }); page.text(x + sw / 2, BOTTOM + 18, s, { size: 8, align: 'center', maxWidth: sw - 16 }); });
  // page numbers and the printing date on every page
  const n = pdf.pages.length;
  pdf.pages.forEach((p, i) => { p.text(W - M, M - 8, `${t.page} ${i + 1} ${t.of} ${n}`, { size: 7.5, color: grey, align: 'right' }); if (doc.printedOn) p.text(M, M - 8, `${t.printed} ${doc.printedOn}`, { size: 7.5, color: grey }); });
  return pdf.save();
}

/** The letterhead of a company (and of the branch the document belongs to, when it has an address or a GSTIN of its own). */
export function letterheadOf(db, companyId, branchId = null) {
  const c = db.prepare('SELECT legal_name, gstin_primary, pan FROM org_companies WHERE id = ?').get(companyId) ?? {};
  const b = branchId ? db.prepare('SELECT name, address, gstin FROM org_branches WHERE id = ? AND company_id = ?').get(branchId, companyId) : null;
  const ho = b ?? db.prepare("SELECT name, address, gstin FROM org_branches WHERE company_id = ? AND is_active = 1 AND deleted_at IS NULL AND address IS NOT NULL ORDER BY CASE WHEN kind IN ('HO', 'HEAD_OFFICE', 'REGISTERED') THEN 0 ELSE 1 END, id LIMIT 1").get(companyId);
  return { legalName: c.legal_name ?? '', gstin: b?.gstin ?? c.gstin_primary ?? null, pan: c.pan ?? null, address: ho?.address ?? null };
}
