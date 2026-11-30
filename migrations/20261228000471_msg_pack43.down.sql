-- PACK-43 down: the flag and its overrides. The parameters msg.retention_days.<kind> are defined in code; values set for them stay as history and are ignored without the flag.
DELETE FROM core_feature_flags WHERE key = 'ff.msg.pack43';
