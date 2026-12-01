-- PACK-46 (RBAC, tenant isolation and security hardening): the feature flag ff.iam.pack46 (off). With it on, the finance and administration
-- roles (SYSADM, ITADM, SUPADM, DIR, CFO, ACCMGR, FINEX, PAY) always need a second factor at sign-in, and a session remembers the roles it
-- was opened with (iam_session_roles): when a role is granted or taken away the session ends on its next request or refresh (ADR-802).
CREATE TABLE IF NOT EXISTS iam_session_roles (
  session_id INTEGER PRIMARY KEY REFERENCES iam_sessions(id) ON DELETE CASCADE,
  roles_fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.iam.pack46', 'PACK-46: MFA mandatory for finance and administration roles; sessions end when the person''s roles change', 0, 0, 'migration', 'reference_seed');
