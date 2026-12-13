// P709: the totals of the defects liability overview for the periods it shows. The same rule as the server's dashboard (dlp.js, periods.dashboard):
// a live period is active or in completion review; it ends within 30 days when 0 to 30 days are left and has ended when fewer than 0 are left; the
// open and overdue complaints are those of the live periods. Without a filter the page shows the server's own totals; with one, these, so the
// tiles always add up to the rows shown. No imports, so the unit test compares it with the server's answer.
export const LIVE = ['ACTIVE', 'COMPLETION_REVIEW'];
export function dlpTotals(periods) {
  const live = periods.filter((p) => LIVE.includes(p.status));
  return {
    active: live.length,
    endingIn30: live.filter((p) => p.daysLeft >= 0 && p.daysLeft <= 30).length,
    ended: live.filter((p) => p.daysLeft < 0).length,
    openComplaints: live.reduce((t, p) => t + p.complaints.open, 0),
    overdue: live.reduce((t, p) => t + p.complaints.overdue, 0),
    completed: periods.filter((p) => p.status === 'COMPLETED').length,
  };
}
/** A due time of the server (UTC) as the day and time in India, which the page says it uses. */
export const istTime = (iso) => (iso ? new Date(Date.parse(iso) + 5.5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ') : '');
