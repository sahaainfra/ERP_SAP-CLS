// PACK-38: is a caller's address on an allow-list? Entries are addresses or CIDR blocks, IPv4 (`203.0.113.7`, `203.0.113.0/24`) or IPv6
// (`2001:db8::/32`); an IPv4 address seen as IPv6 (`::ffff:203.0.113.7`) is read as IPv4. An empty list allows everyone (the option is off).
import { isIP } from 'node:net';

const v4 = (s) => s.split('.').reduce((n, x) => (n << 8n) + BigInt(Number(x)), 0n);
function v6(s) {
  const [head, tail = ''] = s.split('::'); const h = head ? head.split(':') : []; const t = tail ? tail.split(':') : [];
  const last = (t.length ? t : h).at(-1) ?? ''; const embedded = last.includes('.') ? [((Number(v4(last)) >>> 16) & 0xffff).toString(16), (Number(v4(last)) & 0xffff).toString(16)] : null;
  if (embedded) (t.length ? t : h).splice(-1, 1, ...embedded);
  const groups = s.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return groups.reduce((n, g) => (n << 16n) + BigInt(parseInt(g || '0', 16)), 0n);
}
/** The address in a comparable form: { family: 4 | 6, value: bigint }, or null when it is not an address. */
export function parseAddress(raw) {
  let s = String(raw ?? '').trim().replace(/^\[|\]$/g, '').split('%')[0];
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(s)) s = s.slice(7);
  const fam = isIP(s); if (!fam) return null;
  return { family: fam, value: fam === 4 ? v4(s) : v6(s) };
}
/** Is the entry a valid address or block? (for validating what an administrator types) */
export function validEntry(entry) {
  const [addr, bits] = String(entry).trim().split('/'); const a = parseAddress(addr); if (!a) return false;
  if (bits === undefined) return true; const b = Number(bits); return Number.isInteger(b) && b >= 0 && b <= (a.family === 4 ? 32 : 128);
}
/** Is `ip` allowed by `list`? */
export function ipAllowed(ip, list) {
  const entries = (list ?? []).map((x) => String(x).trim()).filter(Boolean); if (!entries.length) return true;
  const a = parseAddress(ip); if (!a) return false;
  for (const e of entries) {
    const [addr, bitsRaw] = e.split('/'); const b = parseAddress(addr); if (!b || b.family !== a.family) continue;
    const width = a.family === 4 ? 32n : 128n; const bits = bitsRaw === undefined ? width : BigInt(Number(bitsRaw));
    const shift = width - bits; if ((a.value >> shift) === (b.value >> shift)) return true;
  }
  return false;
}

/**
 * The caller's address: the socket's, or the X-Real-IP the reverse proxy sets when the socket is a trusted proxy (ERP_TRUSTED_PROXIES,
 * addresses or CIDR blocks, default the loopback the nginx of infra/nginx/erp.conf connects from). A header from anyone else is ignored.
 */
export function clientIp(req, trusted = (process.env.ERP_TRUSTED_PROXIES ?? '127.0.0.0/8,::1').split(',')) {
  const peer = req.socket?.remoteAddress ?? req.ip ?? null; const real = req.get?.('x-real-ip');
  return real && peer && ipAllowed(peer, trusted) && parseAddress(real) ? String(real).trim() : peer;
}
