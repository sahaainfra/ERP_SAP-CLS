-- PACK-70 (ADR-824, D-956): the default row of every flag the code reads. A flag without one resolves OFF and cannot be switched on at all:
-- the flag service and the maker-checker request both refuse a flag that is "not defined" (core/feature-flags/service.js), so in staging
-- and production these features could never be enabled. Default OFF and no environment rows: nothing changes until a company is enabled.
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES
  ('ff.pay.pack59', 'PACK-59: the payslip in Telugu (with the flag off a Telugu payslip falls back to English)', 0, 0, 'migration', 'reference_seed'),
  ('ff.core.pack60', 'PACK-60: what the messages sent cost the company, per month and channel', 0, 0, 'migration', 'reference_seed'),
  ('ff.ai.pack63', 'PACK-63: AI governance: the company AI policy, data classification and governed copilots', 0, 0, 'migration', 'reference_seed'),
  ('ff.admin.pack64', 'PACK-64: legacy data migration with opening balances, open items and sign-off reports', 0, 0, 'migration', 'reference_seed'),
  ('ff.field.pack66', 'PACK-66: offline goods receipt count and crew attendance on the phone', 0, 0, 'migration', 'reference_seed'),
  ('ff.hr.pack68', 'PACK-68: Programme Gates G5-G8 and the UAT pack in Telugu', 0, 0, 'migration', 'reference_seed'),
  ('ff.bud.pack69', 'PACK-69: budget control per cost code: subcontractor bills as actual cost, alerts at 80, 90 and 100 %', 0, 0, 'migration', 'reference_seed'),
  ('ff.close.pack69', 'PACK-69: closeout financial links: final account, retention, payables and receivables as readiness checks', 0, 0, 'migration', 'reference_seed'),
  ('ff.core.pack70', 'PACK-70: the go-live enablement matrix of the feature flags per company', 0, 0, 'migration', 'reference_seed');
