-- PACK-30 down: the flag, the follow-up task link, the certification claim link and the secured advance columns.
DELETE FROM core_feature_flags WHERE key = 'ff.bill.pack30';
DROP INDEX IF EXISTS ix_ar_followups_task_id;
ALTER TABLE ar_followups DROP COLUMN task_id;
DROP INDEX IF EXISTS ix_bill_certifications_claim_id;
ALTER TABLE bill_certifications DROP COLUMN claim_id;
ALTER TABLE bill_client_bills DROP COLUMN secured_paise;
ALTER TABLE bill_client_bills DROP COLUMN secured_json;
ALTER TABLE bill_client_bills DROP COLUMN secured_input_json;
