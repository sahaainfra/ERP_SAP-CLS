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
