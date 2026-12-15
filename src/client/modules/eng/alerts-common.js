// What the alert pages share (part 04.09).
export const SEVERITY = { INFO: ['draft', 'engChoice.Information'], WARNING: ['returned', 'engChoice.Warning'], CRITICAL: ['rejected', 'engChoice.Critical'] };
export const ALERT_STATUS = { OPEN: ['submitted', 'controlPoints.open'], ACKNOWLEDGED: ['draft', 'document.acknowledged'], RESOLVED: ['approved', 'conflict.resolved'] };
export const OP_LABEL = { eq: 'controlPoints.is', ne: 'engChoice.IsNot', gt: 'engChoice.IsMoreThan', gte: 'engChoice.IsAtLeast', lt: 'engChoice.IsLessThan', lte: 'engChoice.IsAtMost', in: 'engChoice.IsOneOf', nin: 'engChoice.IsNoneOf', contains: 'engChoice.Contains', empty: 'engChoice.IsEmpty', notEmpty: 'engChoice.IsNotEmpty' };
export const ACTION_LABEL = { notify: 'engChoice.TellPeople', task: 'newTask.makeATask', escalate: 'engChoice.EscalateToARole', webhook: 'engChoice.CallAWebhook', flag: 'engChoice.SetAFlag' };
export const OUTCOME = { NEW: 'engChoice.NewAlert', REPEAT: 'engChoice.RepeatsAnOpenAlert', THROTTLED: 'engChoice.HeldBackByTheWindow' };
export const scheduleText = (s, t) => {
  if (s === 'HOURLY') return t('engTime.hourly');
  if (s?.startsWith('DAILY@')) return t('engTime.daily', { hour: s.slice(6) });
  if (!s?.startsWith('WEEKLY@')) return s;
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][Number(s.slice(7))];
  return t('engTime.weekly', { day: t('engTime.' + day) });
};
export const TOKENS = [['owner', 'The owner of the record'], ['assignee', 'Whoever it is given to'], ['assigner', 'Whoever gave it'], ['role', 'The role named on the record']];
