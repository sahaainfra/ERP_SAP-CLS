// PACK-36: PDF text in any of the application's languages, written synchronously. The list exports and the QR PDF drew text in the standard
// Helvetica with WinAnsi encoding, so Telugu and Hindi came out as "?" and the rupee sign as "Rs.". Here text is shaped by HarfBuzz
// (harfbuzzjs, MIT: conjuncts, vowel signs and marks placed as the font says) and drawn glyph by glyph from fonts embedded in the file:
// IBM Plex Sans for Latin, IBM Plex Sans Devanagari for Hindi, Noto Sans Telugu for Telugu (the fonts the screens use, from @fontsource).
// Each font is a Type0/CIDFontType2 font with Identity-H encoding; each glyph gets a code of its own for each text it stands for (CIDToGIDMap
// takes the code to the glyph) and the ToUnicode map gives that text, the whole letter cluster on its first glyph; every text run is also
// marked with its ActualText, so copying, search and text extraction give back exactly the text that was written (a conjunct is one glyph
// for several letters). A font is embedded whole (24 to 76 KB compressed) and only when the document uses it. ADR-797.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import * as hb from 'harfbuzzjs';
import { woffToSfnt } from './woff.js';

const require = createRequire(import.meta.url);
const FILES = {
  latin: ['@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff', '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff'],
  ext: ['@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-ext-400-normal.woff', '@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-ext-700-normal.woff'],
  deva: ['@fontsource/ibm-plex-sans-devanagari/files/ibm-plex-sans-devanagari-devanagari-400-normal.woff', '@fontsource/ibm-plex-sans-devanagari/files/ibm-plex-sans-devanagari-devanagari-700-normal.woff'],
  telu: ['@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-400-normal.woff', '@fontsource/noto-sans-telugu/files/noto-sans-telugu-telugu-700-normal.woff'],
};
const ORDER = ['latin', 'ext', 'deva', 'telu'];
const NAMES = { latin: 'IBMPlexSans', ext: 'IBMPlexSansExt', deva: 'IBMPlexSansDevanagari', telu: 'NotoSansTelugu' };

const faces = new Map();
/** A font, loaded once per process: HarfBuzz face and font, the characters it covers and its metrics. */
function faceOf(script, bold) {
  const id = `${script}-${bold ? 'b' : 'n'}`;
  let f = faces.get(id);
  if (!f) {
    const sfnt = woffToSfnt(readFileSync(require.resolve(FILES[script][bold ? 1 : 0])));
    const face = new hb.Face(new hb.Blob(sfnt)); const font = new hb.Font(face); const upem = face.upem;
    const head = face.referenceTable('head'); const dv = head ? new DataView(head.buffer, head.byteOffset, head.byteLength) : null;
    const bbox = dv ? [dv.getInt16(36), dv.getInt16(38), dv.getInt16(40), dv.getInt16(42)].map((v) => Math.round((v * 1000) / upem)) : [-500, -300, 1500, 1100];
    const ext = font.hExtents();
    f = { id, script, bold, sfnt, font, upem, cover: new Set(face.collectUnicodes()), ascent: Math.round((ext.ascender * 1000) / upem), descent: Math.round((ext.descender * 1000) / upem), bbox, name: `${NAMES[script]}${bold ? '-Bold' : ''}` };
    faces.set(id, f);
  }
  return f;
}

const MARK = /^(?:\p{M}|\u200c|\u200d|[\ufe00-\ufe0f])$/u;
const preferred = (cp) => (cp >= 0x0c00 && cp <= 0x0c7f ? 'telu' : (cp >= 0x0900 && cp <= 0x097f) || (cp >= 0xa8e0 && cp <= 0xa8ff) ? 'deva' : null);
/** The font for one character: the font of its script first, then the others in order; a mark or joiner stays with the character before it. */
function scriptFor(ch, bold, prev) {
  const cp = ch.codePointAt(0);
  if (prev && MARK.test(ch)) return prev;
  const first = preferred(cp);
  for (const s of first ? [first, ...ORDER.filter((x) => x !== first)] : ORDER) if (faceOf(s, bold).cover.has(cp)) return s;
  return prev ?? 'latin';
}
/** Runs of one font: [{ script, text }]. */
export function itemize(text, bold = false) {
  const runs = []; let prev = null;
  for (const ch of String(text ?? '')) {
    const s = scriptFor(ch, bold, prev);
    if (runs.length && runs.at(-1).script === s) runs.at(-1).text += ch; else runs.push({ script: s, text: ch });
    prev = s;
  }
  return runs;
}
/** The glyphs of a run in font units: [{ gid, xa, xo, yo, cluster }], with the text of each cluster. */
function shapeRun(face, text) {
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(face.font, buf);
  const infos = buf.getGlyphInfos(); const pos = buf.getGlyphPositions();
  // harfbuzzjs gives clusters as UTF-16 positions in the text (it adds the text as UTF-16)
  const starts = [...new Set(infos.map((g) => g.cluster))].sort((a, b) => a - b);
  const textOf = (c) => { const i = starts.indexOf(c); return text.slice(c, i + 1 < starts.length ? starts[i + 1] : text.length); };
  const seen = new Set();
  return infos.map((g, i) => { const first = !seen.has(g.cluster); seen.add(g.cluster); return { gid: g.codepoint, xa: pos[i].xAdvance, xo: pos[i].xOffset, yo: pos[i].yOffset, cluster: g.cluster, text: first ? textOf(g.cluster) : '\u200b' }; });
}

