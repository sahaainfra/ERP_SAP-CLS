DELETE FROM ntf_templates WHERE code = 'inv.mrc.wastage_alert' AND source_type = 'reference_seed';
DELETE FROM core_feature_flags WHERE key = 'ff.fixes.pack29';
DROP TABLE IF EXISTS mrc_pour_bbs;
