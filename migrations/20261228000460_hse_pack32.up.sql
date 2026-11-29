-- PACK-32 (safety, incidents and compliance), behind ff.hse.pack32 (off). Additive and idempotent. hse_incident_captures: what the phone recorded with an
-- incident report (the location of the phone, its accuracy, the voice note), one row per incident. With the flag on, permits also warn before they end and
-- the expiry tells the site to stop work.
CREATE TABLE IF NOT EXISTS hse_incident_captures (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id    INTEGER NOT NULL,
  project_id    INTEGER,
  site_id       INTEGER,
  status        TEXT    NOT NULL DEFAULT 'ACTIVE',
  workflow_instance_id INTEGER,
  incident_id   INTEGER NOT NULL REFERENCES hse_incidents(id),
  lat_e6        INTEGER CHECK (lat_e6 IS NULL OR lat_e6 BETWEEN -90000000 AND 90000000),
  lng_e6        INTEGER CHECK (lng_e6 IS NULL OR lng_e6 BETWEEN -180000000 AND 180000000),
  accuracy_m    INTEGER CHECK (accuracy_m IS NULL OR accuracy_m >= 0),
  voice_file_id INTEGER REFERENCES core_files(id),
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
CREATE UNIQUE INDEX IF NOT EXISTS ux_hse_incident_captures_incident ON hse_incident_captures (incident_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_hse_incident_captures_company_status ON hse_incident_captures (company_id, status);
CREATE INDEX IF NOT EXISTS ix_hse_incident_captures_incident_id ON hse_incident_captures (incident_id);
CREATE INDEX IF NOT EXISTS ix_hse_incident_captures_voice_file_id ON hse_incident_captures (voice_file_id);
CREATE INDEX IF NOT EXISTS ix_hse_incident_captures_project ON hse_incident_captures (project_id);
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.hse.pack32', 'PACK-32: stop-work warning and notice on permit expiry; location and voice note on the phone incident report', 0, 0, 'migration', 'reference_seed');