/** The width of a text in points at a size. */
export function measure(text, { size = 10, bold = false } = {}) {
  let w = 0;
  for (const r of itemize(text, bold)) { const f = faceOf(r.script, bold); for (const g of shapeRun(f, r.text)) w += (g.xa * size) / f.upem; }
  return w;
}
const graphemes = (s) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(String(s ?? ''))].map((x) => x.segment);
/** The text cut to a width, whole letters only (a Telugu conjunct is not split), with an ellipsis when cut. */
export function fit(text, width, opts = {}) {
  const t = String(text ?? ''); if (measure(t, opts) <= width) return t;
  const g = graphemes(t); let lo = 0; let hi = g.length;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (measure(`${g.slice(0, mid).join('')}…`, opts) <= width) lo = mid; else hi = mid - 1; }
  return lo ? `${g.slice(0, lo).join('')}…` : '';
}
/** Does a text need more than the standard PDF fonts (WinAnsi)? The old writer is kept for text that does not, so its files do not change. */
export const needsShaping = (s) => /[^\x20-\x7e\xa0-\xff\n\r\t]/.test(String(s ?? ''));

const hex4 = (n) => n.toString(16).padStart(4, '0').toUpperCase();
const utf16 = (s) => [...s].map((ch) => { const c = ch.codePointAt(0); if (c > 0xffff) { const v = c - 0x10000; return hex4(0xd800 + (v >> 10)) + hex4(0xdc00 + (v & 0x3ff)); } return hex4(c); }).join('');
const num = (n) => (Math.round(n * 100) / 100).toString();
const rgb = (c) => (c ? c.map((v) => num(v)).join(' ') : '0 0 0');

/**
 * A PDF document whose text is shaped. Pages are A4 portrait by default (595 x 842 points). Each page has `text`, `line`, `rect` and
 * `fill`; `save()` returns the file. Everything is synchronous.
 */
