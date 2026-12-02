// PACK-63 (ff.ai.pack63): the data-classification rules of the AI gateway (ADR-817).
//
// RESTRICTED data never reaches a model, outside or in-house: Aadhaar numbers, PAN, bank accounts and IFSC codes, and anything about pay
// (salary, wages, CTC, gross and net pay, deductions), identity numbers of a worker (UAN, ESIC), the date of birth and health.
// PERSONAL contact data (phone numbers, e-mail addresses) is not needed to answer any copilot question and is withheld too (DPDP Act 2023,
// section 6: no more personal data than the purpose needs).
// Two layers: keys of the context data are dropped by name before the prompt is built, and the finished prompt (the person's own words
// included) is scanned and every match replaced by its class name, so a number typed into a remark, a brief or a question is withheld as well.
// An Aadhaar number is recognised by its form and its Verhoeff check digit (UIDAI), so a 12-digit amount in paise is not mistaken for one.

/** Keys whose values are restricted: matched on the key name of the context data, any depth. */
export const RESTRICTED_KEYS = /salary|wage|ctc\b|gross_?pay|net_?pay|basic_?pay|earning|deduction|payslip|bank|ifsc|account_?no|pan\b|pan_?no|aadhaar|aadhar|\buan\b|esic_?no|ip_?number|dob\b|date_?of_?birth|birth_?date|medical|health_?(?:record|condition|issue)|disab|password|secret|token/i;

const D = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const P = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
/** The Verhoeff check of a string of digits (the last digit is the check digit), as UIDAI uses for Aadhaar. */
export function verhoeffValid(digits) {
  const s = String(digits); if (!/^\d+$/.test(s)) return false;
  let c = 0; const r = [...s].reverse();
  for (let i = 0; i < r.length; i += 1) c = D[c][P[i % 8][Number(r[i])]];
  return c === 0;
}
/** An Aadhaar number: 12 digits, the first 2 to 9, with a valid Verhoeff check digit. */
export const isAadhaar = (s) => { const d = String(s).replace(/[\s-]/g, ''); return /^[2-9]\d{11}$/.test(d) && verhoeffValid(d); };

/** @type {[string, 'RESTRICTED' | 'PERSONAL', RegExp, ((m: string) => boolean)?][]} the patterns of the finished prompt, in order */
const RULES = [
  ['AADHAAR', 'RESTRICTED', /\b(?:aadhaa?r|uid)\s*(?:no\.?|number)?\s*[:#-]?\s*\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/gi],
  ['AADHAAR', 'RESTRICTED', /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, isAadhaar],
  ['PAN', 'RESTRICTED', /\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g],
  ['IFSC', 'RESTRICTED', /\b[A-Z]{4}0[A-Z0-9]{6}\b/g],
  ['BANK_ACCOUNT', 'RESTRICTED', /\b(?:a\/c|acct|account|bank\s+account)(?:\s*(?:no\.?|number))?\s*[:#-]?\s*\d{9,18}\b/gi],
  ['SALARY', 'RESTRICTED', /\b(?:salary|ctc|gross\s+pay|net\s+pay|take[-\s]home)\b[^\n.;]{0,30}?(?:rs\.?|inr|₹)?\s*[\d,]{3,}(?:\.\d{1,2})?(?:\s*(?:lakh|lac|crore|k)\b)?/gi],
  ['PHONE', 'PERSONAL', /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g],
  ['EMAIL', 'PERSONAL', /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g],
];

/**
 * Withhold every restricted and personal value of a text.
 * @returns {{ text: string, found: Record<string, number>, count: number }} the text with each match replaced by `[CLASS withheld]`
 */
export function classifyText(text) {
  let out = String(text ?? ''); const found = {};
  for (const [name, , re, check] of RULES) {
    out = out.replace(re, (m) => { if (check && !check(m)) return m; found[name] = (found[name] ?? 0) + 1; return `[${name} withheld]`; });
  }
  return { text: out, found, count: Object.values(found).reduce((a, b) => a + b, 0) };
}

/** Drop restricted keys (and values a service masked) from context data, any depth; counts what was dropped. */
export function stripClassified(value, dropped = { n: 0 }) {
  if (Array.isArray(value)) return value.map((v) => stripClassified(v, dropped));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (RESTRICTED_KEYS.test(k) || v?.masked === true) { dropped.n += 1; continue; }
      if (v !== undefined) out[k] = stripClassified(v, dropped);
    }
    return out;
  }
  return value;
}

/** The numbers of a text (commas removed), for the grounding check of an evaluation: values of 10 and more, so list numbering is ignored. */
export const numbersOf = (s) => [...String(s ?? '').matchAll(/-?\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, '')).filter((n) => Math.abs(Number(n)) >= 10);
/** Whether every number of the answer appears in the data the model was given (the answer is grounded in ERP data). */
export function ungroundedNumbers(answer, given) {
  const have = new Set(numbersOf(given).flatMap((n) => [n, String(Number(n))]));
  return [...new Set(numbersOf(answer))].filter((n) => !have.has(n) && !have.has(String(Number(n))));
}

/** The DPDP notice the company accepts when it opts in (its version is kept with the opt-in). */
export const AI_NOTICE_VERSION = 'dpdp-ai/1';
