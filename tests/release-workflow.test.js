// PACK-72 (D-968): the release workflow may build, push and deploy only a commit of this repository's own main. It runs on `workflow_run`
// after CI, and `branches: [main]` there matches the head branch of the CI run, which for a pull request from a fork is the fork's branch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const text = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8');
const jobBlock = (name) => { const m = new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)`).exec(text); assert.ok(m, `job ${name}`); return m[1]; };

test('D-968 the release image is built only from a push to this repository\'s main (never from a fork\'s pull request) or a manual run', () => {
  const image = jobBlock('image').replace(/\s+/g, ' ');
  assert.match(image, /github\.event\.workflow_run\.event == 'push'/);
  assert.match(image, /github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
  assert.match(image, /github\.event\.workflow_run\.head_branch == 'main'/);
  assert.match(image, /github\.event\.workflow_run\.conclusion == 'success'/);
});

test('D-968 the deploy jobs depend on the guarded image job, and the workflow never runs on pull_request_target', () => {
  for (const job of ['staging', 'production']) assert.match(jobBlock(job), /needs: (image|\[image, staging\])/, job);
  assert.doesNotMatch(text, /pull_request_target/);
  for (const f of ['ci.yml', 'perf.yml']) assert.doesNotMatch(readFileSync(new URL(`../.github/workflows/${f}`, import.meta.url), 'utf8'), /pull_request_target/, f);
});
