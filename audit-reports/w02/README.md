# W02 policy requirement handover

Base `9030e757` is the W01 merge on main. Fix `f2f6268` addresses D-953 from the repository defect register and part 05.05 completion record. The attachment identifies core, iam, eng and pol as the wave scope. The separate prompt contract, index, execution guide and account handover template were unavailable. This handover uses the repository contracts and W01 evidence format.

| Operation | Base observation | Verified outcome |
| --- | --- | --- |
| Update a tagged requirement | The validator refused a current version with HTTP 400. The unversioned implementation wrote without checking a revision or appending an entity update. | An authorized owner supplies the current rowVersion as the body field version and receives HTTP 200 with the next revision. Reusing the previous revision returns 409. A single entity audit entry records the actor and old and new values in the transaction. |
| Edit or remove after losing the manage permission | The service checked ownership alone on these two paths. | Both operations return 403 for the former author. The editor capability also disables tagging. The owning author with the grant can continue through approval and conversion. |

The affected routes are PUT and DELETE on `/api/v1/pol/requirements/:id`. Consumers of PUT must pass the current revision from the requirement list. The repository UI uses create, convert and remove. Conversion still yields an inactive draft in the target engine for independent administrator review.

## Verification

- Policy and workflow-scope suites passed 9 cases. The updated policy-to-protocol case also passed independently on the final service implementation.
- Seven adjacent suites passed 90 cases covering provisioning, approval, role changes, refresh, session revocation, organization scope, file links, file lifecycle and export. Two additional working-context cases passed. The policy suite covers the acknowledgement CSV export.
- All six local Chromium cases passed across desktop and mobile. Paired captures show the HR manager's register, employee reader, procurement manager's requirement register and administrator's draft worklist.
- Build, typecheck, scoped ESLint and the route inventory passed. The inventory covered 5,327 routes. The permission audit covered 121 sensitive grants and reported the pre-existing outstanding checker for the November 25 baseline.

Checks used a disposable checkout with synthetic databases. The base fixture object IDs and named case results accompany this report. The full repository CI verdict and normal review remain release dependencies. Deployment and feature enablement require the ordinary acceptance gate. Roll back the code by reverting f2f6268. Existing audit entries remain historical records. Clients that adopted versioned PUTs would also need to revert their request format if rolling back.
