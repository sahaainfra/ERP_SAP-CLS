import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as hb from 'harfbuzzjs';
import { configureExport, toPdf } from '../src/server/platform/export/index.js';
import { qrPdf } from '../src/server/platform/export/qrpdf.js';
import { createShapedPdf, fit, itemize, measure } from '../src/server/platform/export/shaped.js';
import { renderA4, wrap } from '../src/server/platform/export/layout.js';
import { sheetNames, toXlsxBook, writeXlsx } from '../src/server/platform/export/xlsx-stream.js';
import { woffToSfnt } from '../src/server/platform/export/woff.js';
import { runWithContext } from '../src/server/platform/observability/context.js';
import { unzip } from './helpers/zip.mjs';

// PACK-36: PDF text in Telugu and Hindi (shaped by HarfBuzz, fonts embedded, exact text on extraction), Excel workbooks streamed with several
// sheets, and A4 print layouts with the letterhead. ADR-797.
const require = createRequire(import.meta.url);
const pdfjs = await import(require.resolve('pdfjs-dist/legacy/build/pdf.mjs'));
/** The text of a PDF as pdf.js reads it (from the ToUnicode maps), without spaces and zero-width spaces, page by page. */
async function pdfText(buf) {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), disableFontFace: true, useSystemFonts: false }).promise; const out = [];
  for (let i = 1; i <= doc.numPages; i += 1) out.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str ?? '').join(''));
  return { pages: doc.numPages, text: out.map((t) => t.replace(/\s|[\u200b-\u200d]/g, '')) };
}
// pdf.js also drops the zero-width joiners (formatting characters, no letter is lost); poppler, which reads ActualText, is compared exactly
const squash = (s) => s.replace(/\s|[\u200b-\u200d]/g, '');
const NAMES = ['శ్రీనివాస్ రెడ్డి', 'కృష్ణ ప్రసాద్', 'లక్ష్మీ నారాయణ', 'వెంకటేశ్వర్లు', 'క్షేత్రం'];
const hasPoppler = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();

test('PACK-36 a PDF with Telugu names: the text read back is exactly the names (pdf.js from the ToUnicode maps; poppler from ActualText when installed)', async () => {
  const doc = createShapedPdf({ title: 'Names' }); const p = doc.addPage();
  NAMES.forEach((n, i) => p.text(40, 780 - i * 24, n, { size: 14 }));
  p.text(40, 640, 'श्री कृष्ण शर्मा ₹ 1,25,000.50', { size: 12, bold: true });
  const buf = doc.save();
  assert.equal(buf.subarray(0, 8).toString('latin1'), '%PDF-1.7');
  const { text } = await pdfText(buf);
  for (const n of NAMES) assert.ok(text[0].includes(squash(n)), `${n} reads back`);
  assert.ok(text[0].includes(squash('श्री कृष्ण शर्मा ₹ 1,25,000.50')), 'Hindi and the rupee sign read back');
  assert.ok(![...text[0]].some((ch) => ch === '\ufffd' || ch.codePointAt(0) < 0x20), 'no replacement or control characters');
  if (hasPoppler) {
    const dir = mkdtempSync(join(tmpdir(), 'p36-')); const f = join(dir, 'n.pdf'); require('node:fs').writeFileSync(f, buf);
    const out = execFileSync('pdftotext', [f, '-'], { encoding: 'utf8' }); rmSync(dir, { recursive: true, force: true });
    for (const n of NAMES) assert.ok(out.includes(n), `poppler: ${n} exactly, spaces kept`);
  }
});

