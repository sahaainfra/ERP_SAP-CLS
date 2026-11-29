INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type)
VALUES ('ff.workforce.dpr_reconciliation', 'Daily contractor attendance and DPR headcount reconciliation', 0, 0, 'migration', 'reference_seed');
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type)
VALUES ('ff.workforce.selfie_guidance', 'Show live selfie capture guidance for personal attendance punches', 0, 0, 'migration', 'reference_seed');
