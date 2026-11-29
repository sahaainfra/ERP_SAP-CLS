DELETE FROM ntf_templates WHERE code = 'ctr.security.alert' AND source_type = 'reference_seed' AND NOT (channel = 'IN_APP' AND lang = 'en');
DELETE FROM core_feature_flags WHERE key = 'ff.fixes.pack28';
