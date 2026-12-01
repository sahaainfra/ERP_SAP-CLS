-- PACK-59: Telugu (te) is a language of every person-facing table. SQLite cannot change a CHECK, so each table is rebuilt with the same
-- columns, rows, ids and indexes (no table, trigger or view refers to any of them; checked against the migrated schema). Before, iam_user_profiles
-- (a person's language), pay_payslips (the language a payslip was made in) and man_manuals (a manual's language) refused 'te'.

-- iam_user_profiles.language
CREATE TABLE iam_user_profiles_p59 (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id        INTEGER NOT NULL,
  user_id           INTEGER NOT NULL REFERENCES iam_users (id),
  lifecycle         TEXT    NOT NULL DEFAULT 'ACTIVE' CHECK (lifecycle IN ('INVITED', 'ONBOARDING', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED')),
  user_type         TEXT    NOT NULL DEFAULT 'INTERNAL' CHECK (user_type IN ('INTERNAL', 'EXTERNAL_PORTAL', 'SERVICE_ACCOUNT')),
  language          TEXT    NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'hi', 'te')),
  employee_id       INTEGER,
  employee_code     TEXT,
  department_id     INTEGER REFERENCES org_departments (id),
  home_project_id   INTEGER REFERENCES org_projects (id),
  photo_file_id     INTEGER REFERENCES core_files (id),
  signature_file_id INTEGER REFERENCES core_files (id),
  preferences_json  TEXT    NOT NULL DEFAULT '{}',
  lifecycle_at      TEXT,
  lifecycle_reason  TEXT,
  project_id        INTEGER,
  site_id           INTEGER,
  created_by        TEXT,
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by        TEXT,
  updated_at        TEXT,
  version           INTEGER NOT NULL DEFAULT 1,
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at        TEXT,
  deleted_by        TEXT,
  source_type       TEXT,
  source_id         TEXT,
  remarks           TEXT
);
INSERT INTO iam_user_profiles_p59 SELECT * FROM iam_user_profiles;
DROP TABLE iam_user_profiles;
ALTER TABLE iam_user_profiles_p59 RENAME TO iam_user_profiles;
CREATE UNIQUE INDEX IF NOT EXISTS ux_iam_user_profiles_user ON iam_user_profiles (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_iam_user_profiles_employee ON iam_user_profiles (company_id, employee_code) WHERE employee_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_lifecycle ON iam_user_profiles (company_id, lifecycle);
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_type ON iam_user_profiles (company_id, user_type);
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_department ON iam_user_profiles (department_id);
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_project ON iam_user_profiles (home_project_id);
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_photo ON iam_user_profiles (photo_file_id);
CREATE INDEX IF NOT EXISTS ix_iam_user_profiles_signature ON iam_user_profiles (signature_file_id);

-- pay_payslips.lang
CREATE TABLE pay_payslips_p59 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id      INTEGER NOT NULL REFERENCES org_companies (id),
  run_id          INTEGER NOT NULL REFERENCES pay_runs (id),
  run_line_id     INTEGER REFERENCES pay_run_lines (id),
  employee_id     INTEGER NOT NULL REFERENCES hr_employees (id),
  period          TEXT    NOT NULL,
  lang            TEXT    NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'hi', 'te')),
  generated_doc_id INTEGER REFERENCES tpl_generated_docs (id),
  file_id         INTEGER REFERENCES core_files (id),
  net_paise       INTEGER NOT NULL DEFAULT 0,
  protected       INTEGER NOT NULL DEFAULT 1 CHECK (protected IN (0, 1)),
  email_status    TEXT    NOT NULL DEFAULT 'NOT_SENT' CHECK (email_status IN ('NOT_SENT', 'QUEUED', 'SENT', 'BLOCKED', 'NO_ADDRESS', 'FAILED')),
  email_to        TEXT,
  email_error     TEXT,
  emailed_at      TEXT,
  delivery_id     INTEGER,
  viewed_at       TEXT,
  view_count      INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
  slip_status     TEXT    NOT NULL DEFAULT 'GENERATED' CHECK (slip_status IN ('GENERATED', 'SUPERSEDED')),
  project_id  INTEGER,
  site_id     INTEGER,
  created_by  TEXT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by  TEXT,
  updated_at  TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at  TEXT,
  deleted_by  TEXT,
  source_type TEXT,
  source_id   TEXT,
  remarks     TEXT
);
INSERT INTO pay_payslips_p59 SELECT * FROM pay_payslips;
DROP TABLE pay_payslips;
ALTER TABLE pay_payslips_p59 RENAME TO pay_payslips;
CREATE UNIQUE INDEX IF NOT EXISTS ux_pay_payslips_current ON pay_payslips (run_id, employee_id) WHERE slip_status = 'GENERATED' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_pay_payslips_list ON pay_payslips (company_id, period, email_status);
CREATE INDEX IF NOT EXISTS ix_pay_payslips_run_id ON pay_payslips (run_id);
CREATE INDEX IF NOT EXISTS ix_pay_payslips_run_line_id ON pay_payslips (run_line_id);
CREATE INDEX IF NOT EXISTS ix_pay_payslips_employee_id ON pay_payslips (employee_id, period);
CREATE INDEX IF NOT EXISTS ix_pay_payslips_generated_doc_id ON pay_payslips (generated_doc_id);
CREATE INDEX IF NOT EXISTS ix_pay_payslips_file_id ON pay_payslips (file_id);

-- man_manuals.language
CREATE TABLE man_manuals_p59 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  package_id INTEGER NOT NULL REFERENCES man_packages(id),
  code TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ROLE', 'MODULE', 'GUIDE', 'QUICKREF', 'EXERCISES')),
  role_or_module TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('en', 'hi', 'te')),
  title TEXT NOT NULL,
  owner_role TEXT NOT NULL,
  build_id TEXT NOT NULL,
  version_no INTEGER NOT NULL CHECK (version_no >= 1),
  content_hash TEXT NOT NULL,
  sections_count INTEGER NOT NULL DEFAULT 0 CHECK (sections_count >= 0),
  pages_count INTEGER NOT NULL DEFAULT 0 CHECK (pages_count >= 0),
  screens_count INTEGER NOT NULL DEFAULT 0 CHECK (screens_count >= 0),
  routes_json TEXT NOT NULL DEFAULT '[]',
  files_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'STALE', 'SUPERSEDED')),
  stale_reason TEXT,
  request_id INTEGER,
  approved_by TEXT,
  approved_at TEXT,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  deleted_by TEXT,
  deleted_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1,
  source_type TEXT NOT NULL DEFAULT 'api',
  source_id TEXT,
  remarks TEXT,
  project_id INTEGER,
  site_id INTEGER
);
INSERT INTO man_manuals_p59 SELECT * FROM man_manuals;
DROP TABLE man_manuals;
ALTER TABLE man_manuals_p59 RENAME TO man_manuals;
CREATE UNIQUE INDEX IF NOT EXISTS ux_man_manuals_code ON man_manuals(company_id, code, version_no);
CREATE INDEX IF NOT EXISTS ix_man_manuals_package ON man_manuals(package_id);
CREATE INDEX IF NOT EXISTS ix_man_manuals_list ON man_manuals(company_id, kind, status);
CREATE INDEX IF NOT EXISTS ix_man_manuals_owner ON man_manuals(company_id, owner_role, status);
CREATE INDEX IF NOT EXISTS ix_man_manuals_request ON man_manuals(request_id);
