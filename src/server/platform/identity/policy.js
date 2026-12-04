import { policyIssues } from '../../../shared/authPolicy.js';
import { createHash } from 'node:crypto';

/** The authentication policy of a company (FR-03, FR-04, FR-06). Every value is configuration; changes are maker-checker. */
export const DEFAULT_POLICY = Object.freeze({
  password: { minLength: 10, expiryDays: 90, historyCount: 5, breachedCheck: 'local' },
  lockout: { threshold: 5, baseDelayMinutes: 1, maxDelayMinutes: 60, captchaAfter: 3 },
  mfa: { enforced: true, requiredRoles: ['SYSADM', 'ITADM', 'CFO', 'DIR'], rememberDeviceDays: 30, rememberForPrivileged: false, challengeMinutes: 5 },
  session: { idleMinutes: 30, absoluteHours: 12, maxConcurrent: 5, accessMinutes: 10 },
  alerts: { newDevice: true, newCountry: true, impossibleTravelHours: 2 },
  sso: { enabled: false, providers: [] },
  notify: { connector: 'mail.main', smsConnector: 'sms.otp', whatsappConnector: 'whatsapp.otp' },
});

export { MIN_PASSWORD_LENGTH } from '../../../shared/authPolicy.js';

/**
 * PACK-46 (flag ff.iam.pack46): the finance and administration roles that always need a second factor, whatever a company's policy says
 * (`mfa.enforced` off or a shorter `requiredRoles` list cannot lower it). A person holding one of them enrols at the next sign-in.
 */
export const MANDATORY_MFA_ROLES = Object.freeze(['SYSADM', 'ITADM', 'SUPADM', 'DIR', 'CFO', 'ACCMGR', 'FINEX', 'PAY']);

/** PACK-46: the roles a session was opened with, order-free, so a later grant or removal can be told apart from a re-ordering. */
export const rolesFingerprint = (rolesJson) => JSON.stringify([...new Set(JSON.parse(rolesJson ?? '[]'))].sort());
const SECTIONS = Object.keys(DEFAULT_POLICY);

/** Stored values over the defaults, section by section, so a new setting added later still has a value. */
export function mergePolicy(stored, changes = {}) {
  const out = {};
  for (const s of SECTIONS) {
    out[s] = { ...structuredClone(DEFAULT_POLICY[s]), ...(stored?.[s] ?? {}), ...(changes[s] ?? {}) };
  }
  return out;
}

export function policyProblems(settings) {
  return policyIssues(settings).map(issue => issue.message);
}

const COMMON = new Set(
  ('password password1 password123 passw0rd p@ssw0rd p@ssword admin admin123 administrator welcome welcome1 welcome123 letmein qwerty qwerty123 qwertyuiop abc123 abcd1234 1234567890 123456789 12345678 111111 000000 iloveyou monkey dragon master sunshine princess football baseball superman trustno1 changeme changeme123 default secret secret123 login login123 india123 india@123 sahaa123 sahaainfra construction erp12345 erp@12345 test1234 temp1234 user1234 guest1234')
    .split(' '),
);

/**
 * Problems with a new password, empty when it is acceptable (FR-03). `breached` is the result of the optional k-anonymity check, `reused`
 * whether it matches one of the last passwords; both are decided by the caller, which owns the database and the network.
 */
export function passwordProblems(plain, policy, { username = '', email = '', breached = false, reused = false } = {}) {
  const problems = [];
  const pw = String(plain ?? '');
  if (pw.length < policy.password.minLength) problems.push(`Use at least ${policy.password.minLength} characters.`);
  if (pw.length > 128) problems.push('Use at most 128 characters.');
  const lower = pw.toLowerCase();
  const user = username.toLowerCase();
  if (user && lower.includes(user) && user.length >= 4) problems.push('Do not include your username.');
  if (email && lower.includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4) problems.push('Do not include your email name.');
  if (policy.password.breachedCheck !== 'off' && (COMMON.has(lower) || /^(.)\1+$/.test(pw) || /^(0123456789|1234567890|abcdefghij)/i.test(pw))) problems.push('That password is too common. Choose something harder to guess.');
  if (breached) problems.push('That password has appeared in a known data breach. Choose another.');
  if (reused) problems.push(`Do not reuse one of your last ${policy.password.historyCount} passwords.`);
  return problems;
}

/**
 * Pwned Passwords k-anonymity check: only the first five characters of the SHA-1 leave this server, and the answer is searched here.
 * Any failure to ask is treated as "not breached": a down service must not stop people changing their password.
 */
export async function isBreached(plain, fetchImpl = globalThis.fetch) {
  try {
    const sha = createHash('sha1').update(plain).digest('hex').toUpperCase();
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${sha.slice(0, 5)}`, { headers: { 'add-padding': 'true' }, signal: AbortSignal.timeout(2500) });
    if (!res.ok) return false;
    return (await res.text()).split('\n').some((line) => {
      const [suffix, count] = line.trim().split(':');
      return suffix === sha.slice(5) && Number(count) > 0;
    });
  } catch {
    return false;
  }
}
