-- PACK-69 (ADR-823, ff.bud.pack69): budget control per cost code. An alert is raised once when what is committed and spent on a cost code of
-- a project crosses a threshold of its budget (80 %, 90 %, 100 %); it is acknowledged by a person, and cleared when the figure falls back
-- below the threshold (a budget revision), so a later crossing raises a new one. Money in paise, percent x 10000 (ADR-14).
CREATE TABLE IF NOT EXISTS bud_cost_alerts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL REFERENCES org_companies (id),
  org_project_id INTEGER NOT NULL REFERENCES org_projects (id),
  cost_code_id  INTEGER REFERENCES fin_cost_codes (id),
  threshold_pct INTEGER NOT NULL CHECK (threshold_pct IN (80, 90, 100)),
  used_pct_x4   INTEGER NOT NULL CHECK (used_pct_x4 >= 0),
  budget_paise  INTEGER NOT NULL CHECK (budget_paise >= 0),
  committed_paise INTEGER NOT NULL CHECK (committed_paise >= 0),
  actual_paise  INTEGER NOT NULL CHECK (actual_paise >= 0),
  trigger_type  TEXT,
  trigger_ref   TEXT,
  raised_at     TEXT    NOT NULL,
  acknowledged_by TEXT,
  acknowledged_at TEXT,
  ack_note      TEXT,
  cleared_at    TEXT,
  project_id    INTEGER,
  site_id       INTEGER,
  status        TEXT    NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'CLEARED')),
  workflow_instance_id INTEGER,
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
CREATE INDEX IF NOT EXISTS ix_bud_cost_alerts_company_status ON bud_cost_alerts (company_id, status);
CREATE INDEX IF NOT EXISTS ix_bud_cost_alerts_project ON bud_cost_alerts (org_project_id);
CREATE INDEX IF NOT EXISTS ix_bud_cost_alerts_cost_code ON bud_cost_alerts (cost_code_id);
-- one alert in force per project, cost code and threshold; a cleared one makes room for the next crossing
CREATE UNIQUE INDEX IF NOT EXISTS ux_bud_cost_alerts_live ON bud_cost_alerts (company_id, org_project_id, COALESCE(cost_code_id, 0), threshold_pct) WHERE status <> 'CLEARED' AND deleted_at IS NULL;


-- the message to the project manager (in English, Hindi and Telugu; the detail is written by the server)
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'IN_APP', 'en', 'Budget alert at {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'EMAIL', 'en', 'Budget alert at {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'IN_APP', 'hi', 'बजट चेतावनी {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'EMAIL', 'hi', 'बजट चेतावनी {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'IN_APP', 'te', 'బడ్జెట్ హెచ్చరిక {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'bud.cost.threshold', 'alerts', 'EMAIL', 'te', 'బడ్జెట్ హెచ్చరిక {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
