-- PACK-32 down: the flag and the incident captures.
DELETE FROM core_feature_flags WHERE key = 'ff.hse.pack32';
DROP TABLE IF EXISTS hse_incident_captures;