test('PACK-36 the drawing is the shaped one: conjuncts are the glyphs HarfBuzz chose (not the letters one by one), marks at their offsets', () => {
  const sfnt = woffToSfnt(readFileSync(require.resolve('@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-400-normal.woff')));
  const font = new hb.Font(new hb.Face(new hb.Blob(sfnt)));
  const shape = (s) => { const b = new hb.Buffer(); b.addText(s); b.guessSegmentProperties(); hb.shape(font, b); return b.getGlyphInfos().map((g) => g.codepoint); };
  const word = 'క్ష'; const shaped = shape(word); const naive = [...word].map((ch) => font.nominalGlyph(ch.codePointAt(0)));
  assert.notDeepEqual(shaped, naive, 'the conjunct is drawn with other glyphs than the three characters');
  // the PDF draws exactly HarfBuzz's glyphs (through the CIDToGIDMap)
  const doc = createShapedPdf(); doc.addPage().text(40, 800, word, { size: 20 }); const buf = doc.save().toString('latin1');
  const streams = [...buf.matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => { try { return require('node:zlib').inflateSync(Buffer.from(m[1], 'latin1')); } catch { return null; } }).filter(Boolean);
  const content = streams.map((s) => s.toString('latin1')).find((s) => s.includes(' Tj')); const cids = [...content.matchAll(/<([0-9A-F]{4})> Tj/g)].map((m) => parseInt(m[1], 16));
  const map = streams.find((s) => s.length === (Math.max(...cids) + 1) * 2); assert.ok(map, 'the CID to glyph map');
  assert.deepEqual(cids.map((c) => map.readUInt16BE(c * 2)), shaped);
  // fonts by script, a mark stays with its letter, the dot falls back to the Latin font
  assert.deepEqual(itemize('A కృ · ₹').map((r) => r.script), ['latin', 'telu', 'latin', 'ext']);
  assert.ok(measure('కృష్ణ', { size: 10 }) > 10); assert.ok(fit('కృష్ణమూర్తి వెంకటేశ్వర రావు', 60, { size: 10 }).endsWith('…'));
  assert.ok(wrap('కృష్ణమూర్తి వెంకటేశ్వర రావు గారి పేరు', 60, { size: 10 }).length > 1);
});

test('PACK-36 a rendering of the Telugu page shows ink where the names are (visual check with poppler when installed)', { skip: !hasPoppler && 'pdftoppm is not installed' }, () => {
  const doc = createShapedPdf(); const p = doc.addPage(); p.text(40, 780, NAMES[0], { size: 24 }); const buf = doc.save();
  const dir = mkdtempSync(join(tmpdir(), 'p36v-')); const f = join(dir, 'v.pdf'); require('node:fs').writeFileSync(f, buf);
  execFileSync('pdftoppm', ['-r', '36', '-gray', '-f', '1', '-l', '1', f, join(dir, 'v')]);
  const pgm = readFileSync(require('node:fs').readdirSync(dir).filter((x) => x.endsWith('.pgm')).map((x) => join(dir, x))[0]); rmSync(dir, { recursive: true, force: true });
  const [, w, h] = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(pgm.subarray(0, 32).toString('latin1')).map(Number); const px = pgm.subarray(pgm.length - w * h);
  const dark = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) if (px[y * w + x] < 128) n += 1; return n; };
  assert.ok(dark(15, 15, Math.round(w * 0.6), 40) > 40, 'the name is drawn at the top left'); assert.equal(dark(0, Math.round(h * 0.5), w, h), 0, 'nothing else on the page');
});

