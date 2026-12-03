# P017 Connector Configuration

The route is `/admin/integrations/connector`. The implementation is commit `2a2ef2c8` on `p017/connector-config`. The brief supplied no pinned SHA, so the baseline was the fetched GitHub main commit `355e990f`. The repository page audit identifies the route as a partially migrated Form. The separate prompt contract, M-CORE contract, floorplan document and execution guide were unavailable.

## Actions and permissions

The Technical Console link opens the connector chooser. The hub opens a record with `?id=` and opens creation with `?new=1`. The feature flag is `ff.core.p0108`. SYSADM can inspect status, health, circuit breaker, calls per minute and credential metadata. ITADM can configure, test, send a supported sample and switch off a live connector. PM is denied. Tests exercised menu visibility, direct entry and a flag disabled for one registered company.

The form uses the existing catalog, connector detail, create, change-request, test, sample and disable services. Creating or changing a connector requires approval. Bank and GST requests also require CFO approval. An emergency switch-off still takes effect immediately and records the reason. The route has no file export or financial-year or numbering action.

## Verification

| Scenario | Expected behavior |
|---|---|
| Invalid creation | An invalid code focuses the code field and retains the reason. Correcting it creates the pending connector. |
| Unchanged configuration | A reason alone produces feedback without posting a change request. Environment options carry stable API values across display languages. |
| Recoverable failure | A 503 focuses the form error summary, includes its correlation ID, and keeps the settings, entered credential, expiry and reason available for retry. Write-only input stays in the form until submission succeeds. |
| Successful retry | The request contains the changed rate limit and updated provider configuration, including the existing inbound IP restriction. Credential rotation clears the input, expiry and reason after success. An open request disables a second submission. The new limit takes effect on approval. |
| Operational actions | The sandbox test updates health, the sample is recorded in the redacted call log, and immediate switch-off disables sampling. API suites cover approval ordering, company isolation, retries, back-off, outbox events, job retries and credential redaction. |

The first baseline fixture reused the same connector code across companies and received HTTP 409. Each capture now uses a distinct code. Screenshots use synthetic companies and the sandbox provider.

| Chromium viewport | SYSADM baseline | SYSADM viewer | ITADM retry | ITADM pending request |
|---|---|---|---|---|
| Desktop 1280 × 800 | [Before](screens/before-desktop.png) | [Viewer](screens/desktop-viewer.png) | [Retry](screens/desktop-retry.png) | [Pending](screens/desktop-pending.png) |
| Tablet 768 × 1024 touch | [Before](screens/before-tablet.png) | [Viewer](screens/tablet-viewer.png) | [Retry](screens/tablet-retry.png) | [Pending](screens/tablet-pending.png) |
| Phone 360 × 740 touch | [Before](screens/before-mobile.png) | [Viewer](screens/mobile-viewer.png) | [Retry](screens/mobile-retry.png) | [Pending](screens/mobile-pending.png) |

The requester approved the P017 desktop, tablet and phone visual evidence on 2026-12-03. [Verification results](checks.txt)
