import { z } from 'zod';

export const MIN_PASSWORD_LENGTH = 10;

const int = (min, max) => z.number().int().min(min).max(max);
export const policyChanges = z
  .object({
    password: z.object({ minLength: int(10, 128), expiryDays: int(0, 730), historyCount: int(5, 24), breachedCheck: z.enum(['off', 'local', 'hibp']) }).partial().strict(),
    lockout: z.object({ threshold: int(3, 20), baseDelayMinutes: int(1, 60), maxDelayMinutes: int(1, 1440), captchaAfter: int(1, 20) }).partial().strict(),
    mfa: z.object({ enforced: z.boolean(), requiredRoles: z.array(z.string().regex(/^[A-Z][A-Z0-9_]{1,20}$/)).max(30), rememberDeviceDays: int(0, 30), rememberForPrivileged: z.boolean(), challengeMinutes: int(2, 15) }).partial().strict(),
    session: z.object({ idleMinutes: int(5, 480), absoluteHours: int(1, 72), maxConcurrent: int(1, 20), accessMinutes: int(2, 60) }).partial().strict(),
    alerts: z.object({ newDevice: z.boolean(), newCountry: z.boolean(), impossibleTravelHours: int(0, 48) }).partial().strict(),
    sso: z.object({ enabled: z.boolean(), providers: z.array(z.object({ id: z.string().max(31), type: z.enum(['oidc', 'saml']), issuer: z.string().max(300), clientId: z.string().max(200), label: z.string().max(60).optional() }).strict()).max(5) }).partial().strict(),
    notify: z.object({ connector: z.string().max(41), smsConnector: z.string().max(41), whatsappConnector: z.string().max(41) }).partial().strict(),
  })
  .partial()
  .strict()
  .refine((c) => Object.keys(c).length > 0 && Object.values(c).every((v) => Object.keys(v).length > 0), 'Name at least one setting to change');

const inRange = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** Human-readable problems with a complete policy; empty when it can be saved. */
export function policyIssues(p) {
  const problems = [];
  const need = (field, ok, message) => ok || problems.push({ field, message });
  need('password.minLength', inRange(p.password.minLength, MIN_PASSWORD_LENGTH, 128), `The minimum password length is ${MIN_PASSWORD_LENGTH} to 128 characters.`);
  need('password.expiryDays', inRange(p.password.expiryDays, 0, 730), 'Password expiry is 0 (never) to 730 days.');
  need('password.historyCount', inRange(p.password.historyCount, 5, 24), 'Remember at least the last 5 passwords (up to 24).');
  need('password.breachedCheck', ['off', 'local', 'hibp'].includes(p.password.breachedCheck), 'The breached-password check is off, local or hibp.');
  need('lockout.threshold', inRange(p.lockout.threshold, 3, 20), 'Lock the account after 3 to 20 failed attempts.');
  need('lockout.baseDelayMinutes', inRange(p.lockout.baseDelayMinutes, 1, 60) && inRange(p.lockout.maxDelayMinutes, 1, 1440) && p.lockout.baseDelayMinutes <= p.lockout.maxDelayMinutes, 'The first lock is 1 to 60 minutes and no longer than the longest lock (up to 1440).');
  need('lockout.captchaAfter', inRange(p.lockout.captchaAfter, 1, 20) && p.lockout.captchaAfter <= p.lockout.threshold, 'Ask for a CAPTCHA from 1 failure up to the lockout threshold.');
  need('mfa.enforced', typeof p.mfa.enforced === 'boolean', 'MFA enforcement is on or off.');
  need('mfa.requiredRoles', Array.isArray(p.mfa.requiredRoles) && p.mfa.requiredRoles.every((r) => /^[A-Z][A-Z0-9_]{1,20}$/.test(r)), 'List role codes such as SYSADM.');
  need('mfa.rememberDeviceDays', inRange(p.mfa.rememberDeviceDays, 0, 30), 'A device can be remembered for 0 to 30 days.');
  need('mfa.rememberForPrivileged', typeof p.mfa.rememberForPrivileged === 'boolean', 'Remembering a device for privileged roles is on or off.');
  need('mfa.challengeMinutes', inRange(p.mfa.challengeMinutes, 2, 15), 'The MFA step must be completed within 2 to 15 minutes.');
  need('session.idleMinutes', inRange(p.session.idleMinutes, 5, 480), 'Sign out after 5 to 480 idle minutes.');
  need('session.absoluteHours', inRange(p.session.absoluteHours, 1, 72) && p.session.absoluteHours * 60 >= p.session.idleMinutes, 'A session lasts 1 to 72 hours and at least as long as the idle time.');
  need('session.maxConcurrent', inRange(p.session.maxConcurrent, 1, 20), 'Allow 1 to 20 sessions at once.');
  need('session.accessMinutes', inRange(p.session.accessMinutes, 2, 60), 'Access tokens last 2 to 60 minutes.');
  need('alerts.newDevice', typeof p.alerts.newDevice === 'boolean' && typeof p.alerts.newCountry === 'boolean' && inRange(p.alerts.impossibleTravelHours, 0, 48), 'Check the suspicious-login settings.');
  need('sso.enabled', typeof p.sso.enabled === 'boolean' && Array.isArray(p.sso.providers) && p.sso.providers.length <= 5, 'SSO is on or off with at most 5 providers.');
  for (const sp of p.sso.providers) {
    need('sso.providers', /^[a-z][a-z0-9_-]{1,30}$/.test(String(sp.id ?? '')) && ['oidc', 'saml'].includes(sp.type) && /^https:\/\//.test(String(sp.issuer ?? '')) && String(sp.clientId ?? '').length >= 3, 'Each SSO provider needs an id, a type (oidc or saml), an https issuer and a client ID.');
  }
  for (const k of ['connector', 'smsConnector', 'whatsappConnector']) need(`notify.${k}`, /^[a-z][a-z0-9_.-]{2,40}$/.test(String(p.notify[k] ?? '')), 'Name the email, SMS and WhatsApp connectors that carry sign-in codes and alerts.');
  return problems;
}

