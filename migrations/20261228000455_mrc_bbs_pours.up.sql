-- PACK-29 (D-879, ADR-788): the released bar bending schedules behind a pour. When the pour card is completed in the month, the steel of its
-- schedules is the theoretical steel of the material reconciliation (16.10), instead of the BOQ norms. One row per pour card, the schedules as a
-- JSON list, a version for stale-write checks. ff.fixes.pack29 (off) gates it and the daily wastage watch, whose alert template is seeded here.
CREATE TABLE IF NOT EXISTS mrc_pour_bbs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL REFERENCES org_companies (id),
  pour_card_id  INTEGER NOT NULL REFERENCES qa_pour_cards (id),
  bbs_ids_json  TEXT    NOT NULL DEFAULT '[]',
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
CREATE UNIQUE INDEX IF NOT EXISTS ux_mrc_pour_bbs ON mrc_pour_bbs (company_id, pour_card_id);
CREATE INDEX IF NOT EXISTS ix_mrc_pour_bbs_pour_card_id ON mrc_pour_bbs (pour_card_id);
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type)
VALUES ('ff.fixes.pack29', 'PACK-29: steel from released BBS in the material reconciliation and the daily wastage watch (D-879), MB offline queue (D-871)', 0, 0, 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'inv.mrc.wastage_alert', 'alerts', 'IN_APP', 'en', 'Wastage {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type) VALUES (NULL, 'inv.mrc.wastage_alert', 'alerts', 'IN_APP', 'hi', 'बर्बादी {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'inv.mrc.wastage_alert', 'alerts', 'IN_APP', 'te', 'వృథా {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29: Telugu text, review by a Telugu speaker pending');
