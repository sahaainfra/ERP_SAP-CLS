-- PACK-46 down: the flag and its overrides, and the roles each session was opened with.
DELETE FROM core_feature_flags WHERE key = 'ff.iam.pack46';
DROP TABLE IF EXISTS iam_session_roles;
