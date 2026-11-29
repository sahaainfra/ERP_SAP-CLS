-- PACK-33 (document control, drawings and BIM): the feature flag ff.engg.pack33 (off). With it on, a BIM model (IFC) revision in the document register is
-- summarised from its text (schema, application, author, entities by type). No 3D viewer is claimed (ADR-794).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.engg.pack33', 'PACK-33: summary of BIM model (IFC) revisions in the document register', 0, 0, 'migration', 'reference_seed');
