-- PACK-70 down: the default rows seeded by 487, with any override made of them since (they cannot exist without their default row).
DELETE FROM core_feature_flags WHERE key IN ('ff.pay.pack59', 'ff.core.pack60', 'ff.ai.pack63', 'ff.admin.pack64', 'ff.field.pack66', 'ff.hr.pack68', 'ff.bud.pack69', 'ff.close.pack69', 'ff.core.pack70');