test('PACK-36 list and QR PDFs: the Helvetica writer stays for Latin text and with the flag off; Telugu, Hindi or the rupee sign with the flag on are shaped', async () => {
  const columns = [{ key: 'name', label: 'Name', type: 'text' }, { key: 'amt', label: 'Amount', type: 'money' }];
  const latin = { columns, rows: [{ name: 'Cement', amt: '100.00' }], footer: ['f'], title: 'T' };
  const telugu = { columns, rows: [{ name: 'శ్రీనివాస్ రెడ్డి', amt: '₹ 1,00,000.00' }], footer: ['f'], title: 'జాబితా' };
  const before = toPdf(latin); const off = toPdf(telugu);
  assert.match(off.toString('latin1'), /Helvetica/); assert.ok(off.toString('latin1').includes('(?????????????????)') || /\?{5,}/.test(off.toString('latin1')), 'flag off: as before (question marks)');
  configureExport({ shapedFor: ({ companyId }) => companyId === 1 });
  try {
    const on = (o) => runWithContext({ exportScope: { db: {}, companyId: 1 } }, () => toPdf(o));
    assert.deepEqual(on(latin), before, 'Latin text: the same file as before, byte for byte');
    const shaped = on(telugu); const s = shaped.toString('latin1'); assert.match(s, /FontFile2/); assert.doesNotMatch(s, /Helvetica/);
    const { text } = await pdfText(shaped); assert.ok(text[0].includes(squash('శ్రీనివాస్ రెడ్డి'))); assert.ok(text[0].includes('₹1,00,000.00')); assert.ok(text[0].includes('జాబితా'));
    assert.deepEqual(runWithContext({ exportScope: { db: {}, companyId: 2 } }, () => toPdf(telugu)), off, 'another company with the flag off: as before');
    const q = runWithContext({ exportScope: { db: {}, companyId: 1 } }, () => qrPdf([['Buyer', 'శ్రీ సాయి ట్రేడర్స్'], ['Total', '₹ 1,180.00']], { size: 21, get: (x, y) => (x + y) % 2 === 0 }, 'e-Invoice'));
    const qt = await pdfText(q); assert.ok(qt.text[0].includes(squash('శ్రీ సాయి ట్రేడర్స్')));
    const drawn = [...q.toString('latin1').matchAll(/stream\n([\s\S]*?)\nendstream/g)].map((m) => { try { return require('node:zlib').inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return ''; } }).join('');
    assert.equal((drawn.match(/ re f/g) ?? []).length, Math.ceil((21 * 21) / 2), 'the QR squares are drawn');
  } finally { configureExport({ shapedFor: () => false }); }
});

test('PACK-36 a workbook of several sheets: numbers stay numbers, money in the Indian format, text inert, sheet names valid and unique', async () => {
  const buf = await toXlsxBook({ sheets: [
    { name: 'Bills [Nov]', columns: [{ key: 'no', label: 'No.', type: 'number' }, { key: 'party', label: 'Party', type: 'text' }, { key: 'amt', label: 'Amount', type: 'money' }], rows: [{ no: 1, party: 'శ్రీ సాయి', amt: 12500000.5 }, { no: 2, party: '=HYPERLINK("x")', amt: '99' }], footer: ['Generated by t'] },
    { name: 'Bills [Nov]', columns: [{ key: 'k', label: 'Field' }], rows: [{ k: 'About' }] },
  ] });
  const z = unzip(buf);
  assert.match(z['xl/workbook.xml'], /<sheet name="Bills {2}Nov" sheetId="1"/); assert.match(z['xl/workbook.xml'], /<sheet name="Bills {2}Nov 2" sheetId="2"/);
  assert.match(z['xl/styles.xml'], /##\\,##\\,##\\,##0\.00/, 'lakh and crore grouping');
  const s1 = z['xl/worksheets/sheet1.xml']; assert.match(s1, /<c r="C2" s="2"><v>12500000.5<\/v><\/c>/); assert.match(s1, /<c r="A2" s="0"><v>1<\/v><\/c>/);
  assert.match(s1, /శ్రీ సాయి/); assert.match(s1, /<t xml:space="preserve">&apos;=HYPERLINK/, 'a formula is kept as text');
  assert.match(s1, /<row r="5"><c r="A5" t="inlineStr" s="3">/, 'the footer below a blank row');
  assert.ok(z['xl/worksheets/sheet2.xml'].includes('About'));
  assert.deepEqual(sheetNames(['a'.repeat(40), 'A'.repeat(40), 'x/y']), ['a'.repeat(31), `${'A'.repeat(28)} 2`, 'x y']);
});

test('PACK-36 100 000 rows are streamed to a file: little memory, under a time budget, every row present', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'p36x-')); const f = join(dir, 'big.xlsx'); const N = 100_000;
  function* rows() { for (let i = 1; i <= N; i += 1) yield { no: i, name: i % 3 ? `Item ${i}` : `సిమెంట్ ${i}`, qty: (i % 97) + 0.5, amount: (i * 12345.67) % 98765432.1 }; }
  const columns = [{ key: 'no', label: 'No.', type: 'number' }, { key: 'name', label: 'Item', type: 'text' }, { key: 'qty', label: 'Quantity', type: 'number' }, { key: 'amount', label: 'Amount', type: 'money' }];
  global.gc?.(); const heap0 = process.memoryUsage().heapUsed; let peak = heap0; const t0 = Date.now();
  const tick = setInterval(() => { peak = Math.max(peak, process.memoryUsage().heapUsed); }, 10);
  const out = createWriteStream(f); const r = await writeXlsx(out, { sheets: [{ name: 'Items', columns, rows: rows() }] }); await new Promise((ok) => out.end(ok)); clearInterval(tick);
  const ms = Date.now() - t0; const buf = readFileSync(f); rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(r.rows, [N]); assert.equal(r.bytes, buf.length);
  const sheet = unzip(buf)['xl/worksheets/sheet1.xml']; assert.equal((sheet.match(/<row /g) ?? []).length, N + 1); assert.ok(sheet.includes(`<c r="A${N + 1}" s="0"><v>${N}</v></c>`));
  assert.ok(ms < 30_000 * Number(process.env.ERP_TEST_TIME_FACTOR ?? 1), `${ms} ms`);
  assert.ok(peak - heap0 < 150 * 1024 * 1024, `heap grew ${Math.round((peak - heap0) / 1e6)} MB while the file is ${Math.round(buf.length / 1e6)} MB and its sheet ${Math.round(sheet.length / 1e6)} MB`);
});

