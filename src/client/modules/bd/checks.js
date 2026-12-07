// P263-P270: what is wrong with a business development form before it is sent, by the server's own rules (src/server/modules/bd/crm-validators.js), and what the pages keep in the
// address. Each check returns { field: code }; the page says each code in the person's language and moves to the field. The server checks again and decides.

const PHONE = /^[0-9+\-\s()]{7,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_VALUE = 1_000_000_000_000;
const blank = (x) => String(x ?? '').trim() === '';
/** An amount from 0, or nothing typed. */
const badAmount = (x) => !blank(x) && !(Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) <= MAX_VALUE);

/** A lead: a title of at least 3 characters, the client chosen or named, a phone of digits, spaces, + and -, a valid e-mail, an amount from 0, an amendment's reason of at least 5; sent for review, the four ratings. */
export function checkLead(v, { amend = false, reason = '', submit = false } = {}) {
  const out = {};
  if (String(v.title ?? '').trim().length < 3) out.title = 'title';
  if (!v.clientPartnerId && blank(v.clientName)) out.clientName = 'clientName';
  if (!blank(v.phone) && !PHONE.test(String(v.phone).trim())) out.phone = 'phone';
  if (!blank(v.email) && !EMAIL.test(String(v.email).trim())) out.email = 'email';
  if (badAmount(v.estValue)) out.estValue = 'amount';
  if (amend && String(reason).trim().length < 5) out.reason = 'reason';
  if (submit && ['budget', 'authority', 'need', 'timeline'].some((k) => !v.qualification?.[k]?.rating)) out.qualification = 'ratings';
  return out;
}

/** A probability: a whole number from 0 to 100, or nothing typed (the stage's own). */
const badProbability = (p) => !blank(p) && !(Number.isInteger(Number(p)) && Number(p) >= 0 && Number(p) <= 100);

/** An opportunity: the client, a name of at least 3 characters, an amount from 0, a probability from 0 to 100, the award not before the tender, an amendment's reason of at least 5. */
export function checkOpportunity(v, { amend = false, reason = '' } = {}) {
  const out = {};
  if (!v.clientPartnerId) out.clientPartnerId = 'client';
  if (String(v.name ?? '').trim().length < 3) out.name = 'name';
  if (badAmount(v.estValue)) out.estValue = 'amount';
  if (badProbability(v.probability)) out.probability = 'probability';
  if (v.expectedTenderDate && v.expectedAwardDate && v.expectedAwardDate < v.expectedTenderDate) out.expectedAwardDate = 'awardBeforeTender';
  if (amend && String(reason).trim().length < 5) out.reason = 'reason';
  return out;
}

/** A pipeline move on the opportunity's pipeline tab: a probability from 0 to 100, the award not before the tender. */
export function checkTrack(v) {
  const out = {};
  if (badProbability(v.probability)) out.probability = 'probability';
  if (v.expectedTenderDate && v.expectedAwardDate && v.expectedAwardDate < v.expectedTenderDate) out.expectedAwardDate = 'awardBeforeTender';
  return out;
}

/** A direct award: why (at least 5 characters) and a value from 0. */
export function checkAward(v) {
  const out = {};
  if (String(v.reason ?? '').trim().length < 5) out.reason = 'reason';
  if (blank(v.awardValue) || badAmount(v.awardValue)) out.awardValue = 'amount';
  return out;
}

/** An interaction: what happened (at least 3 characters), a date not after today, a next action's date only with the next action and not before the interaction. */
export function checkInteraction(v, today) {
  const out = {};
  if (!DAY.test(String(v.date ?? '')) || (today && v.date > today)) out.date = 'date';
  if (String(v.notes ?? '').trim().length < 3) out.notes = 'notes';
  if (v.nextActionDate && blank(v.nextAction)) out.nextAction = 'nextAction';
  if (v.nextActionDate && v.date && v.nextActionDate < v.date) out.nextActionDate = 'nextDate';
  return out;
}

/** The filters of the dashboard and the pipeline in the address: sector, region, owner and (the dashboard) the period of the expected award. Unknown values are dropped. */
export function bdFiltersOf(search, { sectors, regions, period = false }) {
  const p = new URLSearchParams(search);
  const one = (k, allowed) => { const x = p.get(k) ?? ''; return !allowed || allowed.includes(x) ? x : ''; };
  const day = (k) => { const x = p.get(k) ?? ''; return DAY.test(x) ? x : ''; };
  return { sector: one('sector', sectors), region: one('region', regions), owner: one('owner').slice(0, 60), ...(period ? { from: day('from'), to: day('to') } : {}) };
}
/** The period of the dashboard: the end not before the start. */
export const checkPeriod = (f) => (f.from && f.to && f.to < f.from ? { to: 'period' } : {});

