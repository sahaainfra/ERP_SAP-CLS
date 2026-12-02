-- PACK-63 (28.01, ff.ai.pack63): the AI policy of a company (ADR-817). Nothing reaches a model until a director or the system administrator
-- opts the company in, accepting the DPDP notice of the version recorded here. allow_external says whether a model outside the company
-- (Anthropic, Azure OpenAI) may be used at all; internal_providers_json names the AI providers of the company that run in-house. monthly_cap
-- (paise) caps the spend of every AI feature of the company together, on top of the budget of each feature. One row a company.
CREATE TABLE IF NOT EXISTS ai_policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES org_companies(id),
  opted_in INTEGER NOT NULL DEFAULT 0 CHECK (opted_in IN (0,1)),
  opted_in_by TEXT,
  opted_in_at TEXT,
  notice_version TEXT,
  allow_external INTEGER NOT NULL DEFAULT 0 CHECK (allow_external IN (0,1)),
  internal_providers_json TEXT NOT NULL DEFAULT '[]',
  monthly_cap INTEGER CHECK (monthly_cap IS NULL OR monthly_cap >= 0),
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
  site_id INTEGER,
  UNIQUE (company_id)
);