export function createShapedPdf({ width = 595, height = 842, title = '' } = {}) {
  const used = new Map(); // face id -> { face, cids: Map('gid|text', cid), gidOf: [cid] = gid, widths: Map(cid, w), uni: Map(cid, text), res }
  const pages = [];
  const fontRes = (face) => { let u = used.get(face.id); if (!u) { u = { face, cids: new Map(), gidOf: [0], widths: new Map(), uni: new Map(), res: `F${used.size + 1}` }; used.set(face.id, u); } return u; };
  // a code of its own for each glyph and the text it stands for: the same glyph can be part of different words, and the extracted text must be exact
  const cidOf = (u, g, w) => { const k = `${g.gid}|${g.text}`; let c = u.cids.get(k); if (c == null) { c = u.gidOf.length; u.gidOf.push(g.gid); u.cids.set(k, c); u.widths.set(c, w); u.uni.set(c, g.text); } return c; };
  function addPage() {
    const ops = [];
    const page = {
      width, height,
      /** Text at (x, y) (y is the baseline, from the bottom); align left, right or center about x; maxWidth cuts it with an ellipsis. */
      text(x, y, s, { size = 10, bold = false, color = null, align = 'left', maxWidth = null } = {}) {
        let t = String(s ?? ''); if (!t) return 0; if (maxWidth != null) t = fit(t, maxWidth, { size, bold }); if (!t) return 0;
        const runs = itemize(t, bold).map((r) => { const f = faceOf(r.script, bold); const glyphs = shapeRun(f, r.text); return { f, glyphs, w: glyphs.reduce((a, g) => a + (g.xa * size) / f.upem, 0) }; });
        const total = runs.reduce((a, r) => a + r.w, 0); let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
        ops.push(`/Span << /ActualText <FEFF${utf16(t)}> >> BDC`, 'BT', `${rgb(color)} rg`);
        for (const r of runs) {
          const u = fontRes(r.f); const k = size / r.f.upem; ops.push(`/${u.res} ${num(size)} Tf`);
          for (const g of r.glyphs) {
            const cid = cidOf(u, g, Math.round((g.xa * 1000) / r.f.upem));
            ops.push(`1 0 0 1 ${num(cx + g.xo * k)} ${num(y + g.yo * k)} Tm <${hex4(cid)}> Tj`);
            cx += g.xa * k;
          }
        }
        ops.push('ET', 'EMC');
        return total;
      },
      line(x1, y1, x2, y2, { width: lw = 0.5, color = null } = {}) { ops.push(`${num(lw)} w ${rgb(color)} RG ${num(x1)} ${num(y1)} m ${num(x2)} ${num(y2)} l S`); },
      rect(x, y, w, h, { fill = null, stroke = null, width: lw = 0.5 } = {}) {
        if (fill) ops.push(`${rgb(fill)} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
        if (stroke) ops.push(`${num(lw)} w ${rgb(stroke)} RG ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S`);
      },
      /** Raw operators (for example the squares of a QR code). */
      raw(s) { ops.push(s); },
      ops,
    };
    pages.push(page);
    return page;
  }

  function save() {
    const objs = []; const add = (body) => { objs.push(body); return objs.length; };
    const catalog = add(null); const pagesObj = add(null);
    const fontRefs = {};
    for (const u of used.values()) {
      const f = u.face; const sfnt = deflateSync(f.sfnt);
      const file = add({ stream: sfnt, dict: `<< /Length ${sfnt.length} /Length1 ${f.sfnt.length} /Filter /FlateDecode >>` });
      const desc = add(`<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${f.ascent} /Descent ${f.descent} /CapHeight ${f.ascent} /StemV ${f.bold ? 120 : 80} /FontFile2 ${file} 0 R >>`);
      const w = [...u.widths].sort((a, b) => a[0] - b[0]).map(([g, v]) => `${g} [${v}]`).join(' ');
      const map16 = Buffer.alloc(u.gidOf.length * 2); u.gidOf.forEach((g, i) => map16.writeUInt16BE(g, i * 2)); const c2g = deflateSync(map16);
      const c2gRef = add({ stream: c2g, dict: `<< /Length ${c2g.length} /Filter /FlateDecode >>` });
      const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${f.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${desc} 0 R /CIDToGIDMap ${c2gRef} 0 R /DW 500 /W [${w}] >>`);
      const map = [...u.uni].sort((a, b) => a[0] - b[0]);
      const chunks = []; for (let i = 0; i < map.length; i += 100) chunks.push(map.slice(i, i + 100));
      const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${chunks.map((c) => `${c.length} beginbfchar\n${c.map(([g, s]) => `<${hex4(g)}> <${utf16(s)}>`).join('\n')}\nendbfchar`).join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
      const cm = deflateSync(Buffer.from(cmap, 'latin1'));
      const toU = add({ stream: cm, dict: `<< /Length ${cm.length} /Filter /FlateDecode >>` });
      fontRefs[u.res] = add(`<< /Type /Font /Subtype /Type0 /BaseFont /${f.name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${toU} 0 R >>`);
    }
    const fonts = `<< ${Object.entries(fontRefs).map(([k, v]) => `/${k} ${v} 0 R`).join(' ')} >>`;
    const kids = [];
    for (const p of pages.length ? pages : [addPage()]) {
      const body = deflateSync(Buffer.from(p.ops.join('\n'), 'latin1'));
      const content = add({ stream: body, dict: `<< /Length ${body.length} /Filter /FlateDecode >>` });
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font ${fonts} >> /Contents ${content} 0 R >>`));
    }
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R /MarkInfo << /Marked true >> /Lang (en-IN) >>`;
    objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Producer (ERP) /Title <FEFF${utf16(String(title))}> >>`);
    const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')]; let len = parts[0].length; const offs = [];
    objs.forEach((o, i) => {
      offs.push(len);
      const chunk = typeof o === 'string' ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1') : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.stream, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
      parts.push(chunk); len += chunk.length;
    });
    const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${len}\n%%EOF\n`;
    parts.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(parts);
  }
  return { addPage, save, pages, width, height };
}
