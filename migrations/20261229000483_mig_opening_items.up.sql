-- PACK-64 (29.05, ff.admin.pack64): the opening register of a migrated company (ADR-818). One row per open payable or receivable bill, advance
-- given or received, retention held or with a client, BOQ line executed to date and RA bill to date, as loaded and reconciled by the
-- Migration Cockpit. Amounts in paise, quantities x1000. party_key (partner:project) and ref_no identify a row for the delta load.
CREATE TABLE IF NOT EXISTS mig_opening_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  object_code TEXT NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('AP', 'AR', 'ADV_GIVEN', 'ADV_RECEIVED', 'RET_HELD', 'RET_CLIENT', 'BOQ', 'RA')),
  side TEXT,
  party_key TEXT NOT NULL,
  partner_id INTEGER REFERENCES mdm_partners(id),
  org_project_id INTEGER REFERENCES org_projects(id),
  ref_no TEXT NOT NULL COLLATE NOCASE,
  ref_date TEXT,
  due_date TEXT,
  boq_line_id INTEGER REFERENCES proj_boq_lines(id),
  qty_th INTEGER,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  settled INTEGER NOT NULL DEFAULT 0 CHECK (settled >= 0),
  outstanding INTEGER NOT NULL CHECK (outstanding >= 0),
  extra_json TEXT,
  as_of TEXT NOT NULL,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by TEXT,
  updated_at TEXT,
  deleted_by TEXT,
  deleted_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1,
  source_type TEXT NOT NULL DEFAULT 'migration',
  source_id TEXT,
  remarks TEXT,
  project_id INTEGER,
  site_id INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_mig_opening_items_ref ON mig_opening_items (company_id, item_kind, party_key, ref_no) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_mig_opening_items_object ON mig_opening_items (company_id, object_code);
CREATE INDEX IF NOT EXISTS ix_mig_opening_items_partner ON mig_opening_items (partner_id);
CREATE INDEX IF NOT EXISTS ix_mig_opening_items_project ON mig_opening_items (org_project_id);
CREATE INDEX IF NOT EXISTS ix_mig_opening_items_boq ON mig_opening_items (boq_line_id);
