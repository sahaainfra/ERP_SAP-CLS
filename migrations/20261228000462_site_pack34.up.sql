-- PACK-34 (daily progress reports and site photos): the feature flag ff.site.pack34 (off). With it on, a report can be shared from the phone as a PDF
-- (English or Hindi) and as a message (English, Hindi or Telugu); the server never sends it (ADR-795).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.site.pack34', 'PACK-34: share the daily progress report from the phone as a PDF or a WhatsApp message', 0, 0, 'migration', 'reference_seed');
