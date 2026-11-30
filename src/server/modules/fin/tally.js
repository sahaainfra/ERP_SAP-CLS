// PACK-38: reading what Tally exports (most Indian contractors keep their books in Tally): the masters ("List of Accounts", Alt+E → Masters,
// XML) and the day book (Display → Day Book → Alt+E, XML). Tally's XML is a flat ENVELOPE of TALLYMESSAGE elements; this reads the elements it
// needs with a small tag reader (no XML library, nothing executed, entities decoded) and never trusts a number it cannot read.
//   ledgers  [{ name, parent, openingBalance (rupees, debit positive), gstin }]   groups  [{ name, parent }]
//   vouchers [{ date, type, number, narration, entries: [{ ledger, debitPaise, creditPaise }], debitPaise, creditPaise, balanced }]
// In Tally an amount with ISDEEMEDPOSITIVE "Yes" (shown negative in the XML) is a debit. The chart import (FR-06 of 23.01) takes the
// ledgers through its mapping report; the vouchers are a preview and a reconciliation, not a posting (D-897).

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => [...String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e.toLowerCase()] ?? m))].filter((ch) => { const c = ch.codePointAt(0); return c >= 0x20 || c === 0x09 || c === 0x0a || c === 0x0d; }).join('').trim(); // control characters out
const MAX = 5_000_000;

/** The elements `<TAG ...>...</TAG>` (not nested in themselves) of a text: [{ attrs, body }]. A scan with indexOf, linear in the text
 *  (no regular expression over the whole file: a crafted file cannot make it slow). */
