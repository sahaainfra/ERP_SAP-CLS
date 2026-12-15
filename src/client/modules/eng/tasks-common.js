// What the task pages share (part 04.08).
export const STATUS = { OPEN: ['submitted', 'controlPoints.open'], ACCEPTED: ['submitted', 'engChoice.Accepted'], IN_PROGRESS: ['draft', 'engChoice.InProgress'], BLOCKED: ['returned', 'controlPoints.blocked'], DONE: ['approved', 'inbox.done'], VERIFIED: ['approved', 'engChoice.Verified'], CLOSED: ['approved', 'engChoice.Closed'], CANCELLED: ['cancelled', 'verify.cancelled'] };
export const PRIORITY = { LOW: ['cancelled', 'engChoice.Low'], MEDIUM: ['draft', 'engChoice.Medium'], HIGH: ['returned', 'notifications.high'], URGENT: ['rejected', 'notifications.urgent'] };
export const ORIGIN = { manual: 'engChoice.MadeByHand', auto: 'engChoice.MadeByTheSystem', instruction: 'engChoice.InstructionFromASenior' };
export const VIEWS = [['assigned', 'engTab.giventome'], ['watching', 'engTab.iwatch'], ['created', 'engTab.igave'], ['team', 'engTab.myteam']];
export const ACTION_LABEL = { accept: 'engChoice.Accept', start: 'engChoice.Start', block: 'engChoice.MarkBlocked', unblock: 'engChoice.Unblock', complete: 'engChoice.MarkDone', verify: 'engChoice.Verify', close: 'alertRules.close', reopen: 'engChoice.SendBack', cancel: 'engChoice.CancelTask' };
export const NEEDS_REASON = ['block', 'reopen', 'cancel'];
export const BOARD = [['OPEN', 'controlPoints.open'], ['ACCEPTED', 'engChoice.Accepted'], ['IN_PROGRESS', 'engChoice.InProgress'], ['BLOCKED', 'controlPoints.blocked'], ['DONE', 'inbox.done'], ['CLOSED', 'engChoice.Closed']];
export const taskLink = (id) => `/tasks/task?id=${id}`;
/** The filters My Tasks starts with; Team Tasks opens My Tasks on the team view with some of them set (P100). */
export const TASK_FILTERS = Object.freeze({ status: 'open', priority: '', q: '', overdue: false });
/** The history state that opens My Tasks on the team's list with these filters, for this session (My Tasks restores it only for the same session scope). */
export const teamListState = (session, filters) => ({ myTasks: { scope: JSON.stringify([session.companyId, session.user, session.roles]), view: 'team', layout: 'list', filters: { ...TASK_FILTERS, ...filters }, page: 1 } });
