# Runbook: the dead-letter drill (background jobs and events)

**What a dead letter is.** A background job is retried with back-off (1, 2, 4 … minutes, at most an hour) up to its `maxAttempts`; after the last failure its status is FAILED and it stays there. An event that a consumer cannot handle is retried the same way (`core_inbox`) and after `maxAttempts` becomes DEAD. A job RUNNING without a heartbeat for 10 minutes (its instance died) is put back in the queue by the runner; until then it shows as *stuck*. Nothing is lost: the job's parameters and the event's payload are kept, with the last error.

**How you are told.** With `ff.eng.pack37` on: the health summary `GET /api/v1/core/jobs/health` (permission `core.jobs.view`) is CRITICAL with a stuck job or a dead letter in its window, WARN with retries or a job waiting more than 15 minutes, else OK. The library rule **jobs.dead_letter** (dataset `core.job_health`, hourly, CRITICAL) tells SYSADM and ITADM; take it from the library on the Alert Rules page once for the company.

## The drill (do it once a quarter, and after a change to the runner or the bus)
Run `node scripts/dead_letter_drill.mjs`. It works on a throwaway in-memory database (no real data, no message sent, no outside system called) and prints each step; `tests/eng-pack37.test.js` runs the same drill in CI. Expected output:
1. the job failed three times with back-off and is dead: status FAILED, attempts 3, the error;
2. the event consumer failed three times and the event is a dead letter: status DEAD, attempts 3;
3. the health summary: CRITICAL, one dead job, one dead event;
4. the alert dataset `core.job_health` lists JOB_DEAD and EVENT_DEAD (what the rule jobs.dead_letter would send);
5. the cause is fixed;
6. the job is retried as a new job (SUCCEEDED) and the event re-driven (PROCESSED);
7. a week later the summary is OK again and nothing is listed;
8. the retry and the re-drive are in the audit trail.
Record the date, who ran it and the output in the operations log. A step that does not show what is written here is an incident (`incident-response.md`).

## When it happens for real
1. **Look:** Operations → Jobs (`/admin/operations/jobs`) and Dead letters (`/admin/operations/dead-letters`), or the health summary. Read the last error; find the log lines by the job's correlation ID.
2. **Fix the cause first** (an outside host down, a blocked account, a bad record): a retry before the fix fails again and uses up attempts.
3. **Retry the job** (`POST /api/v1/core/jobs/:id/retry`, a reason; it runs as a new job with the same parameters) or **re-drive the event** (Dead letters page, a reason). A job that finished its work before a cancellation cannot be retried (it would do the work twice). Handlers are idempotent: a payment, a posting or a message is not repeated for the same key.
4. **Discard** an event only when its work was done another way, with the reason; it stays in the record.
5. **Verify:** the summary is OK; the alert resolves at its next run.
