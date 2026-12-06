import { expect } from '@playwright/test';
import { api } from './cls-page-helpers.js';

// Synthetic policies for the P135-P138 page checks (part 05.05): written through the API, approved by the department head and the director through the workflow, so every page shows the server's own state.
export const IST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
export const act = async (request, c, roles, user, instanceId) => {
  const rows = await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned');
  const task = rows.rows.find((x) => x.instance.id === instanceId);
  expect(task, `${user} has the task`).toBeTruthy();
  await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked and fine' });
};
/** A policy written by an owner (HRMGR or PROCMGR); with approve, the CFO and the director approve it so it is in force. */
export async function policy(request, c, { roles = 'HRMGR', user, cfo, dir, title, category = 'HR', approve = false, quiz = [], to = { roles: ['EMP'] }, effective = IST(0), review = IST(365) }) {
  const made = await api(request, c, roles, user, 'post', '/pol/policies', { title, category, body: `<p>${title}: every employee follows this policy.</p>`, changeSummary: '', applicability: to, effectiveFrom: effective, reviewDue: review, quiz, passMark: 100, ackDueDays: 14 });
  if (!approve) return made;
  const sub = await api(request, c, roles, user, 'post', `/pol/versions/${made.working.id}/submit`, {});
  await act(request, c, 'CFO', cfo, sub.workflow.id);
  await act(request, c, 'DIR', dir, sub.workflow.id);
  return api(request, c, roles, user, 'get', `/pol/policies/${made.id}`);
}
