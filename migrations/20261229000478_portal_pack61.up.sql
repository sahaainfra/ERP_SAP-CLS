-- PACK-61 (external portals completion, parts 25.03 and 25.04): the feature flag ff.portal.pack61 (off) and the table of decisions that a
-- client or consultant returns from the portal (ADR-815). With the flag on (and 25.03 / 25.04 on): the subcontractor sees its work orders,
-- measurements, bills, statement, compliance, workers and the snags assigned to it, signs its measurements, compiles and sends its
-- compliance and reports its snags rectified; the client and consultant see a project dashboard, the bills sent to the client, the snags and
-- handovers, and return a review (accept / reject with a note) or, the consultant, the figures it certified. A return is a proposal: the
-- internal team acts on it through the existing certification, QA and handover flows (nothing is posted from the portal).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type)
  VALUES ('ff.portal.pack61', 'PACK-61: subcontractor workspace and client/consultant reviews on the external portal', 0, 0, 'migration', 'reference_seed');

CREATE TABLE IF NOT EXISTS ptl_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  account_id INTEGER NOT NULL REFERENCES ptl_accounts(id),
  doc_no TEXT NOT NULL,
  entity TEXT NOT NULL CHECK (entity IN ('CLIENT_BILL','SNAG','HANDOVER')),
  entity_id INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('REVIEW','CERTIFICATION')),
  decision TEXT NOT NULL CHECK (decision IN ('ACCEPT','REJECT','CERTIFIED')),
  certified_gross_paise INTEGER,
  certified_net_paise INTEGER,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  closed_by TEXT,
  closed_at TEXT,
  close_note TEXT,
  submission_key TEXT,
  project_id INTEGER REFERENCES org_projects(id),
  site_id INTEGER,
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
  UNIQUE(company_id, doc_no),
  UNIQUE(account_id, submission_key)
);
CREATE INDEX IF NOT EXISTS ix_ptl_reviews_account ON ptl_reviews (account_id);
CREATE INDEX IF NOT EXISTS ix_ptl_reviews_project ON ptl_reviews (project_id);
CREATE INDEX IF NOT EXISTS ix_ptl_reviews_entity ON ptl_reviews (company_id, entity, entity_id);
