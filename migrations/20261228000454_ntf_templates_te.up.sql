-- PACK-29 (D-888): ntf_templates accepts Telugu (lang en, hi, te). SQLite cannot change a CHECK, so the table is rebuilt with the same columns and
-- indexes (no foreign key or trigger points at it). The engine already picks the reader's language (ui_user_preferences.language) and falls back to
-- English. Telugu text is seeded for the task notifications, the digest and the guarantee and insurance alerts; it awaits review by a Telugu speaker.
CREATE TABLE ntf_templates_p29 (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id     INTEGER REFERENCES org_companies (id),
  code           TEXT    NOT NULL,
  category       TEXT    NOT NULL CHECK (category IN ('approvals','tasks','alerts','mentions','system','security','statutory')),
  channel        TEXT    NOT NULL CHECK (channel IN ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  lang           TEXT    NOT NULL CHECK (lang IN ('en', 'hi', 'te')),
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
INSERT INTO ntf_templates_p29 SELECT * FROM ntf_templates;
DROP TABLE ntf_templates;
ALTER TABLE ntf_templates_p29 RENAME TO ntf_templates;
CREATE UNIQUE INDEX IF NOT EXISTS ux_ntf_templates ON ntf_templates (COALESCE(company_id, 0), code, channel, lang, template_version);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_lookup ON ntf_templates (code, channel, lang, status);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_company ON ntf_templates (company_id);
CREATE INDEX IF NOT EXISTS ix_ntf_templates_instance ON ntf_templates (instance_id);

INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.assigned', 'tasks', 'IN_APP', 'te', 'కొత్త పని: {{title}}', '{{actor}} మీకు {{taskNo}} పని ఇచ్చారు: {{title}}. ప్రాధాన్యం {{priority}}, గడువు {{dueDate}}.', '["taskNo", "title", "dueDate", "actor", "priority"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.escalated', 'tasks', 'IN_APP', 'te', 'గడువు దాటింది: {{title}}', '{{assignee}} వద్ద ఉన్న {{taskNo}} పని ({{title}}) గడువు {{dueDate}}; ఇప్పుడు స్థాయి {{level}}కి పంపబడింది.', '["taskNo", "title", "dueDate", "assignee", "level"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reminder', 'tasks', 'IN_APP', 'te', 'గుర్తుచేయడం: {{title}}', '{{taskNo}} పని ({{title}}) గడువు {{dueDate}}.', '["taskNo", "title", "dueDate"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reopened', 'tasks', 'IN_APP', 'te', 'తిరిగి పంపబడింది: {{title}}', '{{actor}} {{taskNo}} పనిని ({{title}}) తిరిగి పంపారు: {{reason}}', '["taskNo", "title", "actor", "reason"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.verify', 'tasks', 'IN_APP', 'te', 'ధృవీకరించండి: {{title}}', '{{actor}} {{taskNo}} పని ({{title}}) పూర్తి చేశారు. ఆధారాలు చూసి ధృవీకరించండి.', '["taskNo", "title", "actor"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.assigned', 'tasks', 'PUSH', 'te', 'కొత్త పని: {{title}}', '{{actor}} మీకు {{taskNo}} పని ఇచ్చారు: {{title}}. ప్రాధాన్యం {{priority}}, గడువు {{dueDate}}.', '["taskNo", "title", "dueDate", "actor", "priority"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.escalated', 'tasks', 'PUSH', 'te', 'గడువు దాటింది: {{title}}', '{{assignee}} వద్ద ఉన్న {{taskNo}} పని ({{title}}) గడువు {{dueDate}}; ఇప్పుడు స్థాయి {{level}}కి పంపబడింది.', '["taskNo", "title", "dueDate", "assignee", "level"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reminder', 'tasks', 'PUSH', 'te', 'గుర్తుచేయడం: {{title}}', '{{taskNo}} పని ({{title}}) గడువు {{dueDate}}.', '["taskNo", "title", "dueDate"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reopened', 'tasks', 'PUSH', 'te', 'తిరిగి పంపబడింది: {{title}}', '{{actor}} {{taskNo}} పనిని ({{title}}) తిరిగి పంపారు: {{reason}}', '["taskNo", "title", "actor", "reason"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.verify', 'tasks', 'PUSH', 'te', 'ధృవీకరించండి: {{title}}', '{{actor}} {{taskNo}} పని ({{title}}) పూర్తి చేశారు. ఆధారాలు చూసి ధృవీకరించండి.', '["taskNo", "title", "actor"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.assigned', 'tasks', 'EMAIL', 'te', 'కొత్త పని: {{title}}', '{{actor}} మీకు {{taskNo}} పని ఇచ్చారు: {{title}}. ప్రాధాన్యం {{priority}}, గడువు {{dueDate}}.', '["taskNo", "title", "dueDate", "actor", "priority"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.escalated', 'tasks', 'EMAIL', 'te', 'గడువు దాటింది: {{title}}', '{{assignee}} వద్ద ఉన్న {{taskNo}} పని ({{title}}) గడువు {{dueDate}}; ఇప్పుడు స్థాయి {{level}}కి పంపబడింది.', '["taskNo", "title", "dueDate", "assignee", "level"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reminder', 'tasks', 'EMAIL', 'te', 'గుర్తుచేయడం: {{title}}', '{{taskNo}} పని ({{title}}) గడువు {{dueDate}}.', '["taskNo", "title", "dueDate"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.reopened', 'tasks', 'EMAIL', 'te', 'తిరిగి పంపబడింది: {{title}}', '{{actor}} {{taskNo}} పనిని ({{title}}) తిరిగి పంపారు: {{reason}}', '["taskNo", "title", "actor", "reason"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'tsk.task.verify', 'tasks', 'EMAIL', 'te', 'ధృవీకరించండి: {{title}}', '{{actor}} {{taskNo}} పని ({{title}}) పూర్తి చేశారు. ఆధారాలు చూసి ధృవీకరించండి.', '["taskNo", "title", "actor"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'ntf.digest', 'system', 'IN_APP', 'te', 'మీ నోటిఫికేషన్ల సారాంశం ({{count}})', '{{items}}', '["count", "items", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'ntf.digest', 'system', 'EMAIL', 'te', 'మీ నోటిఫికేషన్ల సారాంశం ({{count}})', '{{items}}

{{link}}', '["count", "items", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'ctr.security.alert', 'alerts', 'IN_APP', 'te', 'ఒప్పందం {{ref}}: {{subject}}', '{{detail}} {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
INSERT OR IGNORE INTO ntf_templates (company_id, code, category, channel, lang, subject, body, variables_json, template_version, status, created_by, source_type, remarks) VALUES (NULL, 'ctr.security.alert', 'alerts', 'EMAIL', 'te', 'ఒప్పందం {{ref}}: {{subject}}', '{{ref}} కోసం గ్యారంటీ లేదా బీమా హెచ్చరిక: {{detail}} ERPలో తెరవండి: {{link}}', '["ref", "subject", "detail", "link"]', 1, 'ACTIVE', 'migration', 'reference_seed', 'PACK-29 (D-888): Telugu text, review by a Telugu speaker pending');
