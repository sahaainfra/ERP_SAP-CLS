-- PACK-45 down: the event_loop_lag rule and the kind.
DELETE FROM core_alert_rules WHERE kind = 'event_loop_lag';
CREATE TABLE core_alert_rules_old (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id       INTEGER,
  code             TEXT    NOT NULL,
  kind             TEXT    NOT NULL CHECK (kind IN ('error_rate', 'slo_breach', 'outbox_backlog', 'dead_letters', 'disk_free', 'db_size', 'job_failures', 'client_errors')),
  description      TEXT    NOT NULL,
  threshold        INTEGER NOT NULL CHECK (threshold >= 0),
  unit             TEXT    NOT NULL,
  window_minutes   INTEGER NOT NULL DEFAULT 5 CHECK (window_minutes BETWEEN 1 AND 1440),
  min_requests     INTEGER NOT NULL DEFAULT 0 CHECK (min_requests >= 0),
  severity         TEXT    NOT NULL DEFAULT 'warning' CHECK (severity IN ('warning', 'critical')),
  channels_json    TEXT    NOT NULL DEFAULT '["email"]',
  cooldown_minutes INTEGER NOT NULL DEFAULT 30 CHECK (cooldown_minutes BETWEEN 1 AND 1440),
  enabled          INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  project_id       INTEGER,
  site_id          INTEGER,
  created_by       TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by       TEXT,
  updated_at       TEXT,
  version          INTEGER NOT NULL DEFAULT 1,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at       TEXT,
  deleted_by       TEXT,
  source_type      TEXT,
  source_id        TEXT,
  remarks          TEXT
);
INSERT INTO core_alert_rules_old (id, company_id, code, kind, description, threshold, unit, window_minutes, min_requests, severity, channels_json, cooldown_minutes, enabled, project_id, site_id, created_by, created_at, updated_by, updated_at, version, is_active, deleted_at, deleted_by, source_type, source_id, remarks) SELECT id, company_id, code, kind, description, threshold, unit, window_minutes, min_requests, severity, channels_json, cooldown_minutes, enabled, project_id, site_id, created_by, created_at, updated_by, updated_at, version, is_active, deleted_at, deleted_by, source_type, source_id, remarks FROM core_alert_rules;
DROP TABLE core_alert_rules;
ALTER TABLE core_alert_rules_old RENAME TO core_alert_rules;
CREATE UNIQUE INDEX IF NOT EXISTS ux_core_alert_rules_code ON core_alert_rules (code);
CREATE INDEX IF NOT EXISTS ix_core_alert_rules_company ON core_alert_rules (company_id, enabled);
