// D-900: tests that reason about "this month" and "the month that has just ended" (locking a period, running a payroll, a P&L freeze, the
// contractor safety score of a month) were written in November 2026 and name its dates ("November is not over", period 2026-11). They
// failed at every month boundary and, from December, every day. A file that imports this first runs on Sunday 15 November 2026 at 11:30
// in India (06:00 UTC), never at a month boundary — also in the CI clock job, whose month-end instant (ERP_TEST_NOW) these files do not
// test; the rest of the suite still does. Import it before anything else: `import './helpers/mid_month.mjs';`
const AT = '2026-11-15T06:00:00.000Z';
process.env.ERP_TEST_NOW = AT;
await import('./test_clock.mjs');
globalThis.Date.__erpMove?.(AT); // the clock job loaded test_clock.mjs first with its own instant: move it here
