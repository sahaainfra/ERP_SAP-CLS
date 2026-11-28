-- PACK-29 (D-888) down: drop the Telugu templates and rebuild ntf_templates with lang en and hi only.
CREATE TABLE ntf_templates_p29 (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id     INTEGER REFERENCES org_companies (id),
  code           TEXT    NOT NULL,
  category       TEXT    NOT NULL CHECK (category IN ('approvals','tasks','alerts','mentions','system','security','statutory')),
  channel        TEXT    NOT NULL CHECK (channel IN ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  lang           TEXT    NOT NULL CHECK (lang IN ('en', 'hi')),
  subject        TEXT    NOT NULL DEFAULT '',
  body           TEXT    NOT NULL,
  variables_json TEXT    NOT NULL DEFAULT '[]',
  template_version INTEGER NOT NULL DEFAULT 1 CHECK (template_version >= 1),
  status         TEXT    NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('PENDING', 'ACTIVE', 'RETIRED', 'REJECTED')),
  reason         TEXT,
  instance_id    INTEGER REFERENCES wf_instances (id),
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
INSERT INTO ntf_templates_p29 SELECT * FROM ntf_templates WHERE lang <> 'te';
DROP TABLE ntf_templates;
ALTER TABLE ntf_templates_p29 RENAME TO ntf_templates;
CREATE UNIQUE INDEX IF NOT EXISTS ux_ntf_templates ON ntf_templates (COALESCE(company_id, 0), code, channel, lang, template_version);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_lookup ON ntf_templates (code, channel, lang, status);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_company ON ntf_templates (company_id);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_instance ON ntf_templates (instance_id);
