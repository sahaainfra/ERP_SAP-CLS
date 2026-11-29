-- PACK-30 (client billing, subcontract billing and receivables), behind ff.bill.pack30 (off). Additive and idempotent: three side tables, no change to
-- existing tables. bill_client_bill_secured: the secured advance on materials at site of a client RA bill (one row per bill: the materials typed, the
-- worked figures, the amount paid). bill_certification_claims: the claim raised for the difference between a bill and its certification (once).
-- ar_followup_tasks: the task made from a receivable follow-up with a next date.
CREATE TABLE IF NOT EXISTS bill_client_bill_secured (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL,
  project_id    INTEGER,
  site_id       INTEGER,
  status        TEXT    NOT NULL DEFAULT 'ACTIVE',
  workflow_instance_id INTEGER,
  bill_id       INTEGER NOT NULL REFERENCES bill_client_bills(id),
  input_json    TEXT    NOT NULL DEFAULT '[]',
  calc_json     TEXT,
  paid_paise    INTEGER NOT NULL DEFAULT 0 CHECK (paid_paise >= 0),
  created_by    TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by    TEXT,
  updated_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at    TEXT,
  deleted_by    TEXT,
  source_type   TEXT,
  source_id     TEXT,
  remarks       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bill_client_bill_secured_bill ON bill_client_bill_secured (bill_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_bill_client_bill_secured_company_status ON bill_client_bill_secured (company_id, status);
CREATE INDEX IF NOT EXISTS ix_bill_client_bill_secured_bill_id ON bill_client_bill_secured (bill_id);
CREATE INDEX IF NOT EXISTS ix_bill_client_bill_secured_project ON bill_client_bill_secured (project_id);

CREATE TABLE IF NOT EXISTS bill_certification_claims (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL,
  project_id    INTEGER,
  site_id       INTEGER,
  status        TEXT    NOT NULL DEFAULT 'ACTIVE',
  workflow_instance_id INTEGER,
  certification_id INTEGER NOT NULL REFERENCES bill_certifications(id),
  claim_id      INTEGER NOT NULL REFERENCES ctr_claims(id),
  created_by    TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by    TEXT,
  updated_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at    TEXT,
  deleted_by    TEXT,
  source_type   TEXT,
  source_id     TEXT,
  remarks       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_bill_certification_claims_cert ON bill_certification_claims (certification_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_bill_certification_claims_company_status ON bill_certification_claims (company_id, status);
CREATE INDEX IF NOT EXISTS ix_bill_certification_claims_certification_id ON bill_certification_claims (certification_id);
CREATE INDEX IF NOT EXISTS ix_bill_certification_claims_claim_id ON bill_certification_claims (claim_id);
CREATE INDEX IF NOT EXISTS ix_bill_certification_claims_project ON bill_certification_claims (project_id);

CREATE TABLE IF NOT EXISTS ar_followup_tasks (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL,
  project_id    INTEGER,
  site_id       INTEGER,
  status        TEXT    NOT NULL DEFAULT 'ACTIVE',
  workflow_instance_id INTEGER,
  followup_id   INTEGER NOT NULL REFERENCES ar_followups(id),
  task_id       INTEGER NOT NULL REFERENCES tsk_tasks(id),
  created_by    TEXT,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by    TEXT,
  updated_at    TEXT,
  version       INTEGER NOT NULL DEFAULT 1,
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at    TEXT,
  deleted_by    TEXT,
  source_type   TEXT,
  source_id     TEXT,
  remarks       TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ar_followup_tasks_followup ON ar_followup_tasks (followup_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_ar_followup_tasks_company_status ON ar_followup_tasks (company_id, status);
CREATE INDEX IF NOT EXISTS ix_ar_followup_tasks_followup_id ON ar_followup_tasks (followup_id);
CREATE INDEX IF NOT EXISTS ix_ar_followup_tasks_task_id ON ar_followup_tasks (task_id);
CREATE INDEX IF NOT EXISTS ix_ar_followup_tasks_project ON ar_followup_tasks (project_id);

INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.bill.pack30', 'PACK-30: secured advance on materials in client RA bills, claims from certification differences, tasks from receivable follow-ups', 0, 0, 'migration', 'reference_seed');
