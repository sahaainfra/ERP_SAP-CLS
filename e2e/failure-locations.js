import { basename } from 'node:path';

// GitHub limits error annotations per step. A single visual test can use
// them all. Keep one compact notice with the first failure of each test.
const location = (point) => {
  if (!point?.file || !Number.isInteger(point.line)) return '';
  const file = basename(point.file);
  return /^[\w.-]+\.js$/.test(file) ? `${file}:${point.line}` : '';
};

export default class FailureLocations {
  failures = [];

  onTestEnd(test, result) {
    if (result.status === test.expectedStatus || !['failed', 'timedOut', 'interrupted'].includes(result.status)) return;
    const error = result.error;
    const spec = location(test.location);
    const step = location(error?.location) || error?.stack?.match(/\/e2e\/([\w.-]+\.js:\d+):\d+/)?.[1];
    // Never copy raw error text, response bodies or paths into a workflow command.
    const reason = error?.message?.match(/\b(?:ECONNRESET|ETIMEDOUT|ERR_ABORTED|database is locked|Timeout|toHaveScreenshot)\b/)?.[0];
    this.failures.push([spec, step !== spec && step, result.status, reason].filter(Boolean).join(' '));
  }

  onEnd() {
    if (this.failures.length) console.log('::notice title=Playwright failure locations::' + this.failures.join(' | ').slice(0, 8000));
  }
}