function elements(xml, tag, first = false) {
  const out = []; const open = `<${tag}`; const close = `</${tag}>`; let i = 0;
  while ((i = xml.indexOf(open, i)) !== -1) {
    const next = xml.charAt(i + open.length);
    if (next !== '>' && next !== ' ' && next !== '\t' && next !== '\n' && next !== '\r') { i += open.length; continue; } // a longer tag name
    const gt = xml.indexOf('>', i + open.length); if (gt === -1) break;
    const end = xml.indexOf(close, gt + 1); if (end === -1) break; // no closing tag after this point: none of the rest can close either
    out.push({ attrs: attrsOf(xml.slice(i + open.length, gt)), body: xml.slice(gt + 1, end) });
    if (first) break;
    i = end + close.length;
  }
  return out;
}
const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([A-Za-z_.:-]+)\s*=\s*"([^"]*)"/g)].map((a) => [a[1].toUpperCase(), decode(a[2])]));
/** The text of the first child `<TAG>` of a body. */
const child = (body, tag) => { const e = elements(body, tag, true)[0]; return e ? decode(e.body) : null; };
/** Tally's amounts: "-1,23,456.78", "1234.5", "1234.50 Dr" -> paise (debit positive). */
function paiseOf(text) {
  const t = String(text ?? '').replace(/,/g, '').trim(); if (!t) return 0;
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?\s*(Dr|Cr)?$/i.exec(t); if (!m) return null;
  let p = Number(m[2]) * 100 + Number((m[3] ?? '0').padEnd(2, '0')); if (m[1]) p = -p; if (m[4]?.toLowerCase() === 'cr') p = -Math.abs(p); if (m[4]?.toLowerCase() === 'dr') p = Math.abs(p);
  return p;
}
const isoOf = (yyyymmdd) => (/^\d{8}$/.test(yyyymmdd ?? '') ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}` : null);

/** Read a Tally XML export (masters, day book, or both). Throws on a file that is not Tally XML. */
export function readTallyXml(text) {
  const xml = String(text ?? '').replace(/^\uFEFF/, ''); // a byte-order mark
  if (xml.length > MAX) throw new Error('The file is larger than 5 MB: export a shorter period or fewer masters.');
  if (!/<ENVELOPE[\s>]/i.test(xml) || !/<TALLYMESSAGE[\s>]/i.test(xml)) throw new Error('This is not a Tally XML export (no ENVELOPE with TALLYMESSAGE).');
  const problems = [];
  const ledgers = elements(xml, 'LEDGER').map((l, i) => {
    const ob = paiseOf(child(l.body, 'OPENINGBALANCE')); if (ob === null) problems.push({ ref: `ledger ${i + 1}`, message: 'The opening balance is not a number.' });
    // Tally writes a debit balance as negative: turn it so a debit is positive
    return { name: l.attrs.NAME ?? child(l.body, 'NAME') ?? '', parent: child(l.body, 'PARENT') ?? '', openingBalance: ob == null ? null : ob === 0 ? 0 : -ob / 100, gstin: child(l.body, 'PARTYGSTIN') ?? child(l.body, 'GSTIN') ?? null };
  }).filter((l) => l.name);
  const groups = elements(xml, 'GROUP').map((g) => ({ name: g.attrs.NAME ?? '', parent: child(g.body, 'PARENT') ?? '' })).filter((g) => g.name);
  const vouchers = elements(xml, 'VOUCHER').map((v, i) => {
    const ref = `voucher ${i + 1}`; const entries = [];
    for (const tag of ['ALLLEDGERENTRIES.LIST', 'LEDGERENTRIES.LIST']) for (const e of elements(v.body, tag)) {
      const amt = paiseOf(child(e.body, 'AMOUNT')); const ledger = child(e.body, 'LEDGERNAME') ?? '';
      if (amt === null) { problems.push({ ref, message: `The amount of ${ledger || 'an entry'} is not a number.` }); continue; }
      const debit = (child(e.body, 'ISDEEMEDPOSITIVE') ?? '').toLowerCase() === 'yes' || amt < 0;
      entries.push({ ledger, debitPaise: debit ? Math.abs(amt) : 0, creditPaise: debit ? 0 : Math.abs(amt) });
    }
    const date = isoOf(child(v.body, 'DATE')); if (!date) problems.push({ ref, message: 'The date is not YYYYMMDD.' });
    const dr = entries.reduce((a, e) => a + e.debitPaise, 0); const cr = entries.reduce((a, e) => a + e.creditPaise, 0);
    return { date, type: v.attrs.VCHTYPE ?? child(v.body, 'VOUCHERTYPENAME') ?? '', number: child(v.body, 'VOUCHERNUMBER') ?? '', narration: child(v.body, 'NARRATION') ?? '', entries, debitPaise: dr, creditPaise: cr, balanced: dr === cr && dr > 0 };
  });
  return { ledgers, groups, vouchers, problems };
}

/** The day book against this company's chart: each voucher with its ledgers known or not, debit = credit, and the totals. Nothing is written. */
export function voucherPreview(db, companyId, vouchers) {
  const names = new Map(db.prepare('SELECT id, code, name FROM fin_accounts WHERE company_id = ? AND deleted_at IS NULL').all(companyId).map((a) => [a.name.toLowerCase(), a]));
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'int_mappings'").get()) {
    // the accounting export's mapping: internal_value is the Tally ledger name, external_value the account code (status ACTIVE once approved)
    for (const m of db.prepare("SELECT internal_value, external_value FROM int_mappings WHERE company_id = ? AND connector_code = 'ACCOUNTING_EXPORT' AND entity = 'gl_account' AND status = 'ACTIVE' AND deleted_at IS NULL").all(companyId)) {
      const a = db.prepare('SELECT id, code, name FROM fin_accounts WHERE company_id = ? AND code = ? AND deleted_at IS NULL').get(companyId, m.external_value);
      if (a && !names.has(String(m.internal_value).toLowerCase())) names.set(String(m.internal_value).toLowerCase(), a);
    }
  }
  const unknown = new Set();
  const rows = vouchers.map((v) => {
    const entries = v.entries.map((e) => { const a = names.get(e.ledger.toLowerCase()); if (!a) unknown.add(e.ledger); return { ...e, account: a ? { id: a.id, code: a.code, name: a.name } : null }; });
    const problems = [...(v.balanced ? [] : ['debit and credit are not equal']), ...(entries.some((e) => !e.account) ? ['a ledger is not in this chart'] : []), ...(v.date ? [] : ['no date'])];
    return { ...v, entries, debit: v.debitPaise / 100, credit: v.creditPaise / 100, ok: !problems.length, problems };
  });
  return { vouchers: rows, count: rows.length, ok: rows.filter((r) => r.ok).length, unbalanced: rows.filter((r) => !r.balanced).length, unknownLedgers: [...unknown].sort(), totalDebit: rows.reduce((a, r) => a + r.debitPaise, 0) / 100, totalCredit: rows.reduce((a, r) => a + r.creditPaise, 0) / 100 };
}
