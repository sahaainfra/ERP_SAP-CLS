-- PACK-31 (quality assurance, inspection and NCR): the feature flag ff.qa.pack31 (off). With it on, a failed cube result (IS 456) and a rejected
-- material test raise their NCR at once, an NCR reworked, repaired or rejected needs closure evidence on file, and the NCR analysis gives the cost of quality.
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.qa.pack31', 'PACK-31: NCR raised automatically on a failed cube or material test, closure evidence, cost of quality', 0, 0, 'migration', 'reference_seed');
