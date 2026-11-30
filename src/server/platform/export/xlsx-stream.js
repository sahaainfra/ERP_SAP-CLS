// PACK-36: an Excel workbook written as it is produced, so a 100 000-row export does not hold the file in memory. Each sheet is a ZIP entry
// deflated row by row (zlib stream) with a data descriptor after it (the size and CRC are known only at the end), and the output waits for the
// destination to drain. Several sheets per workbook; numbers stay numbers, money in the Indian format (lakh and crore grouping, as toXlsx);
// dates and text as text. ADR-797.
import { createDeflateRaw, crc32 } from 'node:zlib';
import { colName, inert, xml } from './index.js';

const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="[&gt;=10000000]##\\,##\\,##\\,##0.00;[&gt;=100000]##\\,##\\,##0.00;##,##0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="9"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const numeric = (c) => ['number', 'money', 'id'].includes(c?.type);
function cell(ref, v, c, style = 0) {
  if (v === null || v === undefined || v === '') return `<c r="${ref}"${style ? ` s="${style}"` : ''}/>`;
  if (c && numeric(c) && (typeof v !== 'string' || /^-?\d+(\.\d+)?$/.test(v))) return `<c r="${ref}" s="${c.type === 'money' ? 2 : 0}"><v>${Number(v)}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${style ? ` s="${style}"` : ''}><is><t xml:space="preserve">${xml(inert(v))}</t></is></c>`;
}
/** Sheet names: at most 31 characters, none of []:*?/\, unique in the workbook. */
export function sheetNames(names) {
  const seen = new Set();
  return names.map((n, i) => {
    let s = String(n ?? `Sheet${i + 1}`).replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || `Sheet${i + 1}`;
    for (let k = 2; seen.has(s.toLowerCase()); k += 1) s = `${s.slice(0, 28)} ${k}`;
    seen.add(s.toLowerCase()); return s;
  });
}

/**
 * Write a workbook to `out` (a Writable: a file, an HTTP response). `sheets`: [{ name, columns: [{ key, label, type }], rows: iterable or async
 * iterable of objects, footer: [lines], widths?: [numbers] }]. Resolves to { rows: [per sheet], bytes }.
 */
export async function writeXlsx(out, { sheets }) {
  let offset = 0; const central = [];
  const write = (buf) => new Promise((resolve, reject) => { offset += buf.length; const ok = out.write(buf, (e) => (e ? reject(e) : null)); if (ok) resolve(undefined); else out.once('drain', () => resolve(undefined)); });
  async function entry(name, produce) {
    const nameBuf = Buffer.from(name, 'utf8'); const start = offset;
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0808, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(nameBuf.length, 26);
    await write(Buffer.concat([local, nameBuf]));
    let crc = 0; let size = 0; let csize = 0;
    const deflate = createDeflateRaw({ level: 6 });
    const pending = [];
    deflate.on('data', (d) => { csize += d.length; pending.push(write(d)); });
    const done = new Promise((resolve, reject) => { deflate.on('end', resolve); deflate.on('error', reject); });
    const push = async (s) => {
      const b = Buffer.from(s, 'utf8'); crc = crc32(b, crc); size += b.length;
      if (!deflate.write(b)) await new Promise((r) => deflate.once('drain', r));
      if (pending.length > 64) await Promise.all(pending.splice(0));
    };
    await produce(push);
    deflate.end(); await done; await Promise.all(pending);
    const desc = Buffer.alloc(16); desc.writeUInt32LE(0x08074b50, 0); desc.writeUInt32LE(crc >>> 0, 4); desc.writeUInt32LE(csize, 8); desc.writeUInt32LE(size, 12);
    await write(desc);
    central.push({ nameBuf, crc: crc >>> 0, csize, size, start });
  }
  const names = sheetNames(sheets.map((s) => s.name));
  const counts = [];
  await entry('[Content_Types].xml', (push) => push(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`));
  await entry('_rels/.rels', (push) => push(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`));
  await entry('xl/workbook.xml', (push) => push(`${HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`));
  await entry('xl/_rels/workbook.xml.rels', (push) => push(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`));
  await entry('xl/styles.xml', (push) => push(STYLES));
  for (const [i, sh] of sheets.entries()) {
    await entry(`xl/worksheets/sheet${i + 1}.xml`, async (push) => {
      const cols = sh.columns; const widths = sh.widths ?? cols.map((c) => Math.min(60, Math.max(10, String(c.label).length + 2, c.type === 'money' ? 16 : 0)));
      await push(`${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>`);
      await push(`<row r="1">${cols.map((c, k) => cell(`${colName(k)}1`, c.label, null, 1)).join('')}</row>`);
      let n = 1; let batch = '';
      for await (const r of sh.rows) {
        n += 1; batch += `<row r="${n}">${cols.map((c, k) => cell(`${colName(k)}${n}`, r[c.key], c)).join('')}</row>`;
        if (batch.length > 64 * 1024) { await push(batch); batch = ''; }
      }
      counts.push(n - 1);
      for (const line of sh.footer ?? []) { n += 1; batch += `<row r="${n + 1}">${cell(`A${n + 1}`, line, null, 3)}</row>`; }
      await push(`${batch}</sheetData></worksheet>`);
    });
  }
  const cd = []; const cdStart = offset;
  for (const e of central) {
    const h = Buffer.alloc(46); h.writeUInt32LE(0x02014b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(20, 6); h.writeUInt16LE(0x0808, 8); h.writeUInt16LE(8, 10);
    h.writeUInt32LE(e.crc, 16); h.writeUInt32LE(e.csize, 20); h.writeUInt32LE(e.size, 24); h.writeUInt16LE(e.nameBuf.length, 28); h.writeUInt32LE(e.start, 42);
    cd.push(h, e.nameBuf);
  }
  const cdBuf = Buffer.concat(cd); await write(cdBuf);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length, 8); end.writeUInt16LE(central.length, 10); end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(cdStart, 16);
  await write(end);
  return { rows: counts, bytes: offset };
}

/** The same workbook as one buffer (for a direct download of a modest size). */
export async function toXlsxBook({ sheets }) {
  const chunks = []; const sink = { write: (b, cb) => { chunks.push(Buffer.from(b)); cb?.(); return true; }, once: () => {} };
  await writeXlsx(sink, { sheets });
  return Buffer.concat(chunks);
}
