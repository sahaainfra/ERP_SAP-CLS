import { useEffect, useState } from 'react';

// Shared small things of the workflow pages (part 04.01).
export const DEF_STATUS = { DRAFT: ['draft', 'engChoice.Draft'], PENDING: ['submitted', 'controlsDashboard.waitingForApproval'], ACTIVE: ['approved', 'devices.active'], RETIRED: ['cancelled', 'engChoice.Retired'], REJECTED: ['rejected', 'approveLink.titleRejected'] };
export const INST_STATUS = { RUNNING: ['submitted', 'engChoice.InApproval'], APPROVED: ['approved', 'approveLink.titleApproved'], REJECTED: ['rejected', 'approveLink.titleRejected'], RETURNED: ['returned', 'accountabilityReport.returned'], CANCELLED: ['cancelled', 'verify.cancelled'], WITHDRAWN: ['cancelled', 'engChoice.Withdrawn'] };
export const TASK_STATUS = { OPEN: ['submitted', 'devices.waiting'], DONE: ['approved', 'document.decided'], SKIPPED: ['cancelled', 'engChoice.NotNeeded'], CANCELLED: ['cancelled', 'engChoice.Closed'], ADMIN_QUEUE: ['returned', 'engChoice.WithTheAdministrators'] };
export const EVENT = {
  SUBMITTED: 'engChoice.Submitted', STEP_STARTED: 'engChoice.StepStarted', TASK_CREATED: 'engChoice.TaskMade', STEP_SKIPPED: 'engChoice.StepSkipped', NOTIFIED: 'engChoice.PeopleTold', SYSTEM_ACTION: 'workflowEditor.systemAction', APPROVED: 'approveLink.titleApproved', REJECTED: 'approveLink.titleRejected', RETURNED: 'engChoice.ReturnedToTheOriginator',
  RETURNED_TO_STEP: 'engChoice.ReturnedToAnEarlierStep', RESUBMITTED: 'engChoice.Resubmitted', WAITING: 'engChoice.WaitingForTheOthers', CLARIFICATION_ASKED: 'engChoice.QuestionAsked', CLARIFICATION_ANSWERED: 'engChoice.QuestionAnswered', DELEGATED: 'engChoice.Delegated', ADMIN_QUEUE: 'engChoice.NoApproverFoundWithTheAdministrators',
  ASSIGNED: 'engChoice.AssignedByAnAdministrator', REMINDER: 'engChoice.ReminderSent', ESCALATED: 'teamTasks.escalated', COMPLETED: 'engChoice.Completed', CANCELLED: 'verify.cancelled', WITHDRAWN: 'engChoice.Withdrawn',
};

/** The query string of the page, re-read whenever the shell moves within the same page (a link to another record of the same page changes only the query). */
export function useSearch() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const on = () => setTick((n) => n + 1);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return new URLSearchParams(window.location.search);
}
