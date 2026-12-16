// Some workflows use a dated contract, leave year or filing with events on
// both sides of "today". Keep the owning test on that day, then restore CI's
// clock. Mock Date only so that timers and request timeouts still run.
export function scenarioDay(ctx, day) {
  const saved = process.env.ERP_TEST_NOW;
  const instant = day + 'T06:00:00Z';
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.parse(instant) });
  process.env.ERP_TEST_NOW = instant;
  ctx.after(() => {
    if (saved === undefined) delete process.env.ERP_TEST_NOW;
    else process.env.ERP_TEST_NOW = saved;
  });
}