// P271-P280: the tender, the bid decision, the client's contact and the credential, by the server's own rules (src/server/modules/bd/tender.js, tender-validators.js, crm-validators.js,
// award-validators.js).
const dayOf = (x) => String(x ?? '').slice(0, 10);
/** A tender: the authority, the name of the work (at least 5 characters), amounts from 0, a period of 1 to 240 whole months, the dates in order (publication, pre-bid, submission, opening),
 * an amendment's reason of at least 5; sent for registration, the reference, the submission deadline and the estimated cost. */
export function checkTender(v, { amend = false, reason = '', submit = false } = {}) {
  const out = {};
  if (!v.clientPartnerId) out.clientPartnerId = 'authority';
  if (String(v.nameOfWork ?? '').trim().length < 5) out.nameOfWork = 'nameOfWork';
  for (const k of ['estCost', 'emd', 'tenderFee']) if (badAmount(v[k])) out[k] = 'amount';
  const p = Number(v.periodMonths);
  if (blank(v.periodMonths) || !Number.isInteger(p) || p < 1 || p > 240) out.periodMonths = 'months';
  const order = [['publishDate', dayOf(v.publishDate)], ['prebidDate', dayOf(v.prebidDate)], ['submissionAt', dayOf(v.submissionAt)], ['openingAt', dayOf(v.openingAt)]].filter(([, d]) => d);
  for (let i = 1; i < order.length; i += 1) if (order[i][1] < order[i - 1][1]) out[order[i][0]] = 'dateOrder';
  if (v.openingAt && v.submissionAt && v.openingAt < v.submissionAt) out.openingAt = 'dateOrder';
  if (submit) {
    if (blank(v.referenceNo)) out.referenceNo = 'reference';
    if (!v.submissionAt) out.submissionAt = 'submission';
    if (!out.estCost && !(Number(v.estCost) > 0)) out.estCost = 'cost';
  }
  if (amend && String(reason).trim().length < 5) out.reason = 'reason';
  return out;
}

/** The bid capacity's figures: the turnover (A) and the commitments (B), each from 0 or nothing typed. */
export function checkCapacity(v) {
  const out = {};
  for (const k of ['bcTurnover', 'bcCommitments']) if (badAmount(v[k])) out[k] = 'amount';
  return out;
}

/** The score out of 100 of the five criteria (weights in percent, each score 1 to 5), or null while one is not scored; the server works it out again. */
export const scoreOf = (scores, weights, keys) => (keys.every((k) => !blank(scores[k]?.score)) ? Math.round(keys.reduce((a, k) => a + (Number(weights[k]) * Number(scores[k].score)) / 5, 0)) : null);
/** A bid / no-bid evaluation: every criterion scored from 1 to 5; a decision against the recommendation says why in at least 10 characters; an amendment's reason of at least 5. */
export function checkDecision(v, { keys, weights, threshold, amend = false, reason = '' }) {
  const out = {};
  for (const k of keys) { const s = Number(v.scores[k]?.score); if (!Number.isInteger(s) || s < 1 || s > 5) out[`scores.${k}`] = 'score'; }
  const total = scoreOf(v.scores, weights, keys);
  if (total != null && !Object.keys(out).length && v.decision !== (total >= threshold ? 'BID' : 'NO_BID') && String(v.reasons ?? '').trim().length < 10) out.reasons = 'against';
  if (amend && String(reason).trim().length < 5) out.reason = 'reason';
  return out;
}

/** A contact of the client: a name of at least 2 characters, a mobile of digits, a valid e-mail, the influence from 1 to 5. */
export function checkContact(v) {
  const out = {};
  if (String(v.name ?? '').trim().length < 2) out.name = 'contactName';
  if (!blank(v.mobile) && !PHONE.test(String(v.mobile).trim())) out.mobile = 'phone';
  if (!blank(v.email) && !EMAIL.test(String(v.email).trim())) out.email = 'email';
  const n = Number(v.influenceLevel);
  if (!Number.isInteger(n) || n < 1 || n > 5) out.influenceLevel = 'level';
  return out;
}

/** A credential: a title of at least 3 characters, a value from 0, valid until not before its completion, at most 20 tags of up to 40 characters. */
export function checkCredential(v) {
  const out = {};
  if (String(v.title ?? '').trim().length < 3) out.title = 'credTitle';
  if (badAmount(v.value)) out.value = 'amount';
  if (v.completionDate && v.validUntil && v.validUntil < v.completionDate) out.validUntil = 'validity';
  const tags = String(v.tags ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (tags.length > 20 || tags.some((x) => x.length > 40)) out.tags = 'tags';
  return out;
}

/** The month of the tender calendar in the address (`month=yyyy-mm`), or '' when it is missing or not a month. */
export function monthOf(search) {
  const m = new URLSearchParams(search).get('month') ?? '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : '';
}
