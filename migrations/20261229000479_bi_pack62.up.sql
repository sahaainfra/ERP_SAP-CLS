-- PACK-62 (BI and reporting completion, M27 parts 27.01-27.03): governed datasets (ADR-816). The flag ff.bi.pack62 (off) and six tables:
-- the certification of each dataset version (maker-checker, the metric catalogue's approval chain), its monthly snapshots (one row per
-- project, site and dimension tuple, measures as integers: paise or counts), the reports saved on certified datasets, their schedules and
-- the deliveries of each run through the outbound communication gateway of PACK-60.
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type)
  VALUES ('ff.bi.pack62', 'PACK-62: governed datasets, certified report builder and scheduled report delivery', 0, 0, 'migration', 'reference_seed');

CREATE TABLE IF NOT EXISTS bi_dataset_certs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  dataset_code TEXT NOT NULL,
  dataset_version INTEGER NOT NULL CHECK (dataset_version >= 1),
  status TEXT NOT NULL CHECK (status IN ('CERTIFIED','REVOKED')),
  request_id INTEGER REFERENCES core_change_requests(id),
  cert_no INTEGER NOT NULL CHECK (cert_no >= 1),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT,
  UNIQUE(company_id, dataset_code, dataset_version, cert_no)
);
CREATE INDEX IF NOT EXISTS ix_bi_dataset_certs_request ON bi_dataset_certs (request_id);

CREATE TABLE IF NOT EXISTS bi_dataset_refreshes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  dataset_code TEXT NOT NULL,
  dataset_version INTEGER NOT NULL CHECK (dataset_version >= 1),
  period TEXT NOT NULL CHECK (period GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  captured_at TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  status TEXT NOT NULL DEFAULT 'COMPLETE' CHECK (status IN ('COMPLETE')),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT,
  UNIQUE(company_id, dataset_code, dataset_version, period)
);

CREATE TABLE IF NOT EXISTS bi_dataset_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  refresh_id INTEGER NOT NULL REFERENCES bi_dataset_refreshes(id) ON DELETE CASCADE,
  project_id INTEGER REFERENCES org_projects(id),
  site_id INTEGER REFERENCES org_sites(id),
  dims_json TEXT NOT NULL,
  measures_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'CAPTURED' CHECK (status IN ('CAPTURED')),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT
);
CREATE INDEX IF NOT EXISTS ix_bi_dataset_snapshots_refresh ON bi_dataset_snapshots (refresh_id);
CREATE INDEX IF NOT EXISTS ix_bi_dataset_snapshots_project ON bi_dataset_snapshots (project_id);
CREATE INDEX IF NOT EXISTS ix_bi_dataset_snapshots_site ON bi_dataset_snapshots (site_id);
CREATE INDEX IF NOT EXISTS ix_bi_dataset_snapshots_company_id ON bi_dataset_snapshots (company_id);

CREATE TABLE IF NOT EXISTS bi_governed_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  owner_user TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  dataset_code TEXT NOT NULL,
  dataset_version INTEGER NOT NULL CHECK (dataset_version >= 1),
  definition_json TEXT NOT NULL,
  shared_roles_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE')),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT
);
CREATE INDEX IF NOT EXISTS ix_bi_governed_reports_owner ON bi_governed_reports (company_id, owner_user);
CREATE INDEX IF NOT EXISTS ix_bi_governed_reports_status ON bi_governed_reports (company_id, status);

CREATE TABLE IF NOT EXISTS bi_report_schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  report_id INTEGER NOT NULL REFERENCES bi_governed_reports(id),
  owner_user TEXT NOT NULL,
  target_kind TEXT NOT NULL CHECK (target_kind IN ('SELF','ROLE')),
  target_role TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY','WEEKLY','MONTHLY')),
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL','WHATSAPP')),
  next_run_at TEXT NOT NULL,
  last_run_at TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','PAUSED')),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT,
  CHECK ((target_kind = 'ROLE') = (target_role IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_bi_report_schedules_report ON bi_report_schedules (report_id);
CREATE INDEX IF NOT EXISTS ix_bi_report_schedules_due ON bi_report_schedules (company_id, status, next_run_at);

CREATE TABLE IF NOT EXISTS bi_report_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  schedule_id INTEGER NOT NULL REFERENCES bi_report_schedules(id),
  report_id INTEGER NOT NULL REFERENCES bi_governed_reports(id),
  recipient_user TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('EMAIL','WHATSAPP')),
  comm_message_id INTEGER REFERENCES comm_messages(id),
  row_count INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  scheduled_for TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','BLOCKED','SKIPPED')),
  detail TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  deleted_at TEXT,
  deleted_by TEXT,
  source_type TEXT,
  source_id TEXT,
  remarks TEXT
);
CREATE INDEX IF NOT EXISTS ix_bi_report_deliveries_schedule ON bi_report_deliveries (schedule_id);
CREATE INDEX IF NOT EXISTS ix_bi_report_deliveries_report ON bi_report_deliveries (report_id);
CREATE INDEX IF NOT EXISTS ix_bi_report_deliveries_message ON bi_report_deliveries (comm_message_id);
CREATE INDEX IF NOT EXISTS ix_bi_report_deliveries_status ON bi_report_deliveries (company_id, status);

INSERT OR IGNORE INTO ui_navigation_entries
  (code, parent_code, kind, placement, label, label_hi, route, icon, permission_key, feature_flag, sort_order, keywords, mobile_visible, onboarding, created_by, source_type)
VALUES
  ('bi-governed-reports', 'g-reports', 'page', 'sidebar', 'Governed Reports', 'नियंत्रित रिपोर्ट', '/bi/governed', 'erp.insights.rb', 'self', 'ff.bi.pack62', 45, 'certified dataset builder snapshot schedule', 1, 'none', 'migration', 'reference_seed');
