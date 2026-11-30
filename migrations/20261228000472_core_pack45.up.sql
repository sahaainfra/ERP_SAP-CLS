-- PACK-45 (performance): an alert on the event-loop delay of the server process. The rule kinds are a CHECK of core_alert_rules, so the table is rebuilt with
-- the kind event_loop_lag added (no other change; no table refers to it), and the rule is seeded: the 99th percentile of the delay at or above 200 ms (a
-- request waits that long before any of its code runs, the sign of a synchronous query or computation blocking every other request).
CREATE TABLE core_alert_rules_new (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id       INTEGER,
  code             TEXT    NOT NULL,
  kind             TEXT    NOT NULL CHECK (kind IN ('error_rate', 'slo_breach', 'outbox_backlog', 'dead_letters', 'disk_free', 'db_size', 'job_failures', 'client_errors', 'event_loop_lag')),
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
INSERT INTO core_alert_rules_new (id, company_id, code, kind, description, threshold, unit, window_minutes, min_requests, severity, channels_json, cooldown_minutes, enabled, project_id, site_id, created_by, created_at, updated_by, updated_at, version, is_active, deleted_at, deleted_by, source_type, source_id, remarks) SELECT id, company_id, code, kind, description, threshold, unit, window_minutes, min_requests, severity, channels_json, cooldown_minutes, enabled, project_id, site_id, created_by, created_at, updated_by, updated_at, version, is_active, deleted_at, deleted_by, source_type, source_id, remarks FROM core_alert_rules;
DROP TABLE core_alert_rules;
ALTER TABLE core_alert_rules_new RENAME TO core_alert_rules;
CREATE UNIQUE INDEX IF NOT EXISTS ux_core_alert_rules_code ON core_alert_rules (code);
CREATE INDEX IF NOT EXISTS ix_core_alert_rules_company ON core_alert_rules (company_id, enabled);
INSERT OR IGNORE INTO core_alert_rules (code, kind, description, threshold, unit, window_minutes, min_requests, severity, channels_json, created_by, source_type) VALUES ('event_loop_lag', 'event_loop_lag', 'The server''s event loop is delayed: p99 at or above 200 ms (requests wait before they start).', 200, 'ms', 5, 0, 'warning', '["email"]', 'system', 'reference_seed');
