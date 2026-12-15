import { iamLabel } from '../labels.js';
import { useT } from '../../../platform/i18n/index.js';
import { formatDateTime } from '../../../platform/format.js';

const SEVERITY = { BLOCK: ['chip-bad', 'Blocks'], WARN: ['chip-not_applicable', 'Warns'], DETECT: ['chip-never', 'Detects'] };
const STATUS = {
  OPEN: ['chip-bad', 'Open'], BLOCKED: ['chip-fail', 'Blocked'], RESOLVED: ['chip-pass', 'Resolved'], ACCEPTED: ['chip-never', 'Risk accepted'],
  REQUESTED: ['chip-not_applicable', 'Waiting for approval'], ACTIVE: ['chip-pass', 'Active'], REJECTED: ['chip-bad', 'Rejected'], CANCELLED: ['chip-never', 'Cancelled'], EXPIRED: ['chip-never', 'Ended'], REVOKED: ['chip-bad', 'Revoked'],
  CLOSED: ['chip-pass', 'Closed'], COMPLETED: ['chip-pass', 'Completed'], PENDING: ['chip-not_applicable', 'Undecided'], CERTIFY: ['chip-pass', 'Certified'], REVOKE: ['chip-bad', 'To be revoked'],
};

/** What a rule does when it is broken, as a coloured word (never colour alone). */
export function SeverityChip({ severity }) {
  const t = useT('iam');
  return <span className={`chip ${SEVERITY[severity]?.[0] ?? 'chip-never'}`}>{iamLabel(t, SEVERITY[severity]?.[1]) ?? severity}</span>;
}

export const statusLabel = (t, status) => iamLabel(t, STATUS[status]?.[1]) ?? status;

export function StatusChip({ status }) {
  const t = useT('iam');
  return <span className={`chip ${STATUS[status]?.[0] ?? 'chip-never'}`}>{statusLabel(t, status)}</span>;
}

/** The remaining time of an elevation, or when it ended. */
export function remaining(e, t, now = Date.now()) {
  if (e.status === 'REQUESTED') return t('time.asked', { hours: e.requestedHours });
  if (!e.endsAt) return '';
  const ms = Date.parse(e.endsAt) - now;
  if (e.status !== 'ACTIVE') return t('time.ended', { time: formatDateTime(e.endsAt) });
  if (Date.parse(e.startsAt) > now) return t('time.starts', { time: formatDateTime(e.startsAt) });
  if (ms <= 0) return t('labels.endingNow');
  const m = Math.floor(ms / 60_000);
  return m >= 60 ? t('time.left', { h: Math.floor(m / 60), m: m % 60 }) : t('time.minutes', { m });
}

export const scopeWords = { COMPANY: 'The whole company', OWN: 'Own records', BRANCH: 'Branches', DEPARTMENT: 'Departments', PROJECT: 'Projects', SITE: 'Sites' };
