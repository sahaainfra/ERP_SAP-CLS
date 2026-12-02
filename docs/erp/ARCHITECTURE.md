# Architecture and API conventions

This guide is the single reference for how the ERP is built. It is rendered in the application under Administration > Architecture (Technical Console) and is checked by tests against the real folder structure, so it cannot drift. Decisions and their reasons are in `docs/erp/DECISIONS.md`.

## 1. Layers

A request passes through five layers. Each layer has one job.

| Layer | File | Does | Never does |
|---|---|---|---|
| Route | `routes.js` | maps a URL and method to a controller; adds the permission check (`requirePermission`) | business logic |
| Controller | `controller.js` | parses the request with the validators, calls one service method, formats the response | SQL, business rules, permission logic beyond reading `req.actor` |
| Service | `service.js` | all business rules, the permission and data-scope guard (`assertPermission`), transactions, audit entries and events | HTTP objects (`req`, `res`) |
| Repository | `repository.js` | reads and writes the module's own tables with parameterised SQL | decisions; it only does what the service asks |
| Database | `migrations/` | schema, constraints, indexes | |

Business rules live only in services (BR-01). Because the guard is in the service, a background job, an import or another module that calls the service is protected exactly like an HTTP request. Tests enforce that controllers, routes and validators contain no SQL.

## 2. Folder structure

```
src/server/
  index.js                    start-up: config, database, migrations, listen
  app.js                      composition root: pipeline, health, /api/v1 router, modules, error handler
  platform/                   shared libraries every module uses
    config/                   environment validation, fail fast
    db/                       connection, transactions, migrations; repository.js = base helpers
    http/                     errors.js (envelope, error codes), logger.js, pipeline.js
    auth/                     identity, permissions, guards (development adapter until IAM, defect D-001)
    validation/               Zod helper that returns field-level details
    pagination/               the list query and the { data, meta } response
    money/                    exact decimals, money, INR formatting, dates (code lives in src/shared)
    health/                   database, queue and storage checks
    audit/                    audit-trail writer
    events/                   transactional outbox writer
    integrity/                data-integrity checks and the registry modules declare their tables in
    (db/ also holds)          schema.js, scope.js (company scope), backfill.js (resumable back-fills)
    (http/ also holds)        idempotency.js (replay protection for actions)
  modules/
    registry.js               list of modules and how they mount
    core/                     reference implementation of the layers
      index.js                module descriptor and mount()
      feature-flags/          routes, controller, service, repository, validators
      about/                  routes, controller, service
      architecture/           routes, service
      session/                routes
src/shared/                   decimal.js, money.js, dates.js: used by server and browser alike
src/client/
  platform/                   api client, query client, shell and route registry, formatting, markdown
  modules/core/               pages, components, api hooks (same shape as the server module)
docs/erp/                     DECISIONS, DEFECTS, DISCOVERY/<part>, COMPLETION/<part>, PROGRESS.csv
```

The platform libraries by their paths: `platform/config`, `platform/db`, `platform/http`, `platform/auth`, `platform/validation`, `platform/pagination`, `platform/money`, `platform/health`, `platform/audit`, `platform/events`, `platform/integrity`, `platform/parameters`, `platform/approvals`, `platform/jobs`, `platform/runtime`, `platform/files`, `platform/calc`, `platform/observability`, `platform/integrations`, `platform/identity`, `platform/widgets`, `platform/search`, `platform/i18n`. The modules are `modules/core` and `modules/iam`. The first module so far is `modules/core`.

A module owns its tables. Other modules read through its service or react to its events; they never write into its tables.

## 3. Module map

Built so far: `prog` (programme tooling, no runtime module) and `core`. The rest are assigned a code when their part is built. Part numbers refer to the prompt pack.

| Module | Name |
|---|---|
| M00 | Programme Discovery and Engineering Baseline (`prog`) |
| M01 | Core Architecture and Platform Services (`core`) |
| M02 | Identity, Organisation, Security and Access Control |
| M03 | Design System, Application Shell and UX Framework |
| M04 | Shared Business Engines |
| M05 | Collaboration and Messaging |
| M06 | Master Data |
| M07 | HR and Workforce Management |
| M08 | CRM, Business Development and Tendering |
| M09 | Estimation and Quantity Take-off |
| M10 | Project Setup, WBS and BOQ |
| M11 | Engineering, Drawings and Technical Documents |
| M12 | Budgeting and Cost Control |
| M13 | Planning and Scheduling |
| M14 | Site Execution and Progress Control |
| M15 | Procurement |
| M16 | Stores, Inventory and Site Logistics |
| M17 | Plant, Machinery and Equipment |
| M18 | Quality Management |
| M19 | HSE and Site Security |
| M20 | Batching Plant and RMC |
| M21 | Contracts, Subcontracts and Commercial |
| M22 | Measurement and Billing |
| M23 | Finance and Accounting |
| M24 | Payroll and Statutory Compliance |
| M25 | External Portals |
| M26 | Commissioning, Handover and Closeout |
| M27 | Reporting, BI and Control Towers |
| M28 | AI and Intelligent Automation |
| M29 | Administration, Integration and Data Operations |
| M30 | System Integration, Quality Assurance and Go-Live |

## 4. Request pipeline

Every request, in order:

1. **Correlation ID**: `X-Correlation-Id` is accepted if it is 8 to 64 letters, digits, `-` or `_`; otherwise a new one is generated. It is returned on every response and appears in every log line and error.
2. **Security headers**: `nosniff`, `frame deny`, `no-referrer`; `X-Powered-By` removed.
3. **Request log**: one JSON line when the response finishes: correlation ID, method, path (no query string), status, duration, user. Bodies and query strings are never logged.
4. **Body parsing**: JSON only, limit 50 KB. Bad JSON is a 400 `BAD_JSON`, an oversized body a 413 `PAYLOAD_TOO_LARGE`.
5. **Authenticate** (`/api/v1` only), then the route's **permission check**.
6. **Validate** in the controller (Zod; failures become field-level details), **execute** in the service, **audit** in the same transaction.
7. **Error handler**: anything thrown becomes the standard envelope. Unexpected errors are 500 `INTERNAL_ERROR` with a generic message; the stack goes to the log under the correlation ID and never to the client.

## 5. API conventions

- Paths: `/api/v1/<module>/<resource>` with plural nouns; actions as sub-resources (`POST .../:id/submit`).
- Legacy paths and response shapes never change (BR-03). A changed shape gets a new version path. `tests/contract.test.js` replays a recorded snapshot of every pre-existing route.
- Errors always use `{ error: { code, message, details: [{ field, message }], correlationId } }`. The codes are listed on the guide page; they come from one registry (`platform/http/errors.js`).
- Writes use optimistic locking: the client sends the `version` it read; a stale version is a 409 `VERSION_CONFLICT` and nothing is overwritten.
- Every state change writes an audit row and queues a domain event `<module>.<entity>.<past_tense_verb>` in the same transaction.

## 6. Lists: pagination, sorting, filtering

`GET` list endpoints take `page`, `pageSize` (default 25, **maximum 200**), `sort` (comma list, `-` prefix for descending), `q`, `filter[column]`, `from`, `to`, and return `{ data: [...], meta: { page, pageSize, total, totalPages } }`.

`sort` and `filter[...]` accept only columns the endpoint lists as allowed; anything else is a 400, so a caller cannot probe columns. `ORDER BY` is built from a column map, never from request text. No list can be unbounded (BR-02).

## 7. Money, quantities, dates

No floating point for business numbers. `src/shared/decimal.js` is an exact decimal on BigInt; `money.js` fixes the scales (money 2, rate 4, quantity 3, percent 4, rounding half-up) and formats rupees with lakh and crore grouping (`₹12,34,567.50`); `dates.js` shows dates as DD-MMM-YYYY in Asia/Kolkata and knows the 1 April financial year. The server (PDFs, services) and the browser use the same files. Rounding happens once, at the end of a calculation.

## 8. Health

- `GET /health/live`: public; the process is up.
- `GET /health/ready`: for ITADM and SYSADM, or a monitoring token in `X-Health-Token`. Checks the database (query and migration ledger), the queue (outbox readable; a large or old unpublished backlog is `degraded`) and storage (a file can be written). Any `fail` returns 503 and names the dependency.
- `GET /api/health`: the original liveness path, kept unchanged.

## 9. Frontend conventions

- One API client (`src/client/platform/api`): sends the auth headers and a correlation ID, turns every failure into an `ApiError` with the server's code, message, field errors and correlation ID, and retries idempotent GETs (network errors, 502, 503, 504) twice with back-off. Writes are never retried.
- Server state uses TanStack Query. Query keys come from one factory (`queryKeys`), so invalidation after a change is one call. A mutation that changes data invalidates the keys it affects.
- A module registers its pages once (`registerModule`): path, label, permission and page component. The shell builds navigation from the registry and hides entries the user has no permission for; the page still shows a no-permission state if reached by URL.

## 10. Database foundation

The rules every table and migration follows. The detail and the commands are in `docs/erp/MIGRATIONS.md`; the schema itself is in `docs/erp/DB_BASELINE.md`.

- **Money and numbers are whole integers** (ADR-14): money in paise, rates x10000, quantities x1000, percentages x10000, stored as `INTEGER`. SQL can then add, compare and index them exactly, and "header total equals the sum of its lines" is an exact test. Convert with `toUnits` and `fromUnits` (`src/shared/money.js`); never use REAL or TEXT for a business number. The schema lint rejects it.
- **Standard columns** on every business table: `id`, `company_id`, `created_by`, `created_at`, `updated_by`, `updated_at`, `version`, `is_active`, `deleted_at`, `deleted_by`, `source_type`, `source_id`, `remarks` (plus `project_id`, `site_id`, `status`, `doc_no`, `doc_date` where they apply). An index on every foreign key; a unique index on `(company_id, doc_no)` for numbered documents; non-negative `CHECK` on amounts and quantities. `npm run migration:new -- <name> --table <module_table>` writes all of it.
- **Migrations** are timestamped pairs of `.up.sql` and `.down.sql`, additive and idempotent. CI applies each one, reverses it and re-applies it on a copy, and fails if the schema or the data changed. Back-fills run in batches through `runBackfill`: each batch and its ledger row commit together, so a crash resumes from the saved cursor.
- **Company scope**: business queries use `companyScope`, `findScoped` and `listScoped` (`platform/db/scope.js`). An actor with no company gets nothing, never everything; a row of another company is "not found".
- **Idempotency**: every submit, post, payment, stock and approval endpoint uses `idempotency(db, { required: true })`. The client sends an `Idempotency-Key`; a retry with the same key and body returns the stored response (`Idempotency-Replayed: true`) and does not run again; the same key with a different body is 422. Only successful responses are stored, for 24 hours.
- **Integrity checks** (`npm run erp:db-check`, the Data Health page): orphan foreign keys, duplicate business keys, header totals against lines, unbalanced journals, negative quantities, rows without a company, invalid statuses. A module registers what the schema cannot say (`integrityRegistry.register`): technical tables, company-optional tables, its status words, header and line pairs, journals. A Critical failure blocks CI. A check with nothing to look at reports "nothing to check yet", never a pass. Samples are identifiers only, never amounts.
- **Backup and restore**: `npm run db:backup` writes a copy plus a manifest of per-table checksums; `npm run db:restore` verifies, restores and proves the checksums are identical. `npm run db:rehearse` times it on 100,000 documents.
- **Test data**: `npm run erp:gen-data` builds a deterministic performance database (separate from demo seeds) and times the list queries.

## 11. Adding a module

1. Create `src/server/modules/<code>/` with `routes.js`, `controller.js`, `service.js`, `repository.js`, `validators.js` and an `index.js` exporting `{ code, name, routePrefix, ownerPart, status, tables, resources, mount }`.
2. Add it to `MODULES` in `modules/registry.js`.
3. Put its tables in migrations (`npm run migration:new -- <name> --table <module_table>`) with up and down scripts, the standard columns and indexes on every foreign key and filter column; register them in `docs/erp/DB_CHANGES.md` and run `npm run erp:db-baseline`. Declare them to the integrity registry in the module's `index.js`.
4. Guard in the service with `assertPermission`; scope every query by the actor's company, project and site.
5. Use `parseListQuery` for lists, `parse` for input, `writeAudit` and `publishEvent` for changes, `updateVersioned` for edits, `companyScope` or `listScoped` for company data, and `idempotency(db, { required: true })` on every submit, post, payment, stock and approval route.
6. Add `src/client/modules/<code>/` and call `registerModule`.
7. Add tests: success, validation, 403, cross-scope, 409, and a contract snapshot entry if it replaces a legacy route.
8. Update `docs/erp/DECISIONS.md` for any structural choice.
9. Keep SQL out of `index.js` (PACK-71, ADR-825): what the mount file runs (job handlers, event consumers, workflow, search and object adapters) is a named statement in the module's `repository.js`, called as `mountSql.get(db, 'name', ...)`; a read over a table chosen at registration uses `platform/db/records.js` (identifiers checked, values bound). Standard document routes come from `platform/http/doc-routes.js`, a list-export handler from `platform/list/export-route.js`. `tests/architecture.test.js` caps the database calls in each mount file (ceiling `{ portal: 2 }`, both false positives) and checks every named statement exists and is used.

## 12. System configuration, numbering and period control (part 01.03)

Platform libraries added: `platform/parameters` (typed parameter registry and resolving, cached store) and `platform/approvals` (a thin role-chain approval engine until the workflow engine of part 04.01). Browser and server share `src/shared/numbering.js` (formats), `src/shared/fiscal.js` (financial years and period statuses) and `src/shared/gst.js` (state codes, PAN, CIN, GSTIN check character).

- **Company settings**: one row per company (`core_company_settings`), saved with a reason, optimistic locking and an audit row that records that a PAN exists, not the number.
- **Financial years and periods**: a year creates twelve monthly periods; each period has a status per module (Open, Soft-closed, Closed). Transactional modules call `assertPeriodOpen(db, { companyId, module, date, actor })` from `modules/core/api.js` before posting; it throws 422 `PERIOD_CLOSED`, `PERIOD_SOFT_CLOSED` or `PERIOD_NOT_FOUND`. A closed period is reopened only through an approved request (Accounts Manager, then CFO).
- **Numbering**: `issueNumber(db, ctx)`, `previewNumber(db, ctx)` and `cancelNumber(db, ctx)` from `modules/core/api.js`. A gap-free series must be issued inside the caller's transaction, so a rolled-back document does not consume a number; HTTP `numbering/next` is refused for gap-free series. Counters are per series and period key (empty, the financial year or `YYYY-MM`) and advance with one `INSERT ... ON CONFLICT ... RETURNING`. Every number is logged in `core_number_issues` (ISSUED or CANCELLED, never deleted); the `sequence_gaps` integrity check proves a gap-free series has none.
- **Parameters**: modules declare definitions with `defineParameter`; values are stored per scope (system, company, project, site) with effective dates. The most specific scope in force on the date wins. A write closes the old row and keeps it as history, the past is never rewritten, and the cache is emptied on every write.
- **Holidays**: calendars per company, state or site; `isHoliday` and `isWorkingDay` (weekly off from the `core.calendar.week_off_days` parameter) are exported for scheduling modules.
- **Pages** (behind `ff.core.p0103`): Company Settings, Financial Years, Numbering, Parameters, Holidays under `/admin/...`.

## 13. Domain events, the outbox and background jobs (part 01.04)

Platform libraries added: `platform/events` (publish, catalogue, bus, masking), `platform/jobs` (job runner and scheduler) and `platform/runtime` (one bus, runner and scheduler per database, and the polling workers). Browser and server share `src/shared/cron.js`.

- **Publishing**: `publishEvent(db, {...})` inserts into `core_outbox` in the caller's transaction, so a rolled-back change leaves no event (BR-01). The envelope holds eventId, type, version, occurredAt, companyId, projectId, siteId, entity, entityId, actorId, correlationId and data. A type in the catalogue (`eventTypes.define`, mirrored to `core_event_types`) has its `data` validated against its schema and takes the catalogue version.
- **Delivery**: `bus.relayOnce()` creates one `core_inbox` row per subscribed consumer and eventId (unique, so the same event is never queued twice) and marks the outbox row published. `bus.deliverOnce()` runs due rows; a handler and the "processed" mark share one transaction. A failing handler is retried after 30 s, 1 min, 2 min and so on up to 1 h and is a dead letter after its `maxAttempts` (default 5). Handlers are synchronous so their database effects stay atomic.
- **Dead letters**: `core_inbox` rows with status DEAD. An administrator re-drives (fresh attempts) or discards (kept, with who and why); both are audited and announced as events.
- **Replay**: `bus.replay({ types, from, to, consumer, reset })` re-runs history through handlers with `ctx.replay === true`, without touching the inbox. A handler must skip notifications and calls to outside systems when `ctx.replay` is set (BR-03). The API runs it as the job `core.event_replay`.
- **Jobs**: `jobs.register(type, handler)`, `jobs.enqueue(type, params)`. A claim is one `UPDATE ... RETURNING`; progress, log lines, cancellation (`ctx.isCancelled()`), retries with back-off, and a stale-job recovery are built in. A job that exhausts its attempts raises `core.job.failed`.
- **Schedules**: `scheduler.define({ code, cron, jobType })` seeds a schedule once (an edited row is never overwritten). `tick()` advances `next_run_at` with a compare-and-swap and the job row is unique per (schedule, slot), so several instances queue a slot once. Cron is five fields in IST. A slot missed during downtime runs once.
- **Workers**: `src/server/index.js` starts the polling loops (`startWorkers`); tests drive the same functions directly.
- **Console** (behind `ff.core.p0104`): Operations monitor, Dead Letters, Jobs and Schedules under `/admin/operations/...`. The monitor refreshes every five seconds.
- **For other modules**: declare event types with `eventTypes.define`, subscribe with `runtimeOf(db).bus.subscribe(pattern, handler, { consumer })`, register job types with `runtimeOf(db).jobs.register`, and add schedules with `runtimeOf(db).scheduler.define`. Consumers must be idempotent; the inbox guards against duplicates, not against a handler writing outside its transaction.

## 14. File storage and attachments (part 01.05)

Platform libraries added: `platform/files` (storage adapter, type rules, scanners, photo metadata, signed links, linked-record registry). Module code is in `modules/core/files`; the browser side is `platform/files/upload.js` (upload logic) and `modules/core/components/Attachments.jsx` (`FileUploader`, `AttachmentList`).

