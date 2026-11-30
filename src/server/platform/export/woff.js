// A WOFF font file as the plain font file (sfnt) it wraps, unpacked with the native zlib. Shared by the template PDFs (eng/tpl-pdf.js) and the shaped
// text of the exports (platform/export/shaped.js); moved here by PACK-36 so the platform does not import from a module.
import { inflateSync } from 'node:zlib';

/** A WOFF file as the plain font file (sfnt) it wraps, unpacked once with the native zlib: reading a WOFF with fontkit's own inflater costs about 400 ms a document. */
export function woffToSfnt(woff) {
  if (woff.readUInt32BE(0) !== 0x774f4646) return woff; // not a WOFF: already an sfnt
  const flavor = woff.readUInt32BE(4);
  const n = woff.readUInt16BE(12);
  const tables = [];
  for (let i = 0; i < n; i += 1) {
    const at = 44 + i * 20;
    const tag = woff.subarray(at, at + 4);
    const off = woff.readUInt32BE(at + 4); const comp = woff.readUInt32BE(at + 8); const orig = woff.readUInt32BE(at + 12); const checksum = woff.readUInt32BE(at + 16);
    const data = comp < orig ? inflateSync(woff.subarray(off, off + comp)) : woff.subarray(off, off + orig);
    tables.push({ tag, data, checksum });
  }
  tables.sort((a, b) => Buffer.compare(a.tag, b.tag));
  const head = Buffer.alloc(12 + n * 16);
  head.writeUInt32BE(flavor, 0); head.writeUInt16BE(n, 4);
  const entrySelector = Math.floor(Math.log2(n));
  head.writeUInt16BE((2 ** entrySelector) * 16, 6); head.writeUInt16BE(entrySelector, 8); head.writeUInt16BE(n * 16 - (2 ** entrySelector) * 16, 10);
  let offset = head.length;
  const parts = [head];
  tables.forEach((t, i) => {
    t.tag.copy(head, 12 + i * 16);
    head.writeUInt32BE(t.checksum, 12 + i * 16 + 4); head.writeUInt32BE(offset, 12 + i * 16 + 8); head.writeUInt32BE(t.data.length, 12 + i * 16 + 12);
    const pad = (4 - (t.data.length % 4)) % 4;
    parts.push(t.data, Buffer.alloc(pad));
    offset += t.data.length + pad;
  });
  return Buffer.concat(parts);
}
