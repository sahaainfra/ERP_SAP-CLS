-- PACK-37 down: the library rule (and the companies' copies taken from it) and the flag with its overrides.
DELETE FROM alr_rules WHERE code = 'jobs.dead_letter';
DELETE FROM core_feature_flags WHERE key = 'ff.eng.pack37';
