// PACK-36: the entries of a ZIP file (stored or deflated, with or without data descriptors), read from its central directory.
import { inflateRawSync } from 'node:zlib';

export function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); const n = buf.readUInt16LE(end + 10); let off = buf.readUInt32LE(end + 16); const out = {};
  for (let i = 0; i < n; i += 1) {
    const method = buf.readUInt16LE(off + 10); const csize = buf.readUInt32LE(off + 20); const nl = buf.readUInt16LE(off + 28); const el = buf.readUInt16LE(off + 30); const cl = buf.readUInt16LE(off + 32); const local = buf.readUInt32LE(off + 42);
    const name = buf.subarray(off + 46, off + 46 + nl).toString('utf8'); const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + csize); out[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8'); off += 46 + nl + el + cl;
  }
  return out;
}
