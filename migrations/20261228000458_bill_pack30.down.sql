-- PACK-30 down: the flag and the three side tables.
DELETE FROM core_feature_flags WHERE key = 'ff.bill.pack30';
DROP TABLE IF EXISTS ar_followup_tasks;
DROP TABLE IF EXISTS bill_certification_claims;
DROP TABLE IF EXISTS bill_client_bill_secured;
