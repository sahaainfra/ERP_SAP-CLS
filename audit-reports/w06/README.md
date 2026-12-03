# W06 baseline variance

Branch `w06/project-controls` starts at merged main `dcd8ce7e`, including W03 and W05. The scoped implementation is `git diff dcd8ce7e 335f9bb5`. The W05 handover and module audit provided the working format. The separate prompt contract, index and execution guide were unavailable.

| Baseline assertion | Fixed control |
| --- | --- |
| Remove the current finish from a matched, dated activity while keeping its start, duration and name. The variance report returned SAME. | The row returns CHANGED and the finish variance stays null. An unchanged pair of undated finishes still returns SAME. |

The planning API and report use the same comparison. An uncalculated finish cannot contribute a numerical slip. The approved snapshot supplies the comparison dates. Roll back the behavior by reverting 335f9bb5.

The planner opened /plan/baselines and /plan/variance on Chromium desktop (1280 × 800) and mobile (360 × 740). The scenario exercised project manager and director approvals and site engineer read access. See [desktop variance](screens/desktop-variance.png), [mobile variance](screens/mobile-variance.png), [desktop approval](screens/desktop-approved.png) and [mobile approval](screens/mobile-approved.png). The screenshot fixture exercises dated variance. The missing-date case is covered by the regression assertion.

The route check found 5,327 declared routes. The production build, TypeScript and scoped ESLint passed. Local API fixtures used in-memory SQLite. Browser fixture databases were created in a disposable copy under /tmp. W07 depends on W06 review and acceptance.
