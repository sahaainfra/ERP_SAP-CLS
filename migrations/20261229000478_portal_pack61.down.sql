DROP INDEX IF EXISTS ix_ptl_reviews_entity;
DROP INDEX IF EXISTS ix_ptl_reviews_project;
DROP INDEX IF EXISTS ix_ptl_reviews_account;
DROP TABLE IF EXISTS ptl_reviews;
DELETE FROM core_feature_flags WHERE key = 'ff.portal.pack61';
