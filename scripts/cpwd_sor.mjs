// stage SOURCE.pdf BOOK_CODE EDITION review.json
// workbook SOURCE.pdf review.json draft.xlsx
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { templateWorkbook } from '../src/server/modules/eng/xl-xlsx.js';
import { SOR_COLUMNS } from '../src/shared/sor-import.js';

// Keep every visible text line, including headings and footnotes. Column assignment is a suggestion.
export async function extract(bytes) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false }).promise;
  const lines = [];
  try {
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const items = content.items.filter(item => 'str' in item).filter(item => item.str.trim()).sort((a, b) => b.transform[5] - a.transform[5]);
      if (!items.length) throw new Error(`Page ${page} has no extractable text. Supply a text-layer PDF and review this page.`);
      const groups = [];
      for (const item of items) {
        const last = groups.at(-1);
        if (last && Math.abs(last[0].transform[5] - item.transform[5]) <= 2) last.push(item);
        else groups.push([item]);
      }
      for (const [i, group] of groups.entries()) {
        const text = group.sort((a, b) => a.transform[4] - b.transform[4]).map(item => item.str.trim()).join(' ');
        const match = /^(\d+(?:\.\d+)*[a-z]?)\s+(.+?)\s+(\S+)\s+((?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,4})?)$/i.exec(text);
        lines.push({ page, line: i + 1, text, decision: 'review', reason: '', itemCode: match?.[1] ?? '', description: match?.[2] ?? '', uom: match?.[3] ?? '', rate: match?.[4].replaceAll(',', '') ?? '', parentCode: '' });
      }
    }
    return lines;
  } finally { await pdf.destroy(); }
}

export async function reviewedWorkbook(bytes, review) {
  if (createHash('sha256').update(bytes).digest('hex') !== review.sha256) throw new Error('The review belongs to another PDF.');
  if (!review.edition?.trim() || !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(review.bookCode)) throw new Error('Enter the edition and draft book code.');
  const source = await extract(bytes);
  if (review.lines.length !== source.length) throw new Error('The reviewed line count differs from the PDF.');
  const codes = new Set();
  const rows = [];
  const instructions = [`CPWD · ${review.bookCode} · ${review.edition}`, `Source: ${review.source} · SHA-256 ${review.sha256}`];
  for (const [i, line] of review.lines.entries()) {
    const original = source[i];
    const ref = `Page ${original.page}, line ${original.line}`;
    if (original.page !== line.page || original.line !== line.line || original.text !== line.text) throw new Error(`${ref}: source line changed.`);
    if (line.decision === 'exclude' && line.reason?.trim()) continue;
    if (line.decision !== 'include') throw new Error(`${ref}: include the item or give an exclusion reason.`);
    const record = { ...line, bookCode: review.bookCode };
    for (const col of SOR_COLUMNS) {
      const value = record[col.key];
      if (typeof value !== 'string' || (col.required && !value.trim()) || value.length > col.maxLength) throw new Error(`${ref}: check ${col.label}.`);
      record[col.key] = value.trim();
    }
    if (record.rate && !/^\d{1,12}(\.\d{1,4})?$/.test(record.rate)) throw new Error(`${ref}: invalid rate.`);
    const key = record.itemCode.toUpperCase();
    if (codes.has(key)) throw new Error(`${ref}: repeated item code ${key}.`);
    codes.add(key);
    rows.push(SOR_COLUMNS.map(col => record[col.key]));
    instructions.push(`Data row ${rows.length + 1} · item ${key} · ${ref}`);
  }
  if (!rows.length || rows.length > 5000) throw new Error('Select between 1 and 5000 reviewed items for one draft import.');
  instructions.push(`${source.length} source lines reconciled: ${rows.length} included, ${source.length - rows.length} excluded.`);
  return templateWorkbook({ importType: 'MDM_SOR_ITEM', version: 1, title: 'Reviewed CPWD schedule', columns: SOR_COLUMNS, rows, instructions });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, pdf, ...args] = process.argv.slice(2);
  if (mode === 'stage' && args.length === 3) {
    const [bookCode, edition, out] = args;
    const bytes = await readFile(pdf);
    const review = { source: basename(pdf), sha256: createHash('sha256').update(bytes).digest('hex'), bookCode, edition, lines: await extract(bytes) };
    await writeFile(out, JSON.stringify(review, null, 2) + '\n', { flag: 'wx' });
  } else if (mode === 'workbook' && args.length === 2) {
    const [file, out] = args;
    await writeFile(out, await reviewedWorkbook(await readFile(pdf), JSON.parse(await readFile(file, 'utf8'))), { flag: 'wx' });
  } else throw new Error('Use stage SOURCE.pdf BOOK_CODE EDITION review.json or workbook SOURCE.pdf review.json draft.xlsx');
}
