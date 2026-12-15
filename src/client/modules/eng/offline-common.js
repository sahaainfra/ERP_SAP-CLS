// Words and tones shared by the offline pages (part 04.15).
export const CMD_STATUS = {
  PENDING: ['IN_REVIEW', 'syncStatus.group.waiting'], DEFERRED: ['IN_REVIEW', 'engChoice.WaitingForAnEarlierChange'], APPLIED: ['COMPLETED', 'engChoice.SavedPhotosWaiting'], ERROR: ['REJECTED', 'syncStatus.group.refused'],
  CONFLICT: ['RETURNED', 'syncStatus.group.decide'], NEEDS_CONFIRMATION: ['IN_REVIEW', 'syncStatus.group.supervisor'], RESOLVED: ['COMPLETED', 'conflict.resolved'], DECLINED: ['REJECTED', 'engChoice.Declined'], REJECTED: ['REJECTED', 'syncStatus.group.refused'],
};
export const DEVICE_STATUS = { ACTIVE: ['COMPLETED', 'devices.active'], REVOKED: ['REJECTED', 'devices.revoked'], WIPED: ['REJECTED', 'engChoice.RevokedAndWiped'] };
export const ago = (iso, t) => {
  if (!iso) return t('devices.never');
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return t('engTime.now');
  if (s < 3600) return t('engTime.minutes', { n: Math.floor(s / 60) });
  if (s < 86400) return t('engTime.hours', { n: Math.floor(s / 3600) });
  return t('engTime.days', { n: Math.floor(s / 86400) });
};
