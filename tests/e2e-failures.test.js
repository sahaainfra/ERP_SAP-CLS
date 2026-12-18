import { test } from 'node:test';
import assert from 'node:assert/strict';
import FailureLocations from '../e2e/failure-locations.js';

test('one GitHub notice preserves the failing step after ten missing screenshots', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const reporter = new FailureLocations();
  const spec = { expectedStatus: 'passed', location: { file: '/source/e2e/awards.spec.js', line: 466 } };
  const snapshot = { message: "A snapshot doesn't exist", location: { file: '/source/e2e/visual.spec.js', line: 50 } };
  reporter.onTestEnd({ ...spec, location: snapshot.location }, { status: 'failed', errors: Array(10).fill(snapshot), error: snapshot });
  reporter.onTestEnd(spec, { status: 'failed', error: {
    message: 'ECONNRESET private text\n::error::bogus',
    stack: 'Error: hidden\n    at fixture (/source/e2e/bd-seed.js:114:28)',
  } });
  reporter.onTestEnd(spec, { status: 'timedOut' });
  assert.equal(reporter.onEnd(), undefined);
  assert.equal(log.mock.callCount(), 1);
  const notice = log.mock.calls[0].arguments[0];
  assert.match(notice, /^::notice.*visual\.spec\.js:50.*awards\.spec\.js:466.*bd-seed\.js:114.*ECONNRESET.*timedOut/);
  assert.doesNotMatch(notice, /private|bogus|hidden|\/source|\n/);
});

test('no failure notice on passing, expected failure or skipped cases', (t) => {
  const log = t.mock.method(console, 'log', () => {});
  const reporter = new FailureLocations();
  for (const status of ['passed', 'failed', 'skipped']) reporter.onTestEnd({ expectedStatus: status }, { status });
  reporter.onTestEnd({ expectedStatus: 'passed' }, { status: 'skipped' });
  reporter.onEnd();
  assert.equal(log.mock.callCount(), 0);
});