- **A file belongs to a record.** A module registers each record type that takes attachments with `fileEntities.register({ entity, resolve(db, actor, id) })`; `resolve` answers `{ companyId, canView, canEdit, locked }` from that module's own rules. The file service never decides permissions itself: attach needs edit on the record, list, metadata and download need view on the record (BR-02), and a locked record (for example approved) keeps its files: a new version supersedes, nothing is removed (BR-03). `sample_document` is the first registered type.
- **Upload.** One multipart request for small files, or the resumable protocol for large ones: `POST /files/uploads` starts a session, `PUT /files/uploads/:id?offset=N` appends a chunk (a chunk that stops half way counts for nothing; ask `GET /files/uploads/:id` where to resume), `POST .../complete` finishes. Both paths end in the same checks: extension allow-list and magic-number match (executables are refused whatever their name), size limit per category, duplicate content on the same record, optional EXIF stripping, then the file is stored and a scan job is queued.
- **Scan.** The job `core.file_scan` runs every scanner (built-in test-signature scanner always; ClamAV through clamd when `CLAMAV_HOST` is set; PACK-57: `CLAMAV_HOST` is required in staging and production, and `/health/ready` fails there while clamd does not answer). `scan_status` is PENDING until it finishes; only CLEAN files can be opened (BR-01). INFECTED files are moved to `quarantine/` and never served. A scan that cannot decide is retried five times, then the file is marked ERROR and an administrator can scan it again.
- **Download.** `GET /files/:id/url` checks access and CLEAN status and returns a link signed with HMAC (`FILE_URL_SECRET`) that names the file, expiry, variant and disposition; its life is a company setting (30 to 3600 seconds). `GET /files/:id/content` (no sign-in, mounted before authentication) verifies the signature, honours byte ranges for video, sets the content type from the validated type (never the client's), `nosniff`, a restrictive CSP and `attachment` for anything a browser should not render.
- **Storage.** `createLocalStorage({ root })` keeps files outside the web root under `<storage>/files/c<company>/<year>/<month>/<uuid>`; keys are validated so nothing can leave the folder. The adapter contract (`put`, `putBuffer`, `createReadStream`, `size`, `move`, `remove`) is implemented by the local adapter and, since PACK-57 (ADR-811), by `createS3Storage` (`platform/files/s3.js`): an S3-compatible bucket (AWS S3, MinIO, Wasabi, Indian-region providers) with server-side encryption on every write, multipart upload for large drawings, sha256 metadata and presigned links. `createStorage(config, { localRoot })` (`platform/files/factory.js`) picks the adapter from `STORAGE_DRIVER` (default `local`) for every module that stores files; temporary uploads stay on the local disk. With `FILE_DELIVERY=redirect` the download route checks the application's link and redirects to a presigned link of at most 60 s. `scripts/storage_migrate.mjs` copies local objects into the bucket with checksums (runbook `docs/erp/runbooks/object-storage.md`). The contract test `tests/storage-contract.test.js` runs against both adapters (MinIO in the CI job `object-storage`).
- **Settings.** Allowed types, size limit and retention class per category and the link life are per company in `core_file_settings`; a change is a maker-checker request (System Administrator asks, IT Administrator approves).
- **Events and jobs.** `core.file.uploaded`, `core.file.available`, `core.file.quarantined`, `core.file.deleted`, `core.file_settings.changed`; jobs `core.file_scan` and `core.file_upload_cleanup` (hourly schedule).
- **For other modules**: register your record type; embed `FileUploader` and `AttachmentList` with your entity name; listen to `core.file.available` if you need to react when a scan finishes.

## 15. Calculation engine and formula registry (part 01.06)

Platform code added: `src/shared/calc.js` (the calculation language and evaluator, used by server and browser), `platform/calc` (engine, built-in formulas, unit conversion). Module code is in `modules/core/calc` (registry, test bench, shadow reports, traces, units) and `modules/core/sample-bills` (the reference record).

- **One place for arithmetic.** A business calculation is a registered formula: a short program over named inputs (`taxable = round(quantity * rate, 2)`), evaluated with exact decimals. There is no `eval`, no floating point, no loop and no access to anything outside the program. Inputs are checked against their declared type and decimal places (money 2, rate 4, quantity 3, percent 4); outputs are rounded once, by the formula's rounding policy (`half_up`, `bankers` for statutory figures, `down`, `up`).
- **Versions.** A formula has numbered versions: DRAFT (editable), SHADOW (being compared; locked), ACTIVE (in force between its effective dates), RETIRED. Once a version leaves DRAFT its calculation can never change, enforced by a database trigger (BR-02). A version becomes ACTIVE only through an approved request: the manager of the owning module, then the CFO for financial formulas (`activationChain`). Its own test cases must pass and its effective date must be today or later.
- **Using the engine.** `calcOf(db).evaluate(code, inputs, { date, version, entity, entityId, companyId, user })` returns `{ result, trace, formula }`. Without `version` the version in force on `date` is used; a document stores the versions it was calculated with and passes them back (`version`), so a newer formula never changes an approved document (BR-01). With `entity` and `entityId` the trace is kept in `core_calc_traces` for "Show calculation"; `GET /calc-traces` returns it to anyone who may view that record. `calcOf(db).convert(qty, from, to, { itemCode })` converts units.
- **Shadow mode.** A SHADOW version is evaluated beside the active one on every real calculation; the outputs are compared and stored in `core_calc_shadow_results`, but the active version always decides. The Shadow Comparison Report also runs two versions on pasted cases and on the inputs of recent real calculations.
- **Units.** `core_uoms` and `core_uom_conversions` (a factor means "1 from = factor to"). An item-specific factor beats a generic one for the same pair; conversions chain (BAG to KG with the item factor, KG to MT with the generic one) and are computed as exact fractions, rounded once.
- **Built-in formulas** (version 1, seeded ACTIVE by the system): `boq.line_amount`, `tax.gst_split`, `stock.weighted_average`, `billing.net_payable`. Their golden outputs (`golden/outputs/calc.*.json`) were captured from the plain Decimal code they replaced and the engine reproduces them exactly (`tests/calc-engine.test.js`, `npm run erp:golden`). Starting the application checks that the stored definition of each equals the code and refuses to start if it does not.
- **Pages** (behind `ff.core.p0106`): Formula Registry (list, versions, test bench, drafting, shadow, activation request, units), Shadow Comparison Report, Sample Bills (a record whose amounts come from the engine, with Show calculation) and Approvals (a stand-in inbox until the workflow engine of 04.01).
- **For other modules**: register your formulas in code like `platform/calc/builtins.js` (version 1) or through the registry; call `evaluate` from your service inside the transaction that saves the document, store the versions in the document, and never repeat the arithmetic.

## 16. Observability, logging, health and performance (part 01.07)

Platform code added: `platform/observability` (redaction, request context, log buffer, tracer, metrics, database instrumentation, objectives and alerts). `platform/http/logger.js` and `pipeline.js` use it; the bus, the job runner and the workers carry the context into background work. The browser side is `src/client/platform/observability/reporter.js`. Module code is in `modules/core/ops`.

- **Logs.** Every line is one JSON object: time, level, message, correlation ID and a pseudonymised user (`u_` and ten hex characters from an HMAC; set `LOG_PSEUDONYM_SECRET` so the mapping cannot be rebuilt from user names). Every entry passes `redact` before it is written: secret keys (password, token, cookie, salary, ...) become `[redacted]`, identifier keys (PAN, Aadhaar, GSTIN, bank account, IFSC, phone, email) keep their last four characters, document content is omitted, and the same patterns are removed from free text. Code far from a request logs through `log` (`platform/http/logger.js`).
- **Correlation.** The middleware takes `x-correlation-id` from the browser (or makes one) and keeps it in an async context, so any line written while the request runs carries it. `publishEvent` stores it in the event envelope, the bus restores it for each consumer, and `jobs.enqueue` keeps it with the job so the runner restores it too. Every error body shows the ID (BR-02); the page "Follow a correlation ID" lists the log lines, traces, events, jobs and browser reports for one ID.
- **Tracing.** A small tracer follows W3C `traceparent`: a server span per request, database spans, consumer and job spans, all under one trace. Recent traces are held in memory and can be exported as OTLP/JSON. The OpenTelemetry SDK is not installed (D-046).
- **Metrics.** Requests per route pattern (never the raw URL), status class and latency histogram in one-minute slices, database queries and slow queries (statement text with values removed), cache hit rates, queue depth, job durations. `GET /metrics` serves them in Prometheus text format to a caller with the `x-health-token` or the `core.ops.view` permission. Hourly roll-ups are saved in `core_metric_samples` so objectives survive a restart.
- **Objectives and alerts.** `core_slo_definitions` holds, per critical journey, the target latency at a percentile, the target availability and the window; the report shows availability, latency, the error budget used and the one-hour burn rate. `core_alert_rules` (error spike, objective breach, outbox backlog, dead letters, job failures, disk, database size, browser errors) are checked every minute: an alert opens once per condition, is not repeated during its cooldown, resolves itself, and is sent to the channels of the rule (email and WhatsApp). No sender is connected yet, so each alert records "not configured" (D-047). Changing an objective or a rule is maker-checker: the IT Administrator asks, the System Administrator approves (`ops_config_change`).
- **Browser reports.** `createApiClient` tells an observer about network failures and 5xx answers; the reporter also catches script errors, rejected promises and the page-load time, de-duplicates and batches them, and posts to `/api/v1/core/ops/client-events` (any signed-in user, 60 a minute). Paths lose their query strings and text is redacted on the server.
- **Page and API.** Operations Health under Administration > Operations (`/admin/operations/health`, flag `ff.core.p0107`): tiles, objectives, alerts, routes, slow queries, rules, traces with a waterfall, follow-by-ID, the stored baseline and a "force a test error" action. Roles: ITADM full, SYSADM view only. API under `/api/v1/core/ops`.
- **Baseline.** `npm run erp:perf-baseline` runs nine journeys over HTTP on a database with 20,000 documents, 20,000 bills and 100,000 events, and writes percentiles and throughput. `-- --save` stores it as `docs/erp/perf/baseline.json`; `-- --compare docs/erp/perf/baseline.json` fails when a journey is more than 25% (and 20 ms) slower. Part 30.06 compares against it.
- **For other modules**: log with `log.info({ msg, ...fields })` and never build log text from user data; add the routes of a new critical journey to `DEFAULT_SLOS` in `platform/observability/ops.js`; raise events and enqueue jobs as usual, the correlation ID follows by itself.

## 17. Integration hub and external connectors (part 01.08)

Platform code added: `platform/integrations` (vault, circuit breaker and rate limiter, provider registry, call wrapper, webhook verification). Module code is in `modules/core/connectors`. A request in `createApp` keeps its raw body for `/webhooks/` paths, because the signature covers the exact bytes.

- **One way out.** A module never calls an outside service itself. It calls `integrationsOf(db).hub.call('mail.main', 'send', { to, subject, text }, { companyId, actor, idempotencyKey })` and gets `{ ok, data, attempts, durationMs, logId }` or an `IntegrationError` with a stable `code` (`CONNECTOR_DISABLED`, `CONNECTOR_NOT_APPROVED`, `RATE_LIMITED`, `CIRCUIT_OPEN`, `TIMEOUT`, `PROVIDER_ERROR`, `SECRET_MISSING`, `INVALID_PAYLOAD`, ...). Which service answers is the connector's business: changing the provider of `mail.main` changes no module.
- **Connectors.** `core_connectors`: a code (unique across the system, the name modules use), a type (email, sms, whatsapp, gsp, bank, biometric, maps, ocr, ai, storage), a provider, an environment, settings, timeout, retries, back-off, calls per minute, breaker threshold and reset time, and log retention. Status: PENDING (created, awaiting approval, unusable), DISABLED, ENABLED.
- **Providers.** `providers.register({ type, provider, configFields, secrets, operations, health, validateConfig })`. Each type has an interface (email needs `send`); later parts register their provider for their type: communication gateway 04.07 (sms, whatsapp, email), GST 23.07 (gsp), banking and biometrics 29.02, AI gateway 28.01. Built in: `email/sandbox` (keeps messages in memory), `email/http_api`, and `http_json` for every other type. Plain `http` is accepted only for localhost outside production; production connectors cannot point at private addresses.
- **Credentials.** `VAULT_KEY` (required in staging and production) derives an AES-256-GCM key; each value has its own nonce and is bound to its connector and name, so a copied ciphertext does not open elsewhere. A new value is staged (PENDING) with the change request and becomes ACTIVE only when the request is approved; the old one is RETIRED, not deleted. Only `secrets.read`, called by the integration service, returns a value, and writes one audit row naming the keys. Everything else returns names, dates and "set". The vault key itself cannot be rotated yet (D-054).
- **Calls.** Checks connector and operation, validates the payload, takes a rate-limit slot (sliding minute, per connector), asks the circuit breaker, opens the credentials, calls the provider with a timeout, retries timeouts, network errors, 5xx, 408 and 429 with doubling back-off, and writes one redacted `core_integration_logs` row per call (attempts counted in it). A 4xx answer is not retried and does not count against the provider. After `breaker_threshold` failed calls in a row the circuit opens and calls fail at once; after the reset time one probe goes through. Opening and closing, and health changes, publish `core.connector.health_changed`. Breaker and rate state are in memory, per process (D-053).
- **Logs.** Request and response are redacted by the platform redactor, message text and body fields are replaced by "[content omitted]", and every secret value of the connector is removed wherever it appears. The user is the pseudonym of 01.07. Rows are deleted after the connector's retention by the daily job `core.integration_log_purge`; `core.connector_health` tests every switched-on connector every 15 minutes.
- **Webhooks.** `POST /api/v1/core/webhooks/:connector` (no sign-in): JSON signed with HMAC-SHA256 over `<x-timestamp>.<body>` using the connector's `webhook_secret` credential, timestamp within five minutes, `x-delivery-id` (or a hash of the signature) recorded in `core_webhook_receipts`; a replay answers 200 with `duplicate: true` and raises nothing. A verified delivery becomes the event `core.webhook.received` for the owning module. Unknown, switched-off or unconfigured connectors answer 404; a bad signature 401.
- **Approval.** Creating a connector, changing settings or limits, rotating a credential or switching on is a `connector_change` request: ITADM asks, SYSADM approves, and the CFO also for bank and GST connectors. Switching off is immediate (a safety control) and audited.
- **Pages** (behind `ff.core.p0108`): Connectors (list, test, switch off), Connector Configuration (create, state, credentials table, change request, sample message, webhook details), Integration Log (filters, redacted payload viewer, CSV). Roles: ITADM configures, SYSADM views.
- **For other modules**: register your provider, call `hub.call`, handle `IntegrationError` by code, and subscribe to `core.webhook.received` for your connector type.

## 18. Authentication, sessions and MFA (part 02.01)

Platform code added: `platform/identity` (password hashing, TOTP, signed tokens, the policy and its checks, and the request resolver). Module `modules/iam` holds the thin user store, sign-in, MFA, sessions and the security administration. Browser side: `src/client/platform/api/auth.js` and `src/client/modules/iam`.

- **Two modes.** `AUTH_MODE=dev-headers` (development and test) is unchanged. `AUTH_MODE=iam` is the real sign-in and is the only mode staging and production accept; it needs `AUTH_SECRET` (signs tokens, at least 32 characters) and, for credentials, `VAULT_KEY`. `authenticate(config, resolver)` in `platform/auth` is the one place that turns a request into `req.actor`; in sign-in mode it reads `Authorization: Bearer <access token>`.
- **Tokens.** A short-lived signed access token (default 10 minutes, claims: session ID and user ID only) and a long-lived opaque refresh token. The refresh token is stored only as a hash. In a browser it travels in an `HttpOnly; SameSite=Strict` cookie scoped to `/api/v1/iam/auth`, honoured only with the header `x-erp-csrf: 1`; native clients send `x-token-delivery: body`. Each refresh replaces the refresh token; presenting a replaced one ends the whole session (reuse detection).
- **The session is the authority.** Every request is checked against its `iam_sessions` row, so a sign-out, a forced sign-out, an idle timeout, a disabled user or a password change takes effect on the next request, not when the token runs out. Roles come from the user record at that moment, never from the token. Idle timeout, absolute timeout and the number of concurrent sessions come from the policy; the oldest session makes room for a new one.
- **Passwords.** Argon2id (19 MiB, 2 passes), a random salt, verified in constant time; an unknown user spends the same time on a decoy hash. Hashes of the old system (`pbkdf2_sha256`, `scrypt`, `sha256` salted) still verify and are replaced by Argon2id at the first successful sign-in. Policy: at least 10 characters, a common-password list (optionally the Pwned Passwords k-anonymity check), not the username, the last 5 are remembered, optional expiry; a change ends the person's other sessions.
- **Lockout and CAPTCHA.** Failures are counted per sign-in name in `iam_login_throttle`, whether or not the name exists. After the CAPTCHA threshold a signed arithmetic question is required; at the lockout threshold the name is locked for a delay that doubles with each further failure up to a limit. Every failure, including a lock, gets the same message (BR-01).
- **MFA.** TOTP (RFC 6238, a step cannot be used twice), a one-time code by text or WhatsApp through the SMS and WhatsApp connectors of the integration hub, and ten single-use backup codes. A role in the policy list (default SYSADM, ITADM, CFO, DIR) cannot finish signing in without one: with no factor it is sent to set one up and signs in when the first code is confirmed. A remembered device (up to 30 days) skips the second step, but not for those roles unless the policy allows it. The TOTP seed is encrypted with the vault of 01.08.
- **Alerts.** A sign-in from a new device, a new country (from the `x-geo-country` header a proxy sets) or too far too soon is recorded as a `suspicious` login event, raises `iam.login.suspicious` and emails the person through the `mail.main` connector (named in the policy).
- **Field mode.** A remembered device can have a PIN (4 to 8 digits, hashed); `POST /iam/auth/pin-unlock` opens a session with the device token and the PIN. Five wrong PINs remove it. Never for roles that need a second step.
- **Policy.** `iam_auth_policy` per company over the defaults in `platform/identity/policy.js`. A change is a maker-checker request (`auth_policy_change`): the IT Administrator asks and the System Administrator approves, or the reverse; it is audited and shown in the change history.
- **Pages** (behind `ff.iam.p0201`, English and Hindi on the sign-in screen): Sign-in (shown by the shell before anything else), Security & MFA, My Sessions & Devices, Authentication Policy, Login History (with active sessions and users). Roles: everyone signed in manages their own account; ITADM and SYSADM view and administer.
- **For other modules**: nothing changes in how a route is written; `req.actor` has the same shape plus `userId`, `sessionId` and `authMethod`. Listen to `iam.login.suspicious`, `iam.account.locked` and `iam.session.revoked` for security alerts and the audit trail of 02.06.

## 19. Organisation hierarchy (part 02.02)

The organisation is the backbone that permissions (02.04), workflow routing (04.02), costing (06.05), geo-attendance (07.05) and the project module (10.01) hang on. It lives in module `iam` (`modules/iam/org/`), behind `ff.iam.p0202`, under `/api/v1/iam/org`.

- **Tables.** `org_companies`, `org_branches` (regions and branches), `org_departments` (divisions and departments, any depth), `org_designations`, `org_projects`, `org_sites` (with the geofence), `org_locations`, `org_cost_centres` (cost and profit, hierarchical, mapped to a department, project or site) and `org_assignments` (who held a role, from when to when). Codes are unique within the parent; a project belongs to one company and a site to one project (BR-01). Company 1 is seeded because earlier parts already store data against it.
- **One description, eight lists.** `org/entities.js` says what each entity is (table, fields, filters, sorts, what blocks its deactivation); the validators, the generic list, create, update and deactivate in `org/service.js` and the routes are driven by it. Every write is one transaction with the audit row and the outbox event.
- **Approval-controlled actions.** A new project or site, and an inactive site, become active only through request type `org_activation` (project director, then project control; the requester cannot decide). A geofence change on a site that is not a draft goes through `org_geofence_change` (system administrator; reason mandatory). A direct edit of those is refused with an explanation, so no route, import or job bypasses the chain. A draft site takes its geofence directly.
- **Geofence.** `src/shared/geo.js` (re-exported by `platform/org`) holds the arithmetic for the server and the browser editor alike: circle radius 25 m to 5 km, polygons closed and not self-crossing, and a point test with an edge tolerance (default 10 m, at most 100 m). `POST /sites/:id/geofence/test` and `POST /geofence/test` (an unsaved shape from the editor) answer it.
- **Effective-dated assignments.** The department head, project manager and site in-charge change with an effective date. A date of today or earlier takes effect at once and closes the previous holder's row; a later date waits and the daily job `iam.org_effective_apply` applies it. The current holder is mirrored on the entity row for fast reads; `GET /:entity/:id/history` returns the assignments and the audit trail.
- **Deactivation blockers (BR-03).** `platform/org` offers `orgBlockers.register(entity, name, fn)`; attendance, stock, billing and the rest will register the open records that stop a site or project from being deactivated. Deactivation is refused with every blocker listed. The built-in blockers are active users, cost centres, holiday calendars and open approval requests.
- **Scope and masking.** Every query carries the company condition (a row of another company is "not found"); the system administrator alone lists every company. The PAN of a company is masked for everyone without `org.company.manage`.
- **Pages** (permission `org.view`): Organisation (companies, branches and regions, departments, designations, locations), Projects & Sites (list, project and site object pages with geofence editor, approvals and timeline), Organisation Chart (search, move with undo, print), Cost & Profit Centres (list and hierarchy), and the shell's project and site switcher.
- **For other modules**: call `GET /iam/org/context` for what the person may pick, and react to `iam.<entity>.created|updated|deactivated|activated`, `iam.project.activated`, `iam.site.activated`, `iam.site.geofence_changed` and the `*.head_changed`, `*.manager_changed` and `*.in_charge_changed` events.

## 20. User management and the onboarding state (part 02.03)

Module `iam` (`modules/iam/usermgmt/`), behind `ff.iam.p0203`, under `/api/v1/iam/users`, `PATCH /api/v1/iam/me` and the public `/api/v1/iam/invitations/:token`.

- **Two statuses, one place.** `iam_users.status` stays "may this person sign in" (02.01 reads it everywhere). The person's state in the process, `lifecycle` (Invited, Onboarding, Active, Suspended, Deactivated), lives in `iam_user_profiles` (one row per user, with language, type, employee link, department, home project, photo and signature file, preferences). `setLifecycle` is the only function that changes it and it moves `status` with it.
- **Invitation flow.** An administrator creates the person (Invited: no password, cannot sign in) and sends an invitation by email, text or WhatsApp through the integration hub. Only the hash of the token is stored; a new send replaces the old link, at most five in 24 hours and one per 30 seconds; a link works once and for seven days; a daily job marks unused ones expired. The person sets a password on `/accept-invite` and becomes Onboarding (no role) or Active (a role was already approved). Development and test show the link to the administrator; production never does.
- **Restricted onboarding state.** A signed-in person with no approved role is flagged `actor.onboarding`; `platform/http/onboarding.js` answers 403 `ONBOARDING_RESTRICTED` for every route except their own profile, sessions and devices, a password change, the session summary, the feature-flag lookup and the document service. The gate runs before any route, so a module added later is closed to them without anyone remembering to close it; a test walks every route in the OpenAPI document to prove it.
- **Roles until 02.04.** Granting is a request type `user_role_assignment` through the interim approval engine (SYSADM; a privileged role, one that policy puts behind MFA, needs SYSADM then ITADM; a system administrator asking cannot approve their own request, so the chain is ITADM, plus DIR for a privileged role). The approved request is applied in the approver's transaction, so the roles work on the person's very next request. Taking a role away only lowers access, so it is direct and audited. `iam_role_grants` keeps who was given or lost what.
- **Deactivation (BR-02).** `GET /users/:id/deactivation-check` lists approval requests the person raised, approval steps only they can decide, organisation roles (department head, project manager, site in-charge) and anything other modules register with `userBlockers` (`platform/identity`). Handing items to a successor moves the requests (`approvals.reassignRequester`) and the organisation roles (`orgService.reassignHoldings`) in the same transaction; a step nobody else can decide blocks until another person holds the role. Sessions end at once (the session row is checked on every request), roles are taken away, history stays. The last active system administrator and one's own account cannot be suspended or deactivated.
- **One account per person (BR-01, FR-07).** Email, mobile (stored as +91XXXXXXXXXX), username and employee code are unique; a duplicate is refused with who has the account and, for a deactivated person, an instruction to reactivate. An account of another company is refused without saying whose.
- **Import.** CSV through `POST /users/import?mode=validate|commit` (up to 2,000 rows); row-level errors; a commit with any wrong row writes nothing unless `skipInvalid=true`. The Excel engine of 04.13 will replace the CSV adapter.
- **Employee link.** `employee_code` is stored and unique; `employee_id` stays empty until the employee master of 07.01 exists.
- **Pages.** Users (`iam.user.view`: filters, saved views, columns, bulk invite and suspend, CSV export, invite and import dialogs, and a page per person with details, assignments, sessions, login history, approvals and timeline), My Profile, the welcome page for a person in onboarding, and the invitation page (`/accept-invite`).
- **Events.** `iam.user.created|updated|invited|activated|suspended|reactivated|deactivated|roles_changed|profile_updated|imported`.

## 21. Role and permission engine (part 02.04)

One engine decides what a person may do: `platform/authz` (the engine, the registries and the role templates) and `modules/iam/access/` (roles, assignments, the explainer and the legacy comparison, behind `ff.iam.p0204`).

- **Computed per request.** The authenticate step gives every actor its grants (`actor.grants`): for each permission, what the roles it holds allow and deny and for which part of the company. Results are cached per person for 30 seconds; an assignment, a role change or a mask change clears the cache of the instance that made it at once, and any other instance catches up within the 30 seconds (the 60 second limit of BR-03).
- **RBAC plus scope.** A role is held company-wide or for a branch, department, project, site or the person's own records, from a date to a date. `hasPermission`, `assertPermission` and `requirePermission` mean "held for the whole company": a role granted for one project never opens a route that does not look at the record. Code that limits its answer to the scope asks `hasPermissionAnywhere`, then `authz.scopeFilter(actor, permission, columns)` for lists and `authz.check(actor, permission, resource)` for one record. A record with no project or site is company-level, so a scoped grant does not reach it. Today the organisation projects, sites and cost centres and the sample documents are scoped; each new module adds its own records the same way.
- **Rules.** Deny by default; an explicit deny in any role held overrides every allow; grants within a scope are a union; a record marked public, internal, confidential or restricted is refused to a role whose clearance is lower (FR-09); a manager sees the records of people in the departments they head when the entity registers for it and the parameter `iam.hierarchy.reportees_<entity>` allows it (FR-08).
- **Roles.** The 44 templates of the role catalogue (the 23 owner roles, 17 supporting roles and 4 external roles) are code in `templates.js` and are seeded into `iam_roles` as locked system roles at start-up (a hash says when a template changed). An administrator clones one into a custom role: it starts as a draft with the template's grants and masks; what it grants, its masks, clearance and activation or retirement change only through request type `iam_role_change` (the IT administrator, and the director if the role holds a sensitive permission). A role is retired only when nobody holds it.
- **Assignments.** Request type `iam_assignment` (`access/chains.js`): an ordinary role needs the system administrator; a privileged role then the IT administrator or the director; a finance approver or the Super Admin role needs the director; a system administrator asking cannot approve their own request. Ending an assignment lowers access, so it is immediate and audited. Roles stored on the user (part 02.03) remain company-wide implicit assignments; the engine reads both.
- **Registry.** `permissionRegistry` (key, module, entity, action, sensitive, description), `fieldRegistry` (sensitive fields and their partial format), `recordResolvers` (what the explainer can test a permission against) and `hierarchyRegistry`. Modules declare theirs when they load; `iam_permissions` is seeded from them.
- **Field masks.** `authz.mask(actor, entity, record)` hides or partly shows each sensitive field by the roles held, the most open rule winning, else the field's own default. The mobile number of a user and the PAN of a company now use it; the salary and bank account of the employee master are declared for part 07.01.
- **Explainer and comparison.** `GET /iam/effective` gives every permission with allowed or refused, the reason and the roles that grant or deny it, for a person and optionally a record. `GET /iam/legacy-comparison` compares each user's access under the frozen nine-role table (`platform/authz/legacy.js`) with what the engine computes from the same roles, classing every difference; both lost and gained must be empty.
- **Pages** (permission `iam.role.view` or `iam.assignment.view`): Roles (list, compare two, clone), Role (permission matrix by module, field masks, people holding it, approvals), Assignments (list, assign form with a scope picker, end), Effective Permissions, Legacy Access Comparison. Browser helpers: `useCan()`, `<Can permission record>` and `menuFor` (`client/platform/access`).
- **Events.** `iam.role.created|changed`, `iam.assignment.created|ended`.

## 22. Segregation of duties, privileged access and access reviews (part 02.05)

`platform/sod` is the rule engine: `rules.js` holds the ten standard rules (SOD-01 to SOD-10, seeded per company into `iam_sod_rules`, then owned by the company); `index.js` answers `assertAssignable` (the preventive check before a role is given), `guardAction` and `record` (the check and the ledger of what a person did to a document), `scanUser` and `scanCompany` (the detective check) and `attempt` (keeps a blocked attempt on record after its transaction rolls back). `modules/iam/privileged` holds the module code: `sod.js` (rules, violations, remediation, dormant accounts), `elevation.js` (time-boxed elevated access and its request log), `reviews.js` (campaigns, reviewer decisions, closing), `routes.js`, `validators.js`. Everything is behind feature flag `ff.iam.p0205`.

- **Rules.** A rule is two lists of patterns and a scope: the person (permissions held), the document, the vendor, the period or the project; severity is block, warn or detect, with an optional amount condition. A change to a rule is request type `iam_sod_rule_change`, step `AUD|DIR`, applied in the approver's transaction.
- **Preventive.** Asking for a role (`iam_assignment`, `user_role_assignment`) or an elevation, and building a role, are checked against the permission rules and refused with a message naming the rule and the roles on each side; a warning comes back as `sodWarnings`. The check is repeated at approval. The approval engine itself is the first guarded action: the person who raised a request cannot approve it (SOD-01), and the refusal is recorded as a blocked violation.
- **Detective.** `iam_sod_violations` holds standing conflicts (one open row per rule and person, closed when the conflict goes), warned, detected and blocked transactions. A daily job and "Scan now" refresh it. The auditor or director accepts a risk with a reason; the system administrator takes a role away; both end in an audited change.
- **Elevation.** `iam_elevations`: a request with a reason and up to `iam.elevation.max_hours` hours, approved by the requester's manager (the head of their department), then the IT administrator, and the chief financial officer for a financial role. The permission engine reads an active elevation like an assignment and never caches past its start or end, so access ends at the end time. `iam_elevation_log` records every request made while elevated, with the correlation ID the audit trail now carries.
- **Reviews.** `iam_access_campaigns` (privileged roles, a department or everything), one `iam_access_reviews` per reviewer (department head; the director for a person's own access) and a line per role held. Closing needs every line decided, then applies the revokes and re-checks the people affected.
- **Dormant accounts.** No sign-in for `iam.dormant.days` days: reported, or suspended where `iam.dormant.action` says so; the last active system administrator is never suspended.
- **Pages.** SoD Rules (list, rule, propose, test against a person), SoD Violations (report, remediate, dormant accounts), Request Elevated Access, Elevation Approvals, Access Reviews (campaigns) and My Access Review (reviewer worklist, bulk certify or revoke).
- **Events.** `iam.sod.violation_detected|rule_changed`, `iam.elevation.requested|started|ended|revoked`, `iam.review.started|closed`, `iam.account.dormant_suspended`. Jobs: `iam.elevation_expiry` (every five minutes), `iam.sod_scan` (daily).

## 23. Audit trail engine and security event log (part 02.06)

`platform/audit` is the audit service: `writeAudit` (and `record`, the call every module uses) writes the row and its chain companion in the caller's transaction; `diff.js` computes the field-level changes and masks sensitive fields; `chain.js` chains rows, backfills the log written before this part, verifies the chain and seals months; `security.js` writes security events and taps the domain events. `modules/core/audit` holds the viewer API, the nightly jobs and the export log. Everything the part adds is behind feature flag `ff.iam.p0206`.

- **Tables.** `core_audit_log` is unchanged. `core_audit_chain` holds, per audit row, the sequence number, company, person, address and device, the field changes and the hash with the previous hash. `core_security_events`, `core_audit_verifications` (every check) and `core_audit_segments` (sealed months). Triggers refuse UPDATE and DELETE on all four (BR-01).
- **Chain.** Each hash is SHA-256 over the row, its chain fields and the previous hash. `verifyChain` finds a changed row, a removed row, a row inserted outside the service and removed triggers. `core.audit_verify` runs it nightly; a break is a critical security event and the domain event `core.audit.tamper_detected`, once for each new break.
- **Where from.** The request pipeline puts the company, person, address and device in the ambient context, so every audit row and security event carries them without each caller passing them.
- **Security events.** Login failures, MFA and PIN failures, refused requests (403), sensitive exports, and, through `publishEvent`, successful and suspicious sign-ins, lockouts, token reuse, password and MFA changes, permission changes, role and assignment changes, SoD rule changes and violations, elevation, access reviews, dormant suspensions and audit tampering, each with a severity.
- **Export and print.** `POST /core/audit/export-log`: who exported or printed what, the format, the rows and the filters, in the audit trail (and a security event when sensitive). The browser reports every CSV export and every print.
- **Retention and legacy.** `core.audit_seal` seals each finished month; sealed months are listed and exportable as NDJSON against their closing hash and are never deleted. Old audit rows are chained in order at start-up; old sign-in failures are copied into the security log once each.
- **API** (under `/api/v1/core`): `GET /audit` (entity, id, user, action, from, to, q), `/audit/history`, `/audit/entities`, `/audit/verification`, `POST /audit/verify`, `/audit/segments`, `/audit/segments/{period}/export`, `GET /security-events`. Permissions: `core.audit.view` and `core.audit.verify` (auditor), `core.security.view` (system administrator, IT administrator, auditor); a person who may view a kind of record may read its history.
- **Pages.** Audit Explorer (filters, record timeline, chain status, verify now, export) and Security Events (severity tiles and filters, alert banner, export); `RecordHistory` (`client/platform/audit`) for every Object Page.

## 24. Secure request pipeline, route registry, secrets and security headers (part 02.07)

`platform/security` is the security baseline every module inherits: `routes.js` (lists the application's routes), `route-policy.js` (the declarations), `policy.js` (matching and the Authorise stage), `registry.js` and `probe.js` (the start-up check, the snapshot and the self-test), `headers.js` (security headers, CORS, CSRF), `limits.js` (rate limits), `settings.js` (the settings and their defaults), `export.js` and `csv.js` (export controls), `rooms.js` (real-time rooms), `actAs.js` (work done for a person), `middleware.js` (authorise, validate, audit), `rotate.js` (vault key rotation) and `handlers.js` (approved changes). Module code is `modules/core/security`. The central permission check, the registry and settings pages and the export controls are behind feature flag `ff.iam.p0207`.

- **The pipeline.** Correlation id and trace, then security headers, request log, the CORS allow-list, the cookie-session CSRF guard and the per-address rate limit; then Authenticate (02.01, 02.04); then the Authorise stage (the route's declared permission) and the per-person rate limit; then validation in the route, the service (permission with scope, transaction, audit, event) and the error envelope. `authorise`, `validate` and `audit` are middleware a route can name directly.
- **Route registry.** `route-policy.js` has a line for each of the routes: method, path, guard (permission, self, record, public, infra), permission, validation schema, scope, rate class, audited. At start-up the application lists its routes and compares them with the policy; undeclared routes stop a staging or production start (BR-01), and `npm run erp:route-check` (in the regression and CI) fails on an undeclared route, a stale line or an unknown permission. The snapshot is `core_route_registry`, with the last self-test result of each route.
- **Self-test.** Every non-public route is called with no sign-in (401) and with a person who holds no permission (403 for a permission route). The result is stored and shown on the Route Registry page.
- **Headers.** A content security policy (scripts from this application only, no framing, no plug-ins), HSTS on secure connections, X-Frame-Options, Referrer-Policy, Permissions-Policy, nosniff, cross-origin policies, and `no-store` for API answers; values come from the security settings.
- **CORS and CSRF.** Only the application's own origin, `APP_URL` and the listed origins; a foreign origin gets no CORS headers and cannot change data (403 CORS_FORBIDDEN); a data-changing request with the session cookie and no token needs `x-erp-csrf` (403 CSRF).
- **Rate limits.** Classes auth, otp, export, write, read and webhook, per address and per person, from the settings; 429 with Retry-After, and the first refusal in a window is a security event.
- **Settings.** `core_security_settings` holds overrides to the built-in values; a change is request type `security_settings_change` (ITADM asks, SYSADM or DIR approves), is validated (a policy that allows inline scripts is refused), is audited with the diff and shown as change history.
- **Secrets.** Only in the environment; the application will not start in staging or production without the required ones; the settings page shows whether each is set and never its value; `docs/erp/SECRETS.md` has the rotation procedures and `npm run erp:rotate-vault-key` re-encrypts the stored credentials under a new key.
- **Export controls.** `iam.user.export`, a row limit (`core.export.max_rows`), formula neutralisation, an approval above the threshold (request type `bulk_personal_export`, HRMGR or DIR, used once), the audit trail and the security log.
- **Rooms and background work.** The room guard checks the permission on join and for every member on every event; `actAs` runs work for a person with that person's grants, and only while they can sign in.
- **CI gates.** Lint and types, tests, route check, schema checks, secret scan, `npm audit`, dependency review on pull requests, CodeQL and a container scan that starts when a Dockerfile exists; the pull request template carries the secure coding checklist; `docs/erp/THREAT_MODEL.md` is the threat model.
- **Pages.** Route Registry (summary, filters, protection, last test, run the self-test) and Security Settings (rate limits, headers, CORS, export threshold, secrets, pending request, change history, JSON export and import).
- **Events.** `core.security.settings_changed`, `core.export.completed`.

## 25. Design tokens, themes, typography and iconography (part 03.01)

The design system's source is `src/shared/design`: `design-tokens.json` (colours of the three themes, chart palette, typography, spacing, radius, elevation, density, breakpoints, layout, motion, layers, status semantics), `icon-registry.json`, `build.js` (CSS and Tailwind preset from the JSON), `contrast.js` (WCAG ratios and the text pairs checked) and `status.js` (status to tone). `scripts/build_tokens.mjs` writes `src/client/design-tokens.css` and `tailwind.preset.js`; `scripts/build_icons.mjs` writes the icon map; both have a `--check` mode in the regression. Module `modules/ui` (server) holds each person's screen preferences and the style guide API; `src/client/modules/ui` the Appearance panel, the style guide page and the preferences sync; `src/client/platform/design` the `Icon` and `StatusBadge` components and the appearance helpers. Behind feature flag `ff.ui.p0301`.

- **Themes and density.** `<html data-theme>` (light, dark, high-contrast) and `<html data-density>` (comfortable, compact) switch the variables; controls, table rows, cell padding and table text follow the density. A first visit follows the device (`prefers-color-scheme`, `prefers-contrast`). `lang="hi"` switches the sans family to Devanagari.
- **Preferences.** `GET /api/v1/ui/preferences` and `PATCH` (theme, density, language, start page, table settings; optimistic version; audited; event `ui.preferences.changed`). Each person reads and changes only their own row; the shell applies them after sign-in and saves a change made from the theme menu or the Appearance panel.
- **Typography.** IBM Plex Sans, Plex Sans Devanagari and Plex Mono from the @fontsource packages, served by the application (fonts are never inlined, so the CSP keeps `font-src 'self'`).
- **Icons.** `<Icon name="erp.action.approve" />`: the registry key decides the glyph (Lucide outline set, construction glyphs drawn originally on the same 24 px grid and 1.75 px stroke).
- **Status.** `StatusBadge` and the tone classes give Draft neutral, Submitted and In review info, Approved and Completed success, Returned and At risk warning, Rejected, Overdue and Critical error, Cancelled muted, always with an icon and the word.
- **Rules.** The lint rule `erp/no-hardcoded-color` refuses colour values in client code; a test refuses them in the stylesheet; the token build refuses a text pair below WCAG AA (all 135 pass; the high-contrast theme meets AAA).
- **Pages.** Design System (`/admin/design-system`: theme previews, contrast report, colours, chart palette, status, typography, density, spacing, radius, elevation, motion, layers, icons; listed for `ui.styleguide.view`, open to every signed-in person outside production) and Appearance in My Profile.

## 26. Form components and the data-entry framework (part 03.02)

The browser side is `src/client/platform/forms`: field components (`fields.jsx`: text, number, quantity, currency, percentage, select, multi-select, checkbox, radio, switch, time, textarea, restricted rich text; `DateField.jsx`: dates and ranges with the holidays of the place; `LookupField.jsx`: the server-searched combobox; `capture.jsx`: signature, GPS, photo, QR/barcode and files), `LineGrid.jsx` with its pure rules in `grid.js`, layout (`layout.jsx`: sections in 1-3 columns, collapsible groups, the sticky action bar, the error summary, the draft banner and the duplicate warning), `useForm` (values and errors by path, server errors mapped to fields), `useDraft` (autosave), the unsaved-changes guard (`guard.js`, called by the shell and `navigateTo`), context auto-fill (`context.js`), `MetaField` (a field from a definition) and the form-page registry for My Drafts. Shared rules are in `src/shared/forms` (number entry with Indian and international grouping, paste from spreadsheets, the reference form's definition and schema). The server side is in `modules/ui` (drafts, form definitions, duplicate-check and create-from endpoints, the reference request), `platform/lookups` and `platform/forms` (registries filled by the owning modules: `modules/iam/forms.js`, `modules/core/forms.js`). Behind feature flag `ff.ui.p0302`.

- **Drafts.** `GET/PUT/DELETE /api/v1/ui/drafts/:formCode/:entityId?`, `GET /ui/drafts` and `POST /ui/drafts/discard`: one live draft per person, company, form and record; optimistic version; 256 KB at most; discard audited (ADR-116).
- **Lookups.** `GET /api/v1/iam/lookups/{projects,sites,cost-centres,departments,users}` and `/api/v1/core/lookups/uoms` (ADR-117); a 100,000-row master answers in well under 300 ms.
- **Hooks.** `POST /ui/duplicate-check/:name` (people, projects, sample requests) and `GET /ui/create-from/:target?source=&id=` (a request from a sample document); `GET /ui/forms/:code` and `/ui/form-registry`; `GET /core/holidays?from=&to=` for the date picker.
- **Reference form.** `/api/v1/ui/sample-requests` (list, create, read, update with version, submit numbered by `SAMPLE_MR`, cancel keeping the number): references checked against each other and the data scope, amounts from `boq.line_amount`, client totals compared (ADR-118), the draft consumed on save, row-level attachments (`sample_request_line`), events `ui.sample_request.{created,updated,submitted,cancelled}`.
- **Pages.** Form Components (`/admin/design-system/forms`), My Drafts (`/account/drafts`), Sample Material Requests (`/admin/sample-requests`, also started from a sample document).

## 27. Data table and List Report (part 03.03)

`platform/list` holds the List Report contract on the server: `defineList` (a register's columns), `parseListRequest` (search, sort, page sizes 25-200, `filter[key]=v` and `filter[key][op]=v` with the operators eq, ne, in, gte, lte, between, contains, empty and notempty, checked per column type), `whereOf` (every value bound), `runList` (the page, the count and the totals of the numeric columns over the whole filtered set), `countList` and `queryOf` (an export job replays the request). `platform/export` writes CSV (BOM, quoted, formulas inert), XLSX (a zip of XML parts from Node's zlib; numbers as numbers, money in Indian grouping, frozen header) and PDF (landscape A4, Helvetica, a header on every page), each with a generated-by/at and filters footer. The browser side is `src/client/platform/list`: `ListReport.jsx` (filter bar with status chips, "My records", date presets including last FY and an advanced builder; saved views; column chooser kept per person; sticky header, frozen first column, column resize by drag or arrow keys, windowed rows for long pages; selection with the page's bulk actions and a result summary; server exports; row links that open in a new tab; a row actions menu; cards under 768 px; totals row; empty, error and no-permission states) and `state.js` (its pure rules). Behind feature flag `ff.ui.p0303`.

- **API.** `GET /api/v1/ui/lists/:code` (columns, operators; masked columns cannot be sorted or filtered), `GET|POST|PATCH|DELETE /api/v1/ui/saved-views` (personal, or shared with roles and projects by those with `ui.view.share`; one default per person and list; audited), `GET /api/v1/ui/exports` and `/exports/:id/download` (the requester's background exports, kept 7 days, job `ui.export`, daily purge), the register's `GET /<resource>/export?format=xlsx|csv|pdf&<same query>` (direct below `core.export.max_rows`, else 202 and a job) and `POST /<resource>/bulk`.
- **Reference register.** Sample Material Requests (`ui.sample_requests`) runs on the component: totals of items and value over the whole filtered set, bulk submit and cancel, exports. The request total is a commercial field (`ui_sample_request.total`): shown to PM, PD, PCMGR, ACCMGR, CFO, DIR and SUPADM, masked for others (a system administrator sees "•••") in rows, totals and exports.
- **Pages.** List Report documentation (`/admin/design-system/lists`), My Exports (`/account/exports`) and the register itself (`/admin/sample-requests`).

## 28. Object Page, approval panel, attachments, timeline and feedback states (part 03.04)

`platform/objects` (server) is the registry of record types the Object Page shows; `modules/ui/objects.js` holds the shared services (discussion, timeline, required documents, related records, versions and comparison, reason codes, approvals view, print) and `modules/ui/sample-request-object.js` registers the reference record: who may see it, `allowedActionsOf` (status, ownership, approval step and required documents), its snapshot and masks, its print and the approval handler. The browser side is `src/client/platform/object` (`ObjectPage.jsx`: sticky header with number, chips, key figures, owner and dates, the buttons from the server, ARIA tabs Details, Lines, Attachments, Approvals, Timeline, Discussion, Related and Amendments; `panels.jsx`: the approval panel with its steps, clock and history, the attachment panel with the required-document checklist, the timeline, the discussion, related records and the comparison) and `src/client/platform/feedback` (toasts, banner, offline banner, the confirmation dialog with a reason-code picker, the progress dialog, and the standard states skeleton, empty, error with correlation ID and no permission, which `QueryState` of every page now draws). Behind feature flag `ff.ui.p0304`.

- **Contract.** `GET /api/v1/ui/sample-requests/:id` returns the record (masked for the viewer), `allowedActions`, `approval` and `counts`; the actions are `POST .../submit`, `.../cancel` (reason code and words), `.../decision` (approve, return, reject) and print through `/ui/objects/:type/:id/print`.
- **Approval.** Submit numbers the request once (an amendment keeps its number), keeps a snapshot (version 1 is the original) and raises an approval in the engine of 01.03: ACCMGR, then CFO from ₹5,00,000. The approver cannot approve until the required document (the signed indent) is attached and virus-scanned clean; nobody approves their own request; a return reopens the request as a draft, a rejection cancels it, both in the decision's transaction (ADR-125). The clock of the open step is the parameter `ui.approval.sla_hours`.
- **Documents.** `ui_required_documents` says what a document type needs and at which step; `ui_record_documents` links the files of the record to those items.
- **Timeline and discussion.** The record's audit entries, the approval decisions and the comments merge newest first; the audit values are masked for the viewer. Comments mention people with @username (event `ui.comment.created`).
- **Pages.** The request opens on the Object Page (`/admin/sample-requests?open=`), Edit opens the form, and the documentation page (`/admin/design-system/object-page`) shows every feedback component working.

## 29. Application shell, navigation registry and context switcher (part 03.05)

`modules/ui/shell.js` (server) holds the navigation registry service, favourites, recent records, the remembered working context and the launchpad; the registry lives in `ui_navigation_entries` and is filtered per person by permission (held for any project or site) and feature flag. The browser side is `src/client/platform/shell`: `AppShell.jsx` (header, sidebar, breadcrumbs, route guard, keyboard), `ShellParts.jsx` (sidebar, quick create, bell, account menu, favourite toggle), `ContextSwitcher.jsx`, `CommandPalette.jsx`, `nav.js` (pure rules: breadcrumbs, titles, guard, search, shortcuts) and `api.js` (hooks). Pages: Home (launchpad), Navigation Registry (administration) and the Technical Console landing page. Behind feature flag `ff.ui.p0305`; with it OFF the old top bar is drawn.

- **Menu.** `GET /api/v1/ui/navigation` returns the groups and pages the person may open, the quick-create entries and the denied entries with their reason (permission or flag). The sidebar shows the business groups; the account pages and the Technical Console are separate sections (BR-03).
- **Guard.** Before a page draws, the shell checks the registry: no permission shows the no-permission state naming the right, a flag that is OFF says so, a page that needs a project or site asks for one. The API behind a page still answers 403 on its own.
- **Context.** `GET /ui/context-options` lists the company, projects and sites in the person's scope with the remembered choice; `PUT /ui/context` validates a choice against that scope. Forms read the choice as defaults and the register list narrows by it.
- **Favourites and recent.** `/ui/favourites` (pages and records, own, ordered) and `/ui/recent` (records opened, newest first, only those the person can still open) feed the launchpad and the search palette.
- **Registry changes.** A change is a request in the 01.03 approval engine (type `ui_nav_change`, approved by another system administrator) applied at the version it was raised on, audited, with history, export and import (which only raises requests).
- **Keyboard.** Ctrl/Cmd+K opens the go-to palette, `g` then a letter opens the page that owns the letter, `?` lists them; a skip link leads to the content.

## 30. Responsive layouts, installable app and device capabilities (part 03.06)

The shell of 03.05 now follows the width of the screen: a bottom navigation on a phone (Home, My Work, Scan, Messages when it exists, More), a rail that opens on demand on a tablet, the full sidebar on a computer, and boxes become full-screen sheets on a phone (`src/client/platform/shell`, `data-layout` on `.app-shell`, breakpoints in `src/shared/device/breakpoints.js`). Behind feature flag `ff.ui.p0306`.

- **Device layer** (`src/client/platform/device`): `camera.js` (a photo made smaller to the company's limit with the original EXIF segment put back, orientation set upright), `exif.js` (read and keep the time and position a camera wrote), `location.js` (one reading, accuracy, hints), `CodeScanner.jsx` (camera, photo, typing, scanner gun), `haptics.js`, `push.js`, `lowBandwidth.js`, `gestures.js` (swipe, pull to refresh), `syncQueue.js`, `pwa.js` and `PwaBanners.jsx` (service worker, install and update notices).
- **Installable app:** `public/manifest.webmanifest` and icons made by `scripts/build_pwa_assets.mjs`; `src/client/sw.js` becomes `dist/sw.js` with the build's id and file list (vite.config.js); the server asks for the worker and the manifest afresh (no-cache); `scripts/pwa_check.mjs` runs in the regression after the build.
- **Server:** `modules/ui/device.js` (camera limits from the parameters `ui.device.image_max_px`, `image_quality`, `low_bandwidth_image_px`, `low_bandwidth_quality`; push subscriptions of the person's own browsers; a test notification; the QR resolver), `platform/push` (Web Push with node:crypto) and `platform/qr` (the resolver registry each module registers its codes with).
- **Pages:** Field Home (`/field`, the landing page of people whose roles are all site roles; quick actions come from `ui_field_tiles` through the navigation registry) and Scan (`/field/scan`).

## 31. Dashboard and widget framework, My Work (part 03.07)

Dashboards are lists of widgets, each widget draws one figure, chart or list from an endpoint that applies the same permission and data scope as the list behind it. Behind feature flag `ff.ui.p0307`.

- **Widget registry:** `ui_widgets` holds what a widget is (code, owning module, titles, type, data endpoint, permission key, default size, refresh seconds, drill route); the owning module registers the provider in code with `platform/widgets` (`widgetRegistry.register({ code, provider })`). A row without a provider is not offered. `workSources` is the registry the task, message and attendance services will register with (04.08, 05.01, 07.05), so My Work needs no change when they arrive.
- **Server** (`modules/ui/widgets.js`, `widget-providers.js`, `routes.js`): `GET /ui/widgets` (the catalogue the person's role allows), `GET /ui/widgets/:code/data` (the one dispatcher; filters `from`, `to`, `projectId`, `siteId`, widget `params`), `GET /ui/dashboards`, `GET /ui/dashboards/:code` (the person's own copy, else the default of their role, else the standard layout; widgets the role may not use are left out and counted), `PUT/DELETE /ui/dashboards/:code/personal`, and for administrators `GET/POST /ui/dashboards/:code/role-defaults` and `GET /ui/dashboards/:code/history`. The 23 widgets read the register of sample requests, the approval engine (`awaiting(actor)`), the organisation tables, holidays and the shell's quick actions inside the person's scope with bound SQL parameters; values are masked by the same mask rule as the list; a result with nothing in it is an empty state, never a placeholder. The timeliness gauge compares approvals decided within the allowed time against the parameter `ui.widget.timeliness_target`.
- **Layouts and defaults:** `ui_dashboards` holds the standard layouts (no company), the default of a role (company) and a person's own copy (company and user). A person's copy is saved without approval (it is theirs and audited, with a version check across devices). The default of a role is a change request (`ui_dashboard_change`, chain SYSADM, no self-approval, a version check when approved) that writes the layout, the audit entry with the reason and the event `ui.dashboard.changed`.
- **Client** (`src/client/platform/dashboard`, `platform/charts`): `layout.js` (pure: place, move, resize, spans by width, filter query), `Dashboard.jsx` (filter bar, widget frame with loading, empty, error with correlation ID and no-permission states, "Updated" time, refresh and drill, the grid with drag-and-drop and keyboard buttons), `DashboardView.jsx` (a dashboard for the signed-in person with Customise, Save and Reset), `WidgetBody.jsx` (one body per widget type), `charts/Chart.jsx` and `scale.js` (bar, stacked, line, area, donut, gauge, heat map and Gantt in SVG from the `--erp-chart-1..8` tokens with tooltip, legend, table fallback, CSV and PNG).
- **Drill-down:** the address of a point carries the list filters (`?filter[status][in]=DRAFT,SUBMITTED&filter[projectCode]=ALP`); the List Report reads them (`filtersFromSearch`) so the list shows the same rows and count as the widget.
- **Pages:** My Work (`/work`), Requests Overview (`/admin/sample-requests/overview`) and the Dashboard Designer (`/admin/dashboards`, permission `ui.dashboard.manage`, a Config page).

## 32. Global search and command palette (part 03.08)

Search finds records, pages and actions inside each person's rights. Behind feature flag `ff.ui.p0308`.

- **Registries** (`platform/search/registry.js`): `searchEntities.register({ type, label, permission, table, load(db, id), route, events, statuses, secretFields })` says what a module lets people find; `load` returns the record as a document (title, code, subtitle, words, project and site, status, date, permission key, and `secrets` for values that have a field mask). `commandRegistry.register({ code, label, permission, route | clientAction, contexts })` declares palette actions. The `ui`, `iam` and `core` modules register 12 types (`modules/*/search.js`, `ui/search-entities.js`) and 16 commands (`ui/search-commands.js`).
- **Index** (`platform/search/index.js`, tables `core_search_index`, `core_search_fts`, `core_search_secret`): one row per record, a trigram full-text index (substring and partial-code matching, Hindi and Latin through a phonetic key), sensitive values apart. The consumer `ui.search_index` re-indexes the record each event names (handlers are synchronous, in the inbox transaction); `ui.search_reconcile` (every five minutes) indexes what changed without an event (`updated_at` newer than `indexed_at`) and drops orphans; `ui.search_reindex` rebuilds a kind on request; `ui.search_purge` removes old search text.
- **Query** (`platform/search/query.js`, `modules/ui/search.js`): the person's rights become SQL (one `(permission_key = ? AND scopeFilter)` clause per key held); six matching tiers; hits are read again from their record before they are returned; ranking is tier, then favourites and recent records, then bm25. Everything is bound parameters; full-text phrases are quoted.
- **API** (`/api/v1/ui/search`, `/search/types`, `/search/commands`, `/search/click`, `/search/status`, `/search/analytics`, `POST /search/reindex/:entity`).
- **Client** (`platform/search/api.js`, `platform/shell/CommandPalette.jsx`, `modules/ui/AdvancedSearchPage.jsx`, `SearchAdminPage.jsx`): the palette (Ctrl/Cmd+K, grouped results, `>` for actions), Advanced Search (`/search`) and Search Administration (`/admin/search`).
- **Performance:** `npm run erp:search-perf` fills 100 000 records and times the API; the p95 of the worst query shape is 169 ms against the 400 ms standard (`docs/erp/perf/search.json`).

## 33. Localisation, Indian formats and accessibility (part 03.09)

The screens and messages are written once in a catalogue, in English and Hindi, and every number, amount, date and time is formatted by one library. Behind feature flag `ff.ui.p0309` (with it off, the bundled English and Hindi and the Indian defaults still apply).

- **Catalogue** (`src/shared/i18n/locales/en.js`, `hi.js`, `catalogue.js`): text by area (`common`, `shell`, `palette`, `field`, `format`, `notify`) and key; `{placeholders}`; `key_one`/`key_other` plural forms (`count`); a missing Hindi text shows the English and is reported. The same files serve the browser and the server.
- **Formats** (`shared/i18n/format.js`, `words.js`): `formatMoney` (₹ 12,34,56,789.00 or international), `formatCompact` (₹ 1.25 Cr, ₹ 12.50 L), `formatQuantity` (always with the unit), `formatPercent`, `formatDate` (DD-MMM-YYYY, month in the language of the screen), `formatTime` and `formatDateTime` (IST, 24- or 12-hour), `amountInWords` (crore, lakh, thousand; rupees and paise; English and Hindi).
- **Browser** (`platform/i18n`): a small store (language from `<html lang>`, the company's overrides, the person's number and hour format); `useT('area')` returns `t(key, params)`; `useFormat()` returns the formatters; `I18nSync` (in the shell) fetches `/ui/translations/<lang>/all` and `/ui/locale-preferences` when the flag is on. No dependency was added for this.
- **Server** (`modules/ui/translations.js`, `platform/i18n`): `ui_translations` holds a company's own wording; a change (one text or a whole translator's workbook) is a change request of type `ui_translation_change` that another system administrator approves (audited with old and new text, event `ui.translation.changed`); `localisationOf(db)` gives the catalogue with overrides, the language of a recipient and the format preferences, used by the five sign-in and invitation messages. `ui_locale_preferences` holds a person's grouping and hour format; parameters `ui.locale.number_style` and `ui.locale.time_format` are the company default.
- **Lint and tests:** `eslint-rules/no-hardcoded-text.js` on the migrated files; `tests/i18n-*.test.js`; `e2e/i18n.spec.js`, `e2e/zz-format.spec.js`.
- **Accessibility:** `e2e/a11y.spec.js` runs axe-core (WCAG 2.0/2.1 A and AA) over the component gallery, the design system pages, 13 key pages, the open palette and the shortcut list in the light, dark and high-contrast themes, on a desktop and a phone, and fails on any serious or critical finding. Patterns: skip link, visible focus ring (2 px, token colour), toasts in a polite live region, native dialogs (focus kept and restored), the palette returns focus to its opener, a global `prefers-reduced-motion` rule, icons hidden from screen readers unless they carry a label, errors tied to their field (`aria-invalid`, `aria-describedby`).

## 34. Existing screen migration and the tracker (part 03.10)

The pages of the application are a tracked set: each one has a row saying what it is, who owns it, how far it is onto the design system and what is wrong with it. Behind feature flag `ff.ui.p0310`.

- **Tracker** (`ui_page_migration`, `modules/ui/page-migration.js`, `GET /ui/page-migration`): one row per page of the client registry (a test keeps the two sets equal), with its page type, owner role (core: ITADM, iam: SYSADM, ui: PCMGR), status (Not started, Migrated, Verified, Scheduled to another part), who migrated and who verified it, and its defects (id, severity, owning part, open or resolved). Verify: the holder of the owner role who did not migrate the page, with no open High or Critical defect; reopen: back to Migrated in the reopener's name; module sign-off verifies all migrated pages of a module that can be verified and lists the others. Everything is audited and raises `ui.page_migration.changed`.
- **Redirects** (`old_route`, `GET /ui/page-migration/redirects`, `platform/migration/redirect.js`): the address a page had; an approved request (type `ui_page_route_change`, another system administrator) registers it; the browser that lands on an address that is no page looks it up once and goes to the page with its query and fragment.
- **Page checks** (`e2e/pages.js`, `e2e/pages.spec.js`): every registered page visited at 360/768/1280 px: inside the shell, one level-1 heading, a title, loading ends, no filler or unfinished text, no console error, no sideways scroll, axe serious/critical none.
- **Visual baseline** (`e2e/a0-visual.spec.js`, `e2e/a0-visual.spec.js-snapshots`): the first screen of every page in the three themes and three widths; masks for pages that show the clock or the whole system. `npm run test:visual` compares; `npm run test:visual:update` renews on purpose.
- **Tracker page** (`/admin/migration`, `ui.migration.view`; `ui.migration.signoff` for module owners): progress by module (a stacked chart whose bars filter the table), parameter panel, table with a total, details of a page, module sign-off, old-address requests with approve and reject, export XLSX and CSV.

## 35. The workflow engine (part 04.01)

One engine decides who approves every approval-controlled document. A module registers its document type, calls `submit`, and hears the outcome through hooks that run in the decision's transaction and through `workflow.instance.*` events. Behind feature flag `ff.eng.p0401`; module `eng` (`modules/eng`, routes `/api/v1/workflow/*` and `/api/v1/eng/sample-docs`), engine in `platform/workflow`.

- **Definitions** (`wf_definitions`, `platform/workflow/definition.js`, `definitions.js`): a versioned list of steps per document type. A step is an approval, a review, a notification or a system action; an approval step is decided by one approver (`single`), by all of several (`parallel_all`) or by any one (`parallel_any`); approvers are a role (optionally `A|B`), a person, the reporting manager (today the head of the originator's department) or a resolver; a step may require an attachment and a checklist, has an SLA in hours and may carry a condition on the document's context (the approval matrix of part 04.02 plugs in here and as a resolver). A company starts with the default its module ships; a new version is a draft; activating it is itself an approval (`WF_DEFINITION`: SYSADM, the owner of the process, ITADM), so one person cannot change a chain.
- **Instances** (`wf_instances`): one per submission, copying the steps of the definition it started with (T-04), so a new version never changes a running approval. Returned documents resubmit into the same instance (next round, earlier tasks marked superseded); an amendment of an approved document is a new document whose instance links to the approved one (`previous_instance_id`).
- **Tasks** (`wf_tasks`, `wf_task_attachments`): one per approver of the step in play; a role task is open to everyone holding the role for the document's project or site, a person task to that person. Nobody decides on a document they raised (`SEGREGATION_OF_DUTIES`), and with `distinctApprovers` nobody decides two steps. When no eligible approver is found the task is `ADMIN_QUEUE`: an alert is raised, the instance shows as waiting for an administrator, and only a person with `eng.workflow.admin` can assign it; nothing is ever approved for lack of an approver.
- **Actions** (`POST /workflow/tasks/:id/act`): approve, reject (reason), return to the originator or an earlier step (reason), clarify (the task stays; the originator answers; approving waits for the answer), delegate (recorded as "on behalf of"); the originator withdraws before anyone has acted; a role with `eng.workflow.cancel` cancels with a reason. Every action writes `wf_history` (append-only, guarded by triggers), the audit trail and an event.
- **Integration contract**: `workflowTypes.register({ docType, label, processOwner, route, describe, defaultDefinition, hooks })`; hooks `onSubmitted`, `onResubmitted`, `onApproved`, `onRejected`, `onReturned`, `onCancelled` (cancel and withdraw); `workflowResolvers.register(name, fn)`; `systemActions.register(name, fn)`; `workflowOf(db).isLocked(...)` for BR-03. The sample document (`eng_sample_docs`, `modules/eng/sample-docs.js`) is the reference: its status is written only by its hooks.
- **Events**: `workflow.instance.submitted|approved|rejected|returned|resubmitted|cancelled|withdrawn`, `workflow.task.created|completed|delegated|unassigned|clarification_requested|clarification_answered|reminder|escalated`, `workflow.notification.requested` (the notification service of 04.06 delivers it), `workflow.definition.activated`.
- **SLA** (job `eng.workflow_sla`, every 15 minutes): a task past its due time gets a reminder, and one more `eng.workflow.escalation_hours` later is escalated to the administrators. Parameters `eng.workflow.default_sla_hours` (48) and `eng.workflow.escalation_hours` (24).
- **Legacy adapter** (`platform/workflow/legacy.js`): the change requests of `core_change_requests` keep their table, handlers and API. For a type whose flag `ff.eng.p0401.legacy.<type>` is ON, the engine decides and the request is mirrored, so every screen reading it works unchanged; `ui_translation_change` is migrated and a test runs the same story under both and compares everything an observer can see.
- **Inbox data** (`GET /workflow/tasks?mine=assigned|delegated|watching|started|admin`): consumed by the task inbox of part 04.03; the tasks also appear in My Work (a `workSources` provider) and in the bell.
- **Pages**: Workflow Definitions `/admin/workflows`, Definition Editor `/admin/workflows/editor?id=`, Workflow Instance `/workflow/instance?id=` (the Approvals tab of any document links here), Workflow Monitor `/admin/workflows/monitor` (running, stuck, overdue, cycle time; XLSX and CSV), Sample Documents `/engine/sample-docs`.
- **Permissions**: `eng.workflow.view` (SYSADM, ITADM, DIR, AUD, PROCMGR, PCMGR), `eng.workflow.define` (SYSADM), `eng.workflow.cancel` (SYSADM, DIR), `eng.workflow.admin` (SYSADM, ITADM), `eng.sample.use` (the project, finance and director roles). Anyone may act on the tasks that are theirs; anyone who takes part in an approval, or watches it, may read it; nobody else may unless they hold `eng.workflow.view` for its project or site.

## 36. The approval matrix, authority limits, delegation, escalation and SLA (part 04.02)

Behind feature flag `ff.eng.p0402`; module `eng` (`modules/eng/matrix.js`, `controls.js`, `changes.js`, `matrix-defaults.js`), routes under `/api/v1/workflow`. The engine of 04.01 asks four things of it, through `engine.configure`: the chain for a document, the time of a task, the delegate of a person and the next level of the hierarchy. Each answers only for companies that have the flag on, and the engine works without them.

- **Matrix** (`wf_matrix`, `wf_matrix_rules`): per document type, a version for the company, a department or a project, effective from a date; the decision table is a list of rules with a priority, conditions on the document's facts (`amount`, `days`, `severity`, anything the module passes at submit) and steps (role, `A|B`, or the reporting manager; hours allowed; a parallel group; a condition of its own; whether the step is the final authority). First full match wins. The reference bands of `07_APPROVAL_WORKFLOW_REFERENCE.md` section B (33 document types) are written for a company the first time its matrix is read or used (`matrix-defaults.js`). A definition with `settings.matrix` takes its steps from the matrix when the instance is made (ADR-162); the instance copies them and keeps the matrix version and rule in its history.
- **Changes are approvals** (`changes.js`): `WF_MATRIX`, `WF_AUTHORITY`, `WF_CONFIG` run SYSADM, then the CFO (financial documents, limits, settings) or the process owner (other documents), then the director when a limit passes ₹1 Cr; `WF_DELEGATION` runs the delegator's manager. A change is a row with status PENDING until the last approval; any rejection or return leaves it REJECTED; running instances are never touched (BR-02).
- **Gaps** (`matrix.validate`): a draft that leaves a document unmatched cannot be activated; shadowed rules and duplicate priorities are reported. **Authority limits** (`wf_authority_limits`): checked on the final step; over the limit the step passes up the hierarchy (ADR-164). **Simulation** (`POST /workflow/matrix/simulate`): the same `resolve` function that routes a real document, optionally on a draft.
- **Delegation** (`wf_delegations`, ADR-166), **escalation paths** (`wf_escalation_paths`: Site, Project, Regional, Head office, Director; a project may have its own) and **SLA settings** (`wf_sla_settings`: hours, reminder %, escalation %, second escalation %; defaults 24 working hours, payments 8, permits to work 2; 50 / 100 / 200). Working hours: the day between `eng.workflow.working_day_start_hour` and `..._end_hour` (IST) on days that are neither the weekly off nor a holiday of the company calendar. The job `eng.workflow_sla` (every 15 minutes) reminds, then escalates, one step per sweep (ADR-165).
- **Pages**: Approval Matrix `/admin/approval-matrix`, Matrix Rule Editor `/admin/approval-matrix/editor?id=`, Authority Limits `/admin/authority-limits`, Approval Simulator `/admin/approval-simulator`, Delegations `/workflow/delegations`, Escalation Paths & SLA `/admin/escalation`.
- **Permissions**: `eng.matrix.view` (SYSADM, ITADM, DIR, CFO, AUD, ACCMGR, PROCMGR, PCMGR, HRMGR), `eng.matrix.manage` (SYSADM, the maker), `eng.delegation.use` (every internal role: own delegations), `eng.delegation.admin` (SYSADM, ITADM, HRMGR: everyone's delegations).
- **Events**: `workflow.matrix.activated`, `workflow.authority_limits.changed`, `workflow.settings.changed`, `workflow.delegation.activated`; escalations are `workflow.task.escalated` with the level, for the notification service of 04.06 and the alert engine of 04.09. Parameters `eng.workflow.working_day_start_hour` (9), `eng.workflow.working_day_end_hour` (18), `eng.delegation.approval_days` (15).

## 37. The approval inbox, task page and decision evidence (part 04.03)

Behind feature flag `ff.eng.p0403`; module `eng` (`modules/eng/inbox.js`, `platform/workflow/evidence.js`), routes under `/api/v1/workflow`.

- **Inbox** (`GET /workflow/inbox`, `/inbox/counts`, `/inbox/submissions`): the tasks that are mine, by name, by a role held for the project or site, or by a delegation, most urgent first; each with the document, the project, the amount, who raised it, its age, and where it stands against its time (on track, due soon at the reminder point, overdue at the due time, escalated), the risk flags and whether it can be approved with others. Filters (document type, project, time, words, bulk only), three orders, pages. Saved variants are saved views of the list `workflow.inbox`. Counts feed the bell, the widget `workflow.inbox` and My Work. The documents I raised and follow have their own query.
- **Task page** (`GET /workflow/tasks/:id/evidence`): the task, the document at a glance (`summarise` of the document type), the sections and risk flags of the evidence, whether this person can decide and why not, and whether bulk and link approval apply. Anybody who takes part in the approval, follows it, or holds `eng.workflow.view` for its project can open it; only the person it is for can decide. The decision form is the one of the Workflow Instance page.
- **Evidence framework** (ADR-168): `evidenceProviders.register(docType, fn)`; sections `metrics`, `table`, `list`; risk flags; field masks; read when opened, never stored, never deciding.
- **Bulk approval** (`POST /workflow/tasks/bulk-act`, Idempotency-Key, up to 50): ADR-169. Policies per document type (`wf_approval_policies`) are changed through the approval of the engine (`WF_CONFIG`, SYSADM, CFO).
- **Secure links** (`POST /workflow/tasks/:id/links`; `GET /workflow/links/:token` and `POST /workflow/links/:token/decide` before sign-in; `POST /workflow/links/:token/confirm` signed in): ADR-170. The page is `/approve-link`, outside the application shell.
- **Pages**: My Approvals `/approvals` (worklist), Approval Task `/approvals/task?id=` (object page), My Submissions & Watch List `/approvals/submissions`, Approvals on a phone `/field/approvals`. Events: `workflow.bulk.approved`, `workflow.link.issued`, `workflow.link.used`.


## 38. The Protocol & Control Engine (part 04.04)

Behind feature flag `ff.eng.p0404`; the engine itself is `platform/protocol` (the registry of control points, `check`, `enforce` and the control cycle), the module side is `modules/eng/protocol.js`, routes under `/api/v1/pcs`.

- **Control points** (`pcs_control_points`, `controlRegistry.define`, ADR-172): a module defines its controls in code (code `CP-<MODULE>-nn`, stage of the cycle, enforcement `BLOCK`, `EXCEPTION`, `WARN` or `MONITOR`, thresholds, evidence, escalation level 1 to 3, owner role, whether an emergency exception is allowed, the `evaluate` rule); a company gets its row the first time the control is read or used and owns the settings from then on. An administrator can also write a control as data (`expr:` rule: a field, an operator and a threshold). The rule is a service hook or an expression, never SQL typed by a user.
- **The check** (`protocolOf(db).check/enforce(actor, code, context)`): runs inside the transaction of the action, on every path that does the thing (screen, API, import, job, offline sync, AI draft) because it is called by the service, not the screen. Mode `OFF` does nothing; `OBSERVE` writes down `WOULD_BLOCK`, `WOULD_REQUIRE_EXCEPTION` or `WOULD_WARN` and affects nobody; `WARN` lets everything through with a warning; `ENFORCE` blocks (`CONTROL_BLOCKED`, 422), asks for an exception (`EXCEPTION_REQUIRED`, 422, with the control and the record in `details`), or warns, according to the enforcement. A passing check is only sampled into `pcs_check_results` (parameter `eng.pcs.pass_sample_percent`); everything else is always written, also when the action is rolled back (ADR-173: the log is written after the transaction when one is open).
- **Exceptions** (`pcs_exceptions`, doc type `PCS_EXCEPTION`): raised only by the person a control stopped, for the record it stopped, after the failed check (the server takes the value at risk, the project and the level from that check, not from the client). A draft takes the evidence through the file service (entity `pcs_exception`) and is then submitted into the approval chain: level 1 project manager, level 2 project director, level 3 director, and the director too from ₹10 lakh at risk (default matrix rows and an equivalent default definition). Approved, it lets the one action through once (`USED`), within 30 days. A control that `BLOCK`s cannot be excepted. An **emergency** exception (control allows it, `eng.pcs.emergency`) lets the action through at once and must be approved within 72 hours; the job `eng.pcs_emergency` climbs it to the next level, tells the owner and flags it on the dashboard (BR-02).
- **Modes and BR-01** (`pcs_control_changes`, doc type `PCS_CONTROL`): any control may be moved between OFF, OBSERVE and WARN by the manager of controls at once (audited). A change of a control that is in ENFORCE, or that goes to ENFORCE, is a document: the process owner of the control, then the auditor or director approves; going to ENFORCE needs `eng.pcs.observe_days` (14) days since the control entered OBSERVE.
- **Reason codes** (`pcs_reason_codes`, ADR-174): the one master per action (cancel, reject, return, reverse, deviate, override); shared rows have no company, a company adds its own rows or switches a shared code off for itself. The reason picker of every dialog (`/api/v1/ui/reason-codes?for=`) reads it.
- **Control cycle** (`pcs_cycle_stages`): Plan, Verify, Approve, Execute, Record, Monitor, Reconcile, Close per object, set by passing checks and by the module's own hooks (`markStage`); `GET /pcs/cycle/:entity/:id`.
- **Pages**: Control Points `/admin/controls`, Reason Codes `/admin/reason-codes`, Exceptions Register `/controls/exceptions`, Controls Dashboard `/controls/dashboard`; the Raise Exception dialog (`platform/protocol/RaiseExceptionDialog.jsx`) opens from any blocked action; the Control Cycle panel is on the sample document.
- **Permissions**: `eng.pcs.view` (SYSADM, ITADM, DIR, CFO, AUD, PCMGR, PD, PM and the managers of processes), `eng.pcs.manage` (SYSADM), `eng.pcs.raise` (every internal role), `eng.pcs.emergency` (SYSADM, DIR, PD, PM). A person without `view` sees only the exceptions they raised.
- **Events**: `pcs.exception.raised`, `.approved`, `.rejected`, `.escalated`; `pcs.control.created`, `pcs.control.changed`; `pcs.reason_code.changed`. 27.09 (detection tower) and 04.05 (accountability) read them and the check log.
- **Sample controls** on the sample document: `CP-ENG-01` (exception above ₹5 lakh, evidence required, emergency allowed, starts in OBSERVE), `CP-ENG-02` (warns above three times the usual request), `CP-ENG-03` (blocks ₹1 crore and more, starts OFF); the submit service and the import path (`POST /eng/sample-docs/import`) both call them.

## 39. Accountability: the RACI and the action ledger (part 04.05)

Behind feature flag `ff.eng.p0405`; the shared part is `platform/accountability` (the ledger writer, the feeds and the resolution of who is accountable), the module side is `modules/eng/accountability.js`, routes under `/api/v1/acc`.

- **RACI** (`acc_raci_templates`, `acc_raci_assignments`): fifteen standard construction processes (shared rows; a company may add its own) with their usual R, A, C and I by role. An assignment says, for a scope (company, department, project, site; a WBS element arrives with the project structure) and a process, who is R, A, C or I from a date. BR-01: a change names the whole answer for each process it touches, with exactly one Accountable, who is a person; many may be Responsible. A scope that is a live project changes only through the approval `ACC_RACI` (project manager, then project director, in the default matrix); any other scope changes at once; one change per scope waits at a time. The old rows end the day before the new date (ADR-178).
- **Resolution** (`accountabilityOf(db).resolve`, `GET /acc/raci/resolve`): the most specific scope with an answer wins (site, project, department, company). This is what the task assignment (04.08), escalation (04.02) and the performance review (07.11) ask.
- **Gap check** (`GET /acc/raci/gaps`): for every project that is not closed, the processes with nobody accountable (an answer at company level counts) and the ones with more than one by a fault of the data.
- **The ledger** (`acc_action_ledger`, ADR-179): append-only (triggers refuse update and delete). Fed by `sync()`, which reads the outbox events (workflow submissions, decisions, cancellations, exceptions raised) and the audit trail of the sample document and of the use of an exception from where it stopped, through the feeds a module registers with `ledgerSources.onEvent` and `onAudit`, or by a direct `record()`. An entry is written once per source row and action. Task decisions carry the role, the due time and whether the action was on time; returns and rejections name the person they affect.
- **Scores** (`GET /acc/scores`, by person, role or project): actions, on time, late, exceptions raised, returns and rejections received, items open and past their time, and a figure for a review (ADR-180: the share on time less a small amount for overdue items, returns and rejections). It says in every answer and export that it is an input to the review of 07.11 and never a penalty.
- **My Accountability** (`GET /acc/me`): no permission; what the person answers for (by name or by role), their overdue tasks, their recent actions and their own figures. Others' ledger needs `acc.ledger.view`, within project scope.
- **Pages**: RACI Matrix `/admin/raci`, My Accountability `/accountability`, Accountability Report `/reports/accountability`.
- **Permissions**: `acc.raci.view`, `acc.raci.maintain` (SYSADM, PM, PD, HRMGR; not named `manage`, which would make a role privileged), `acc.ledger.view`, `acc.report.view`.
- **Events**: `acc.raci.proposed`, `acc.raci.changed`.

## 40. Notifications and the real-time layer (part 04.06)

Behind feature flag `ff.eng.p0406`; the engine is `platform/notify`, the sockets are `platform/realtime`, the module side is `modules/eng/notifications.js`, routes under `/api/v1/ntf`, the socket server on `/socket.io`.

- **Sending** (`notificationsOf(db).notify({ companyId, templateCode, recipients, data, priority, channels, link, sensitive })`, ADR-181): recipients are `user:`, `role:` (those who hold it for the project) or `permission:`; each person's language (their screen language) picks the words; a fact marked sensitive is shown only to people with the permission named, and a fact that is named like a rate, cost, salary or bank number is never shown (BR-01); a notification is written once per person and source (idempotent). Per person it writes the centre's notification and one delivery per channel they chose: kinds `approvals`, `tasks`, `alerts`, `mentions`, `system`, `security`, `statutory`, the last two mandatory (centre and e-mail cannot be turned off, quiet hours and digest do not hold them).
- **Quiet hours and digest** (ADR-182): a non-urgent message on e-mail, text, WhatsApp or push is held (status DEFERRED) in quiet hours or by an hourly or daily digest choice; the centre is told at once. The job `ntf.digest` makes one message per person and channel from what was held; `ntf.dispatch` sends what is due through the gateways, tries a failure again after 1, 5, 30 and 120 minutes, and after `ntf.delivery.max_attempts` marks it FAILED; a channel nobody set up is SKIPPED with the reason. An administrator reads the log and sends a message again.
- **Gateways** (`gateways.register(channel, fn)`): e-mail, text and WhatsApp through the connectors of the integration hub, push to the subscribed devices; part 04.07 replaces them.
- **Templates** (`ntf_templates`): per code, channel and language, versioned; shared rows have no company, a company's own version wins. A new version is a change (`NTF_TEMPLATE`) the IT administrator approves; a fact a template does not declare is refused; the preview renders sample facts in either language.
- **Sockets** (ADR-183): Socket.IO on the application's HTTP server, authenticated like a request (the dev headers, or a Bearer token in the headers or `auth.token`), only for a company with the flag on. The person is put in `user:<name>`; `join { room, since }` joins `project:`, `site:`, `dept:`, `conv:` (none may join one yet) or `record:<entity>:<id>` rooms after the check (a refusal is the security event `socket.denied`), and replays what was missed in the room since the last event number; every event is checked again for each member (a person who lost access is dropped). An event carries ids only (BR-02). Events come from the outbox through the consumer `ntf.realtime`; they are logged in `ntf_realtime_events` and kept `ntf.realtime.retention_hours` (24); a screen away longer is told (`gap`) to load afresh. With `REDIS_URL` the Redis adapter shares the rooms between servers.
- **Screens** follow what they show (`useLiveRefresh(rooms, keys)`): the sample documents, the approval inbox, the workflow instance and the notification centre refresh the affected data when something in their rooms changes.
- **Pages**: Notification Centre `/notifications` and the bell drawer, My Notification Preferences `/notifications/preferences`, Notification Templates `/admin/notification-templates`, Delivery Log `/admin/notification-deliveries`.
- **Permissions**: `ntf.template.view` and `ntf.template.edit` (SYSADM; the IT administrator reads), `ntf.delivery.view` (ITADM, AUD), `ntf.delivery.retry` (ITADM); a person's own notifications and preferences need none.

## 41. The communication gateway (part 04.07)

Behind feature flag `ff.eng.p0407`; the gateway is `platform/comm` (`commOf(db)`; providers in `platform/comm/providers.js`), the module side is `modules/eng/communication.js`, routes under `/api/v1/comm`. Receipts and replies arrive at the hub's signed webhook `/api/v1/core/webhooks/:connector` (ADR-184).

- **Sending** (`send`, `process`, `sendNow`): `send()` checks and queues, or writes the message down as BLOCKED with the reason (channel off, no connector, bad address, no text, no opt-in, opted out, DLT template missing or not matching, WhatsApp without an approved template or a session of the last 24 hours). `process()` (job `comm.dispatch`, every minute) sends the queued, most urgent first, at the pace set for the channel; it tries the first connector, then the second (failover, ADR-185); a rate-limited connector defers the message; other failures retry after 1, 5, 30 and 120 minutes, up to `comm.max_attempts`. The route tried is kept on the message.
- **Consent** (`comm_consents`, BR-01): commercial messages need an OPT_IN; an OPT_OUT stops everything except a code or a message marked essential (security, statutory). `STOP` and `START` keywords in a reply change it; every change is audited and published.
- **DLT and WhatsApp**: a text message must name a registered template (`{#var#}` stands for each variable) and match it, or it is blocked before the operator can refuse it; the DLT identities travel with the call. WhatsApp templates are read from the provider (`POST /comm/whatsapp/templates/sync`).
- **One-time codes** (`comm.otp.send/verify`, BR-02, ADR-186): a six-digit code, only its HMAC kept (with a server secret), five minutes, five tries, a wait before a resend and a limit per hour; the log holds the text with the code replaced; the stored text of a code is wiped. Sign-in MFA (02.01) asks this service; its connectors stay the deliverer.
- **Receipts and replies** (`handleWebhook`, consumer `comm.webhook`): a status moves forward only (a late DELIVERED does not undo READ); an inbound message joins the conversation of the e-mail reply token, the message it answers, or the last message sent to that number about a record, and publishes `comm.message.received`.
- **The notification engine** (04.06): with the flag on, its e-mail, SMS and WhatsApp gateways call `sendNow`, so consent, DLT, failover and the log apply; the delivery log follows the receipts (consumer `ntf.receipts`). With the flag off the old direct path is used.
- **Channel Settings** (`comm_channels`, `comm_dlt_templates`): a change of the connectors, sender, pace or DLT templates is a workflow document `COMM_CONFIG` approved by the system administrator or a director (one change at a time; what is in force stays until then).
- **Retention**: job `comm.purge` (02:10) removes messages older than `comm.retention_days` and spent code records. The text of a failed message stays for Send again until then (a code is never kept).
- **Pages**: Communication Log `/admin/communication-log`, Channel Settings `/admin/communication-channels`, Consent Register `/admin/communication-consents`.
- **Permissions**: `comm.log.view`, `comm.channel.view`, `comm.channel.edit`, `comm.consent.view`, `comm.consent.edit`.
- **Events**: `comm.message.sent`, `.delivered`, `.read`, `.failed`, `.received`, `comm.consent.changed`.

## 42. Task management and the routing of instructions (part 04.08)

Behind feature flag `ff.eng.p0408`; the engine is `platform/tasks` (`tasksOf(db)`), the module side is `modules/eng/tasks.js`, routes under `/api/v1/tsk`.

- **A task** (`tsk_tasks`): a title, the record it is about (`entity`, `entity_id`), project, site and department, priority, dates, a status (Open, Accepted, In progress, Blocked, Done, Verified, Closed, Cancelled), what it needs (acceptance, evidence, verification) and how it started (by hand, by a module, by a senior's instruction). People are `tsk_assignees` (who does it, who watches), the rest are checklist items, dependencies, comments and the escalations a late task climbed.
- **Other modules** call `tasksOf(db).create({ companyId, title, assignees, dueDate, entity, entityId, origin: 'auto', source: { type, id } })`; the same source gives the same task once. The sample document makes one for its author when it is rejected or returned (consumer `tsk.auto`); NCR (18.04), HSE (19.x), alerts (04.09) and meetings (10.05) do the same when they are built.
- **State rules** (`act`): accept, start, block, unblock, complete, verify, close, reopen, cancel. BR-01: a task that needs verification is closed only after the person who gave it (or someone they delegated to under 04.02) has verified it, and not by the person who did it. BR-02: a task does not start or complete before the tasks it depends on are done (`tsk.dependency_block` 1 stops it, 0 only warns); dependencies cannot loop. FR-04: a task that needs evidence is not done without a clean file linked to it through the file service.
- **Instructions** (`route`, ADR-189): the topic gives a row of the department responsibility matrix (`tsk_routing_matrix`): the concerned department and the responsible role. The employee is, in order, the person the RACI of 04.05 names as responsible for the row's process, the holder of the role with the fewest open tasks, the row's fallback person, and the head of the department. A topic with no row, or nobody found, goes to the head of the department the sender named; with none, the instruction is refused with what to do. The routing trail is kept on the task and shown on its page. The person must accept it.
- **The matrix** is a configuration: a change takes effect from a date, waits for the system administrator or a director (workflow document `TSK_ROUTING`) and is audited; what is in force stays until then.
- **Sweep** (job `tsk.sweep`, hourly at :05): makes the next occurrence of recurring tasks when their date comes, reminds assignees of tasks due today or tomorrow (once a day), and escalates tasks that are late: after `tsk.escalate_level1_days` to the next role of the escalation path (04.02), after `tsk.escalate_level2_days` to the top of it; the people of that role are made watchers and told (ADR-190).
- **My Work** lists a person's open tasks (work source `tsk.tasks`); events `tsk.task.*` carry the escalations to the performance review (07.11).
- **Pages**: My Tasks `/tasks` (list, board, calendar), Task `/tasks/task`, New Task / Senior Instruction `/tasks/new`, Team Tasks `/tasks/team`, Department Responsibility Matrix `/admin/task-routing`.
- **Permissions**: `tsk.team.view`, `tsk.task.assign`, `tsk.instruction.create` (the senior roles), `tsk.routing.view`, `tsk.routing.edit`; a person's own tasks, and tasks for oneself, need none.

## 43. Automation and alert rules (part 04.09)

Behind feature flag `ff.eng.p0409`; the engine is `platform/alerts` (`alertsOf(db)`, `alertDatasets`), the module side is `modules/eng/alerts.js`, routes under `/api/v1/alr`.

- **A rule** (`alr_rules`): a trigger (a domain event, or a schedule over a dataset: hourly, daily at an hour in India time, weekly on a day), conditions over the fields of the row (`all` and `any` lists of field, comparison, value), actions, a throttle window, a severity and an owner. Rules are versioned; the standard library (18 rules: approval overdue, document, guarantee, insurance, licence and certificate expiry, stock below reorder, payment due and overdue, receivable overdue, task overdue, claim notice deadline, budget variance, NCR overdue, incident reported, attendance anomaly, DPR not submitted, emergency exception not regularised) has no company; a company adopts a rule from it.
- **Datasets** (ADR-193): a module offers what rules may look at with `alertDatasets.register({ code, fields, query })`. Today: open tasks (`tsk.task`), open approval tasks (`wf.task`) and emergency exceptions to regularise (`pcs.exception`). A rule whose dataset no module offers yet is adopted but cannot be switched on ("activated as modules go live"); each module registers its datasets when it is built.
- **Actions**: tell people (by owner, assignee, role, user or permission; with an external channel when the rule says so), make a task through `tasksOf(db).create` (once for the same source), escalate to a role, call a webhook through the integration hub (a queued job `alr.webhook`) and set a flag (an event `alr.flag.set` for the module that owns the record).
- **Alerts** (`alr_alerts`): severity, status (open, acknowledged, resolved), owner, who was told, how many times, and the resolution. BR-01 (ADR-194): the same alert for the same record is not raised again within the throttle window; after the window an open alert is raised again on the same row (counted, the people told again) and a resolved one starts a new alert. BR-02: switching a rule off keeps its alerts.
- **Dry-run** (`POST /alr/rules/:code/dry-run`, and `/alr/rules/dry-run` for a draft of the builder): the same evaluation with nothing written, giving for each match what the run would do (a new alert, a repeat, or nothing because of the window) and what its actions would be; for event rules it looks at the events of the last seven days. The run uses the same functions, so the two agree.
- **Run log** (`alr_rule_runs`): each evaluation with its trigger, matches, alerts made, throttled, actions done and errors; an error in one rule or one record is counted and does not stop the others.
- **Approval** (ADR-195): a rule that sends something outside (a webhook, or a notification by e-mail, text message or WhatsApp) is a workflow document `ALR_RULE`: the process owner (DIR, PD, PM, CFO, PROCMGR, COMMGR or HRMGR, not its creator), then the system administrator. Until then the previous version stays in force (or none). Other rules take effect when saved and are audited.
- **Running**: event rules listen through the bus (a consumer takes the types of the rules in force), schedule rules run from the job `alr.run` every 15 minutes, which runs those whose time has come; a rule can be run by hand.
- **Pages**: Alert Rules `/admin/alert-rules`, Rule Builder `/admin/alert-rules/editor`, Alert Centre `/alerts` (my alerts and project alerts; acknowledge, resolve, in bulk). My Work lists a person's open alerts.
- **Permissions**: `alr.rule.view`, `alr.rule.edit` (the system administrator and process owners), `alr.alert.view` (the alerts of one's projects), `alr.alert.manage`; a person's own alerts need none.

## 44. Document management (part 04.10)

Behind feature flag `ff.eng.p0410`; the service is `modules/eng/documents.js` (with `documents-ops.js` for content, zip and bulk upload, `documents-config.js` for the maker-checker of types and templates and `documents-series.js` for the number series), routes under `/api/v1/doc`. Files are stored by the file service (01.05) as entity `doc_version`.

- **Register** (`doc_documents`): a number from the numbering service (`DMS_DOC`, `DOC-00001`), type, discipline, folder, project, WBS and location references, confidentiality, owner, retention class, validity date, tags and links to other records. One row per document; its revisions are rows of `doc_versions` (A, B, ... and the file of each).
- **Versions** (BR-01, ADR-196): a document has one current revision. Approving a new revision supersedes the old one in the same transaction; a superseded revision is read-only and every download of it carries a watermark (PDF and image; other kinds are marked `x-watermark: not-possible-for-this-type`). Compare shows the details and the files of two revisions.
- **Check-out** (BR-02): a revision is started by checking out; nobody else revises meanwhile; the document controller (`DOC`) can force a check-in with a reason, which is audited.
- **Approval** (FR-05): the workflow document `DOC_REVISION`: author, then the reviewer (the discipline lead, when the type asks for review), then the approver (the project manager, or the quality manager for the types that say so). A return goes back to the author as the same revision.
- **Access** (FR-04, BR-03, ADR-197): project scope, then the confidentiality of the document, then explicit shares to a person, a role or an outside person. The register, the search, previews, the zip and the file service all use one function (`visibleSql`/`access`), so a confidential document is not found, listed or previewed by someone who may not see it.
- **Distribution** (FR-06): a revision is sent to people, roles or outside parties with a due date; each recipient acknowledges on their own; a reminder job nags; unacknowledged ones show in My Work.
- **Viewer** (FR-07): PDF (pdfjs, loaded when first needed) and images with a markup layer (rectangle, ellipse, arrow, note, pen) saved apart from the file.
- **Bulk and zip** (FR-08): the Excel template, a dry check, then the register rows; zip of up to 100 documents or 200 MB. **Expiry** (FR-09): the job `doc.sweep` alerts the owner of documents about to expire and exposes the dataset `core.document` to the alert rules. **Search** (FR-10): entity `controlled_document` with the permission by confidentiality; OCR is a hook (`text_extract`) for part 28.04.
- **Configuration** (ADR-198): types and folder templates change only by a proposal that is approved (maker-checker); one change waits at a time.
- **Permissions**: `doc.document.view|create|edit|manage|distribute|view_confidential`, `doc.config.view|edit`. Pages: Document Register `/documents`, Document `/documents/document`, Upload / New Revision `/documents/new`, Document Types & Folder Templates `/admin/document-types`.

## 45. Document templates, PDF generation, print and delivery (part 04.11)

Behind feature flag `ff.eng.p0411`; the service is `modules/eng/templates.js` with the pure parts apart: `tpl-catalogue.js` (the controlled variable catalogue of 19 document types and the calculations), `tpl-engine.js` (the template language and its check), `tpl-pdf.js` (HTML to PDF), `tpl-library.js` (the corporate design standard and the standard formats) and `tpl-words.js` (amount in words, English and Hindi). Routes are under `/api/v1/tpl`, and two public ones (signed download link, verification).

- **Template language** (FR-01, FR-03): HTML with `{{variable}}`, `{{variable | filter}}`, `{{#each group}}`, `{{#if cond}}{{else}}{{/if}}`, `{{qr}}`, `{{logo}}`, `{{page}}`, `{{pages}}`. Every name is checked against the catalogue of the document type when a template is saved; scripts, links, outside pictures and variables inside a tag are refused. Values are escaped.
- **Approval** (BR-01): a template is a row in `tpl_templates`; one ACTIVE version and one open draft for each code. The system administrator makes the draft and sends it; the workflow document `TPL_TEMPLATE` routes it to the process owner of the document type (PROCMGR for PO, CFO for invoices and vouchers, HRMGR for payslip and offer letter, STOREMGR for stores documents, QCMGR, HSEO, COMMGR, PM); approval makes it ACTIVE and retires the previous one.
- **Generation** (FR-04, BR-02, ADR-201, ADR-202): `POST /tpl/generate` loads the approved record through its source, recomputes the totals, picks the active template (a company's own before the shared standard, honouring the effective date), draws the PDF with the QR code, stores it through the file service as a clean `core_files` row (`tpl_generated`), and writes `tpl_generated_docs` with the hash, version, purpose and reason. Preview draws the same with a PREVIEW watermark and stores nothing.
- **Bulk and milestones** (FR-04, FR-08): `POST /tpl/generate/bulk` checks every record with the caller's rights, then a job `tpl.bulk` makes them with progress and a notification; a rule of `tpl_auto_rules` queues the job `tpl.milestone` when a workflow document type is approved, once.
- **Delivery** (FR-06): e-mail and WhatsApp through the communication gateway with a signed link (7 days, own secret derived from `FILE_URL_SECRET`); the gateway's receipts are written back by the consumer `tpl.delivery_status`; message and portal are published as events (D-238). Every opening of a PDF is on the audit trail and in the delivery log.
- **Verification** (FR-05): each document has a verification code; `GET /tpl/verify/:code` (public) tells whether it is genuine (the stored file still has its hash) and current; the in-app scanner resolves `ERP:DOCVERIFY:<code>` to the document for people who may see it.
- **Permissions**: `tpl.template.view|edit`, `tpl.rule.edit`, `tpl.record.publish`, `tpl.document.view|generate|generate_sensitive|deliver`. Pages: Templates `/admin/templates`, Template Editor `/admin/templates/editor`, Generated Documents `/documents/generated`.

## 46. Digital signature and QR verification (part 04.12)

Behind feature flag `ff.eng.p0412`; the service is `modules/eng/signatures.js`, routes under `/api/v1/sig` and two public routes under `/api/v1/verify`. It builds on the generated documents of 04.11 and never changes them.

- **Signatures** (FR-01, ADR-204): `sig_signatures` holds the signer, method (APPROVAL, IMAGE, ESIGN, DSC), time, the hash of the document and a digest chained to the one before; triggers refuse change and delete; revoking sets a status. `fromApprovals` turns the approvals of the workflow into signatures (consumers `sig.approvals` and `sig.generated`); a person signs by electronic approval or by the picture of their profile; eSign and DSC go through `signProviders` (D-243).
- **Stamped copy**: a job `sig.stamp` (or the sign call) draws the signatures on the first or last page of a copy made from the original (placement from the settings by document type); `sig_copies` keeps each state; the original is untouched.
- **Verification** (FR-02, FR-03, BR-01, BR-02, ADR-205): `GET /verify/:code` (public, rate limited) gives genuine, superseded (with the date), cancelled (with the date), invalid or not found, with the fields the company made public; `POST /verify/:code/file` compares the sha256 of an uploaded file with the original and the copies; a mismatch is the security event `sig.tamper_detected` and the event `sig.verification.failed`. `GET /sig/verify/:code` gives the full detail to people who may see the document.
- **Settings** (FR-05): `sig_config`, versioned; the public fields, automatic signing of approvals and the stamp placement change only by the workflow document `SIG_CONFIG` (the administrator proposes, a director approves).
- **Permissions**: `sig.register.view`, `sig.signature.revoke`, `sig.document.view|sign|cancel`, `sig.config.view|edit`. Pages: Public Verification `/verify/<code>` (no shell, no sign-in), Signature Register `/admin/signatures`; the signing panel is on Generated Documents.

## 47. Excel import and export engine (part 04.13)

Behind feature flag `ff.eng.p0413`; the engine is `modules/eng/excel.js`, the workbook writer and reader `xl-xlsx.js`, the first adapters `xl-adapters.js`; routes under `/api/v1/xl`.

- **Registers** (ADR-207): `registerImportType({ code, label, module, permission, columns, keys, findExisting, validateRow, commitRow, exportRows, onExisting, chunked, maxRows })` and `registerExportSource({ code, label, permission, columns, rows })`. The permission of an import is `<module>.<entity>.import`; the module's service still checks the right to create the record.
- **Template** (FR-01): the workbook has a Data sheet (protected header, required columns marked *, unlocked cells, drop-downs and number rules), an Instructions sheet, a Lists sheet from the masters and a hidden sheet naming the import type and version. A company's wording, help, instructions, required flags and chunk size are `xl_templates`, changed by the workflow document `XL_TEMPLATE` (the administrator proposes, a second person approves).
- **Pipeline** (FR-02 to FR-04): upload (rights, size, .xlsx, virus scan of the file and of every part inside it, stored as a file) queues job `xl.validate`: structure, header, each row's cells by type (text, int, decimal, money, date, bool, enum, lookup by code or name), duplicates in the file and in the data, the module's rules, then `action` for each row (create, update, skip, error); `xl_job_errors` keeps sheet, row, column, value, reason. Preview, errors and an error file (the person's rows with an Errors column) are read from the job. Commit queues `xl.commit`: it reads the file again, checks again and calls `commitRow` for each row in one transaction (or one for each chunk, with resume); a failure rolls back and says on which row.
- **Exports** (FR-06): any registered list in xlsx, csv or pdf with sensitive columns masked, and the data of an import type in the form of its template (change it and import it again).
- **Permissions**: `xl.import.use` (open the Import Center), `xl.template.view|edit`, `xl.job.view_all`, plus `org.designation.import` and `eng.sample.import`. A person sees their own jobs; the auditor and administrators see all. Events: `xl.job.uploaded|validated|committed|failed|cancelled`, `xl.template.changed`.

## 48. Comments, mentions, activity timeline and record trace links (part 04.14)

Behind feature flag `ff.eng.p0414`; the service is `modules/eng/collab.js`, routes under `/api/v1/col`, tables `col_comments`, `col_mentions`, `col_reactions` and `col_trace_links` (migrations 82 and 83); client `platform/collab/` (`CollabTabs.jsx`, `MentionsInbox.jsx`, `api.js`) and `modules/eng/ProjectActivityPage.jsx`.

- **Record access** (ADR-211): everything starts from the object type registry (03.04). `record(actor, type, id)` checks the type's permission anywhere and then `access(db, actor, id)` with the person's scope; no other table decides who may see a record. Optional hooks: `summary` and `projectRecords`. Registered so far: `sample_request` (03.04) and `sample_doc` (04.01).
- **Comments** (FR-01): threads by `parent_id` (replies to replies are shown up to three levels), plain text up to the company limit, edit by the author inside the edit window with the old text in the audit trail, delete by the author, or by a moderator (`col.comment.moderate`, in the record's scope) with a reason; a deleted comment keeps its row and shows no text. Reactions `like|ack|eyes|thanks`, one of each kind per person. Files are core files of the entity `col_comment`; the author adds them while the comment can be edited.
- **Mentions** (BR-01, ADR-212): the regex reads `@username` after a non-word character; each name is resolved to an active person and checked with that person's own grants; any name that cannot open the record refuses the comment (422 with the names). Notifications `col.mention` and `col.reply` (category `mentions`); the inbox lists only mentions of records the person can still open and keeps a read state.
- **Timeline** (FR-02, FR-04, ADR-213): sources `audit`, `approval` (change requests), `workflow` (`wf_history` through the type's `documentType`), `comment`, `document` (versions of documents linked to the record), `task`, `message`; filters by kind, dates and text; paged by offset. The project feed resolves the records of the project through the registered types and requires `col.activity.view` for that project.
- **Trace** (FR-03, BR-02, ADR-214): `trace.add` for services, event `col.trace.requested` for modules, `trace.addManual` with a reason; the sample document amendment writes an `AMENDS` link through the event `eng.sample_doc.amended`. `trace.graph` returns upstream and downstream with level, relation, status, amount and totals.
- **Settings** (ADR-215): parameters `col.comment.edit_window_minutes` (15), `col.comment.max_length` (2000), `col.reactions.enabled` (true).
- **Permissions**: `col.comment.moderate` (system administrator, directors, project directors and managers), `col.trace.link` (the same and the CFO), `col.activity.view` (those and the auditor, procurement, commercial and accounts managers). Reading and writing a record's discussion needs only the right to the record. Events: `col.comment.created|edited|deleted`, `col.trace.linked`, `col.trace.requested`, `eng.sample_doc.amended`.

## 49. Offline-first field engine and sync (part 04.15)

Behind feature flag `ff.eng.p0415`; server `modules/eng/offline.js` (service) and `offline-forms.js` (the first form and masters), routes under `/api/v1/off`, tables `off_devices`, `off_sync_log`, `off_uploads` (migrations 84 and 85); browser `platform/offline/` (`secureStore.js`, `engine.js`, `api.js`) and the pages `FieldFormsPage`, `SyncStatusPage`, `ConflictPage`, `DevicesPage` in `modules/eng`.

- **Local store** (FR-01, ADR-218): IndexedDB database `erp-offline`; records are AES-GCM ciphertext; the key of each person is a non-extractable `CryptoKey` kept in the same database; `destroyAll()` deletes the database (explicit sign-out, a `DEVICE_REVOKED` answer). The engine starts for the signed-in person in `App.jsx` when the flag is on.
- **Registers**: `registerOfflineForm({ code, label, module, permission, attachmentEntity, fields, rules, validate, create, load, update })` and `registerOfflineMaster({ code, label, permission, rows })`. A form's `rules(db, actor)` go to the phone with the form so that the phone and the server check the same things. The seven field forms are listed by the engine as planned until their parts register them.
- **Devices** (BR-03): `POST /off/devices` (register, idempotent), `GET /off/devices`, `POST /off/devices/:id/revoke` (reason; the IT administrator any device, a person their own), `POST /off/devices/wiped`. A revoked device gets `403 DEVICE_REVOKED` with `details[0].wipe = true` on any call.
- **Masters** (FR-02): `GET /off/masters?since=&codes=` returns the registered masters limited by the person's scope (rows changed since, ids removed), the forms with their rules, `expiresAt` (`off.data.max_age_hours`) and the engine's settings.
- **Sync** (FR-03, BR-01, BR-02, FR-09, ADR-216/217/219/220): `POST /off/sync { deviceId, deviceTime, commands[] }` sorts by `seq`, answers each command with `APPLIED`, `REJECTED`, `DEFERRED`, `CONFLICT` or `NEEDS_CONFIRMATION` and, for a replay, the first answer with `replayed`. Conflicts: `POST /off/commands/:id/resolve { choice MINE|SERVER|MERGE, fields }`. Old work: `GET /off/confirmations`, `POST /off/commands/:id/confirm { decision, reason }`. Lists: `GET /off/commands`, `GET /off/commands/:id`.
- **Media** (FR-05): `POST /off/uploads` (starts or resumes), `PUT /off/uploads/:id/chunks/:index`, `POST /off/uploads/:id/complete` (size, type, virus scan; the file is linked to the record the command made and appears among its files).
- **Permissions**: field users use their own device with no permission (every command is checked against the form's permission and the project); `off.device.manage` (system and IT administrators), `off.sync.confirm` (directors, project directors and managers, per project), `off.sync.view_all` (administrators and the auditor). Parameters `off.command.max_age_days` (7), `off.clock.max_drift_seconds` (300), `off.data.max_age_hours` (72), `off.sync.batch_max` (100). Events `off.device.registered|revoked`, `off.sync.completed`, `off.conflict.raised|resolved`.

## 50. Unified Messages app (part 05.01)

Behind feature flag `ff.msg.p0501`; a module of its own, `modules/msg` (`messages.js` the service, `routes.js`, `validators.js`, `index.js`), tables `msg_conversations`, `msg_members`, `msg_messages`, `msg_reactions` (migrations 86 and 87); browser `platform/messages/` (`api.js`, `Chat.jsx`) and `modules/msg/` (`MessagesPage`, `NewConversationPage`, `ChatDock`). The room kind `conv:<id>` of the real-time layer is now backed by `realtimeConversations` in `platform/realtime`.

- **Conversations** (FR-01, FR-02, ADR-221): `GET/POST /msg/conversations`; DIRECT is made once for a pair (`direct_key`), RECORD once for a record (the registered object type decides who may open it), PROJECT, SITE and DEPARTMENT once for a place (permission `msg.channel.manage` for that scope, automatic members), GROUP and TEAM by anyone. External threads are indexed from `comm_messages` and shown read-only.
- **Membership** (FR-06, BR-01, ADR-222): `POST/DELETE/PATCH /conversations/:id/members`; an administrator or a channel manager adds and removes; the last administrator cannot leave; automatic members cannot be removed by hand; a person's own pin, mute, mention-only, archive and read mark are `PUT /conversations/:id/settings`.
- **Messages** (FR-03, FR-04, FR-05, BR-02): `GET /conversations/:id/messages?before=`, `POST` (idempotent by `clientId`; replies, mentions of members only, files uploaded to the conversation, record links the sender can open, voice notes), `PATCH/DELETE /messages/:id`, reactions, forward. Each message is announced as ids only to `conv:<id>` and the members' `user:<name>` rooms (`msg.message.created|updated|deleted`, `msg.conversation.updated`) and told through the notification engine unless muted or mention-only (FR-08).
- **Administration**: `GET /msg/verify` (counts and checksums, `msg.admin.view`), `GET /conversations/:id/export` (compliance CSV, `msg.compliance.export`, audited), job `msg.purge` blanks the text of long-deleted messages.
- **Permissions**: none for direct and group messaging; `msg.channel.manage` (system administrator, directors, project directors and managers, HR manager), `msg.admin.view` (system and IT administrators, auditor), `msg.compliance.export` (auditor). Parameters `msg.edit_window_minutes` (15), `msg.deleted_content_retention_days` (30), `msg.group_max_members` (250).
- **Client** (FR-07): three panes on a computer, two on a tablet (details over the conversation), one on a phone with a back button; a mini dock with small chat windows over any page on a computer, kept in the shell's `extras`.

## 51. Messaging features (part 05.02)

Behind feature flag `ff.msg.p0502`, inside the `msg` module (`features.js` the service, `config.js` the settings; routes, validators and `index.js` extended). Tables `msg_receipts`, `msg_stars`, `msg_pins`, `msg_hidden`, `msg_voice`, `msg_user_settings`, `msg_presence`, `msg_holds`, `msg_member_periods`, `msg_calls`, `msg_config` (migrations 88 and 89).

- **Presence and typing** (FR-01, ADR-226): `POST /msg/presence` heartbeat, `GET /msg/presence`; typing goes through `hub.emitTransient` (not logged, ids only), as do call signals.
- **Receipts** (FR-02, BR-01): `msg_receipts` per (message, person); `read` writes them and publishes `msg.receipt.updated`; group read details via `GET /messages/:id/receipts`; privacy in `msg_user_settings`, overridden when `enforceReadReceipts` is on.
- **Search** (FR-03, ADR-227): `GET /msg/search` is limited to the person's membership periods (`msg_member_periods`, trigger-kept) and hides hidden messages; hits carry the id used by `messages?around=` to jump to context.
- **Edit and delete, stars, pins, hide** (FR-04, FR-05, ADR-228): windows from the active settings; delete for me writes `msg_hidden`.
- **Gallery and voice** (FR-06, FR-07): `GET /conversations/:id/media`; voice notes are files with `msg_voice` (duration, waveform); limits for file, video and voice length are enforced on send.
- **Calls** (FR-08, BR-02, ADR-229): `msg_calls`; `calls.start|join|decline|end|signal`; ICE servers with coturn-REST credentials; ringing is `GET /calls/ringing` plus the `msg.call.started` event; the call page (`/collab/call`) is a WebRTC mesh; calls are never recorded.
- **Retention and legal hold** (FR-09, ADR-228): job `msg.purge` uses `retentionDays` and skips held conversations; holds need `msg.legal_hold.manage`.
- **Settings** (ADR-230): `msg_config` versions (PENDING, SCHEDULED, ACTIVE, RETIRED, REJECTED), workflow type `MSG_CONFIG` (maker-checker), `activeConfig()` promotes scheduled versions that are due; page `/admin/messaging`.
- **Real-time** : `realtimeConversations` supplies the `conv:<id>` rooms; `emitTransient` is new in `platform/realtime`.


## 52. Secure messaging and licence compliance (part 05.03)

Behind feature flag `ff.msg.p0503`; a module of its own, `modules/sec` (`service.js`, `governance.js`, `routes.js`, `validators.js`, `index.js`), shared crypto `src/shared/e2e.js`, tables `sec_devices`, `sec_prekeys`, `sec_conversations`, `sec_envelopes`, `sec_policy`, `sec_licence_reviews`, `oss_register` (migrations 90 and 91).

- **Protocol `erp-e2e-v1`** (ADR-231): per device an ECDSA identity key, an ECDH signed pre-key and one-time pre-keys (private keys stay in the browser as non-extractable CryptoKeys); a message is encrypted once (AES-GCM) and its content key wrapped per receiving device by an HKDF key from ephemeral-static ECDH; each envelope is signed by the sender's identity key. No ratchet (D-276).
- **Relay** (ADR-233): `POST /sec/envelopes` needs an envelope for every active device of every member (else 409 with the devices expected); `GET /sec/envelopes` and `POST /sec/envelopes/ack` empty the ciphertext on delivery; job `sec.purge` removes disappeared messages, old delivery metadata and unfetched envelopes.
- **Devices** (FR-02, BR-02): `POST /sec/devices` (signed pre-key verified), `GET /sec/prekeys/:userId` (public keys; one-time keys are used only by `GET /conversations/:id/bundles`), revoke by owner or `sec.device.manage`.
- **Gate and approvals** (ADR-232): `secureReady` = policy on and licence approved; workflows `OSS_LICENCE_REVIEW` (ITADM, DIR) and `SEC_POLICY` (ITADM or DIR, maker not approver).
- **Unified app**: a secure conversation is a GROUP row of `msg_conversations` flagged by `sec_conversations`; `msg` shows the lock label and "Encrypted message", refuses plaintext sends and member changes, and never has secure text in `msg_messages`.
- **Browser** (`platform/secure`): IndexedDB store, `engine.js` (set-up, sync, send, trust, attachments), `SecureConversation.jsx`.

## 53. Communication Center (part 05.04)

Behind feature flag `ff.msg.p0504`, inside the `msg` module (`autogroups.js`, `comcenter.js`; routes, validators and `index.js` extended). Tables `msg_auto_group_rules`, `msg_auto_group_links`, `msg_instructions`, `msg_acknowledgements`, `msg_announcements`, `msg_announcement_reads`, `msg_escalations`, `msg_actions` (migrations 92 and 93).

- **Auto groups** (FR-01, ADR-235): `autoGroups.sync(companyId)` on `iam.assignment.created|ended` and `iam.user.suspended|deactivated` and in the minute job `msg.comcenter`; rules change through workflow `MSG_AUTOGROUPS` (approver ITADM or DIR, maker not approver).
- **Instructions** (FR-03, BR-01, ADR-236): `POST /msg/messages/:id/instruction`, `POST /msg/instructions/:id/ack`, `POST /msg/acknowledgements/bulk`, `GET /msg/instructions` (register, CSV export), `GET /msg/acknowledgements/pending`; escalation in `instructions.escalate` at the due time (T-02). Events `msg.instruction.created|acknowledged|completed|escalated`.
- **Announcements** (FR-04, ADR-237): CRUD, publish (now or scheduled), read, confirm with quiz, cancel; the job publishes due ones and expires old ones.
- **Escalations** (FR-06, ADR-239): `POST /msg/conversations/:id/escalate`, `GET /msg/escalations`, `POST /msg/escalations/:id/resolve`; the job escalates the unresolved.
- **Message to action** (FR-05, BR-02, ADR-238): `GET /msg/action-types`, `GET /msg/messages/:id/action-draft`, `POST /msg/messages/:id/to-action`; registry `messageActions`; the task through `tasksOf(db).create`; attachments through `filesOf(db).copyTo`; trace link through `col.trace.requested`.
- **Center** (FR-02): `GET /msg/center/summary` (tiles and pending items); Messages list views `important` and `escalated` and the type views (Teams, Projects, Sites, Departments, ERP-linked).
- **Browser**: `platform/messages/Comm.jsx` (badge, forms, hooks) and the pages Communication Center, Pending Acknowledgements, Instruction Register, Announcements, New Announcement, Auto Groups.

## 54. Company policy management and policy-to-protocol (part 05.05)

Behind feature flag `ff.msg.p0505`; a module of its own, `modules/pol` (`service.js`, `richtext.js`, `routes.js`, `validators.js`, `index.js`), tables `pol_policies`, `pol_versions`, `pol_acknowledgements`, `pol_requirements` (migrations 94 and 95). The draft creators live in the engines: `modules/eng/policy-drafts.js` registers them in `platform/protocol/drafts.js`.

- **Register and lifecycle** (FR-01, ADR-240): `GET/POST /pol/policies`, `GET /pol/policies/:id`; status derived from the versions; policy numbers `POL-nnnn`.
- **Authoring** (FR-02): `PUT /pol/versions/:id` (draft only, row version checked), rich text cleaned by `sanitizeHtml`, attachments as files of entity `pol_version`, `GET /pol/policies/:id/compare` (paragraphs and words).
- **Approval and publication** (FR-03, ADR-241): `POST /pol/versions/:id/submit` starts workflow `POL_VERSION` (head, director); approval publishes (recipients resolved, notified) and, on the effective date, makes the version Active and supersedes the old one; `POST /pol/policies/:id/versions` revises (BR-01).
- **Acknowledgement and knowledge check** (FR-03, FR-04, ADR-242/243): `GET /pol/my`, `POST /pol/versions/:id/read`, `POST /pol/acknowledge` (pass mark, tries); report and CSV for the owner; job `pol.cycle` (hourly): effective dates, new people, reminders, escalation, review reminders (FR-06). Event `pol.acknowledgement.recorded`.
- **Policy-to-protocol** (FR-05, BR-02, ADR-244): `/pol/requirements` (tag, edit, convert, dismiss), `GET /pol/drafts` (administrators' worklist with the state each draft has in its engine).
- **Browser** (`client/modules/pol`): Policy Register with the policy page, Policy Editor (rich text, quiz, applicability with live count, requirements, compare), My Policies, Policy-to-Protocol Drafts.

## 55. Master data governance (part 06.01)

Behind feature flag `ff.mdm.p0601`; module `modules/mdm` (`masters.js`, `service.js`, `integrations.js`, `routes.js`, `validators.js`, `index.js`) and the shared registry `platform/mdm` (`masterTypes`, `masterReferences`, `FORMATS` with the GSTIN check character, `normalise`, `similarity`, `mask`, `mdmOf`). Tables `mdm_records`, `mdm_record_versions`, `mdm_change_requests`, `mdm_duplicates`, `mdm_merge_map`, `mdm_quality_rules`, `mdm_stewards` (migrations 96 and 97).

- **Records and versions** (FR-01, FR-03, ADR-245/249): `GET/POST /mdm/masters/:type/records`, `GET/PUT /mdm/masters/:type/records/:id` (`?asOf=`), `POST …/status`, `GET …/lookup` (ACTIVE only, BR-02), `POST …/check`.
- **Change requests** (FR-05, ADR-246): `GET /mdm/change-requests` (`view=mine|review|all`), `GET /:id`, `POST /:id/cancel`, `POST /:id/resubmit`; workflows `MDM_CHANGE`, `MDM_MERGE` (resolver `mdm.steward`, ACCMGR when financial), evidence of duplicates and score for the approver.
- **Duplicates and merge** (FR-02, BR-01, ADR-247/248): `GET /mdm/duplicates`, `POST /duplicates/scan`, `POST /duplicates/:id/dismiss`, `POST /mdm/merge`; `GET …/resolve`, `GET …/references`.
- **Quality and stewards** (FR-04, FR-07): `GET /mdm/quality`, `GET/POST /mdm/config` (workflow `MDM_CONFIG`), `GET /mdm/config/export`; `POST …/review` clears staleness.
- **Dashboard** (FR-08): `GET /mdm/dashboard`. Job `mdm.cycle` (hourly): scheduled versions into force, duplicate scan.
- **Integration**: object type `mdm_record` (resolves merged ids), Excel import `MDM_PARTNER` (each row a change request) and export `mdm.partners` (FR-06); events `mdm.change.requested`, `mdm.record.changed`, `mdm.record.merged`.
- **Browser** (`client/modules/mdm`): Master Data Governance, Master Change Requests, Duplicate Candidates (compare and merge), Data Quality Rules & Stewards, Master Records (detail with history, as of, quality, references).

## 56. Common masters (part 06.02)

Behind feature flag `ff.mdm.p0602` (inside the `mdm` module, which needs `ff.mdm.p0601` on). Code: `modules/mdm/common.js` (definitions and engine), `common-integrations.js` (lookups, Excel), routes in `routes.js`. Tables `mdm_uoms`, `mdm_gst_rates`, `mdm_hsn_sac`, `mdm_tds_sections`, `mdm_states`, `mdm_districts`, `mdm_currencies`, `mdm_exchange_rates`, `mdm_banks`, `mdm_payment_terms`, `mdm_lookup_lists`, `mdm_lookups` (migrations 98 and 99); a row without a company is a system row (ADR-250).

- **Registers** (FR-01 to FR-09): `GET /mdm/common` (definitions), `GET/POST /mdm/common/:master`, `GET/PUT /mdm/common/:master/:id`, `POST …/retire`; filters, search, `asOf`, `status`.
- **Statutory changes** (BR-01, ADR-251): GST rates, HSN/SAC and TDS sections change by proposal from a date, workflow `MDM_TAX_CHANGE` (ACCMGR then CFO), rows of `mdm_change_requests` shown in the 06.01 worklist.
- **What modules ask**: `GET /mdm/tax/gst?hsn=|code=&date=`, `GET /mdm/tax/tds?section=&date=`, `GET /mdm/exchange-rate?currency=&date=`, `GET /mdm/uoms/convert?quantity=&from=&to=` (BR-02, ADR-252); the service `commonOf(db).tax`.
- **Lookups** (ADR-253): `/api/v1/mdm/lookups/{uoms,states,districts,gst-rates,hsn-sac,tds-sections,currencies,banks,payment-terms}` and one per list (`/mdm/lookups/priority` …) in the person's language; `GET/PUT /mdm/lookup-lists/:list` for the manager.
- **Excel**: import types `MDM_UOM`, `MDM_GST_RATE`, `MDM_HSN_SAC`, `MDM_TDS_SECTION`, `MDM_STATE`, `MDM_DISTRICT`, `MDM_CURRENCY`, `MDM_EXCHANGE_RATE`, `MDM_BANK`, `MDM_PAYMENT_TERM`, `MDM_LOOKUP`; export sources `mdm.common.<master>`. Event `mdm.common.changed`.
- **Browser**: one register page per master (`/admin/master-data/common/<page>`, `CommonMasterPage.jsx`) and the Lookup List Manager; the partner form of 06.01 takes its State from the states master.

## 57. Item master, resource catalogue and item selector (part 06.03)

Behind feature flag `ff.mdm.p0603` (in module `mdm`). Code: `modules/mdm/items.js` (service, workflow `MDM_ITEM`, object type and file entity `mdm_item`, where-used registry `itemReferences`), `item-integrations.js` (lookup `items`, Excel import `MDM_ITEM`, export `mdm.items`); client `platform/items/ItemSelector.jsx` and `modules/mdm/Item*.jsx`. Tables `mdm_item_categories`, `mdm_items`, `mdm_item_uoms`, `mdm_item_resources`, `mdm_item_makes`, `mdm_item_alternates`, `mdm_item_code_counters`, `mdm_item_user_marks`, `mdm_item_legacy_map` (migrations 100 and 101).

- **Categories** (FR-02, ADR-255): `GET/POST /mdm/item-categories`, `PUT /mdm/item-categories/:id`, `GET …/:id/history`.
- **Items** (FR-01, FR-03, FR-05, ADR-254/256): `GET /mdm/items/register` (List Report) and `…/register/export`, `POST /mdm/items/check` (FR-07), `POST /mdm/items` (request), `GET/PUT /mdm/items/:id`, `POST …/resubmit`, `POST …/versions`, `POST …/status`, `GET …/where-used` (BR-01).
- **Units** (T-01, ADR-257): `PUT /mdm/items/:id/uoms`, `GET …/convert` through the calculation engine.
- **Bill of resources** (FR-04, BR-02): `PUT /mdm/items/:id/resources`. Makes and alternates: `POST …/makes`, `POST …/makes/:makeId`, `POST …/alternates`.
- **Selector** (FR-06, T-03): `GET /mdm/items/search`, `POST /mdm/items/:id/mark`, `GET /mdm/lookups/items`.
- **Migration** (FR-08, ADR-258): `GET /mdm/items/migration`, `POST /mdm/items/migration/map`.
- **Platform**: `listExports` (ADR-259) lets a module's list use the List Report's export service.
- **Browser**: Item Master (category tree beside the List Report), Item (object page with its tabs), New Item wizard, Item Categories & Attribute Templates, Item Migration; the selector in the sample request lines (AC-01), the bill of resources and the alternates.

## 58. Business partner master (part 06.04)

Behind feature flag `ff.mdm.p0604` (in module `mdm`). Code: `modules/mdm/partners.js` (service, list `mdm.partners`, workflows `MDM_PARTNER`, `MDM_PARTNER_BANK`, `MDM_PARTNER_STATUS`, object type and file entity `mdm_partner`, registry `partnerActivity`, parameters), `partner-integrations.js` (lookups, Excel import `MDM_BUSINESS_PARTNER`); client `modules/mdm/BusinessPartnersPage.jsx`, `PartnerPage.jsx`, `PartnerRegistrationPage.jsx`, `PartnerApprovalsPage.jsx`. Tables `mdm_partners`, `mdm_partner_roles`, `mdm_partner_gstins`, `mdm_partner_addresses`, `mdm_partner_contacts`, `mdm_partner_banks`, `mdm_partner_documents`, `mdm_partner_tds`, `mdm_partner_status_requests` (migrations 102 and 103).

- **Registration** (FR-01, FR-07, ADR-260/261): `POST /mdm/partners/check`, `POST /mdm/partners` (a Prospect, or sent with `submit`), `PUT /mdm/partners/:id`, `POST …/submit`.
- **Register and 360** (FR-08): `GET /mdm/partners/register` (List Report) and `…/export`, `GET /mdm/partners/:id`, `GET …/summary`, `GET …/selectable` (BR-02), `GET …/payment-status`.
- **Details**: `PUT …/details`, `POST …/gstins`, `POST …/gstins/verify`, `POST …/documents`, `POST …/documents/:docId/verify`, `PUT …/tds`.
- **Banks** (FR-02, BR-01, BR-03, ADR-262/263): `POST …/banks` (change, payments held), `POST …/banks/:bankId/confirm` (code or call-back), `POST …/banks/:bankId/verify`, `GET …/banks/:bankId/reveal` (finance, logged).
- **Status** (FR-06, ADR-264): `POST …/status` (hold, release, inactive, active), `POST …/blacklist` (director's approval).
- **Worklist**: `GET /mdm/partners/queue`. Daily job `mdm.partner_compliance`. Lookups `/mdm/lookups/partners|vendors|subcontractors|labour-contractors|clients|consultants|transporters|service-providers`.
- **Events**: `mdm.partner.registered|activated|changed|status_changed|bank_changed|payment_hold|document_expiring`.

## 59. Chart of accounts, cost codes and financial dimensions (part 06.05)

Behind feature flag `ff.mdm.p0605`; a module of its own, `modules/fin` (`service.js`, `integrations.js`, `routes.js`, `validators.js`, `index.js`), route prefix `/api/v1/fin`. Tables `fin_account_groups`, `fin_accounts`, `fin_dimension_rules`, `fin_cost_heads`, `fin_cost_codes`, `fin_category_mappings`, `fin_master_changes` (migrations 104 and 105); a row without a company is the template a company copies the first time it opens its chart (ADR-265, ADR-269).

- **Chart** (FR-01, FR-02): `GET /fin/accounts` (groups, accounts with their dimension rules, missing control accounts, pending changes), `GET /fin/accounts/export` (CSV, audited), `GET /fin/accounts/:id`, `GET /fin/account-groups`, `GET /fin/schedule-iii` (lines of Schedule III Division I with their groups and accounts, and whether the mapping is complete, T-02).
- **Changes** (ADR-266): `POST /fin/accounts`, `PUT /fin/accounts/:id`, `POST …/block`, `PUT …/dimension-rules`, `POST /fin/account-groups`, `PUT /fin/account-groups/:id`, `POST /fin/cost-heads`, `PUT …/:id`, `POST /fin/cost-codes`, `PUT …/:id`, `POST /fin/category-mappings` answer 202 with the change; `GET /fin/changes`, `GET /fin/changes/:id`, `POST …/resubmit`, `POST …/withdraw`. Workflow `FIN_MASTER_CHANGE` (accounts manager when project controls proposed it, then the CFO); the change is applied by the approval hook. `DELETE /fin/accounts/:id` only for an unused account (BR-02, ADR-267).
- **Posting check** (FR-04, BR-01, T-01, ADR-268): `finOf(db).validatePosting(companyId, { accountId | accountCode, source: MANUAL | ENGINE, dimensions })` and `POST /fin/postings/check`. Dimension values are checked against `org_branches`, `org_projects`, `org_sites` (a site of the project), `org_cost_centres` (COST and PROFIT), `org_departments`, `iam_users`; WBS and equipment by form (D-307). `accountPostings.register()` is where the ledgers report postings (D-308).
- **Cost structure** (FR-03): `GET /fin/cost-heads` (heads and codes), cost heads numbered 1, 1.1 …, a top head posted to an account.
- **Item category mapping** (FR-05, AC-01): `GET /fin/category-mappings` (every category with its stock account, consumption account and cost code, own or inherited from its parent, and the list of categories without one), `finOf(db).resolveCategory(companyId, categoryId, date)` for the posting engine; a new mapping applies from its date and retires the earlier one the day before.
- **Import** (FR-06): `POST /fin/import/preview` (the mapping report: each ledger with the group, type and control account it lands in, or why not) and `POST /fin/import` (the mapped ledgers as one change). The Tally group map is `TALLY_GROUP_MAP` in `service.js` (D-309).
- **Lookups**: `/api/v1/fin/lookups/accounts`, `/manual-accounts` (open to manual journals), `/cost-codes`. Object type `fin_account`. Events `fin.master.change_requested`, `fin.account.changed`, `fin.cost_code.changed`, `fin.category_mapping.changed`.
- **Browser** (`client/modules/fin`): Chart of Accounts (tree with filters, Schedule III, import with the mapping report, changes, export), Account (properties, dimension rules, mapping, changes, check a posting), Cost Heads & Cost Codes, Item Category → GL / Cost Code Mapping.
- **Permissions**: `fin.coa.view` (finance, project, procurement, estimation and planning roles), `fin.coa.edit` and `fin.import` (ACCMGR), `fin.costcode.edit` (ACCMGR, PCMGR); the CFO approves.

## 60. Rate analysis engine and schedule of rates library (part 06.06)

Behind feature flag `ff.mdm.p0606` (in module `mdm`, which needs `ff.mdm.p0601` to `ff.mdm.p0603` on). Code: `modules/mdm/rates.js` (service, workflow `MDM_RATE_ANALYSIS`, evidence panel, object type `ra_analysis`), `rate-integrations.js` (Excel import types, lookup), routes in `routes.js`. Tables `ra_resource_rates`, `ra_sor_books`, `ra_sor_items`, `ra_analyses`, `ra_analysis_lines` (migrations 106 and 107). Formulas `ra.line_amount` and `ra.unit_rate` in `platform/calc/builtins.js` (ADR-270, ADR-271).

- **Resource rates** (FR-01): `GET/POST /mdm/resource-rates`, `PUT …/:id` (only a rate no analysis used), `POST …/:id/retire`, `GET …/lookup?itemId=&region=&projectId=&date=`. Excel import `MDM_RESOURCE_RATE`.
- **Schedules of rates** (FR-02): `GET/POST /mdm/sor-books`, `GET …/:id`, `PUT …/:id/items` (draft edition), `POST …/:id/activate`, `POST …/:id/editions`, `GET /mdm/sor-items?q=`; Excel import `MDM_SOR_ITEM`; lookup `/mdm/lookups/sor-items`.
- **Analyses** (FR-03 to FR-06, BR-01, BR-02, ADR-272/273): `GET /mdm/analyses` (and `/export`), `POST /mdm/analyses/start` (from a template or the bill of resources), `POST /mdm/analyses`, `GET/PUT/DELETE /mdm/analyses/:id`, `POST …/recalculate`, `…/submit`, `…/withdraw`, `…/cancel`, `…/amend`, `GET …/compare?with=`, `…/history`, `…/print`.
- **Impact** (FR-05, T-02): `GET /mdm/analyses/impact?itemId=&newRate=&region=&projectId=`; nothing is saved.
- **For other modules**: `ratesOf(db).analyses.releasedRate(companyId, workItemId, { region, projectId, date })`; events `mdm.resource_rate.changed`, `mdm.sor.activated`, `mdm.analysis.created`, `mdm.analysis.released`.
- **Access** (ADR-274): project records through `scopeFilter`/`check` of the permission engine; `mdm.analyse.{view,create,edit,delete,submit,approve,cancel,amend,print,export}` and `mdm.rate.edit`.
- **Browser**: Resource Rate Library, Schedule of Rates, Rate Analyses (register), Rate Analysis (object page: components, add-ons, SOR, versions with compare, history; new and change form), Rate Change Impact (report).

## 61. Employee master and employment records (part 07.01)

Behind feature flag `ff.hr.p0701`; module `modules/hr` (`employees.js` service, lists, workflows and file/object registrations; `integrations.js` lookups and the Excel import; `routes.js`, `validators.js`, `index.js`). It is the first module of Workforce-First (M07). Tables `hr_employees`, `hr_employee_statutory`, `hr_employee_banks`, `hr_employee_contacts`, `hr_employee_education`, `hr_employee_experience`, `hr_employee_documents`, `hr_employee_changes`, `hr_employee_history` (migrations 108 and 109).

- **Two statuses** (ADR-275): the record (`record_status`: Draft, Submitted, Approved, Returned, Rejected, Cancelled) is approval-controlled by workflow `HR_EMPLOYEE`; the employment status (`employment_status`: Active, Notice, Separated, Absconding) is effective-dated and changes only by an approved request.
- **Locked after approval** (BR-02): personal data, statutory, bank, employment and status changes are rows of `hr_employee_changes` (types PROFILE, STATUTORY, BANK, EMPLOYMENT, SEPARATION), each with its workflow (`HR_EMP_PROFILE`, `HR_EMP_STATUTORY`, `HR_EMP_BANK` with payroll verification, `HR_EMP_EMPLOYMENT` with the director for senior grades, `HR_EMP_SEPARATION`) and an effective date. An approved change whose date has not come is Scheduled; the daily job `hr.employee_cycle` (00:15) applies it. The payload of a change is encrypted (it may hold a PAN).
- **Sensitive data** (BR-01, ADR-276): PAN is encrypted with the vault of 04.07 and kept with a hash (duplicates) and its last four characters; Aadhaar is kept only as its last four digits and a hash; bank account numbers are encrypted with a hash and the last four digits. HR, payroll (`hr.employee.sensitive.view`) and the employee see them; everyone else sees them masked in the API, list, export, print and search. The full account number is shown on request and logged.
- **Who sees whom** (ADR-277): `hr.employee.view` (HR, payroll, director, auditor) sees the company; `hr.employee.team.view` (every internal role) sees the people in the reporting line and the staff deployed to the projects and sites of their assignments, approved records only and basic data; an employee sees and changes (by request) their own record without any permission, through `/employees/me`.
- **Access follows employment** (BR-02): on the effective date of a separation or absconding the employee master calls user management (`userAdminOf(db).deactivate`) and records the result; when the account cannot be deactivated (open items with no successor) the employee shows "Access was NOT removed" and the HR overview raises it. Accounts are created from the employee record or linked to it (`/employees/:id/user`, `/link-user`) through the same service (FR-08).
- **API** `/api/v1/hr/employees`: list, `/export`, `/overview`, `/queue`, `/changes`, `/me`, `/me/changes`, `/check`, create, `GET/PATCH/DELETE /:id`, `/submit`, `/withdraw`, `/cancel`, `/amend`, `/details`, `/history`, `/print`, `/documents`, `/documents/:docId/verify`, `/banks/:bankId/verify`, `/banks/:bankId/reveal`, `/user`, `/link-user`, `/changes/:changeId/cancel`; lookups `/api/v1/hr/lookups/employees|designations|branches`; Excel import type `HR_EMPLOYEE` (every row is entered and sent for approval).
- **Events**: `hr.employee.activated`, `hr.employee.updated`, `hr.employee.separated`; widget `hr.headcount`; the Employee 360 takes tabs from other parts through `employeeRelated.register` (attendance, leave, assets, training).
- **Browser** (`client/modules/hr`): HR Overview, Employee Directory, Employee 360 (also `?me=1`), New Employee wizard (duplicate check as it is typed, documents).

## 62. Recruitment, manpower requisition and onboarding (part 07.02)

Behind feature flag `ff.hr.p0702` (in module `hr`, which needs `ff.hr.p0701` on). Code: `modules/hr/recruitment.js` (service, lists, workflows `HR_REQUISITION` and `HR_OFFER`, evidence panels, object types `hr_requisition` and `hr_candidate`, file entity `hr_candidate`), `recruit-routes.js` (including the public offer link), `recruit-validators.js`. Tables `hr_headcount_plans`, `hr_requisitions`, `hr_candidates`, `hr_interviews`, `hr_offers`, `hr_onboarding_tasks` (migrations 110 and 111).

- **Requisitions** (FR-01, BR-01, ADR-280, ADR-284): `/hr/requisitions` (list, export, create, `GET/PATCH/DELETE /:id`, `/submit`, `/withdraw`, `/cancel` (an approved one is closed), `/amend`, `/compare`, `/history`, `/print`, `/plan-check`); `/hr/plans` for the headcount plan. Chain: department or project head (PM or PD), HR manager, the director beyond the plan.
- **Pipeline** (FR-02, FR-03, ADR-281): `/hr/candidates` (list, `/board`, create, `GET /:id`, `/stage` with undo, `/checks`, `/prejoining`, `/documents`, `/join`, `/interviews`), `/hr/interviews/:id/feedback|cancel`, `/hr/interviews/mine`.
- **Offers** (FR-04, BR-02, ADR-282): `/hr/offers` (list, export, `/preview` of the CTC breakup, create, `GET/PATCH/DELETE`, `/submit`, `/withdraw`, `/cancel`, `/amend`, `/compare`, `/send`, `/accept`, `/print`); public `/api/v1/hr/offer-link/:token` (read, `/respond`, `/prejoining`), page `/offer-response`.
- **Joining** (FR-05 to FR-07): `candidates.join` creates the employee through the employee master (07.01) with everything captured and the checklist (`/hr/onboarding`, parameter `hr.onboarding.checklist`) as rows and as tasks of 04.08; the user account is created from the approved employee (`/hr/employees/:id/user`).
- **Jobs and events**: `hr.recruitment_cycle` (00:25: lapsed offers, retention of rejected candidates, ADR-283); events `hr.requisition.approved`, `hr.candidate.stage_changed`, `hr.candidate.joined`, `hr.offer.approved|accepted|declined`.
- **Browser**: Manpower Requisitions, Requisition, New Requisition, Candidate Pipeline (board), Candidate, Offers, Offer Builder, Onboarding Checklist, and the public offer page.

## 63. Deployment, transfers and project/site assignment (part 07.03)

Behind feature flag `ff.hr.p0703` (in module `hr`, which needs `ff.hr.p0701` on). Code: `modules/hr/deployments.js` (service: deployments, crews, site plan, board, eligibility, daily cycle; workflow `HR_DEPLOYMENT`, evidence panel, object types `hr_deployment` and `hr_crew`, the grant and holder sources, the Employee 360 tab), `transfers.js` (service and workflow `HR_TRANSFER`, resolvers `hr.transfer.from_pm` and `hr.transfer.to_pm`, object type `hr_transfer`), `deploy-routes.js`, `deploy-validators.js`, `deploy-integrations.js` (lookup `hr/crews`, import type `HR_DEPLOYMENT`); `platform/authz/grant-sources.js` (the extension point); migrations `…112_hr_deployments` (tables `hr_site_plans`, `hr_crews`, `hr_crew_members`, `hr_deployments`, `hr_transfers`) and `…113_seed_hr_p0703`.

- **Deployments** (FR-01, BR-01, ADR-286, ADR-287): `/hr/deployments` (list, export, create, `GET/PATCH/DELETE /:id`, `/submit`, `/withdraw`, `/cancel` (an approved one is ended today), `/amend`, `/move`, `/compare`, `/history`, `/print`, `/plan-check`, `/eligibility`); `/hr/site-plans` for the planned posts. Chain: the project manager (`PM|HRMGR`), and the project director when the site has no post for the designation or the posts are full. Approved = locked; a change is a new revision approved again.
- **Access and groups** (FR-05, ADR-285): `grantSources` in the permission engine and `holderSourcesOf` in the messaging auto groups turn an approved deployment that covers today into a site-scoped (or project-scoped) role holding for the employee's user; `hr.deployment.changed` (`APPROVED`, `STARTED`, `AMENDED`, `CHANGED`, `ENDED`, `CLOSED`) clears the engine's cache and re-syncs the groups. Roles that may be given: parameter `hr.deployment.grantable_roles`.
- **Crews** (FR-03): `/hr/crews` (list, create, `GET/PATCH /:id`, `/members`, `/members/:memberId/end`); the supervisor of a crew keeps its members (`hr.crew.members`), anyone with `hr.crew.edit` keeps any crew in scope; a member is deployed at the site and in one crew at a time; lookup `hr/crews` (parent = site).
- **Board** (FR-04, ADR-291): `GET /hr/deployment-board` (per site: people by crew, counts by designation against the plan, waiting changes) and `/print`; the drag is `POST /hr/deployments/:id/move`.
- **Transfers** (FR-02, ADR-288, ADR-289): `/hr/transfers` (list, export, create, `GET/PATCH/DELETE /:id`, `/submit`, `/withdraw`, `/cancel` (undoes an approved one before it takes effect), `/amend`, `/handover`, `/compare`, `/history`, `/print`). Chain: current project manager, receiving project manager (another project), HR manager. Approval ends the old primary deployment on the relieving date and creates the new one from the joining date.
- **History and import** (FR-06, FR-07): `GET /hr/employees/:id/deployments` and the Deployments tab on Employee 360; import type `HR_DEPLOYMENT` (each row a deployment waiting for approval).
- **Jobs and events**: `hr.deployment_cycle` (00:35, ADR-292); events `hr.deployment.changed`, `hr.transfer.approved`; widget `hr.deployed`.
- **Browser**: Deployment Board, Deployments, Deployment, New Deployment / Bulk Deploy, Crews & Gangs, Crew, Transfers, Transfer, Transfer Request.

## 64. Shifts, work calendars and attendance policies (part 07.04)

Behind feature flag `ff.hr.p0704` (in module `hr`, which needs `ff.hr.p0701` on). Code: `modules/hr/att-calc.js` (the calculations, no database: shift span and window, `evaluateDay`, weekly offs, rotating patterns, attendance periods), `attendance.js` (service: shifts, policy versions, assignments, resolution, rosters and changes, periods; workflows `HR_ATT_POLICY` and `HR_ROSTER_CHANGE`; object types `att_policy` and `att_shift`), `att-routes.js`, `att-validators.js`; migrations `…114_att_config` (tables `att_shifts`, `att_policies`, `att_policy_assignments`, `att_rosters`, `att_roster_changes`, `att_period_defs`, `att_periods`) and `…115_seed_hr_p0704`.

- **Shifts** (FR-01, ADR-293): `/hr/att/shifts` (list, export, `active`, create, `GET/PATCH /:id`).
- **Policies** (FR-04, ADR-295): `/hr/att/policies` (list, export, `codes`, create, `GET/PATCH/DELETE /:id`, `/submit`, `/withdraw`, `/cancel`, `/amend` (a new version with its date), `/compare`, `/print`); `POST /hr/att/evaluate` works out a day's punches with the rules given or the ones that resolve. Chain: HR manager, and the director when it touches pay.
- **Assignment and resolution** (FR-03, FR-05, BR-01, ADR-294): `/hr/att/assignments` (list, create, `/:id/end`), `GET /hr/att/resolve` (policy, shift, weekly off, holiday and the source of each), `GET /hr/att/my-shift` (everyone sees their own days); `resolveFor(companyId, employeeId, date)` for other modules.
- **Rosters** (FR-02, ADR-297): `/hr/att/rosters` (patterns), `/hr/att/roster-board`, `/hr/att/roster-changes` (a day or a swap, `/submit`, `/withdraw`, `/cancel`). Chain: supervisor then project manager.
- **Periods** (FR-06, ADR-296): `/hr/att/period` (start day from a date), `/hr/att/periods`, `/:id/close`.
- **Events**: `att.policy.approved`, `att.assignment.changed`, `att.roster.changed`, `att.period.closed`; widget `att.roster_waiting`.
- **Browser**: Shifts, Shift Editor, Roster Planner, Attendance Policies, Policy Rules Editor (with examples), Policy Assignment (hierarchy, who gets what, attendance period).

## 65. Geo-fenced mobile attendance (part 07.05)

Behind feature flag `ff.hr.p0705` (in module `hr`, which needs `ff.hr.p0701` on). Code: `modules/hr/punches.js` (service: the decision on a punch, the ways in, anomalies and their review, visits, the report of the day, site settings, retention; workflows `HR_ATT_VISIT` and `HR_ATT_ANOMALY`; the offline form `attendance_punch`; object type `att_punch`; file entity `att_punch`), `punch-routes.js`, `punch-validators.js`; migrations `…116_att_punches` (tables `att_punches`, `att_anomalies`, `att_visits`, `att_device_bindings`, `att_site_settings`) and `…117_seed_hr_p0705`. The routes are under `/api/v1/att`.

- **Punches** (FR-01 to FR-07, ADR-298): `POST /att/punches` (the phone; `Idempotency-Key` is the client id), `/punches/crew` (the supervisor, group photo), `/punches/kiosk` (badge), `/punches/device` (biometric interface), `GET /punches/context`, `/punches/today`, `/punches` (list), `/punches/:id/selfie` (the person and reviewers). Result: ACCEPTED, FLAGGED, PENDING (a visit) or REJECTED with its reason.
- **Anomalies** (FR-08, ADR-299, ADR-301): `GET /att/anomalies`, `POST /anomalies/:id/review`, `/anomalies/bulk-review`. Repeated outside-fence acceptances also go to the HR manager.
- **Report** (FR-09 and section 10): `GET /att/report/today` (and `/export`): by site deployed, expected, present, absent, late, outside the fence, rejected, waiting; every count opens its punches. `GET/PUT /att/site-settings/:siteId`.
- **Jobs and events**: `att.punch_retention` (00:45, FR-09); events `att.punch.recorded` (for the register, DPR labour and dashboards), `att.anomaly.raised`, `att.anomaly.reviewed`; widget `att.anomalies_open`.
- **Browser**: Punch In/Out (map, fence status, selfie, offline queue), Crew Punch, Kiosk Mode, Attendance Anomalies, Today's Attendance (with the site settings).

## 66. Attendance register, regularisation, overtime and device import (part 07.06)

Behind feature flag `ff.hr.p0706` (module `hr`; needs 07.05). Code: `modules/hr/att-register.js` (the status engine, recompute, register, daily list, muster roll, period lock, reopen workflow, arrears), `att-requests.js` (regularisation, overtime and manual entry: one factory, three workflows, the approvals worklist), `reg-integrations.js` (the import type `ATT_DEVICE_PUNCH`), `reg-routes.js`, `reg-validators.js`. Tables: `att_daily`, `att_regularisations`, `att_overtime_requests`, `att_manual_entries`, `att_period_locks`, `att_arrears`.

- **Engine** (ADR-303): inputs of a day are read, `attendanceOf(db).resolveFor` gives shift, policy and day type, `evaluateDay` (07.04) gives the status, and the register adds visits (on duty), leave through `registerLeaveSource`, approved manual entries, regularised times and the overtime cap. Pay: present 1, half day 0.5, absent 0 with loss of pay 1, weekly off and holiday paid, a missing punch neither paid nor lost until regularised; late and early-going sets cost half a day.
- **Lock and arrears** (ADR-304): `POST /att/period-locks` or `/att/periods/:id/lock`; `GET /att/periods/status` shows what still blocks. Event `att.period.locked` carries the totals for payroll. A locked day only changes through `att_arrears` (`GET /att/arrears`).
- **Requests** (ADR-305): `/hr/regularisations`, `/hr/overtime-requests`, `/hr/manual-entries` (list, get, create, update, delete, submit, withdraw, cancel, amend, history, print, export). `GET /att/approvals` and `POST /att/approvals/bulk` for the worklist.
- **Reports**: `GET /att/register` (+ export, print), `/att/muster`, `/att/daily`, `/att/day`.
- **Jobs and events** (ADR-306): the bus consumer `att.register` on `att.punch.recorded`, job `att.register_nightly` (01:05), widget `att.missing_punches`; events `att.period.locked`, `att.period.reopened`, `att.arrears.raised`, `att.regularisation.approved`, `att.overtime.approved`, `att.manual.approved`.
- **Browser**: Monthly Attendance Register, Daily Attendance, Regularisation Request, Overtime Request, Attendance Approvals, Period Lock.

## 67. Leave management (part 07.07)

Behind feature flag `ff.hr.p0707` (module `hr`; needs 07.06 and 07.04). Code: `modules/hr/lv-calc.js` (days with the sandwich rule and half days, accrual with pro-rata, year-end of a balance; no database), `leave.js` (types, ledger and balances, accrual, comp-off, applications and their approval, adjustments, calendar, year-end, the leave source of the register), `lv-routes.js`, `lv-validators.js`. Tables: `lv_types`, `lv_entitlements`, `lv_ledger`, `lv_applications`, `lv_adjustments`, `lv_year_runs`.

- **Ledger** (ADR-308): balance of a person, a type and a year is the sum of `lv_ledger`; keys make every credit happen once. `GET /hr/leave/balance`, `/hr/leave/ledger`, report `GET /hr/leave/balances`.
- **Applications** (ADR-309 to 311): `/hr/applications` (list, get, create, update, delete, submit, withdraw, cancel, amend, history, print, export); `GET /hr/leave/check` for the form (days, balance after, clashes, problems); `/hr/leave/approvals` and `/bulk`.
- **Attendance** (ADR-310): approval queues the recompute of the register; leave shows as `ON_LEAVE` (paid or loss of pay); cancellation and amendments reverse it.
- **Accrual and comp-off**: `POST /hr/leave/accrual/run`; daily job `lv.daily` (00:50) credits the month, comp-off from the register and lapses expired comp-off.
- **Year-end** (ADR-312): `GET /hr/leave/year-end/preview`, `POST /hr/leave/year-end`.
- **Delegation** (04.02): an approver on approved leave who named a cover gets a delegation for the days, ended when the leave is cancelled or replaced.
- **Events**: `lv.application.approved`, `lv.application.cancelled`, `lv.balance.adjusted`, `lv.year_end.processed`, `lv.encashment.input`; widget `lv.approvals_waiting`.
- **Browser**: Apply Leave, My Leave, Leave Approvals, Team Leave Calendar, Leave Balance Report, Leave Types & Rules, Year-End Processing.

## 68. Contract labour (part 07.08)

Behind feature flag `ff.hr.p0708` (module `hr`; needs 07.03 and the partner master 06.04). Code: `modules/hr/labour.js` (workers, contractor compliance and strength, wage rates, the guards of a deployment, the cards, the daily check), `lab-routes.js`, `lab-validators.js`, `lab-integrations.js` (the lookup `hr/workers` and the import type `HR_WORKER`). Tables: `lab_workers`, `lab_contractor_compliance`, `lab_wage_rates`.

- **Contractors** (FR-01, FR-06, FR-08): the labour contractors are the partners with the role LABOUR_CONTRACTOR; `GET /hr/labour/contractors` gives licence state (VALID, EXPIRING, EXPIRED, NO_LICENCE, OVER) and the strength of a day; `PUT .../compliance` sets licence, registrations and the licensed number. Daily job `lab.daily` (00:55) tells HR once for each licence state and expires medical clearances.
- **Workers** (FR-02, FR-03, FR-07, ADR-313): `/hr/workers` (list, get, create, update, delete, submit, withdraw, cancel, amend, history, print, export), `PUT /clearance`, `PUT /photo`, `POST /ppe`, `POST /blacklist` and `/unblacklist`. Approval: supervisor or coordinator, then the HR manager (matrix `HR_WORKER`).
- **Guards** (ADR-314): age on every write; `deploymentGuards` (licence, licensed number, clearance) called by the deployment service for each worker; `punchCheck` for punches.
- **Wage rates** (FR-04, ADR-315): `/hr/labour/wage-rates` and `GET .../applicable`; approval HR manager, then the commercial manager for contract rates (matrix `HR_LAB_WAGE`).
- **Cards** (FR-05, ADR-316): `POST /hr/workers/cards` returns the cards with their QR as SVG; the kiosk and the crew punch accept workers.
- **Events**: `lab.worker.registered`, `.updated`, `.clearance_changed`, `.blacklisted`, `.reinstated`, `lab.contractor.compliance_changed`, `lab.contractor.licence_expiring`, `lab.wage_rate.approved`; widget `lab.licences_expiring`.
- **Browser**: Workers Register, Register Worker, Worker, Labour Contractors, Contractor compliance, Wage Rates & Minimum Wages, Print Labour ID Cards.

## 69. Employee & manager self-service (part 07.09)

Behind feature flag `ff.hr.p0709` (module `hr`; needs 07.06 and 07.07). Code: `modules/hr/ess.js` (my home and attendance, the team, the letters), `ess-routes.js`, `ess-validators.js`. Table `ess_requests` (letters).

- **My HR / My Attendance** (FR-01): `GET /hr/ess/home`, `/attendance`, `/profile-changes`; always the caller's own employee (422 `NO_EMPLOYEE` if the user has none).
- **Profile changes** (ADR-317): the page posts `POST /hr/employees/me/changes` of 07.01.
- **My Team** (FR-02, ADR-318): `GET /hr/ess/team` (reportees by recursive query, presence on a day, approvals waiting by kind, away in 14 days), `GET /hr/ess/team/members/:id` (404 unless in the line, non-sensitive fields).
- **Letters** (FR-03, ADR-319): `/hr/ess/letters` (create, update, delete, submit, withdraw, cancel, history, issue, content); workflow `HR_ESS_LETTER` (HR manager); issue publishes a CERTIFICATE record and generates the PDF with the template library.
- **Events**: `ess.letter.approved`, `ess.letter.issued`; widget `ess.team_present`.
- **Browser**: My HR, My Attendance, Profile Change Request, Letter Request, My Team; Hindi through the `ess` namespace (ADR-320).

## 70. Training, certifications and skills (part 07.10)

Behind feature flag `ff.hr.p0710` (module `hr`; needs 07.01, uses 07.03 and 07.08). Code: `modules/hr/training.js` (courses, sessions, attendance, certificates, skills, compliance, the daily watch), `trn-routes.js`, `trn-validators.js`, `trn-integrations.js` (Excel import of certificates). Tables `trn_courses`, `trn_sessions`, `trn_attendance`, `trn_cert_types`, `trn_certifications`, `trn_skill_defs`, `trn_skills`.

- **Sessions** (FR-01, ADR-321): `/hr/sessions` (list, calendar, get, create, update, delete, submit, withdraw, cancel, reschedule, complete, history, print, qr, nominations, attendance, feedback, export). Workflow `HR_TRN_SESSION` for an external session with a fee.
- **QR sign-in** (ADR-324): `GET /hr/sessions/:id/qr` (trainer side), `POST /hr/training/sign-in` (the person).
- **Certificates** (FR-03, ADR-322, ADR-323): `/hr/training/certs` (list, create, get, update, delete, verify, revoke, export, `check`); `assignmentGuards` called by the deployment service; job `trn.daily` (00:58); widget `trn.certs_expiring`.
- **Skills** (FR-04): `/hr/training/skills/{assess,matrix,history}`; **compliance and cost** (FR-02, FR-06): `/hr/training/{compliance,costs}`; set-up: `/hr/training/{courses,cert-types,skill-defs}`.
- **Events**: `trn.session.*`, `trn.attendance.*`, `trn.cert.*`, `trn.skill.assessed`.
- **Browser**: Training Calendar, Training Session, Certifications & Licences, Skill Matrix, Mandatory Training Compliance, My Training, Training Set-up; Hindi through the `trn` namespace.

## 71. Performance management (part 07.11)

Behind feature flag `ff.hr.p0711` (module `hr`; needs 07.01 and 04.08). Code: `modules/hr/performance.js` (metrics, KPI library, cycles, computation, disputes, goals, feedback, dashboards, reviews, the approval), `perf-routes.js`, `perf-validators.js`. Tables `perf_cycles`, `perf_kpis`, `perf_kpi_values`, `perf_kpi_disputes`, `perf_goals`, `perf_feedback`, `perf_reviews`.

- **KPI library** (FR-01, ADR-325, ADR-328): `/hr/performance/{metrics,kpis,cycles}`; a change is a draft until a second person activates it.
- **Computation** (FR-03, ADR-325): `POST /hr/performance/compute`, job `perf.daily` (01:20); `GET /hr/performance/values/:id` gives the evidence and the same figure computed again. Metrics: tasks on time (`tsk_tasks`), actions on time (`acc_action_ledger`), approvals within SLA (`wf_tasks`), attendance (`att_daily`), mandatory training (07.10), manual.
- **Fairness** (FR-06, ADR-326): `excludedDays` (approved leave, transfers); disputes freeze a value; HR resolves.
- **Goals and feedback** (FR-02, FR-04): `/hr/performance/{goals,feedback}`.
- **Reviews** (FR-05, ADR-327): `/hr/reviews` (launch, self, manager, calibrate, send-back, submit, withdraw, cancel, history, print, letter, export); workflow `HR_PERF_REVIEW` through resolvers `perf.manager` and `perf.skip`; the event `perf.review.approved` is for payroll (24.01).
- **Browser**: My Performance, Team Performance, Goal Setting, Appraisal Review, Appraisal Reviews, Feedback & One-to-One, KPI Library & Cycles; Hindi through the `prf` namespace.

## 72. Advances, expense claims and travel (part 07.12)

Behind feature flag `ff.hr.p0712` (module `hr`; needs 07.01 and 04.02). Code: `modules/hr/expenses.js` (policies, claims and their checks, advances and recoveries, travel, the worklist, the analysis), `exp-routes.js`, `exp-validators.js`. Tables `exp_policies`, `exp_travel_requests`, `exp_advances`, `exp_claims`, `exp_claim_lines`, `exp_advance_recoveries`. Money in paise.

- **Policies** (FR-04, ADR-329): `/hr/expenses/policies`; maker-checker activation; `policies.find` takes the most specific active one.
- **Claims** (FR-03, FR-04, FR-05, ADR-330): `/hr/claims` (CRUD, preview, submit, withdraw, cancel, history, print, pass, paid, export); parameters `exp.claim.max_age_days`, `exp.receipt.threshold_minor`, `exp.duplicate.mode`; bill photos are files of the entity `exp_claim`.
- **Advances** (FR-02, ADR-331): `/hr/advances` (CRUD, submit..., disburse) and `/hr/advances/recoveries` for payroll.
- **Travel** (FR-01): `/hr/travel-requests`.
- **Workflows**: `HR_EXP_CLAIM`, `HR_EXP_ADVANCE`, `HR_EXP_TRAVEL` with the resolver `exp.manager`; the worklist is `/hr/expenses/approvals` (flags shown; bulk decisions); `/hr/expenses/analysis` is the report.
- **Events** (FR-06, ADR-332): `exp.travel.approved`, `exp.advance.{approved,disbursed,recovered,closed}`, `exp.claim.{approved,passed,paid}`; widget `exp.claims_to_pass`.
- **Browser**: My Claims & Advances, New Expense Claim, Travel Request, Advance Request, Claim Approvals, Expense Analysis, Expense Policies; Hindi through the `exp` namespace.

## 73. Exit, full-and-final inputs, grievances and disciplinary records (part 07.13)

Behind feature flag `ff.hr.p0713` (module `hr`; needs 07.01). Code: `modules/hr/exit.js` (separations, clearances, interviews, F&F, letters, grievances, cases, the daily cycle), `exit-validators.js`, `exit-routes.js`; the hook `employees.exits` in `employees.js`.

- **Separations** (FR-01, ADR-333): `/hr/separations` (CRUD, preview, submit, withdraw, cancel, history, print, export, mine); notice from `hr.exit.notice_days` (`hr.exit.notice_days_probation` before confirmation); a shorter day needs a waiver or a buyout; a termination short of notice gets pay in lieu.
- **Workflow** `HR_SEPARATION`: resignation reporting manager (resolver `sep.manager`) then HR manager; termination HR manager then director; distinct approvers.
- **Clearances** (FR-02, ADR-334): `/hr/clearances` worklist, `PUT /:id`, `POST /:id/waive`; departments from `hr.exit.clearance_departments`.
- **Exit interview** (FR-03): `POST /separations/:id/interview`, `GET /separations/analytics`.
- **F&F** (FR-04, ADR-335): `GET /separations/:id/fnf`, `POST .../fnf/release`; event `hr.fnf.released`.
- **Letters** (FR-05): relieving and experience letters from the template library after the last working day.
- **Grievances** (FR-06, ADR-336): `/hr/grievances` (CRUD, submit, withdraw, assign, note, resolve, reject, respond, track); SLA from `hr.grievance.sla_days`; job `hr.exit_daily` alerts once when overdue and closes resolved ones after 15 days; widget `grv.overdue`.
- **Disciplinary** (FR-07, ADR-336): `/hr/disciplinary` (open, step, respond); views audited. HR uses the restricted page `/disciplinary`; an employee reaches their own cases at `/disciplinary/mine` (from the show-cause notification), which is not in the navigation.
- **Events**: `hr.separation.{approved,cancelled}`, `hr.clearance.cleared`, `hr.fnf.released`, `hr.grievance.{raised,resolved}`, `hr.disciplinary.action_taken`.
- **Browser**: Resignation, Separation, Separations (with termination and interview analysis), My Clearance Items, Grievances, Raise Grievance, Grievance, Disciplinary Cases; Hindi through the `sep` namespace.

## 74. CRM: leads, clients, contacts, interactions and the opportunity pipeline (part 08.01)

Behind feature flag `ff.bd.p0801` (new module `bd`; needs 06.04). Code: `modules/bd/crm.js` (leads, opportunities, workflows), `crm-ops.js` (interactions, contacts, clients, board, forecast, win and loss, dashboard), `crm-validators.js`, `crm-routes.js`, `crm-integrations.js` (lookups, files, Excel import), `constants.js`, `kit.js`.

- **Two states of an opportunity** (ADR-337): its approval status is the go-ahead for tendering (workflow `BD_OPPORTUNITY`: business development review by a colleague, then the director above ₹10 crore); its stage is the pipeline position, moved by `POST /opportunities/:id/track`. Stages from Pre-bid need the go-ahead; probability follows the stage (`bd.stage_probability`) unless a reason is given (BR-02).
- **Win** (BR-01, ADR-338): only `awardFromTender` (called by 08.03; no route) or the direct award approved by the director (`BD_DIRECT_AWARD`).
- **Leads** (FR-01): `/bd/leads`; BANT-like score, review by a colleague (`BD_LEAD`, resolver `bd.reviewer`: other BD users, else the director), conversion to an opportunity.
- **Amendments** (ADR-339): an approved record is locked; `POST /:id/amend` keeps a snapshot, returns it to draft and is approved again under the workflow document id `<id>-A<n>`.
- **Clients** (FR-02): read from the partner master (role Client; prospects allowed); contacts with the influence map in `bd_contacts`; Client 360 at `/bd/clients/:id`.
- **Interactions** (FR-03): `/bd/interactions`; a next action makes a task (04.08) and is reminded once by the job `bd.daily`.
- **Forecast** (FR-05, T-01): `/bd/reports/forecast` = Σ round(value × probability) per opportunity, by month, sector, region, stage, owner or client; `/reports/win-loss`, `/reports/board`, `/reports/dashboard`.
- **Events**: `bd.lead.{created,qualified,converted,amended,cancelled}`, `bd.opportunity.{created,approved,amended,cancelled,stage_changed,lost,won,converted}`, `bd.interaction.logged`.
- **Browser**: Business Development Dashboard, Leads, Lead, Opportunities, Opportunity, Opportunity Pipeline (board), Clients, Client 360; Hindi through the `bd` namespace.

## 75. Tender register, bid or no-bid, addenda and clarifications (part 08.02)

Behind feature flag `ff.bd.p0802` (module `bd`; needs 08.01 and 04.10). Code: `modules/bd/tender.js` (tenders, eligibility, addenda, queries, team tasks, documents, calendar, reminders, dashboard, bid decisions), `tender-constants.js`, `tender-validators.js`, `tender-routes.js`, `tender-integrations.js`.

- **Tender** (FR-01, ADR-342): `/bd/tenders` (CRUD, submit, withdraw, cancel, amend, track, capacity, ready, unready, history, print, export); workflow `TDR_TENDER` (resolver `tdr.reviewer`: other EST users, else the director). Created by hand, by the Excel import or from the conversion of an opportunity (ADR-345).
- **Bid capacity** (BR-02, ADR-343): formula `tdr.bid_capacity` of the calculation engine, recomputed on every save.
- **Eligibility** (FR-02): `/bd/tenders/:id/eligibility`, `/bd/eligibility/:id`; evidence through the file entity `tdr_eligibility`.
- **Bid decision** (FR-03, ADR-344): `/bd/bid-decisions`; workflow `TDR_BID_DECISION` (EST colleague, then DIR); the approval sets the tender stage.
- **Documents** (FR-04, ADR-346): `/bd/tenders/:id/documents` through the document service; **addenda** `/bd/tenders/:id/addenda` and `/bd/addenda/:id/acknowledge` (dates move, the log `tdr_date_log` keeps the change).
- **Queries** (FR-05): `/bd/tenders/:id/queries`, `/bd/queries/:id/{send,respond,no-response}`. **Team tasks** (FR-06): `/bd/tenders/:id/team-tasks`, each a task of 04.08.
- **Calendar and reminders** (FR-07, T-02, ADR-347): `/bd/tender-reports/calendar`, `/dashboard`; job `bd.tender_daily`; widget `bd.tender_deadlines`.
- **Events**: `bd.tender.{created,registered,amended,cancelled,bid_decided,addendum_issued,query_answered,ready,submitted}`.
- **Browser**: Tender Dashboard, Tender Register, Tender, Bid / No-Bid, Bid / No-Bid Evaluation, Tender Calendar; Hindi through the `bd` namespace.

## 76. Prequalification, EMD and tender fee, bid submission, competitor analysis and award (part 08.03)

Behind feature flag `ff.bd.p0803` (module `bd`; needs 08.02). Code: `modules/bd/award.js` (credentials, EMD and fee, submissions, opening results, analysis, negotiations, awards, the daily cycle), `award-validators.js`, `award-routes.js`, `award-integrations.js` (Excel import `BD_CREDENTIAL`); client pages in `src/client/modules/bd`.

- **Credentials library** (FR-01): `/bd/credentials` (CRUD, export); a tender's package `/bd/tenders/:id/credentials`, `/bd/tender-credentials/:id`; files through the entity `tdr_credential`. An expired credential is not linked.
- **EMD and fee** (FR-02, BR-02, ADR-348, ADR-349): `/bd/emd` (CRUD, submit, withdraw, cancel, amend, issue, refund, print, export, ageing), `/bd/tenders/:id/emd`; workflow `TDR_EMD` (EST colleague, ACCMGR, CFO); the instrument is recorded by accounts (`bd.emd.instrument`) and masked for others; refunds (`bd.emd.refund`) due from the result, aged in four buckets; job `bd.emd_daily` (scheduler `bd.emd_daily_followups`, 01:55) follows them up and warns before a guarantee lapses.
- **Submission** (FR-03, BR-01, ADR-350): `/bd/tenders/:id/submission`, `/bd/submissions` (create, update, submit, withdraw, amend, record); workflow `TDR_SUBMISSION` (EST colleague, then DIR); the checklist from `tdr.submission_checklist`; the bid security read from the approved and issued EMD and fee; recording the portal upload calls `markSubmitted` of 08.02.
- **Opening results** (FR-04, T-01, ADR-351): `/bd/tenders/:id/results` (GET, PUT); ranks by `rankBids`; event `bd.tender.opened`; competitors in `tdr_competitors`.
- **Competitor analysis** (FR-05): `/bd/competitor-reports` (by competitor, sector, region, month; filters sector, region, period), `/bd/competitors/:id`.
- **Negotiation, award and loss** (FR-06, FR-07, ADR-352): `/bd/tenders/:id/negotiations`, `/bd/awards` (CRUD, submit, withdraw, cancel, print, export), `/bd/tenders/:id/award`; workflow `TDR_AWARD` (EST colleague, then DIR when won); approval calls `markOutcome` (08.02), `awardFromTender` / `loseFromTender` (08.01), makes the EMD refund due and publishes `tdr.tender.awarded` / `tdr.tender.lost`.
- **Events**: `bd.emd.{requested,issued,refund_changed}`, `bd.submission.approved`, `bd.tender.opened`, `tdr.tender.awarded`, `tdr.tender.lost`.
- **Browser**: Credentials Library, EMD & Fee Register (with refund ageing), EMD / Tender Fee, Bid Submission, Bid Opening Results, Competitor Analysis, Award / Loss, Awards & Losses; the tender page links to each by stage. Hindi through the `bd` namespace.

## 77. Estimate workspace: versions, item build-up, indirects, contingency and the resource summary (part 09.01)

Behind feature flag `ff.est.p0901` (new module `est`; needs 06.06 and 08.02). Code: `modules/est/estimate.js` (estimates, items, build-ups, indirects, risks, totals, re-pricing, versions, comparison, resources, print, the decision of the approval), `constants.js`, `validators.js`, `routes.js`, `integrations.js` (Excel import `EST_BOQ`); client pages in `src/client/modules/est`.

- **Estimate** (FR-01, FR-07, ADR-353): `/est/estimates` (list, export, create, get, update, delete, versions, amend, submit, withdraw, cancel, history, print); a tender (read through `tendersOf(db).tenderRow`) or a project; workflow `EST_ESTIMATE` (resolver `est.reviewer`, then DIR, ADR-357).
- **Items** (FR-02, FR-03, BR-01, ADR-354, ADR-355): `PUT /est/estimates/:id/items` saves the grid whole; each item is priced from a released analysis (`ratesOf(db).analyses.get`), a build-up of components priced from the resource rate library (`ratesOf(db).rateFor`) or a typed cost rate; `/boq` checks and adds pasted BOQ rows; `/reprice` moves flagged items to the newer analysis.
- **Indirects and risks** (FR-04, FR-05): `PUT /indirects` (lump sum, quantity x rate, percentage of the direct cost), `PUT /risks` (exposure = impact x probability); the header holds HO overhead, contingency, escalation and GST percentages.
- **Totals** (FR-08, BR-01): formulas `est.item_rate`, `est.percent_amount`, `est.estimate_total` of the calculation engine, traced against the estimate; the margin of each section through the same engine.
- **Comparison and resources** (FR-06, FR-07): `/compare?with=` (items matched by item number; added, removed, changed; deltas; totals), `/resources` (analysis lines with wastage and build-up components times the item quantity, by kind; headline cement, steel, man-days, plant).
- **Masking** (BR-02, ADR-356): `est.estimate.cost`; list, export, print and the API leave costs and margins out without it.
- **Events**: `est.estimate.{created,versioned,boq_imported,approved}`; 08.03 reads the approved estimate of a tender for the submission.
- **Browser**: Estimates, New Estimate, Estimate (items, cost and margin, indirect costs, risk and tax, versions, approvals), Import Client BOQ, Version Comparison, Resource Summary; Hindi through the `est` namespace.

## 78. Quantity take-off, material take-off and bar bending schedules (part 09.02)

Behind feature flag `ff.est.p0902` (module `est`; needs 09.01). Code: `modules/est/mto.js` (take-offs, engineering MTOs, bar bending schedules, revisions, the checker's decision, deltas, the explosion, the summary by diameter, print), `mto-validators.js`, `mto-routes.js`; the Excel import `EST_MTO` in `integrations.js`; client pages in `src/client/modules/est`.

- **Take-off sheets and engineering MTOs** (FR-01, FR-03, ADR-358): `/est/takeoffs` (list, export, create, get, update, delete, lines, submit, withdraw, cancel, revisions, amend, history, delta, explosion, apply, print), `/est/takeoff-templates`; formula templates per kind of work; DIRECT lines with specs for EPC packages (pasted or imported).
- **Bar bending schedules** (FR-02, BR-01, ADR-359): `/est/bbs` (the same actions), `/est/bbs-shapes` (the shape code library and the deductions), `/est/bbs-summary` (released schedules of a project, or one schedule, by diameter).
- **Workflows**: `MTO_TAKEOFF`, `MTO_BBS` (resolver `mto.checker`).
- **Formulas**: `mto.measure`, `mto.bbs_line`, `mto.requirement` of the calculation engine.
- **Deltas and requirements** (FR-04, FR-05, BR-02, ADR-360, ADR-361): against the previous released revision; requirements stored in `mto_material_requirements` on release.
- **Estimate** (FR-06, ADR-362): `estimates.applyQuantities` of 09.01.
- **Events**: `est.takeoff.released`, `est.bbs.released`.
- **Browser**: Take-off Sheets, Take-off Sheet (with the drawing beside), Bar Bending Schedules, BBS Editor (shape code library, weight while typing, summary by diameter), BBS Summary by Diameter, Revision Delta Report, Material Requirement Explosion; Hindi through the `est` namespace.

## 79. Estimate review, approval, bid price summary and priced BOQ (part 09.03)

Behind feature flag `ff.est.p0903` (module `est`; needs 09.01, 09.02 and 04.02). Code: `modules/est/review.js` (the panel, reviews, the bid summary and its discount, the assumptions register, sensitivity, unbalanced items, the priced BOQ), `review-validators.js`, `review-routes.js`; `estimateHooks` in `estimate.js`; client pages `ReviewPage.jsx`, `BidPricePage.jsx`.

- **Review** (FR-01, FR-04, ADR-363): `GET /est/estimates/:id/review` (the panel), `/reviews` (list, record: approve or return the reviewer's task, or a note); workflow `EST_ESTIMATE` = COMMGR review with the checklist, then DIR.
- **Bid price** (FR-02, BR-01, ADR-364, ADR-365): `/est/estimates/:id/bid-summary` (get, put the discount, submit and withdraw it), `/est/bid-summaries/:id`; formula `est.bid_price`; workflow `EST_DISCOUNT` (DIR); parameter `est.bid.discount_director_pct`.
- **Register** (FR-03): `/est/estimates/:id/assumptions`.
- **Sensitivity and unbalanced items** (FR-02, FR-06, ADR-366): `/sensitivity?pct=`, `/unbalanced`; parameters `est.unbalanced.band_points`, `est.unbalanced.client_band_pct`; for holders of `est.estimate.cost` only.
- **Priced BOQ** (FR-05, ADR-367): `/priced-boq?format=xlsx|pdf|csv|html&words=` through the export writer, rates in words by `amountInWords`.
- **Permissions**: `est.review.{view,perform}`, `est.bid.{edit,approve}`, `est.boq.export`; COMMGR also `est.estimate.approve`.
- **Browser**: Estimate Review (checklist, bid price summary, sensitivity, unbalanced items, assumptions, reviews), Bid Price Finalisation (discount, summary, priced BOQ in Excel, PDF and print); links from the Estimate page.

## 80. Project master, lifecycle and setup wizard (part 10.01)

Behind feature flag `ff.proj.p1001` (new module `proj`; needs 02.02 and 06.04). Code: `modules/proj/project.js` (the wizard, the project master, activation, transitions, amendments, milestones, readiness and health, print, the workflows), `validators.js`, `routes.js`, `integrations.js` (lookups, Excel import `PROJ_MILESTONE`); in the organisation part `applyProjectStatus` and `activationGuards`; client pages `WizardPage`, `ProjectsPage`, `ProjectPage`.

- **Project master** (FR-01, ADR-368): `/proj/projects` (list, export, create = the wizard, get, update, delete, submit, withdraw, cancel, amend, history, print), `/proj/project-options`, `/proj/project-prefill?tenderId=` (an awarded tender fills the wizard).
- **Wizard** (ADR-369): one transaction for the organisation project, sites, project master, numbering series, document folders and milestones.
- **Lifecycle** (FR-02, BR-01, ADR-370, ADR-371): `POST /proj/projects/:id/transitions`; workflows `PROJ_ACTIVATION`, `PROJ_TRANSITION`, `PROJ_CHANGE` (resolvers `proj.director`, `proj.pm`); readiness and health registries (`readinessProviders`, `healthProviders`).
- **Amendment** (BR-02, ADR-372): `POST /proj/projects/:id/amend`.
- **Settings** (FR-03): `settings_json`, defaults in `proj.settings_defaults`; **milestones** (FR-04): `/proj/projects/:id/milestones`, `/proj/milestones/:id`; **folders** (FR-05): the template of the document service; **portfolio** (FR-06, ADR-373): list with health.
- **Events**: `proj.project.{created,activated,state_changed,amended}`, `proj.milestone.achieved`; the messaging auto-groups sync on `proj.project.activated`.
- **Permissions**: `proj.project.{view,create,edit,delete,submit,approve,cancel,amend,print,export,view_all,transition,import}`, `proj.milestone.manage`; PCMGR and PD set up and configure, PM edits and moves within the project, DIR approves, transitions, prints and exports.
- **Browser**: Project Portfolio, Project (details, sites, milestones, settings, lifecycle history, approvals, papers) with the activation, move and amendment panels, Project Setup Wizard in seven steps; Hindi through the `proj` namespace.

## 81. Project from an award and the commercial baseline handover (part 10.02)

Behind feature flag `ff.proj.p1002` (module `proj`; needs 10.01, 08.03 and 09.03). Code: `modules/proj/baseline.js` (the preview, the creation, the pack, the sign-off hook, the handover, the BOQ, the report, the workflow `PROJ_BASELINE`), routes in `routes.js` (`baselineRoutes`), inputs in `validators.js`; pages in `client/modules/proj/` (`FromAwardPage`, `BaselinePacksPage`, `BaselinePackPage`, `BaselineComparePage`).

- **From an award** (FR-01, ADR-374, ADR-375): `GET /proj/award-candidates`, `GET /proj/award-preview?tenderId=`, `POST /proj/projects/from-award` (the wizard of 10.01 + the BOQ copy + the draft pack, one transaction), `GET /proj/boq?projectId=`.
- **The pack** (FR-02, FR-04, BR-01, ADR-376 to ADR-378): `/proj/baseline-packs` (list, export, create for a project that has none, get, update clauses, delete, refresh, submit, withdraw, cancel, amend, history, verify, compare, print and document as HTML, PDF, XLSX or CSV); workflow `PROJ_BASELINE`; event `proj.baseline.signed_off`.
- **Handover** (FR-03, ADR-379): `/proj/baseline-packs/:id/meetings`, `/proj/handover-meetings/:id`; events `proj.handover.held`; tasks through `tasksOf(db)`.
- **Baseline vs current** (FR-05, ADR-380): `GET /proj/baseline-report?projectId=`; registry `currentProviders`.
- **Other events**: `proj.project.created_from_award`.
- **Permissions**: `proj.baseline_pack.{view,create,edit,delete,submit,approve,cancel,amend,print,export,cost}`, `proj.handover.manage`; EST, COMMGR and PD draft, send, sign and see costs; PCMGR drafts and sends without costs; PM sees and prints without costs and keeps the handover; DIR signs and sees costs.
- **Browser**: Create Project from Award (preview, form), Commercial Baseline Packs, Commercial Baseline Pack (summary, BOQ, basis, clauses, handover, approvals, related), Baseline vs Current; Hindi through the `proj` namespace.

## 82. WBS, work packages and the location breakdown (part 10.03)

Behind feature flag `ff.proj.p1003` (module `proj`; needs 10.01). Code: `modules/proj/structure.js` (the WBS, the versions and changes, the work packages, the locations, the matrix, the workflow `PROJ_WBS_CHANGE`), routes in `routes.js` (`structureRoutes`), inputs in `validators.js`, imports in `integrations.js`; pages in `client/modules/proj/` (`WbsPage`, `LocationsPage`, `WorkPackagesPage`, `WorkPackagePage`, `ProjectPicker`).

- **WBS** (FR-01, FR-02, FR-06, BR-01, BR-02, ADR-381, ADR-382, ADR-386): `/proj/wbs` (tree, create, update, delete, move, activate, deactivate, bulk, normalise, validate, template, copy, export XLSX/CSV/PDF), `/proj/wbs-projects`; Excel import type `PROJ_WBS`.
- **Baseline and versions** (FR-07, ADR-383): `POST /proj/wbs/baseline`, `/proj/wbs-versions`, `/proj/wbs-changes` (create, get, submit, withdraw, cancel, history, locate); workflow `PROJ_WBS_CHANGE`.
- **Work packages** (FR-03, ADR-384): `/proj/work-packages` (list, export, create, get, update, delete).
- **Locations** (FR-04, ADR-385): `/proj/locations`; Excel import type `PROJ_LOCATION`. **Matrix** (FR-05): `/proj/wbs-matrix`.
- **Registries for later parts**: `usageProviders`, `locationUsageProviders`; `structureOf(db).forProject()` reads the structure.
- **Events**: `proj.wbs.updated`, `proj.wbs.baselined`, `proj.wbs.changed`, `proj.location.updated`, `proj.workpackage.updated`, `proj.matrix.updated`.
- **Permissions**: `proj.wbs.{view,manage,baseline,change,approve,export,import}`; PLAN and PCMGR maintain and raise changes, PM baselines and approves, project roles view.
- **Browser**: WBS Editor (tree with drag and drop, Move to, Undo, bulk edit, template, copy, matrix, versions, changes), Location Breakdown (tree and chainage table), Work Packages (list and form); Hindi through the `proj` namespace.

## 83. BOQ management: versions, import, WBS mapping and resource norms (part 10.04)

Behind feature flag `ff.proj.p1004` (module `proj`; needs 10.03 and 06.06; receives the BOQ copy of 10.02). Code: `modules/proj/boq.js` (versions, lines, mapping, norms, import, changes after the freeze, reports, documents, the workflows `PROJ_BOQ_FREEZE` and `PROJ_BOQ_MAPPING`), routes in `routes.js` (`boqRoutes`), inputs in `validators.js`, the import type in `integrations.js`; pages in `client/modules/proj/` (`BoqVersionsPage`, `BoqVersionPage`, `BoqImportPage`, `BoqMappingPage`, `BoqReportsPage`).

- **Versions** (FR-01, FR-07, BR-02, ADR-387, ADR-389): `/proj/versions` (list, export, create from award, version or nothing, get, update, delete, submit, withdraw, cancel, amend, history, print, document XLSX/CSV/PDF in the client's columns), `POST /proj/versions/revised` (only from an approved variation), `GET /proj/versions/compare`.
- **Lines** (FR-02, BR-01, ADR-388): `/proj/versions/:id/lines`, `/proj/boq-lines/:id`; **import** (FR-03, ADR-391): `POST /proj/versions/import/rows` (stage) and `POST /proj/versions/import`.
- **Mapping and norms** (FR-04, FR-05, ADR-390): `/proj/boq-lines/:id/mapping`, `/proj/versions/:id/mapping/bulk`, `/proj/boq-lines/:id/norms`, `/norms/from-analysis`; changes after the freeze: `/proj/versions/:id/amend`, `/proj/boq-changes`.
- **Reports**: abstract, unmapped items, comparison; **quantity status** (FR-06): `quantityProviders`.
- **For later parts**: `boqOf(db).frozen(companyId, projectId)` returns the frozen BOQ with its mapping and norms; event `boq.version.frozen`.
- **Events**: `boq.version.created`, `boq.version.frozen`, `boq.mapping.changed`.
- **Permissions**: `proj.version.{view,create,edit,delete,submit,approve,cancel,amend,print,export}`, `proj.boq.{map,import,rates}`; QS and EST prepare and map, COMMGR and PM approve, site roles read without rates.
- **Browser**: BOQ Versions, BOQ (hierarchical grid), Import BOQ wizard, WBS and Location Mapping, BOQ Reports (abstract, comparison, unmapped); Hindi through the `proj` namespace.

## 84. Project team, stakeholders, meetings and minutes (part 10.05)

Behind feature flag `ff.proj.p1005` (module `proj`; needs 10.01 and 04.08). Code: `modules/proj/team.js` (team, stakeholders, communication matrix, workflow `PROJ_TEAM`), `modules/proj/meetings.js` (meetings, minutes, revisions, actions, workflow `PROJ_MEETING`, resolver `proj.chair`), routes in `routes.js` (`teamRoutes`), inputs in `validators.js`; the role engine's service is reached through `accessOf(db)` (added to `iam/access/service.js`); pages in `client/modules/proj/` (`TeamPage`, `StakeholdersPage`, `MeetingsPage`, `MeetingPage`, `ActionTrackerPage`).

- **Team** (FR-01, BR-01, ADR-393): `/proj/team` (list, add, get, history, withdraw, cancel, end); event `proj.team.added`, `proj.team.ended`; the scoped assignment is requested of 02.04 and the messaging group follows its event (05.04).
- **Stakeholders and matrix** (FR-02, FR-03, ADR-397): `/proj/stakeholders`, `/proj/comm-matrix` (list, create, update, delete, export).
- **Meetings** (FR-04, BR-02, ADR-394, ADR-395): `/proj/meetings` (list, export, create, get, update, delete, submit, withdraw, cancel, amend = revision, history, print and document PDF/XLSX/CSV); event `proj.meeting.issued`; notification template `proj.mom.issued`.
- **Actions** (FR-05, ADR-396): `/proj/meeting-actions` (tracker list, summary, owner update); tasks through `tasksOf(db)`; event `proj.action.updated`.
- **Permissions**: `proj.meeting.{view,create,edit,delete,submit,approve,cancel,amend,print,export}`, `proj.team.{view,manage}`, `proj.stakeholder.{view,manage,contact,export}`, `proj.action.update`.
- **Browser**: Project Team, Stakeholders (register and communication matrix), Meetings, Meeting (minutes, attendees, actions, approvals), Action Item Tracker; Hindi through the `proj` namespace.

## 85. Risks, opportunities and issues (part 10.06)

Module `proj`, flag `ff.proj.p1006`, tables `proj_risk_settings`, `proj_risks`, `proj_risk_actions`, `proj_risk_triggers`, `proj_risk_contingency`, `proj_risk_issues`, `proj_risk_snapshots`. The service is `modules/proj/risks.js` (`createRiskService`, `risksOf`, `riskExposureOf`, `drawdownExecutors`), routes in `routes.js` (`riskRoutes`), inputs in `validators.js`; pages in `client/modules/proj/` (`RiskDashboardPage`, `RisksPage`, `RiskPage`, `IssuesPage`, `IssuePage`).

- **Register** (FR-01, FR-02, BR-01, ADR-399): `/proj/risks` (list, export, import, create, get, update, delete, submit = ask to close, withdraw, cancel, amend = reopen, history, print and document); risks and opportunities share the table (`rtype`), numbers `RSK-` and `OPP-`.
- **Closure** (BR-02, ADR-400): workflow `PROJ_RISK_CLOSE` for high and critical items (project manager, resolver `proj.riskpm`); events `proj.risk.created`, `proj.risk.reassessed`, `proj.risk.closed`.
- **Triggers** (FR-04, ADR-401): `/proj/risks/:id/triggers/:tid/reading|rearm`; alert dataset `proj.risk_trigger` and the library rule `risk.trigger_fired` of 04.09; event `proj.risk.trigger_fired`.
- **Contingency** (FR-05, ADR-402): `/proj/risks/:id/contingency` and `/release`, `/proj/risk-settings` (pool and thresholds); events `proj.risk.contingency_allocated`, `proj.risk.drawdown_requested`; 12.02 settles through `risksOf(db).risks.settleDrawdown`.
- **Review** (FR-06, ADR-403): `/proj/risk-reviews` (list, create, update, delete, submit, withdraw, cancel, history), workflow `PROJ_RISK_REVIEW` (project manager, then project director); `/proj/risk-dashboard` reads the live register and the approved snapshots.
- **Issues** (FR-03, ADR-404): `/proj/issues` (list, export, import, create, get, update, delete, submit = resolve, withdraw, cancel, amend = reopen, history, print and document); events `proj.issue.raised`, `proj.issue.resolved`.
- **Permissions**: `proj.risk.*` and `proj.issue.*` (view, create, edit, delete, submit, approve, cancel, amend, print, export).
- **Browser**: Risk Dashboard (heat map, tiles with drill-down, top risks, EMV against contingency, trend, thresholds, monthly review), Risk and Opportunity Register, Risk (assessment, response and triggers, contingency, history), Issue Log, Issue; Hindi through the `proj` namespace.

## 86. GIS, site maps and location intelligence (part 10.07)

Module `proj`, flag `ff.proj.p1007`, tables `gis_layers`, `gis_overlays`, `gis_progress`. The service is `modules/proj/gis.js` (`createGisService`, `gisOf`, `pointProviders`, `normaliseGeo`, `kmlToGeo`, `geoToKml`), routes in `routes.js` (`gisRoutes`), inputs in `validators.js`; pages in `client/modules/proj/` (`ProjectMapPage`, `StripChartPage`, `GisConfigPage`); the client dependency is Leaflet, imported on demand.

- **Map** (FR-01, FR-03, FR-07, BR-01, ADR-406 to ADR-409): `/proj/gis/map` returns the sites with geofences, the location breakdown with progress, the approved layers the caller's roles may see, the overlays, the points of every provider and the punch aggregates, plus the tile settings (parameters `gis.tile_url`, `gis.tile_attribution`).
- **Layers and overlays** (FR-02, FR-06, ADR-405): `/proj/gis/layers` and `/proj/gis/overlays` (list, create, get, update, delete, submit, withdraw, cancel, history), `/proj/gis/layers/import` (GeoJSON or KML), `/proj/gis/layers/:id/export` (GeoJSON or KML); workflow `PROJ_GIS_CONFIG`; event `proj.gis.config_approved`.
- **Progress** (FR-04, FR-05, ADR-410): `/proj/gis/progress`, `/proj/gis/heatmap`, `/proj/gis/strip`, `/proj/gis/strip/export` (XLSX, CSV, PDF); event `proj.gis.progress_recorded`.
- **Permissions**: `proj.gis.{view,create,edit,delete,submit,approve,cancel,print,export,import,progress}`; all project users view, planner and site engineer maintain, project manager and project director approve.
- **Browser**: Project Map (layer toggles, heatmap, legend, list mode), Chainage Progress Strip Chart (SVG chart, table, export, record progress), Layers and Overlays; Hindi through the `proj` namespace.

## 87. Project 360 and the project dashboard (part 10.08)

Module `proj`, flag `ff.proj.p1008`, table `proj_360_widgets`. The service is `modules/proj/p360.js` (`createP360Service`, `p360Of`, `registerProject360Widget`, `project360Providers`), routes in `routes.js` (`p360Routes`), inputs in `validators.js`; pages in `client/modules/proj/` (`Project360Page`, `PortfolioPage`).

- **Page** (FR-01 to FR-04, ADR-412 to ADR-415): `/proj/project-360?projectId&period` returns the header (client, contract value original and current, start, scheduled and forecast completion, lifecycle state, project manager), the health of six dimensions and eight tabs of widgets; `/proj/project-360/export` (PDF, XLSX, CSV, audited).
- **Slots** (FR-02, FR-06, BR-02): twenty rows of `proj_360_widgets`; ten have providers from live parts, ten are empty states that name the part (11.x to 23.x); a later part calls `registerProject360Widget(code, provider)`.
- **Health** (BR-01, ADR-414): parameter `proj.rag_thresholds` per company.
- **Portfolio** (FR-05): `/proj/portfolio-overview` (projects in scope, health, overdue milestones, critical risks, open issues; filter by health and name).
- **Dashboard framework** (ADR-416): `ui_widgets` rows `proj.risks.critical`, `proj.milestones.late`, `proj.map.located`.
- **Permissions**: `proj.p360.view`, `proj.p360.export`.
- **Browser**: Project 360 (header, health tiles, tabs, period, export) and Portfolio Overview; Hindi through the `proj` namespace.


## 88. Drawing control (part 11.01)

Module `engg` (first of M11), flag `ff.engg.p1101`, tables `engg_drawings`, `engg_drawing_revisions`, `engg_drawing_links`, `engg_transmittals`, `engg_transmittal_items`, `engg_copies`. The services are `modules/engg/drawings.js` (`createEnggService`, `enggOf`, `drawingUseCheck`, `drawingsForTarget`) and `transmittals.js` (`createTransmittalService`); both are bound together at mount.

- **Register and revisions** (FR-01, FR-02, ADR-417): a drawing row is the register entry with the denormalised current revision, current IFC and last response; each revision is the approval-controlled record (draft, waiting, issued, returned, rejected, cancelled, superseded).
- **Approval** (ADR-418): workflow `ENGG_DRAWING_IFC` (resolver `engg.docCheck`, role DESIGN, resolver `engg.pm`) for IFC; other status codes issue on submit; workflow `ENGG_TRANSMITTAL` (document control, design coordinator) for outgoing transmittals for approval.
- **Supersession** (BR-02, ADR-419): `issue()` marks the older issued revisions it replaces, supersedes their controlled copies, makes replacement copies for each holder, notifies them (`engg.drawing.superseded`) and publishes `engg.drawing.issued` and `engg.drawing.superseded`, in the transaction of the issue.
- **Files** (FR-04, ADR-420): file entity `engg_drawing_revision`; an issued revision is readable by everyone who may see drawings, any other revision only by register staff.
- **Distribution** (FR-04): `engg_copies` with acknowledgement by the holder; `/engg/site-drawings` lists the current IFC with the person's copy state.
- **Transmittals** (FR-03, ADR-422): outgoing and incoming; responses A to D per item update the drawing and close the transmittal.
- **For later parts** (FR-05, BR-01, ADR-421): `engg_drawing_links` and `drawingsForTarget`; `drawingUseCheck` for work authorisation (14.01).
- **Schedule and dashboard** (FR-06): planned against actual receipt, overdue report, tiles.
- **Permissions**: `engg.drawing.*` and `engg.transmittal.*`. **Browser**: Drawings Dashboard, Drawing Register, Drawing, Transmittals, Transmittal, Current Drawings for my Site; Hindi through the `engg` namespace.

## 89. RFI management (part 11.02)

Module `engg`, flag `ff.engg.p1102`, tables `engg_rfis`, `engg_rfi_routing`, `engg_rfi_delay_drafts`. The service is `modules/engg/rfis.js` (`createRfiService`, `rfiConstraintsOf`), bound with the services of 11.01.

- **Life** (FR-02, ADR-424): draft, sent to the design coordinator (`ENGG_RFI_ISSUE`), issued to the consultant, answered, closure requested (`ENGG_RFI_CLOSE`: design coordinator, then the raiser's lead), closed; returned, rejected and cancelled on the way. `ball_in_court` and `engg_rfi_routing` record who holds it.
- **Answer** (FR-03, BR-01, BR-02, ADR-425, ADR-427): clarification, design change or instruction; a design change names a drawing revision or an instruction; a time impact makes a delay draft; event `engg.rfi.responded`.
- **Ageing, SLA, escalation** (FR-04, ADR-426): computed on the server; `escalate` notifies once.
- **Hold** (FR-06): open RFIs with the hold flag are the constraints read by `/rfis/constraints` and `rfiConstraintsOf`.
- **Files** (ADR-423): file entity `engg_rfi`.
- **Permissions**: `engg.rfi.*`. **Browser**: RFI Dashboard, RFI Register, RFI, Raise RFI (mobile, photo and finger markup); the RFIs tab of the drawing page.

## 90. Submittals (part 11.03)

Module `engg`, flag `ff.engg.p1103`, tables `engg_submittals`, `engg_submittal_revisions`, `engg_approved_makes`, parameter `engg.po_mar_control`. The service is `modules/engg/submittals.js` (`createSubmittalService`, `procurementCheck`), bound with the services of 11.01 and 11.02.

- **Life** (FR-03, ADR-428): draft, internal approval (`ENGG_SUBMITTAL`, resolver `engg.submittalReviewer`), with the consultant, response code A to D recorded; A and B approve, C starts a new revision, D rejects; amend reopens an approved, rejected or cancelled submittal as a new revision.
- **Approved makes** (FR-04, ADR-429): an approved MAR writes `engg_approved_makes`; `/approved-makes`; event `engg.submittal.approved` carries the make, item, activity and HSE reference for 15.x, 18.03 and 19.01.
- **Purchase-order check** (BR-01, ADR-430): `procurementCheck` and `/submittals/po-check`.
- **Schedule** (FR-06): `/submittal-schedule`: required-by against submitted and responded, the overdue report, the count by type.
- **Files** (ADR-431): file entity `engg_submittal`.
- **Permissions**: `engg.submittal.*`. **Browser**: Submittal Register, Submittal, Submittal Schedule.

## 91. EPC engineering deliverables and vendor document review (part 11.04)

Module `engg`, flag `ff.engg.p1104`, tables `engg_deliverables`, `engg_crs`, `engg_vdr_items`, `engg_holds`, parameter `engg.progress_weights`. The services are `modules/engg/deliverables.js` (`createDeliverableService`) and `vdr.js` (`createVdrService`).

- **Progress** (FR-02, BR-01, ADR-432, ADR-433, ADR-434): milestones recorded or released by approval (`ENGG_DELIVERABLE_IFC`); progress in basis points from the company weights; roll-up by discipline, package and project; S-curve; event `engg.progress.updated`.
- **Comments and holds** (FR-03, FR-05): `engg_crs` per revision; `engg_holds` with the PO and activity; events `engg.hold.raised` and `engg.hold.cleared`.
- **Vendor documents** (FR-04, ADR-435, ADR-436): `engg_vdr_items`, the tracker by PO and vendor, review code approved through `ENGG_VDR_REVIEW`; event `engg.vdr.reviewed`.
- **Permissions**: `engg.deliverable.*`, `engg.vdr_item.*`. **Browser**: Engineering Progress, Deliverable Register, Deliverable, VDR Tracker, VDR item.

## 92. Correspondence register (part 11.05)

Module `engg`, flag `ff.engg.p1105`, tables `engg_letters`, `engg_letter_links`, `engg_time_bars`, parameter `engg.time_bar_alert_days`. The service is `modules/engg/letters.js` (`createLetterService`).

- **Letters** (FR-01, FR-02, BR-01, ADR-437): inward registered and numbered; outward drafted from a standard text, approved (`ENGG_LETTER`: project manager, or commercial manager for a contractual notice), then numbered, printed on letterhead, issued by mode and acknowledged.
- **Threads and replies** (FR-03): `parent_letter_id`; an inward letter is answered by an issued reply; overdue replies alert once.
- **Time bars** (FR-04, BR-02, ADR-438, ADR-439): `engg_time_bars` with the deadline; alert steps 7, 3, 1 and lapse; served by an outward letter; alert dataset `engg.time_bar`.
- **Confidentiality** (ADR-440): `engg.letter.view_confidential`. **Files**: entity `engg_letter`. **Templates** (ADR-441).
- **Events**: `engg.letter.registered`, `engg.letter.issued`, `engg.letter.acknowledged`, `engg.letter.response_overdue`, `engg.timebar.opened`, `engg.timebar.alert`, `engg.timebar.served`, `engg.timebar.lapsed`.
- **Permissions**: `engg.letter.*`. **Browser**: Correspondence Register, Letter, Draft Outward Letter, Notices and Time Bars.

## 93. Project budget (part 12.01)
Module `bud` (flag `ff.bud.p1201`), tables `bud_budgets`, `bud_lines`, `bud_phasing`, parameters `bud.target_margin_pct` and `bud.default_cost_codes`. The service is `modules/bud/budgets.js` (`createBudgetService`).

- **Generation** (FR-01, ADR-442, ADR-443): preview and generate from the approved baseline pack and BOQ version; a line per WBS node x cost code x resource; generated values kept beside adjustments with reasons.
- **Overheads, contingency, reserve** (FR-03, FR-04): lines of kind OVERHEAD, CONTINGENCY, RESERVE, not on a WBS node for the last two.
- **Views** (FR-02): by WBS, cost head, resource, work package and control account; every view reconciles to the total.
- **Phasing** (FR-05, ADR-446): `bud_phasing`, profiles, manual per line, schedule later (13.02).
- **Margin** (FR-06, BR-01, ADR-444). **Quantity and amount** (BR-02): material, labour and plant lines need both.
- **Versions** (FR-07, ADR-445) and **approval** (`BUD_BUDGET`: PCMGR, PM, PD, DIR from ₹ 50 crore; ADR-447).
- **Events**: `bud.budget.generated`, `bud.budget.approved` (read by the budget check 12.03, the project control engine 14.07 and the EAC 23.11), `bud.budget.revised`.
- **Permissions**: `bud.budget.*`. **Browser**: Budget Versions, Budget Workbench, Generate Budget from Baseline.

## 94. Budget revisions, transfers and contingency drawdown (part 12.02)
Module `bud` (flag `ff.bud.p1202`), tables `bud_changes`, `bud_change_lines`. The service is `modules/bud/changes.js` (`createChangeService`), built on the budget service of 12.01 (`budgetBase`).

- **Requests** (FR-01, FR-02, FR-03): revision, transfer (nets to zero), drawdown against a risk of 10.06 (not above the contingency left); the impact preview (total, share, margin, band) is computed by the server (`POST /changes/preview`).
- **Approval** (BR-02, ADR-451): `BUD_CHANGE` (PCMGR, PD, DIR above 5 %), `BUD_DRAWDOWN` (PM, PD).
- **Applying** (FR-05, ADR-448, ADR-449, ADR-453): a new approved version in force; `currentOf(projectId)` (`budgetCurrent`) is the budget the checks read.
- **Variations** (FR-04, ADR-452): consumer `bud.variation` of `ctr.variation.approved`.
- **Comparison**: `GET /compare` by line, cost head or WBS, with the versions and the change that made each; CSV export.
- **Events**: `bud.change.approved`, `bud.budget.revised` (also from 12.01 revisions; the draft start of a 12.01 revision is now `bud.budget.revision_started`).
- **Permissions**: `bud.change.*`. **Browser**: Budget Change Requests, Budget Change Request (form with the impact preview), Budget Version Comparison.

## 95. Budget check service and commitment ledger (part 12.03)
Module `bud` (flag `ff.bud.p1203`), tables `bud_check_config`, `bud_commitments`, `bud_commitment_log`, `bud_actuals`. The service is `modules/bud/ledger.js` (`createLedgerService`).

- **Check** (FR-01, ADR-454, ADR-457): `POST /check` and `GET /availability`; available = budget in force (12.01, 12.02) − open commitments − actuals, for a WBS node and cost code.
- **Ledger** (FR-02, FR-03, ADR-455, ADR-456): commitments by document line with amendment, short-close, cancel and PR replacement; actuals by source consuming commitments once; reconciliation by `bud_commitment_log`.
- **Exception path** (FR-04, ADR-458): control point `CP-BUD-01` of the protocol and control engine.
- **Settings** (ADR-460): `BUD_CHECK_CONFIG`, maker and checker.
- **Events consumed** (ADR-459): `proc.pr|po|hire_order|service_order.*` and `ctr.workorder.*` with data `{ projectId, sourceType, sourceId, docRef, vendorRef, vendorName, replaces?, lines: [{ lineId, wbsId, costCodeId, resourceType, qty, amount, description }] }`; `inv.grn|inv.issue|ap.bill|hr.payroll|plant.cost.posted|reversed` with `{ projectId, sourceType, sourceId, date, lines: [{ ..., commitment?: { sourceType, sourceId, lineId } }] }`. **Events published**: `bud.commitment.changed`, `bud.actual.posted` (project control engine 14.07), `bud.check.config_changed`.
- **Report** (FR-06): `GET /ledger` by WBS, cost code, cost head or vendor with drill-down documents and CSV.
- **Permissions**: `bud.ledger.{view,export,post}`, `bud.check.{use,view,configure,approve}`. **Browser**: Budget vs Committed vs Actual (with the availability panel), Budget Check Settings; component `AvailabilityPanel`.


## 96. Head-office and department overhead budgets (part 12.04)
Module `bud` (flag `ff.bud.p1204`), tables `bud_dept_budgets`, `bud_dept_lines`, `bud_dept_actuals`, `bud_alloc_rules`, `bud_alloc_runs`, `bud_alloc_lines`. The service is `modules/bud/dept.js` (`createDeptService`); the exact sharing is the pure `modules/bud/alloc.js`.

- **Department budget** (FR-01, FR-02, ADR-461, ADR-462): one budget per cost centre and financial year, by GL account and month, in versions; recomputed on the server at save and submit, a client total that differs is refused. Workflow `BUD_DEPT_BUDGET`: department head (resolver `bud_dept_head`), CFO, director. Approved = locked; a new version (`amend`) is compared with the one in force and supersedes it on approval. Data scope is by department (`department_id` from the cost centre); a cost centre without a department is company-level.
- **Actuals** (FR-03, ADR-463): `fin.gl.posted` / `fin.gl.reversed` (data `{ sourceType, sourceId, docRef, date, lines: [{ lineId, costCentreId, accountId, amount }] }`) and `POST /dept-actuals` (system only), once per source line. `GET /dept-report` by cost centre, account or month to a month, with drill-down and CSV.
- **Allocation** (FR-04, BR-01, ADR-464, ADR-465): a rule (revenue, direct cost or fixed percentages; pool = cost centres and accounts) is drafted by one person and put in force by another; a run shows its shares, posts them (the shares equal the pool; the rounding residual goes to the largest share) and publishes `bud.overhead.allocated`; `GET /alloc/pool` is what part 23.10 reads.
- **Events**: `bud.dept_budget.approved`, `bud.dept_budget.revision_started`, `bud.alloc.rule_changed`, `bud.overhead.allocated`, `bud.overhead.allocation_reversed`.
- **Permissions**: `bud.dept_budget.{view,create,edit,delete,submit,approve,cancel,amend,print,export}`, `bud.dept_report.{view,export}`, `bud.dept_actual.post`, `bud.alloc.{view,configure,approve,run}`. **Browser**: Department Budget Workbench (list and object page), Department Budget vs Actual, Overhead Allocation Rules.

## 97. Schedule core (part 13.01)
Module `plan` (flag `ff.plan.p1301`), tables `plan_calendars`, `plan_schedules`, `plan_activities`, `plan_dependencies`, `plan_activity_boq`, `plan_templates`. The pure CPM is `modules/plan/cpm.js` (`makeCalendar`, `calculate`, `findCycle`); the service is `modules/plan/service.js`.

- **Schedules** (FR-01): one open and one approved version per project; workflow `PLAN_SCHEDULE` (project controls manager); `amend` copies activities, links, BOQ splits and progress into a new version.
- **Activities and links** (FR-02, FR-04, BR-02): codes unique per schedule; bulk edit `PATCH /schedules/:id/activities`; a link that closes a loop is refused with the loop path.
- **Calendars** (FR-05): work week (seven 1/0 from Monday), the holidays of a holiday calendar of 01.03, site exceptions; maker-checker.
- **Generation** (FR-03): a template per WBS node or per location (steps, links, the chaining step between targets) or one activity per WBS node with BOQ quantities; preview first, existing codes skipped.
- **CPM** (FR-06, BR-01, ADR-466 to 469): `POST /schedules/:id/calculate`; the client never computes dates. **Progress** (FR-07): `POST /schedules/:id/update-progress`; the DPR publishes `site.dpr.approved` with data `{ projectId, date, lines: [{ activityId | activityCode, actualStart?, actualFinish?, pctComplete? }] }`, applied to the approved schedule.
- **Events**: `plan.schedule.calculated`, `plan.schedule.approved`, `plan.progress.updated`. **Read API for other modules**: `GET /api/v1/plan/current?projectId=` (the approved schedule and its activities).
- **Permissions**: `plan.schedule.{view,create,edit,delete,submit,approve,cancel,amend,print,export,progress}`, `plan.calendar.{view,manage,approve}`, `plan.template.{manage,approve}`. **Browser**: Schedules, Activities (grid with WBS grouping, filters, bulk edit, links, progress, approval, discussion), Generate Activities from Template, Critical Path & Float Report, Work Calendars.

## 98. Interactive Gantt, schedule editing and resource loading (part 13.02)
Module `plan` (flag `ff.plan.p1302`), tables `plan_activity_resources`, `plan_resource_capacity`, `plan_gantt_edits`. The service is `modules/plan/gantt.js` (it calls the schedule core of section 97 for every change); the printed programme is `modules/plan/programme.js`.

- **Gantt** (FR-01, FR-05): `GET /schedules/:id/gantt` gives the schedule, its WBS, the activities with their CPM dates, floats, progress and `baseline` (empty until 13.03), the links, the last edits and what the caller may do. The browser draws the rows in view; read-only without `plan.schedule.edit` or when the schedule is approved.
- **Edits** (FR-02, BR-01, ADR-471, ADR-472): `POST gantt/check` tries an edit and rolls it back; `POST gantt/edits` keeps it (409 with the conflicts unless `confirm`); `POST gantt/undo` undoes the latest. Operations: `MOVE`, `RESIZE`, `EDIT`, `LINK`, `UNLINK`, `ADD`, `DELETE`, and `RESOURCES` (a resource save is an edit too).
- **Resources** (FR-03, ADR-473): `GET/PUT /activities/:id/resources`; `GET /activities/:id/resources/norms` proposes labour, plant and material from the rate analysis of the activity's BOQ lines (06.06) or the item norms. Event `plan.resources.updated`.
- **Histograms** (ADR-474): `GET /schedules/:id/histogram` (by day, week or month; early or late dates; a type; a window), `histogram/drill` (the activities behind a bar), `histogram/export` (XLSX, PDF or CSV; `format`), `/capacity` (availability, maker-checker). **Read API for other modules**: `GET /schedules/:id/loading` (demand by month per resource) for budget phasing (12.01) and resource planning (17.08).
- **Printed programme** (FR-04, ADR-475): `GET /schedules/:id/programme?format=pdf|svg|json&paper=A3|A1&scale=&filter=&wbsId=&from=&to=&links=`; every print and export is audited.
- **Permissions**: `plan.resource.{view,edit}`, `plan.capacity.{manage,approve}` with the schedule keys of 13.01. **Browser**: Gantt Planner, Resource Histogram, Printable Programme.

## 99. Baselines, programme revisions and MS Project / Primavera exchange (part 13.03)
Module `plan` (flag `ff.plan.p1303`), tables `plan_baselines`, `plan_imports`. Three files: `modules/plan/baselines.js` (the service: baselines with their approval, the comparison, the quality check, the import and the file export), `modules/plan/analysis.js` (pure: `varianceOf`, `changeOf`, `qualityOf`) and `modules/plan/exchange.js` (pure: the readers of MS Project XML, P6 XML and XER, the writers of MS Project XML and P6 XML). All three work on one plain picture of a schedule (`snapshotOf`): calendars, the WBS nodes in use, activities with dates, durations and floats, links, resources.

- **Baselines** (FR-01, BR-01, ADR-476, ADR-477): `/baselines` (list, export), `/baselines/project`, `/baselines/current`, create, get, update, delete, `submit`, `withdraw`, `cancel`, `amend`, `history`, `print`. The picture is kept as JSON with its SHA-256, taken at the draft and again at submit. Workflow type `PLAN_BASELINE`: the project manager, then the project director. Approved, a baseline is the current one of its project (partial unique index) and is never changed (two triggers).
- **Revisions** (FR-02): `amend` starts a new baseline of kind EOT, RESEQUENCE, SCOPE or OTHER; `change_json` holds what changed against the current baseline; the change summary is required before a revision is sent.
- **Comparison** (FR-03, ADR-478): `GET /baselines/:id/variance` (against the schedule in work, a named schedule or another baseline; filters, sort, pages, the rows for the chart) and `variance/export`. Activities are matched by code. The Gantt of section 98 now receives `baseline.dates` (activity id to baseline start and finish).
- **Quality check** (FR-06): `GET /schedules/:id/quality` and `/baselines/:id/quality` with `highFloat`, `longDuration`, `tolerance` and `check` (the drill-down), and `quality/export`.
- **Exchange** (FR-04, FR-05, BR-02, ADR-479, ADR-480): `GET /schedules/:id/exchange` and `/baselines/:id/exchange` (`format=msp|p6`); `POST /imports` (the file as the body, at most 16 MB) reads and checks, `PATCH /imports/:id` changes the mapping, `POST /imports/:id/apply` writes the working schedule in one transaction and calculates it, `POST /imports/:id/discard`. A file is read into a draft or returned schedule only.
- **Events**: `plan.baseline.approved`, `plan.schedule.imported`. **Read API for other modules**: `GET /api/v1/plan/baselines/current?projectId=`.
- **Permissions**: `plan.baseline.{view,create,edit,delete,submit,approve,cancel,amend,print,export}`, `plan.schedule.import`. **Browser**: Baselines, Import Schedule, Variance and Quality.

## 100. Look-ahead planning, constraints and weekly work plans (part 13.04)
Module `plan` (flag `ff.plan.p1304`), tables `plan_lookaheads`, `plan_constraints`, `plan_weekly_plans`, `plan_weekly_items`. One service, `modules/plan/lookahead.js`; it reads the RFIs and drawings of engineering through two helpers (`openRfisOf` in `engg/rfis.js`, `drawingsWithoutIfc` in `engg/drawings.js`), the crews and deployments of 07.03 and the schedule of section 97.

- **Look-ahead** (FR-01, FR-03): `GET /schedules/:id/lookahead` (weeks 1 to 12, site, work front, blocked only, search) returns a column for each week with the cards of the activities that run in it, their open constraints and `ready`; `POST /schedules/:id/lookaheads` saves a look-ahead (window and counts). The board only reads.
- **Constraints** (FR-02, BR-02, ADR-481, ADR-482): `sync(companyId, scheduleId)` finds, for the open activities that start within twelve weeks, an open RFI (by activity reference, or by the WBS node and location), a drawing with no IFC revision on the node and location, a finish-to-start predecessor that is late and not finished, labour of a trade no approved crew covers; it adds the new ones and clears (as `system`) those whose source is resolved or whose activity is finished. It runs on `engg.rfi.issued|responded|closed`, `engg.drawing.issued`, `plan.progress.updated`, `plan.schedule.approved`, at `POST /schedules/:id/constraints/detect`, when a look-ahead is saved and when a plan is submitted. `/constraints` (list, export, create, get, update, `clear`, `waive`), `/activities/:id/constraints`.
- **Weekly plan** (FR-04, FR-05, BR-01, ADR-483, ADR-484): `/weekly-plans` (list, export, create, get, update, delete, `submit`, `withdraw`, `cancel`, `amend`, `history`, `print`, `daily`, `record`, `close`), `GET /ppc` and `/ppc/export`, `GET /daily-plan?projectId=&date=`. Workflow type `PLAN_WEEKLY`: the construction manager, then the project manager. Submit refuses a commitment on an activity with an open constraint. Record and close are for the site (`plan.weekly_plan.record`).
- **Events**: `plan.constraint.raised`, `plan.constraint.cleared`, `plan.weekly_plan.approved` (with the daily lines), `plan.weekly_plan.closed` (with PPC and the variance counts).
- **Permissions**: `plan.lookahead.view`, `plan.constraint.{view,manage}`, `plan.weekly_plan.{view,create,edit,delete,submit,approve,cancel,amend,print,export,record}`. **Browser**: Look-ahead Board, Constraint Log, Weekly Work Plan (with the PPC report).

## 101. Delay register and time-impact records (part 13.05)
Module `plan` (flag `ff.plan.p1305`), tables `plan_delays`, `plan_tia`, `plan_delay_evidence`. One service, `modules/plan/delays.js`.

- **Delays** (FR-01, ADR-485): `/delays` (list, export, create, get, update, delete, `submit`, `withdraw`, `cancel`, `amend`, `history`, `print`), `/delays/options?projectId=`. Delay days are worked out by the server from the dates. Workflow type `PLAN_DELAY`: the project manager, then the commercial manager. A delay is not sent without its activities and its evidence; approved, it is locked and changed by a revision.
- **Drafts** (FR-02): a consumer of `engg.rfi.responded` drafts a delay for an answer with a time impact (idempotent by the source), with the RFI and its drawing as evidence; event `plan.delay.drafted`.
- **Time-impact analysis** (FR-03, BR-01, ADR-486): `POST /delays/:id/tia/preview` and `/tia`. The schedule as at the data date (progress after it taken out) is worked out in memory by the CPM pass of 13.01 without and with the fragnet; the result (completion before and after, the shift in calendar and working days, the activities that moved, the fragnet's own dates) is kept in `plan_tia`; nothing of the schedule or the baselines is written.
- **Evidence** (FR-04): `/delays/:id/evidence` (add, remove, candidates) for RFIs, letters, drawings, files attached to the delay, constraints and weekly plans of the project.
- **Summary and claims** (FR-05, ADR-487): `GET /delays/summary` (by cause and responsibility, drill-down, export) and `GET /delays/claims?projectId=`; event `plan.delay.approved`.
- **Permissions**: `plan.delay.{view,create,edit,delete,submit,approve,cancel,amend,print,export,analyse}`. **Browser**: Delay Register, Time Impact Analysis, Delay Summary.

## 102. Work fronts, daily work plans and work authorisation (part 14.01)
Module `site` (new, flag `ff.site.p1401`), tables `site_work_fronts`, `site_daily_plans`, `site_daily_plan_lines`, `site_work_authorisations`, `site_wa_resources`, `site_wa_uses`. One service, `modules/site/service.js`.

- **Work fronts** (FR-01): `/work-fronts?siteId=` (list, create, update, delete). The activities, status and constraints summary are worked out from the current schedule and the constraint log of 13.04.
- **Daily plans** (FR-02): `/daily-plans` (list, create from `WEEKLY`, `YESTERDAY` or `EMPTY`, get, update lines, `cancel`, `issue`). Issue raises a WA in draft for each line (all or none) and publishes `site.daily_plan.issued`.
- **Work authorisations** (FR-03 to FR-05, ADR-488, ADR-489): `/work-authorisations` (list, export, options, active, create, get, update, delete, `move`, `submit`, `withdraw`, `cancel`, `amend`, `close`, `history`, `print`). Workflow type `SITE_WA`: CM, then PM when `escalate = yes` (outside the weekly plan or emergency). Control CP-SITE-01 (APPROVE, BLOCK, default WARN) at submit and in the approval hook. An emergency WA is usable at once and regularised through the same chain within 24 hours.
- **Uses** (FR-07, ADR-490): `POST /wa-uses` books attendance, material issue, plant log, DPR or measurement against a WA, once per source; control CP-SITE-02 (EXECUTE, EXCEPTION, default ENFORCE) for a use without a live WA or beyond it. Thresholds of CP-SITE-02: `usePct` 5, `planPct` 5, `closePct` 10.
- **Board** (FR-06): `GET /board?siteId&date`; `GET /wa-mobile?date` for the phone (my approval tasks of type `SITE_WA` and the approved WAs I can close).
- **Events**: `site.wa.approved` (also on an emergency WA's creation), `site.wa.closed`, `site.daily_plan.issued`. **Permissions**: `site.work_authorisation.{view,create,edit,delete,submit,approve,cancel,amend,print,export,close}`, `site.work_front.{view,manage}`, `site.daily_plan.{view,manage}`, `site.wa.use`. **Browser**: Site Work Board, Work Authorisations, Daily Work Plan, Approve and Close WA; English and Hindi.

## 103. Daily Progress Report (part 14.02)
Module `site` (flag `ff.site.p1402`), tables `site_dprs`, `site_dpr_work`, `site_dpr_labour`, `site_dpr_materials`, `site_dpr_equipment`, `site_dpr_photos`, `site_dpr_notes`. Services `modules/site/dpr.js` (reports) and `dpr-reports.js` (missing, compliance, reports).

- **Reports** (FR-01 to FR-05, ADR-491, ADR-492): `/dprs` (list, export, create, get, update, delete, `submit`, `withdraw`, `cancel`, `amend`, `history`, `print`, `pdf`), `/dprs/prefill`, `/dprs/options`, `/dprs/sites`, `PATCH /dprs/:id/photos/:fileId`. Workflow type `SITE_DPR`: the construction manager or the project manager; an amendment, the project manager. Parameters: `site.dpr.cutoff_time` (19:00), `site.dpr.qty_tolerance_pct` (5), `site.dpr.labour_tolerance_pct` (10), `site.dpr.distribution_roles` (PM).
- **Offline** (FR-04, ADR-493): the form `dpr` of the offline engine with the masters `dpr_prefill` (today and yesterday of each site), `dpr_contractors` and `dpr_items`; the photos follow the command and attach to the report it made.
- **Reports and compliance** (FR-07): `GET /dprs/report?period=DAY|WEEK|MONTH|RANGE`, `/dprs/report/export` (XLSX, CSV, PDF), `/dprs/missing`, `/dprs/compliance`; the widget `site.dpr_compliance`.
- **Event**: `site.dpr.approved` (work, labour, materials, equipment, weather, hindrances; amendments with `supersedes`). **Permissions**: `site.dpr.{view,create,edit,delete,submit,approve,cancel,amend,print,export,report}`. **Browser**: DPR Entry (phone), DPR Register and the report, Daily Site and Progress Reports, DPR Compliance; English and Hindi.


## 104. Site diary, weather, hindrances and site conditions (part 14.03)
Module `site`, flag `ff.site.p1403`, tables `site_weather`, `site_hindrances`, `site_diary`, `site_visitors` (migration 196), seed 197.
- **Weather** (FR-01): one record a site and day; measures in thousandths; the server derives the condition and the concrete-pour restriction from `site.weather.pour_*` parameters; `POST /weather/fetch` calls the hub connector (ADR-494); `GET /weather/monthly` feeds the rainfall chart. A shutdown with hours lost at or above `site.weather.shutdown_delay_hours` publishes `site.weather.shutdown`.
- **Hindrances** (FR-02, BR-01): workflow `SITE_HINDRANCE` (CM, then PM; the raiser never decides); locked on approval; amendment replaces; `close` needs end date and evidence (ADR-496); daily job `site.hindrance_escalation` escalates those open beyond `site.hindrance.escalate_days`. Events `site.hindrance.approved|closed|escalated`.
- **Delays** (FR-05, ADR-495): `plan.delays.fromSite` consumes the events and drafts or updates delays.
- **Diary and visitors** (FR-03, FR-04): the diary is signed off by a person other than its writer and then locked; attachments through the file service (`site_diary`, `site_hindrance`).
- **DPR** (14.02): the prefill carries `conditions` (weather, hindrances, visits); a report started from it takes the weather record and adds linked hindrance and visitor notes.
- **API**: 42 routes under `/api/v1/site/{weather,hindrances,diary,visitors}`. **Permissions**: `site.{weather,hindrance,diary,visitor}.*` plus `site.hindrance.close`, `site.diary.sign`.

## 105. Site instructions and memos (part 14.04)
Module `site`, flag `ff.site.p1404`, tables `site_instructions`, `site_instruction_acks` (migration 198), seed 199.
- **Types**: EI and CI (received), ISI (issued to subcontractors and crews), MEMO. A received one is registered; with a cost or time implication it sets the notice due date (`site.instruction.notice_days`) and publishes `site.instruction.variation_requested` (ADR-497). An issued one is issued directly, or CM then PM when it carries a back-charge (`SITE_INSTRUCTION`, ADR-498) and then publishes `site.instruction.backcharge`.
- **Acknowledgement and compliance**: one row a recipient; acknowledged by the coordinator or site, complied with a note and at least one file (`site_instruction_ack`); `site.instruction_reminders` job reminds CM and PM of those past their date.
- **BR-01**: close needs the variation decision when there is a cost implication, and every recipient's compliance when issued. Amendment replaces an open instruction.
- **API**: 21 routes under `/api/v1/site/instructions` including `/tracker`. **Permissions**: `site.instruction.*` with `acknowledge`, `comply`, `close`, `variation`, `cost`.

## 106. Progress measurement, earned value and S-curves (part 14.05)
Module `site`, flag `ff.site.p1405`, tables `prs_activity_progress`, `prs_periods`, `prs_evm`, `prs_weights` (migration 200), seed 201.
- **Quantities** (FR-01, BR-01): the consumer of `site.dpr.approved` writes the executed quantity of each activity and day (an amendment replaces its parent; a site report replaces the supervisors' reports of its day), rebuilds the running totals and gives the schedule its percent complete through 13.01 (ADR-501).
- **One calculation** (`progress.js`, `evm.js`): activity progress, weights (budget share or manual), planned from the current baseline, forecast from the schedule, PV, EV, SV, CV, SPI, CPI, EAC (BAC / CPI), TCPI; WBS nodes and the project roll up by the weights; S-curve points weekly (ADR-499, ADR-502).
- **Periods** (FR-02, BR-02): `SITE_PROGRESS_PERIOD`, PLAN prepares and PM closes; the snapshot is taken at sending and again at close, `prs_evm` rows are kept, `site.period.closed` is published (ADR-500).
- **Reports** (FR-05, FR-06): dashboard, S-curves, progress by WBS and activity (XLSX, CSV, PDF), client report (percentages only, from the snapshot of a closed period). Money needs `site.period.cost`.
- **API**: 22 routes under `/api/v1/site/periods` and `/api/v1/site/progress`. **Permissions**: `site.period.*` and `site.period.cost`.

## 107. Productivity tracking and analysis (part 14.06)
Module `site`, flag `ff.site.p1406`, tables `prod_norms`, `prod_actuals`, `prod_losses`, `prod_alerts` (migration 202), seed 203.
- **Actuals** (FR-02, BR-01): the consumer of `site.dpr.approved` writes one row per DPR work line with man-days allocated by the crew's planned man-days, machine-hours, contractor, crew, variance from the norm, man-days lost and the reason; an amendment replaces its parent; a replay changes nothing; outliers above `site.productivity.outlier_factor` times the norm are flagged and excluded (ADR-503, ADR-504).
- **Norms** (FR-01, AC-04): from the BOQ rate analysis or entered, approved through `SITE_PROD_NORM` (PM) and audited (ADR-505).
- **Losses** (FR-03): recorded on site or derived from breakdowns, weather, drawing hindrances and idle plant (ADR-506). **Benchmarks and trends** (FR-04) across sites and projects for the same activity type. **Alerts** (FR-05) below `site.productivity.alert_pct` for `site.productivity.alert_days` days (ADR-507).
- **Events**: `site.productivity.updated`, `site.productivity.low`. **API**: 21 routes under `/api/v1/site/productivity`. **Permissions**: `site.productivity.{view,configure,submit,approve,cancel,record,export}`.

## 108. Project control engine (part 14.07)
Module `site`, flag `ff.site.p1407`, tables `ctl_facts`, `ctl_unallocated`, `ctl_recon_runs` (migration 204), seed 205.
- **Facts** (FR-01, BR-01): rebuilt from the approved budget (12.01), the commitments and actuals (12.03) and the progress (14.05) by project, WBS node, cost code, resource type and period; nothing can be typed in (ADR-508).
- **Updates and reconciliation** (FR-02, BR-02): the events `bud.actual.posted`, `bud.commitment.changed`, `bud.budget.*`, `bud.change.approved`, `site.period.closed` and `site.dpr.approved` rebuild the facts of their project; the nightly job `site.control_reconcile` compares them with the ledgers, records a run, alerts above the tolerance and rebuilds (ADR-509).
- **No double counting** (FR-03): material cost at issue for stock items and at receipt for direct delivery, or every receipt, by `site.control.material_cost_at` (ADR-510).
- **Views** (FR-04, FR-05): facts by WBS, cost code, cost head, resource and month; dashboard with exceptions; quantity and rate variance that add up to the cost variance (ADR-512); drill-down to the budget lines, commitments, postings and activities.
- **Unallocated costs** (FR-06, section 9): queue, QS or PCMGR propose, PM approves, overlay on the facts (ADR-511).
- **Events**: `site.control.updated`, `site.control.reconciliation_failed`. **API**: 15 routes under `/api/v1/site/control`. **Permissions**: `site.control.{view,submit,approve,export,reconcile}`.

## 109. Material requests and purchase requisitions (part 15.01)
Module `proc` (new, `src/server/modules/proc`), flag `ff.proc.p1501`, tables `proc_material_requests`, `proc_mr_lines`, `proc_requisitions`, `proc_pr_lines`, `proc_pr_sources`, `proc_stock_levels` (migration 206), seed 207.
- **Material request** (FR-01, FR-02): raised against a work authorisation of a site with the free stock of the site, nearby stores and the central warehouse under each line; approved by the construction manager (`PROC_MR`); met by issue, transfer (events for 16.04 and 16.05) or purchase (ADR-516).
- **Requisition** (FR-03 to FR-06): from consolidated requests (each line keeps its request lines, ADR-515), direct with a reason, or an emergency purchase; estimated rates (ADR-519); checks of stock, budget and duplicates; controls CP-PROC-01, CP-PROC-02, CP-PROC-06 and the budget block (ADR-517); approval by value (`PROC_PR`, ADR-518); approval writes the soft commitment into the ledger of 12.03 and publishes `proc.pr.approved`; amendment by revision; short-close and cancellation release the commitment and give the request lines back.
- **Events**: `proc.mr.approved`, `.cancelled`, `.issue_requested`, `.transfer_requested`; `proc.pr.approved`, `.cancelled`, `.closed`, `.emergency_raised`, `.regularisation_overdue`; `proc.stock.levels_loaded`. Consumed: `proc.po.approved`, `proc.po.cancelled` (15.04). **Job**: `proc.emergency_regularisation` (hourly).
- **API**: 34 routes under `/api/v1/proc`. **Permissions**: `proc.material_request.*`, `proc.requisition.*` (including `emergency`, `cost`), `proc.stock.ingest`.

## 110. Material demand planning and MRP (part 15.02)
Module `proc`, flag `ff.proc.p1502`, tables `proc_mrp_runs`, `proc_mrp_lines`, `proc_mrp_proposals`, `proc_item_params`, `proc_open_supply` (migration 208), seed 209.
- **Run** (FR-01 to FR-03): requirement from the approved schedule through the BOQ norms, phased by week, or from a released take-off (ADR-521); netting against stock, open orders, goods in transit and open requisitions with safety stock, minimum order and pack (`netWeeks`, ADR-522); required-by and order-by dates; weekly job `proc.mrp_weekly` (Monday 01:00 India time) and on demand; a later run supersedes the earlier.
- **Proposals** (FR-04, FR-06, BR-01): accept into a DRAFT requisition of 15.01 (source MRP), change quantity, date or take an approved alternate, reject with a reason (ADR-520, ADR-524); the run closes when none is open.
- **Reports** (FR-05): shortage heat-map by item and week and the long-lead list with supplier capacity; XLSX, CSV, PDF.
- **Parameters** (section 9): item planning parameters by maker and checker (ADR-523).
- **Events**: `proc.mrp.run_completed`, `proc.mrp.shortages_found`, `proc.mrp.proposals_accepted`. **API**: 33 routes under `/api/v1/proc` (`runs`, `proposals`, `item-params`, `supply`). **Permissions**: `proc.run.*`, `proc.proposal.decide`, `proc.item_param.*`, `proc.supply.ingest`.

## 111. RFQ and vendor quotations (part 15.03)
Module `proc`, flag `ff.proc.p1503`, tables `proc_rfqs`, `proc_rfq_lines`, `proc_rfq_vendors`, `proc_quotations`, `proc_quotation_lines`, `proc_rfq_clarifications` (migration 210), seed 211.
- **RFQ** (FR-01, FR-02): made from approved requisition lines of one project (any quantity up to the balance, ADR-525); vendors from the active vendors of the partner master matched by category, held and blacklisted ones refused (ADR-526). Fewer than `proc.rfq.min_vendors` on a value from `proc.rfq.threshold_minor` needs the single-source justification (workflow `PROC_RFQ_JUSTIFY`, procurement manager then project director) or an exception of control CP-PROC-03 (ADR-529).
- **Issue** (FR-03): each vendor gets a link of its own (a hashed bearer token, ADR-527) by e-mail or WhatsApp through the communication gateway, or the buyer hands it over; the vendor opens `/vendor-quote?token=` with no sign-in, sends one quotation (or declines, or asks a question) and the link is used up; `reissue` and the reminders replace it. The public routes are on `publicApi`, rate limited, and switched off with the flag.
- **Quotations** (FR-04 to FR-06): entered by procurement (grid, import by line number) or by the vendor; the landed rate is `landed()` (ADR-528); versions supersede; withdraw, cancel; regret letters; the clarification log; amend of the due date and terms; reminders by a daily job and on request.
- **Comparison and outputs**: `GET /rfqs/:id/comparison` (landed rate per line and vendor, the lowest marked) for 15.04; events `proc.rfq.issued`, `.amended`, `.closed`, `.cancelled`, `proc.quotation.received`, `.withdrawn`, `proc.rate.observed` (for 15.09).
- **API**: 33 routes under `/api/v1/proc` (`rfqs`, `quotations`) and 4 public ones (`vendor-quote`). **Permissions**: `proc.rfq.*`, `proc.quotation.*` (rates only with `proc.quotation.rates`, BR-02). **Browser**: RFQs (list and object), Create RFQ from PRs, Quotation Entry, and the vendor page; English and Hindi.

## 112. Comparative statement and vendor selection (part 15.04)
Module `proc`, flag `ff.proc.p1504`, tables `proc_comparative_statements`, `proc_cs_lines`, `proc_cs_negotiations` (migration 212), seed 213.
- **Statement** (FR-01, FR-02): generated from the latest received quotation of each vendor; the matrix of lines against vendors with landed rate, rank (ties share a rank), compliance, delivery, make and validity; benchmarks per line (last purchase of the company and of the project, the estimate on the requisition, rate contract); vendor totals and overall rank (ADR-531, ADR-532).
- **Recommendation** (FR-03, BR-01, BR-02): overall L1, L1 of each line with a split award, or chosen by hand; the quantity never exceeds the RFQ quantity or the offer; a non-L1 choice needs a reason and goes one level higher (control CP-PROC-04, ADR-533, ADR-534).
- **Negotiation** (FR-04): rounds with the quotation before and after; the statement is stale until refreshed.
- **Approval** (FR-05): workflow `PROC_CS`, procurement manager, project manager, project director, direction by value; approval closes the RFQ and publishes `proc.cs.approved` with the awards for 15.05 (ADR-535); amend supersedes; cancel publishes `proc.cs.cancelled`.
- **API**: 14 routes under `/api/v1/proc/comparative-statements`. **Permissions**: `proc.comparative_statement.*`. **Browser**: Comparative Statements (list, matrix object, generate), print as PDF; English and Hindi.

## 113. Purchase orders (part 15.05)
Module `proc`, flag `ff.proc.p1505`, tables `proc_purchase_orders`, `proc_po_lines`, `proc_po_schedules`, `proc_po_amendments`, `proc_dispatches`, `proc_po_receipts`, `proc_po_advances` (migration 214), seed 215.
- **Order** (FR-01 to FR-03): from an approved comparative statement (the quoted rate, discount, GST and charges come with it, ADR-536) or directly with a reason; header terms (delivery place, payment, advance, price basis, warranty, LD, documents, makes), lines with a delivery schedule, GST by the place of supply (ADR-537, `computeLine`, `supplyOf`).
- **Approval and release** (FR-04): workflow `PROC_PO` by value (procurement manager; project manager; project director; direction); on approval the commitment is posted to the ledger (ADR-540), the requisition balance falls, and the order goes to the vendor with a hashed link to acknowledge it and tell the dispatch (ADR-541).
- **Amendment** (FR-07, ADR-538): `PROC_PO_AMEND`, the before and after, the comparison, applied only when approved. **Short-close and cancel** (FR-08, ADR-539): `PROC_PO_CLOSE`, cancel refused once goods are received.
- **Advance** (FR-05): `PROC_PO_ADVANCE` (procurement manager, commercial manager, CFO), within the advance of the terms; `proc.po.advance_approved` for the payment request (23.04). **Dispatch and receipts** (FR-06, FR-09): ASN by the buyer or the vendor, receipts ingest, delivery status, overdue alert job, tracker, vendor performance.
- **Events**: `proc.po.approved`, `.amended`, `.closed`, `.cancelled`, `.acknowledged`, `.dispatched`, `.received`, `.overdue`, `.advance_approved`. **API**: 26 routes under `/api/v1/proc/purchase-orders` and 3 public ones (`vendor-po`). **Permissions**: `proc.purchase_order.*` (rates masked without `.rates`). **Browser**: Purchase Orders, Create, Amendment with comparison, Open PO and Delivery Tracker, and the vendor page.

## 114. Rate contracts, service orders and service entry sheets (part 15.06)
Module `proc`, flag `ff.proc.p1506`, tables `proc_price_indices`, `proc_rate_contracts`, `proc_rc_lines`, `proc_rc_revisions`, `proc_service_orders`, `proc_so_lines`, `proc_service_entries`, `proc_se_lines`, and the link tables `proc_po_rc`, `proc_po_line_rc` (migration 216), seed 217.
- **Rate contract** (FR-01 to FR-03, BR-01): vendor, lines with rates and ceiling quantities, a value ceiling, validity, the projects it applies to, the price-variation formula; approved by the procurement and commercial managers (the direction above a ceiling of ₹ 1 crore, workflow `PROC_RC`); amend by a copy that replaces it.
- **Call-off** (FR-02, ADR-542): a purchase order of 15.05 with source rate contract, at the contract rate, within validity, projects and ceilings, approved by the procurement manager alone below the band. **Consumption** (ADR-543) with alerts at 80 and 100 percent and on expiry (job `proc.rc_alerts`).
- **Price variation** (FR-04, ADR-544): index values by code and month; `pvRate`; the revision `PROC_RC_PV` (procurement and commercial managers) changes the rates when approved.
- **Service orders** (FR-05, ADR-545): `PROC_SO` by value, commitment at approval; **service entry sheets** `PROC_SES` (a site engineer, then the project manager) certify the work; certified quantities are recomputed from the approved sheets; events `proc.service_entry.approved` and `.reversed` for invoice matching (22.06).
- **API**: 46 routes under `/api/v1/proc` (`rate-contracts`, `service-orders`, `service-entries`). **Permissions**: `proc.rate_contract.*` (and `.rates`, `.index`, `.pv`), `proc.service_order.*` (`.rates`), `proc.service_entry.*`. **Browser**: Rate Contracts, Service Orders, Service Entry Sheets, and the rate contract source on Create Purchase Order; English and Hindi.

## 115. Expediting, vendor inspection and long-lead logistics (part 15.07)
Module `proc`, flag `ff.proc.p1507`, tables `xpd_expediting_plans`, `xpd_milestones`, `xpd_inspections`, `xpd_shipments`, `xpd_shipment_events`; service `src/server/modules/proc/xpd.js`.
- **Plan and risk** (ADR-546, ADR-547): `assess` works out the arrival date and the risk; `reassess` stores it and publishes `proc.expediting.eta_updated` and `.delay_detected` (with affected activities) when newly or more late; job `proc.xpd_sweep`.
- **Inspections** (ADR-548): `PROC_IRN` (quality engineer, quality manager); IRN number at approval; event `proc.inspection.irn_issued`.
- **Shipments** (ADR-549): control `CP-PROC-07`; events `proc.shipment.dispatched` and `.delivered`.
- **Vendor**: public routes `GET/POST /vendor-po/:token/milestones` behind the flag.
- **Permissions**: `proc.expediting_plan.*` (and `.progress`), `proc.inspection.*` (and `.result`), `proc.shipment.*`.


## 116. Vendor prequalification, approved vendor list and scorecards (part 15.08)
Module `proc`, flag `ff.proc.p1508`, tables `vnd_prequalifications`, `vnd_avl`, `vnd_scorecards`, `vnd_score_inputs`, `vnd_suspensions`, `vnd_actions`; service `src/server/modules/proc/vnd.js`.
- **Prequalification**: `PROC_PREQ` (procurement manager, quality manager, direction when strategic); approval writes `vnd_avl` rows per category and region and publishes `proc.vendor.avl_updated`.
- **RFQ gate** (ADR-551): `base.gates` is read by `eligibility` in `rfq.js`.
- **Scorecard** (ADR-550): `gather` collects evidence, `metricsFromEvidence` and `compose` work out the measures and total; `proc.vendor.scorecard_computed`.
- **Suspension** (ADR-552): `PROC_AVLSUSP` (procurement manager, direction); `proc.vendor.suspended`. Job `proc.vnd_reeval`.
- **Permissions**: `proc.prequalification.*`, `proc.avl.{view,suspend,approve,export}`, `proc.vendor_score.{view,compute,input,export}`, `proc.vendor_action.{view,create,edit,close}`.

## 117. Material rate intelligence and price benchmarking (part 15.09)
Module `proc`, flag `ff.proc.p1509`, tables `rti_observations`, `rti_indices`; service `src/server/modules/proc/rti.js`.
- **History** (ADR-554, ADR-556): `harvest` takes in approved quotation, award, order and contract lines once each; `insert` normalises to the base unit and marks outliers; update and delete are refused by triggers.
- **Benchmark** (ADR-555): `benchmark` is the median of the window; `rateBenchmarks.lookup` in `pr.js` is how the comparative statement (`market_rate`) and purchase order (`benchmark_rate`) ask for it.
- **Exposure** (ADR-557): `exposure` multiplies the remaining MRP quantity by the benchmark less the budget rate.
- **Permissions**: `proc.rate_intel.{view,survey,index,export}`. Job `proc.rti_harvest`.


## 118. Procurement dashboard and analytics (part 15.10)
Module `proc`, flag `ff.proc.p1510`, no table; service `src/server/modules/proc/ana.js`.
- **Figures** (ADR-558): `dashboard`, `spendReport`, `spendDetail`, `cycleReport`, `complianceReport` query the procurement tables inside `authz.scopeFilter` on the project of each record; `bucketise`, `concentration` and `fyStart` are pure.
- **Savings and competition** (ADR-559, ADR-560): awarded statement lines against the budget rate and L2; orders without competition.
- **Project 360**: `registerProject360Widget('procurement', ...)` in `index.js` supplies the slot from `projectWidget`.
- **Permissions**: `proc.analytics.{view,export}`. Parameters `proc.ana.target_*`.

## 119. Stores, stock ledger and valuation (part 16.01)
Module `inv` (new), flag `ff.inv.p1601`, tables `inv_stores`, `inv_store_changes`, `inv_bins`, `inv_stock_ledger`, `inv_balances`, `inv_valuation`, `inv_fifo_layers`, `inv_reservations`, `inv_adjustments`; services `src/server/modules/inv/stock.js` (engine) and `service.js`.
- **Engine** (ADR-561, ADR-562): `postOne` and `postOut`; `wavgOut` and `fifoOut`; `integrity`.
- **Stores** (ADR-563): `INV_STORE`, `INV_STORE_CHG`; **adjustments**: `INV_ADJ` posts on approval.
- **Events** (ADR-564): `inv.stock.moved`, `inv.stock.transferred`, `inv.stock.reserved`, `inv.store.activated`, `inv.integrity.failed`; the subscriber `proc.stock_levels` in 15.01 updates `proc_stock_levels`.
- **Permissions**: `inv.store.{view,create,edit,approve,export,all}`, `inv.bin.{view,manage}`, `inv.stock.{view,values,post,import,reverse,export,reconcile}`, `inv.reservation.{view,manage}`, `inv.adjustment.{view,create,submit,approve,cancel}`.

## 120. Gate entry, weighbridge, vehicle and delivery control (part 16.02)
Module `inv`, flag `ff.inv.p1602`, tables `inv_gate_appointments`, `inv_gate_inward`, `inv_gate_weighments`, `inv_gate_passes`; service `src/server/modules/inv/gate.js` (routes in `routes.js` `gateRoutes`, mounted before the 16.01 router and gated per path by its own flag).
- **Entry** (ADR-565): `checkPo` flags the delivery; `INV_GATE_IN` (store manager) only for flagged entries. **Weighbridge** (ADR-566): `weigh`, `unload`, `handover`, `exit`.
- **Passes** (ADR-567, ADR-568): `INV_GATE_PASS` (CM or STOREMGR, then PM for non-returnable and scrap); `verify` (QR, once), `markReturned`, `sweepOverdue`.
- **Events**: `inv.gate.entered`, `inv.gate.flagged`, `inv.gate.handed_over` (to 16.03), `inv.gate.exited`, `inv.weighment.recorded`, `inv.weighment.variance`, `inv.gatepass.approved`, `inv.gatepass.out` (to 19.06), `inv.gatepass.returned`, `inv.gatepass.overdue`. Consumes `proc.shipment.dispatched` (15.07): consumer `inv.gate_appointments` makes an expected delivery. Job `inv.gate_daily` (08:00 India time): overdue passes told, missed appointments marked.
- **Parameters**: `inv.gate.weight_tolerance_pct` (percent x10000, 2% by default), `inv.gate.pass_validity_days`.
- **Permissions**: `inv.inward.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,weigh,handover,exit}`, `inv.pass.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,verify,return}`, `inv.appointment.{view,create,cancel}`. Guards and security supervisors enter and weigh; storekeepers and store managers hand over and request passes; CM, STOREMGR and PM approve; procurement reads.

## 121. Goods receipt, inspection hold and returns to vendor (part 16.03)
Module `inv`, flag `ff.inv.p1603`, tables `inv_grns`, `inv_grn_lines`, `inv_rtvs`; service `src/server/modules/inv/grn.js` (routes `grnRoutes`, gated per path by its own flag).
- **GRN** (ADR-569, ADR-571): `buildLines` (order balance, tolerance, batch, WBS), `decide` (posts through `stock.postOne`); workflow `INV_GRN` (store manager or construction manager; procurement manager for excess or no order).
- **Inspection** (ADR-570): `inspect` releases or fails the held quantity. **Returns** (ADR-573): `INV_RTV` (procurement manager), `decide` takes stock out and raises the gate pass through `gate.passes.createForReturn`.
- **Events**: `inv.grn.posted` (consumer `proc.po_receipts_from_grn`, ADR-572), `inv.grn.inspected`, `inv.grn.amended`, `inv.rtv.posted`. Parameter `inv.grn.excess_tolerance_pct`.
- **Permissions**: `inv.grn.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,inspect,emergency}`, `inv.rtv.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import}`.

## 122. Material issue, site returns and the free-issue ledger (part 16.04)
Module `inv`, flag `ff.inv.p1604`, tables `inv_issues`, `inv_issue_lines`, `inv_site_returns`, `inv_sub_certified`, `inv_free_issue_ledger`; service `src/server/modules/inv/issue.js` (routes `issueRoutes`, gated per path by its own flag).
- **Issue** (ADR-574, ADR-575, ADR-576): `buildLines` (authorisation, tolerance), `submit` (control CP-INV-01; workflow `INV_ISSUE` for chargeable issues: SUBCO then QS), `ackCode`, `acknowledge` (posts through `stock.postOut`, `wbsId`).
- **Site return** (ADR-577): `INV_SITE_RETURN` (store manager); `decide` posts a RETURN at the issue rate. **Free issue** (ADR-578): `certify`, `reconcile`, `report`, `drill`.
- **Events**: `inv.issue.posted`, `inv.site_return.posted`, `inv.free_issue.excess`. Parameters `inv.issue.wa_tolerance_pct`, `inv.issue.ack_minutes`.
- **Permissions**: `inv.issue.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,acknowledge}`, `inv.site_return.{...}`, `inv.free_issue.{view,reconcile,certify,export}`.

## 123. Inter-store transfers and in-transit stock (part 16.05)
Module `inv`, flag `ff.inv.p1605`, tables `inv_transfers`, `inv_transfer_lines`, `inv_transfer_discrepancies`; service `src/server/modules/inv/transfer.js` (routes `transferRoutes`, gated per path by its own flag).
- **Transfer** (ADR-579, ADR-581, ADR-582): `dispatch` (TRANSFER_OUT, `qty_in_transit`, gate pass `createForTransfer`, e-way bill), `receive` (TRANSFER_IN, discrepancies); workflow `INV_TRANSFER` (CM or STOREMGR; then two PMs between projects).
- **Discrepancies** (ADR-580): `resolve` (accept, return to source, write-off through `INV_TRANSFER_DISC`: STOREMGR then PROCMGR). **Report**: `inTransit.report` (ageing), `sweepAged`.
- **Events**: `inv.transfer.dispatched`, `inv.transfer.received` (per receipt), `inv.transfer.written_off`, and `inv.stock.transferred` between projects. Job `inv.transfer_aged`. Parameters `inv.transfer.eway_threshold`, `inv.transfer.transit_alert_days`.
- **Permissions**: `inv.transfer.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,dispatch,receive,resolve}`.


## 124. Physical verification, adjustments, scrap and disposal (part 16.06)
Module `inv`, flag `ff.inv.p1606`, tables `inv_count_plans`, `inv_count_lines`, `inv_scrap_entries`, `inv_scrap_disposals`; service `src/server/modules/inv/count.js` (routes `countRoutes`, gated by the flag).
- **Count** (ADR-584, ADR-585): plans (full, cycle by ABC class), `start` (freeze), blind `sheet`, `record` counts and recounts, `close`, `review` reasons, `adjust` (raises a 16.01 adjustment); `due` list and `dueSweep`. Parameters `inv.count.tolerance_pct`, `inv.count.freeze`.
- **Adjustment** (ADR-586, ADR-587): workflow `INV_ADJ_BAND` with the `beforeApprove` hook (SoD-09) added to the workflow engine; approval posts through the 16.01 engine and closes the plan.
- **Scrap** (ADR-588, ADR-589): `entries` (register, held stock), `disposals` (sale, auction, write-off; workflow `INV_SCRAP`; gate pass `createForDisposal`); **expiry** report and daily job `inv.count_expiry_daily` (parameter `inv.expiry.alert_days`).
- **Events**: `inv.count.closed`, `inv.scrap.recorded`, `inv.scrap.disposed`, `inv.scrap.sold`.
- **Permissions**: `inv.count_plan.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,start,count,review}` and `inv.scrap_disposal.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,register}`.

## 125. Reorder control, stock ageing and labels (part 16.07)
Module `inv`, flag `ff.inv.p1607`, tables `inv_reorder_params`, `inv_reorder_changes`, `inv_reorder_suggestions`, `inv_labels`; service `src/server/modules/inv/reorder.js` (routes `reorderRoutes`, gated by the flag).
- **Parameters** (ADR-590): live values changed by approved change sets (workflow `INV_REORDER`); `changes.recalc` works the figures out from the issues (`inv.reorder.history_days`, `inv.reorder.safety_days`); CSV import makes one draft change per store.
- **Suggestions** (ADR-591, ADR-592): `suggestions.run` (daily job `inv.reorder_check` at 08:00 India time), `convert` (draft material requests through `procOf(db).mrSvc.mrs.create`), `dismiss`.
- **Ageing** (ADR-593): `ageing.report` (buckets 0-30, 31-90, 91-180, 181-365, > 365; classes by `inv.ageing.slow_days`, `inv.ageing.nonmoving_days`), `ageing.redeploy`.
- **Labels and scanning** (ADR-594): `labels.print` (logs and returns QR SVGs), `labels.resolve` behind `GET /inv/scan`; the client `ScanInput` is used in the GRN, issue, transfer and count screens.
- **Events**: `inv.reorder.suggested`. **Permissions**: `inv.reorder.{view,edit,submit,approve,cancel,export,import,suggest}`, `inv.ageing.{view,export}`, `inv.label.{view,print}`.

## 126. Returnable site assets (part 16.08)
Module `inv`, flag `ff.inv.p1608`, tables `rta_assets`, `rta_positions`, `rta_movements`, `rta_hire_periods`, `rta_damage_recoveries`; service `src/server/modules/inv/rta.js` (routes `rtaRoutes`, under `/api/v1/inv/rta`).
- **Movements** (ADR-596, ADR-597): receipt, issue, return, transfer, hire-in, hire-out, repair out and in; workflow `INV_RTA_MOVEMENT`; posting on approval between `rta_positions`.
- **Hire** (ADR-598): `hireCharge` in quantity-days, `closeHire` cuts a closed slice, internal periods closed first-in first-out; vendor bill checked by `hire.verifyBill` (`inv.rta.bill_tolerance_pct`).
- **Recoveries** (ADR-599): made at the approval of a return; workflow `INV_RTA_RECOVERY` (CM or QS, then PM); events `inv.rta.recovery_approved`, `inv.rta.hire_charged`, `inv.rta.moved`.
- **Dashboard and reconciliation**: `dashboard.summary` (by location, idle `inv.rta.idle_days`, overdue), `dashboard.reconcile`; daily job `inv.rta_overdue` (08:30 India time).
- **Permissions**: `inv.movement.*`, `inv.rta_asset.edit`, `inv.rta_hire.{view,verify,export}`, `inv.rta_recovery.{view,submit,approve}`.

## 127. Tools and small-asset custody (part 16.09)
Module `inv`, flag `ff.inv.p1609`, tables `ast_small_assets`, `ast_custody_log`, `ast_loss_reports`; service `src/server/modules/inv/asset.js` (routes `assetRoutes`, gated by the flag).
- **Register** (ADR-601): `assets` (create, update, submit, amend, import, QR tag); workflow `INV_ASSET`; event `inv.asset.registered` (capitalisation flag).
- **Custody** (ADR-602, ADR-603): `custody.issue`, `transfer`, `acknowledge` (receiver code or signature), `return`, `inspect`, `calibrate`, `repairOut`, `repairIn`; event `inv.asset.custody_changed`.
- **Loss and disposal** (ADR-604): `losses` (workflow `INV_ASSET_LOSS`, event `inv.asset.recovery_approved`), `disposal` (`INV_ASSET_DISPOSE`, event `inv.asset.disposed`).
- **Reports**: `report.statement` (custody statement, PDF), `report.calibrationDue`, daily job `inv.asset_due` (07:45 India time).
- **Parameters**: `inv.asset.ack_minutes`, `inv.asset.capitalise_threshold`, `inv.asset.due_days`. **Permissions**: `inv.small_asset.*` (incl. `custody`, `acknowledge`, `dispose`, `statement`) and `inv.loss_report.*`.

## 128. Monthly material reconciliation (part 16.10)
Module `inv`, flag `ff.inv.p1610`, tables `mrc_key_materials`, `mrc_reconciliations`, `mrc_lines`, `mrc_contributions`; service `src/server/modules/inv/mrc.js` (routes `mrcRoutes`, gated by the flag).
- **Figures** (ADR-606, ADR-607, ADR-608): `computeLine` from the stock ledger, the counts (16.06), the approved progress reports and the BOQ norms; `generate`, `recompute`, `submit` (BR-02), `amend` (ADR-610).
- **Status and close**: `status(period)`, `missing(companyId, period)` for the monthly close (BR-01); job `inv.mrc_monthly` on the 2nd of the month.
- **Approval**: workflow `INV_MRC` (project manager, then project director or director); events `inv.reconciliation.approved`, `inv.reconciliation.recovery_approved`.
- **Reports**: `trend` (wastage by material, site and month, top variances), `drilldown` (ledger entries and the work behind the theoretical figure).
- **Parameters**: `inv.mrc.tolerance_pct`, `inv.mrc.min_explanation`. **Permissions**: `inv.reconciliation.{view,create,edit,delete,submit,approve,cancel,amend,print,export,import,configure,contribute}`.

## 129. Materials management dashboard (part 16.11)
Module `inv`, flag `ff.inv.p1611`, no table; service `src/server/modules/inv/mmd.js` (routes `mmdRoutes`, `/api/v1/inv/materials`). Every figure is worked out on request from the ledger, valuation and documents inside the data scope; the inventory value is checked against the ledger sum at the same entry (BR-01). Calls the services of 16.10 and 15.10. Permissions `inv.dashboard.{view,export}`; parameters `inv.mmd.*`; fills the Project 360 `stores` slot.

## 130. Equipment register, documents and statutory certificates (part 17.01)
Module `plant` (new), flag `ff.plant.p1701`, tables `plt_equipment`, `plt_documents`, `plt_timeline`; folder `src/server/modules/plant/` (`equipment.js` service, `routes.js`, `validators.js`, `index.js` with the workflow type `PLANT_EQUIPMENT`, events, object and file entities, job `plant.cert_expiry_daily`). `allocatable` / `assertAllocatable` is the single check for expired or missing mandatory certificates (BR-01) that allocation (17.02) and logs (17.03) call. Permissions `plant.equipment.*`, `plant.document.manage`; parameters `plant.cert.*`, `plant.dash.target_utilisation_pct`; fills the Project 360 `plant` slot.

## 131. Mobilisation, allocation, transfer and demobilisation (part 17.02)
Module `plant`, flag `ff.plant.p1702`, tables `plt_requisitions`, `plt_allocations`, `plt_operator_assignments`; service `src/server/modules/plant/alloc.js` (routes in `routes.js`, gated per path). One live allocation per machine (`clashes`); a transfer is an allocation that takes over on arrival; the machine's status and place change only through `equipment.setState(..., internal)` of 17.01. Workflows `PLANT_REQUISITION`, `PLANT_ALLOCATION`. Operators are checked with `trainingOf(db).certs.check` (07.10). Permissions `plant.requisition.*`, `plant.allocation.*`, `plant.operator.assign`.

## 132. Log books, meter readings, utilisation and breakdowns (part 17.03)
Module `plant`, flag `ff.plant.p1703`, tables `plt_logs`, `plt_breakdowns`; service `src/server/modules/plant/logs.js`. A log is entered for a machine on site (the allocation of 17.02 is found by date), checked by `derive` (hard rules, flags, cost) and verified through workflow `PLANT_LOG`; on approval it books the hours as a plant use of the WA (`recordUse` of 14.01, which the DPR reads) and publishes `plant.log.approved`. Breakdowns move the machine through the status service of 17.01. Utilisation is worked out from verified logs and the days on site. Permissions `plant.log.*`, `plant.breakdown.*`.

## 133. Fuel management and anti-leakage control (part 17.04)
Module `plant`, flag `ff.plant.p1704`, tables `plt_fuel_tanks`, `plt_fuel_receipts`, `plt_fuel_issues`, `plt_fuel_dips`, `plt_fuel_anomalies`; service `src/server/modules/plant/fuel.js`. The tank has its own book (the latest dip or the opening stock, plus receipts, less issues); a receipt is against an approved goods receipt (checked against its litre lines) or a pump purchase. An issue is entered on the phone, checked by `derive` (BR-01: not above the tank of the machine, meter must advance, tank must hold it; consumption against the norm from the meter run; cost at the weighted average rate), verified through workflow `PLANT_FUEL_ISSUE` and publishes `plant.fuel.issue_approved`. Detection rules raise `plt_fuel_anomalies` once per cause (dedupe key) at submission, at a dip and in the nightly job `plant.fuel_sweep`; an anomaly is explained by the plant manager and accepted through workflow `PLANT_FUEL_ANOMALY` (plant supervisor, then project manager), or confirmed as loss by the project manager (`plant.fuel.leakage_confirmed`). Permissions `plant.issue.*`, `plant.fuel.*`.

## 134. Preventive maintenance, job cards and spares (part 17.05)
Module `plant`, flag `ff.plant.p1705`, tables `plt_pm_plans`, `plt_pm_status`, `plt_job_cards`, `plt_job_spares`; service `src/server/modules/plant/maint.js`. Plans (by class or machine; hours, km or days) give a state row per machine; due is worked out from the latest meter (logs, fuel issues, arrival) and the date and refreshed by `refresh` and the job `plant.pm_sweep`. `allocatableChecks` (equipment.js) lets an overdue critical service block allocation and logging (BR-01). A job card goes through workflow `PLANT_JOB_CARD` (plant supervisor; the plant manager too for an external repair above `plant.maint.external_limit`); after approval the work is started (machine under maintenance), spares are reserved and issued through `invSvc.reservations` and `invSvc.movements`, and the card is closed (plan moves on, breakdown resolved, machine back at work, `plant.job.closed` published). MTBF and MTTR are worked out from breakdowns, verified working hours and closed breakdown cards. Permissions `plant.job_card.*`, `plant.pm.*`, `plant.maint.*`.

## 135. Equipment hire (part 17.06)
Module `plant`, flag `ff.plant.p1706`, tables `plt_hire_agreements`, `plt_hire_bills`; service `src/server/modules/plant/hire.js`. An agreement is hire-in (the machine is registered as hired from the vendor), hire-out or internal (owned machines), with rate basis, minimum guarantee, idle and breakdown rules, mobilisation and GST; workflow `PLANT_HIRE_AGREEMENT` (plant supervisor, project manager, plant manager above `plant.hire.plant_mgr_limit` a month). `compute` is the one place the bill rules live: verified logs only, billable = max(worked, guarantee) - breakdown (if deducted) plus a disputed adjustment, fuel issued (17.04) recovered when it is not included; workflow `PLANT_HIRE_BILL` (plant supervisor, project manager) and on approval one of three events by direction. `comparison` sets hire per hour against owned cost per hour by class. Permissions `plant.hire_agreement.*`, `plant.hire_bill.*`, `plant.hire.rates|report`.

## 136. Fleet control tower (part 17.07)
Module `plant`, flag `ff.plant.p1707`, tables `plt_cost_items`, `plt_cost_snapshots`, `plt_telematics`, `plt_disposal_recs`; service `src/server/modules/plant/fleet.js`. `costOf` is the one place the cost of a machine for a period is worked out (owning from cost items or straight-line depreciation; operating from approved fuel issues of 17.04, closed job cards of 17.05, certified hire-in bills of 17.06 and operator items); `snapshot` closes a month and publishes `plant.cost.rate_published`. `kpis` and `tower` add utilisation, availability, fuel an hour, idle cost and (through 17.05) MTBF and MTTR. Telematics readings are stored by `ingest` and only compared with logs (alerts), never written into them (BR-01). `replacement.candidates` flags age, repair share of the purchase value and low use against parameters; the disposal recommendation goes through workflow `PLANT_DISPOSAL_REC` (plant manager, CFO, director). Permissions `plant.fleet.*`, `plant.telematics.*`, `plant.disposal_rec.*`.

## 137. Cross-project resource and capacity planning (part 17.08)
Module `plant`, flag `ff.plant.p1708`, tables `rp_demand`, `rp_supply`, `rp_plans`, `rp_requests`; service `src/server/modules/plant/capacity.js`. `refresh` rebuilds the snapshot: demand from `plan_activity_resources` of approved schedules (13.02) by week, supply from approved deployments (07.03) and allocations (17.02) plus the free pool. `grid` and `gaps` give the heat-map and the shortages with the surplus elsewhere. A plan (`rp_plans`) holds actions (move, hire, hire in); `evaluate` applies them to the gaps of the weeks they touch and warns about lead time, a shortage made at the source, certificates and accommodation. Workflow `PLANT_RESOURCE_PLAN` (PCMGR, project director, project director of the source for a move, director); on approval each action becomes a request (`rp_requests`, event `plant.rp.request_raised`) for the module that owns the change. Permissions `plant.capacity.*`, `plant.resource_plan.*`.

## 138. Quality plans, ITPs and the inspection checklist engine (part 18.01)
Module `qa`, flag `ff.qa.p1801`, tables `qa_quality_plans`, `qa_itps`, `qa_checklist_templates`, `qa_inspections`, `qa_inspection_answers`, `qa_planned_points`; service `src/server/modules/qa/inspect.js`. `flow.js` is the one approval life (row, rights, submit, withdraw, cancel, history, outcome) shared by every approval document of the module; later parts of M18 plug in through `qa.parts` (services and route mounters). `evaluate` is the one place an inspection result is worked out; the client never sends a result. Versions: `(company, code, version_no)`; approving a version supersedes the earlier one.

## 139. Inspection requests and hold points (part 18.02)
Module `qa`, flag `ff.qa.p1802`, table `qa_inspection_requests`; service `src/server/modules/qa/requests.js`. `holdGate` is the one place that says which hold points before an activity are not released; the work authorisation reads it through `waCheckHooks` (site service) and measurement lines through `/hold-points/check`. Findings are saved by `assess` before the workflow decision.


## 140. Material testing, laboratory and calibration (part 18.03)\nModule `qa`, flag `ff.qa.p1803`, tables `qa_test_catalogue`, `qa_lab_equipment`, `qa_test_requests`, `qa_test_results`; service `src/server/modules/qa/tests.js`. The stock is moved only by 16.03: `release` calls the receipt inspection (`invOf(db).grn.grns.inspect`) with the approver as an enriched actor. Limits are copied to each result so a catalogue change never rewrites history.

## 141. Non-conformance reports and CAPA (part 18.04)
Module `qa`, flag `ff.qa.p1804`, tables `qa_ncrs`, `qa_capa_actions`; service `src/server/modules/qa/ncr.js`. The NCR is a lifecycle record with two approvals, closure (`QA_NCR_CLOSURE`, steps by severity) and concession (`QA_NCR_CONCESSION`); a review that does not approve puts the NCR back where it was (`review_from`). Actions are tasks in the task engine (04.08). Repeat detection is computed from the NCR table, not stored.

## 142. Concrete pour cards, cubes and traceability (part 18.05)
Module `qa`, flag `ff.qa.p1805`, tables `qa_pour_cards`, `qa_pour_tickets`, `qa_cube_samples`, `qa_cube_results`; service `src/server/modules/qa/pour.js`. The pour card is the approval (clearance to pour); the pour, tickets and cubes are execution records after it. `requiredMean`, `groupVerdict` and `sdOf` are the one IS 456 calculation; groups are derived from the 28-day results in cast order, never stored.

## 143. Snags and punch lists (part 18.06)
Module `qa`, flag `ff.qa.p1806`, table `qa_snags`; service `src/server/modules/qa/snags.js`. A snag has no approval document: the control is the verification, written once in `close` (after-photograph present, verifier is not the rectifier). Rectify is the `submit` right and verify, close and reopen the `approve` right. A pin is a share (0..1) of the plan, stored in tenths of a percent of a hundredth; the plan itself is a drawing's current revision, shown by the client.

## 144. Quality dashboard and statistical quality control (part 18.07)
Module `qa`, flag `ff.qa.p1807`, no table; service `src/server/modules/qa/dash.js`. `load` reads the quality tables inside a scope (a person's data scope, or the whole company for the nightly job), so the dashboard, the Project 360 slot, the widgets and the supplier scores share one source. `controlLimits` is the one X-bar and R calculation. A rating is 100 less the points the page shows, so a score can always be explained.

## 145. HSE Plans, HIRA/JSA, Inductions & Toolbox Talks (part 19.01)
Module `hse`, flag `ff.hse.p1901`, tables `hse_plans`, `hse_hira`, `hse_jsa`, `hse_induction_content`, `hse_inductions`, `hse_toolbox_topics`, `hse_toolbox_talks`, `hse_medical_records`; services `src/server/modules/hse/plans.js` and `induction.js`. The approval life of the plan and the HIRA is the generic factory of the quality module (`qa/flow.js`), registered under the document types `HSE_PLAN` and `HSE_HIRA`; the HIRA workflow condition reads `riskLevel` from the submit context. Inductions and talks are records, not approvals: the control is the quiz and the attendance. The labour register keeps one truth for clearance: HSE writes `lab_workers.induction_status` and `medical_status` through `applyHse` (audit, event), the daily `sweep` expires inductions, and the deployment guard (`lab.deploy.clearance_mode`) reads the status. The JSA is a check of the work authorisation through `waCheckHooks`, on only when `hse.jsa.require_for_wa` is true.

## 146. Permit-to-Work (part 19.02)
Module `hse`, flag `ff.hse.p1902`, tables `hse_permit_types`, `hse_permits`; service `src/server/modules/hse/permits.js`. Two states live side by side: the approval (`status`, workflow `HSE_PERMIT`) and the permit state (`permit_status`: PENDING, ON_HOLD, ACTIVE, SUSPENDED, EXPIRED, CLOSED). `problemsOf` is the single list of pre-conditions used by submit, resume and activate. Conflicts are found by type code and location with overlapping windows. The permit is good for a work authorisation only while ACTIVE inside its window.

## 147. Incidents, Near Misses & Investigations (part 19.03)
Module `hse`, flag `ff.hse.p1903`, tables `hse_incidents`, `hse_incident_actions`; service `src/server/modules/hse/incidents.js`. Two states: the investigation state (`incident_status`) and the closure approval (`status`, workflow `HSE_INCIDENT`, condition `serious`). Reporting is open to every site role; the incident is alerted and, when serious, suspends permits through `permits.suspendFor`. Rates are computed once in `stats` and read by the HSE dashboard (19.08).

## 148. HSE Inspections, Observations, PPE & Contractor Safety (part 19.04)
Module `hse`, flag `ff.hse.p1904`, tables `hse_inspection_schedules`, `hse_observations`, `hse_ppe_items`, `hse_ppe_issues`, `hse_equipment_register`, `hse_contractor_scores`; service `src/server/modules/hse/safety.js`. The observation row carries two lives: its own state (`obs_status`, closed by someone other than the person who acted) and the penalty approval (`status`, workflow `HSE_PENALTY`). `computeScore` is the single place the contractor score is worked out, used by the report and the nightly publish. One hourly job escalates observations and reminds of due inspections, PPE and equipment.

## 149. Environment, Waste & ESG Metrics (part 19.05)
Module `hse`, flag `ff.hse.p1905`, tables `esg_readings`, `esg_waste`, `esg_emission_factors`, `esg_permits`; service `src/server/modules/hse/esg.js`. `METRICS` fixes the unit and kind of each metric (activity or monitoring). Quantities are stored in thousandths, emission factors likewise, and `emissions` multiplies integer activity by the integer factor in force at the end of each month so that the total is exactly the sum of its lines. A pulled reading carries `source_type` and `source_id` and is written again, not duplicated, when pulled again. A factor is activated by a person other than its maker.

## 150. Security Guards, Gate, Visitors & Patrols (part 19.06)
Module `hse`, flag `ff.hse.p1906`, tables `scy_posts`, `scy_checkpoints`, `scy_patrol_scans`, `scy_rosters`, `scy_visitors`, `scy_incidents`, `scy_handovers`; service `src/server/modules/hse/security.js`. A visitor has one badge token for the visit; the host approval is a direct action (not a workflow) because it has to happen in minutes. The roster and security-incident closures use the QA approval factory with workflow types `SCY_ROSTER` and `SCY_INCIDENT`. A patrol scan is accepted only for a guard rostered at the post that day, and the sweep job (`hse.security_sweep`) raises the missed-checkpoint and visitor-overstay alerts with deduplication keys.

## 151. Labour Camp & Welfare (part 19.07)
Module `hse`, flag `ff.hse.p1907`, tables `camp_camps`, `camp_rooms`, `camp_allocations`, `camp_meals`, `camp_inspections`, `camp_assets`, `camp_recoveries`; service `src/server/modules/hse/camp.js`. `allocate` is the single place a bed is given and checks room, bed, other bed of the person and the room capacity inside one transaction. `computeRecovery` is the single place the recovery is worked out (served meals x rate, plus bed-days in the month x the rent parameter); it runs on create and again at submit, so the figure approved is the figure from the records. Approval locks the meals of that contractor and month (`recovered = 1`). The inspection service calls the observation service of 19.04, so a failed welfare area follows the common observation, escalation and penalty path.

## 152. HSE Dashboard & Safety KPIs (part 19.08)
Module `hse`, flag `ff.hse.p1908`; service `src/server/modules/hse/kpi.js`, nothing stored. `rateOf` and `pctOf` are the only places a rate or share is worked out. The incident rates come from `incidents.stats(actor, q, key)`, called with the dashboard permission so that the same code gives one answer to the incident list and to the dashboard. Safe man-hours are the attendance hours of the sites in the person's scope from the day after the last LTI or fatality (or from the first attendance when there is none). The Project 360 slot is `hse` and the widgets are registered in the widget registry, both reading `projectWidget` and `widget`.

## 153. Batching Plant Master & Mix Designs (part 20.01)
Module `rmc` (new), flag `ff.rmc.p2001`, tables `bp_plants`, `bp_silos`, `bp_scales`, `bp_mix_designs`; services `src/server/modules/rmc/plants.js` and `mix.js`. A plant family is addressed by its root id (the id of the first version): silos, scales and mix designs hang on the root, and `currentRow(rootId)` finds the version in force. `computeMix` is the single place a mix is worked out (absolute volume = kg / specific gravity, binder, water-binder ratio, air, deviation from 1 m3); the form calls the same code through `POST /mix-designs/check`. `mixes.usable` and `mixes.forProduction` are the only answers to BR-01 and are read by production (20.02). The approval factory of the quality module (`createFlow`) provides the lifecycle; workflow types `RMC_PLANT` and `RMC_MIX`.

## 154. Production, Dispatch & Delivery Tickets (part 20.02)
Flag `ff.rmc.p2002`, tables `bp_requisitions`, `bp_batches`, `bp_delivery_tickets`, `bp_silo_moves`; service `src/server/modules/rmc/production.js`. A requisition has two lives: its approval `status` and its `prod_status` (pending, scheduled, in production, fulfilled, closed). `batches.record` is the single place a batch is taken in: it asks `mixes.usable` (BR-01), checks the scales through `plants.scaleCheck`, works the theoretical weights (mix kg per m3 x quantity), the largest variance in basis points and the flag, and moves the silos in the same transaction; a batch reference seen before returns the earlier batch. `checkQty` is the only place the ticket limit of a requisition is applied (sum of the net quantity of the live tickets plus the new one against quantity x (1 + tolerance)). `tickets.receive` writes the receipt, calls the pour service of 18.05 for the net quantity inside the same transaction and records the result without failing the receipt when the pour card cannot take it.

## 155. Batching Plant Costing & Cost per m3 (part 20.03)
Flag `ff.rmc.p2003`, tables `bp_cost_periods`, `bp_cost_lines`, `bp_cost_grades`, `bp_transfer_rates`, `bp_charges`, `bp_budgets`; service `src/server/modules/rmc/costing.js`. `perM3` and `chargeOf` are the only places a cost per m3 or a charge is worked out (integer paise, volume in thousandths). The AUTO lines of a period are replaced on every collection and the MANUAL lines stay, so collecting is repeatable. `periods.close` collects once more, takes the volume from approved received tickets, shares the conversion cost over the grades by volume (the last grade takes the rounding) and writes the grade rows and the charges in one transaction; `reopen` deletes them and publishes `rmc.charge.reversed`. A transfer rate is looked up by plant, grade and the end of the month (`rateAt`). Costs and rates are served only to holders of `rmc.cost.view` or `rmc.transfer_rate.view`, so no field is masked inside a response.

## 156. Client Contract Register, Clauses, Obligations & Milestones (part 21.01)
Module `ctr` (new), flag `ff.ctr.p2101`, tables `ctr_contracts`, `ctr_clauses`, `ctr_obligations`, `ctr_milestones`, `ctr_amendments`, `ctr_value_log`; service `src/server/modules/ctr/contracts.js`. `valueOf` and `recompute` are the only places the revised value is worked out: the value columns of a contract are written from its value history, which receives the original at activation, each approved amendment in its approval transaction and each variation through `applyVariation`. `termsOf(companyId, projectId)` is how billing (22.03), securities (21.02), PVC/LD (21.07) and claims (21.06) read the terms of the approved contract. The approval factory `createFlow` gives the lifecycle; workflow types `CTR_CONTRACT` and `CTR_AMENDMENT` with the chain commercial manager, project director, director.

## 157. Securities: Bank Guarantees, Insurance, Retention & Deposits (part 21.02)
Module `ctr`, flag `ff.ctr.p2102`, tables `ctr_bank_guarantees`, `ctr_bg_events`, `ctr_advances`, `ctr_insurances`, `ctr_insurance_claims`, `ctr_bank_limits`; service `src/server/modules/ctr/securities.js`. Approved records change only through confirmed requests; the daily sweep alerts once per offset.

## 158. Subcontract & Work Order Management (Item-Rate and Labour-Rate) (part 21.03)
Module `ctr`, flag `ff.ctr.p2103`, tables `ctr_work_orders`, `ctr_wo_items`, `ctr_wo_free_issue`, `ctr_wo_amendments`; service `src/server/modules/ctr/workorders.js`. Value, margin and flags are worked out only in the service; the commitment is posted and amended by the delta through the budget ledger.

## 159. Subcontractor Workspace, Compliance, Labour Strength & Performance (part 21.04)
Module `ctr`, flag `ff.ctr.p2104`, tables `ctr_sub_compliance`, `ctr_sub_waivers`, `ctr_sub_manpower`, `ctr_sub_holds`, `ctr_sub_ratings`; service `src/server/modules/ctr/subcontractors.js`. The hold is computed only by `holdReasons` and recomputed on every change; the daily job opens the month, sets holds, tells shortfalls and rates.

## 160. Change & Variation Management (part 21.05)
Module `ctr`, flag `ff.ctr.p2105`, tables `ctr_change_requests`, `ctr_variation_orders`, `ctr_vo_items`; service `src/server/modules/ctr/variations.js`; BOQ hook `reviseFromVariation` in `src/server/modules/proj/boq.js`. Values are worked out only in the service; the variation order alone moves the contract value.

## 161. Claims, Notices, EOT & Disputes (part 21.06)
Module `ctr`, flag `ff.ctr.p2106`, tables `ctr_claims`, `ctr_claim_events`, `ctr_claim_quantum`, `ctr_claim_evidence`, `ctr_claim_log`, `ctr_eot_awards`, `ctr_disputes`, `ctr_dispute_log`; service `src/server/modules/ctr/claims.js`; contract adapter `applyEot` in `contracts.js`. The evidence table is immutable by trigger.

## 162. Price Escalation, PVC & Liquidated Damages Computation (part 21.07)
Module `ctr`, flag `ff.ctr.p2107`, tables `ctr_pvc_formulas`, `ctr_pvc_index_refs`, `ctr_escalation_calcs`, `ctr_ld_assessments`; service `src/server/modules/ctr/pvc.js`. The escalation and the LD are worked out only by `escalationOf` and `ldOf`; the index values stay in the shared master.

## 163. Measurement Book & Check Measurement (part 22.01)
Module `bill`, flag `ff.bill.p2201`, table `bill_mb_entries`; service `src/server/modules/bill/mb.js`. The quantity is worked out only by `mbQty`; the eligibility only by `eligibility`; certified quantity is read by billing through `certifiedQtyOf`.

## 164. Quantity Reconciliation, Deviation Statements & Extra Items (part 22.02)
Module `bill`, flag `ff.bill.p2202`, tables `bill_deviation_statements`, `bill_qty_forecasts`, `bill_extra_items`; services `recon.js` and `deviation.js`. The chain is read only through `recon.rows`; a statement is built only from it.

## 165. Client RA Bill Preparation (part 22.03)
Module `bill`, flag `ff.bill.p2203`, tables `bill_client_bills`, `bill_client_bill_items`; service `src/server/modules/bill/clientbill.js`. The bill is built only by `build`, on the server, at preview, save and submit; deductions only through the calculation engine.

## 166. Client Certification, Tax Invoice & Receivable Handoff (part 22.04)
Module `bill`, flag `ff.bill.p2204`, tables `bill_certifications`, `bill_tax_invoices`, `bill_invoice_counters`; services `cert.js` and `invoice.js`. The invoice number is taken only in `invoice.js` `onApproved`, inside the approval transaction.

## 167. Subcontractor Measurement & Bills (part 22.05)
Module `bill`, flag `ff.bill.p2205`, tables `bill_sub_measurements`, `bill_sub_bills`, `bill_sub_bill_items`, `bill_sub_claims`; service `src/server/modules/bill/sub.js`. A recovery is deducted only through `sources` and `bill_sub_claims`; the bill is built only by `build`.

## 168. Vendor Invoices, Three-Way/Multi-Way Matching & Invoice Hub (part 22.06)
Module `bill`, flag `ff.bill.p2206`, tables `bill_vendor_invoices`, `bill_vendor_invoice_lines`; services `vinv.js` and `hub.js`. The match is made only by `evaluate`, on the server, at save and at submit.

## 169. Retention, Security Deposit & Advance Recovery Ledgers (part 22.07)
Module `bill`, flag `ff.bill.p2207`, tables `bill_retention_ledger`, `bill_advances`, `bill_advance_recoveries`, `bill_releases`; service `ledger.js`. The ledger is changed only by the consumers of the certified and approved bill events and by an approved release.

## 170. QS Management Dashboard (part 22.08)
Module `bill`, flag `ff.bill.p2208`, no table; service `qsdash.js`. Reads only; the Project 360 slot `qs` and the widgets are registered by the module.

## 171. Commercial Control: CVR, Margin Tracking & Contract Control Tower (part 22.09)
Module `bill`, flag `ff.bill.p2209`, table `bill_cvr_reports`; service `cvr.js`. The CVR is built only by `build` on the server; an approved report is never changed.

## The tax engine (part 23.07)

`platform/tax` holds the GST compliance service of a database once the finance module has mounted it (`bindTaxEngine`, `taxEngineOf(db)`): a module that computes tax or needs an e-way bill number asks it — `rateOn(companyId, { code | hsn }, date)` for a rate of the dated masters, `resolveFor(companyId, input)` for the tax lines of a supply, `ewaybills.activeFor(companyId, documentType, documentId)` for the live e-way bill of a document — without importing `modules/fin`. The PO (15.05) takes its GST rate and the stock transfer's dispatch (16.05) its e-way bill number from it.

The payroll module lives in `modules/pay`. It provides payroll configuration, payroll runs, statutory deductions, payslips, bank transfers, and full-and-final settlement.

The external account lifecycle lives in `modules/portal`. External sessions use the portal API namespace and the portal account store.

The AI gateway lives in `modules/ai` (part 28.01). Every AI feature calls `aiOf(db).run(actor, featureCode, input)`: the kill switch, the approved enablement (role, project), the quotas, the context built through permission-checked services as the person, the provider through the integration hub (connectors of type `ai`), the redacted log, and the answer labelled "AI-generated — verify". Features register with `aiFeatures.register` (versioned prompt, read-only or draft-only tools, evaluation cases).

The backup engine is `platform/backup` (part 01.02, moved there in part 29.06): consistent copies (VACUUM INTO), per-table checksums, verification against a manifest and file encryption for off-site copies, shared by the backup service of `modules/admin` and the command-line scripts.

The simulation sandbox is `platform/sandbox` (part 30.04): an installation started with `ERP_SANDBOX=true` on a database of its own marks that database at start; the integration hub, single sign-on and the breached-password check then get a fetch that refuses every outbound call, webhook delivery asks `assertOutboundAllowed`, web push is off, and each refused call is counted for the sandbox page. `loadConfig` refuses a sandbox in production or on a database whose file name does not say sandbox.

The administration and data-operations module lives in `modules/admin` (parts 29.x). Part 29.01 mounts the Enterprise Control Center: configuration changes go through its own approval-engine instance over the shared `core_change_requests` (each area applied by its owner: feature flags, parameters), emergency controls act at once and raise a 24-hour ratification, and `readOnlyGuard(db)` in the request pipeline refuses every write of a company in read-only mode (423).

`platform/locks` holds the shared period lock (part 27.07): a module registers a lock source (`projectPeriodLocks.register`, the project monthly close is one) and every module that writes dated project records calls `assertProjectPeriodOpen(db, { companyId, projectId, date })`, which refuses a change in a locked month with 422 `PERIOD_LOCKED`.

The go-live testing module lives in `modules/tst` (M30, parts 30.01-30.03; `qa` is site quality, M18). It writes nothing into other modules' tables: `threads.js` declares the mandatory business threads as hand-offs over the link columns the owners already store, and `integration.js` verifies them read-only (broken links, fields typed again), builds the integration matrix from the event catalogue (`eventTypes`) and the bus (`bus.consumers()`, `core_outbox`, `core_inbox`) and sends latency probes through the outbox to the person's real-time room and notifications (consumer `tst.probe`). `recon.js` runs the reconciliation checks through the owners' services where they publish one (`postingOf(db).reconcile`, `cashOf(db).brs`) as a read-only service account, and measures trace completeness from every `source_type`/`source_id` pair and the threads' required links. `pageaudit.js` reads the client page registry and the navigation registry, scans page sources and takes the route crawl's results (`e2e/tst-page-crawl.spec.js`). Runs are background jobs (`tst.integration.check`, `tst.recon.run`) with nightly schedules.

The project closeout module lives in `modules/close` (M26, parts 26.01-26.04): `commissioning.js` (systems, tags, check sheets, test packs and the MC, RFC and RFSU certificates), `handover.js` (the handover checklist with its evidence, the client asset register, the dossier and the certificate), `dlp.js` (the defects liability period opened by `ho.handover.issued`, complaints, warranty claims and the completion certificate) and `closure.js` (the closeout checklist read live from the owning modules, the final account, lessons and benchmarks; Project Setup's move to CLOSED reads it through `readinessProviders`). Each part has its own flag (`ff.close.p2601`-`ff.close.p2604`); `repository.js` holds the reads the mount file needs, so `index.js` carries no SQL.

`platform/workers` (PACK-56, ADR-808) is the pool of `node:worker_threads` for work that would hold the event loop: PDF rendering and people detection dispatch to it (`offload(kind, ...)`). `ERP_WORKERS` sets its size (0 keeps the work in the request's thread); a full queue answers 503 with Retry-After; one company gets at most `ERP_WORKER_PER_COMPANY` tasks at once.

`platform/db/async.js` (PACK-54, ADR-809) is the engine-neutral async data access layer (`query`, `many`, `one`, `tx`, `lock`) over SQLite or PostgreSQL; `platform/audit/async.js` and `platform/events/async.js` write the audit trail and the outbox through it. Core holidays is the first module on it. The PostgreSQL schema, the data copy both ways, the backup and the cut-over rehearsal are in `scripts/pg_*.mjs` (PACK-55, ADR-810; runbook `docs/erp/runbooks/postgres-cutover.md`).
