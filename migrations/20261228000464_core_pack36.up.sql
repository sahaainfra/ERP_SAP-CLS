-- PACK-36 (reports, exports, imports and print layouts): the feature flag ff.core.pack36 (off). With it on, list and QR PDFs whose text the standard
-- PDF fonts cannot show (Telugu, Hindi, the rupee sign) are written with shaped text in the application's fonts, a background Excel export is
-- streamed to its file with a second sheet that says what it is, and the purchase order, RA bill, payslip and daily progress report print on A4
-- with the company's letterhead in English, Hindi or Telugu (ADR-797).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.core.pack36', 'PACK-36: shaped PDF text (Telugu, Hindi, rupee), streamed Excel exports, A4 print layouts with letterhead', 0, 0, 'migration', 'reference_seed');
