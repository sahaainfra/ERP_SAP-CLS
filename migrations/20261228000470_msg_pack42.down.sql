-- PACK-42 down: the flag and its overrides, and the chat texts it added (Telugu in-app, push in three languages).
DELETE FROM core_feature_flags WHERE key = 'ff.msg.pack42';
DELETE FROM ntf_templates WHERE source_type = 'reference_seed' AND company_id IS NULL AND code IN ('msg.message', 'msg.mention') AND (channel = 'PUSH' OR (channel = 'IN_APP' AND lang = 'te'));