test('PACK-36 an A4 document: letterhead on every page, the table header repeated, page x of y, NOT APPROVED, in Telugu', async () => {
  const rows = Array.from({ length: 70 }, (_, i) => ({ sl: String(i + 1), item: `OPC 53 సిమెంట్ బ్యాచ్ ${i + 1}`, amt: '₹ 3,80,000.00' }));
  const buf = renderA4({ lang: 'te', letterhead: { legalName: 'శ్రీ సాయి కన్‌స్ట్రక్షన్స్', gstin: '36AAACS1234F1Z5', pan: 'AAACS1234F', address: 'హైదరాబాద్' }, title: 'కొనుగోలు ఆర్డర్', docNo: 'PO/1', date: '30-Nov-2026', approved: false,
    fields: [['విక్రేత', 'శ్రీ వెంకటేశ్వర ట్రేడర్స్']], table: { columns: [{ key: 'sl', label: '#', width: 5 }, { key: 'item', label: 'వస్తువు', width: 60, wrap: true }, { key: 'amt', label: 'మొత్తం', width: 35, align: 'right' }], rows },
    totals: [['మొత్తం', '₹ 2,66,00,000.00', true]], signatures: ['తయారుచేసినవారు', 'ఆమోదించినవారు'], printedOn: '30-Nov-2026' });
  const { pages, text } = await pdfText(buf);
  assert.ok(pages >= 2);
  text.forEach((t, i) => { assert.ok(t.includes(squash('శ్రీ సాయి కన్‌స్ట్రక్షన్స్')), `letterhead on page ${i + 1}`); assert.ok(t.includes('వస్తువు'), `header on page ${i + 1}`); assert.ok(t.includes(squash(`పేజీ ${i + 1} లో ${pages}`)), `page ${i + 1} of ${pages}`); });
  assert.ok(text[0].includes(squash('ఆమోదించబడలేదు'))); assert.ok(text.at(-1).includes('₹2,66,00,000.00')); assert.ok(text.join('').includes(squash('OPC 53 సిమెంట్ బ్యాచ్ 70')));
  assert.ok(text[0].includes('36AAACS1234F1Z5'));
});
