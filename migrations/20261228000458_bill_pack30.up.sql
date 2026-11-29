-- PACK-30 (client billing, subcontract billing and receivables), behind ff.bill.pack30 (off):
-- the secured advance on materials at site paid by a client RA bill and recovered by the next one; the claim raised for the difference
-- between a bill and its certification; the task made from a receivable follow-up with a next date.
ALTER TABLE bill_client_bills ADD COLUMN secured_input_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE bill_client_bills ADD COLUMN secured_json TEXT;
ALTER TABLE bill_client_bills ADD COLUMN secured_paise INTEGER NOT NULL DEFAULT 0 CHECK (secured_paise >= 0);
ALTER TABLE bill_certifications ADD COLUMN claim_id INTEGER REFERENCES ctr_claims(id);
CREATE INDEX IF NOT EXISTS ix_bill_certifications_claim_id ON bill_certifications (claim_id);
ALTER TABLE ar_followups ADD COLUMN task_id INTEGER REFERENCES tsk_tasks(id);
CREATE INDEX IF NOT EXISTS ix_ar_followups_task_id ON ar_followups (task_id);
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.bill.pack30', 'PACK-30: secured advance on materials in client RA bills, claims from certification differences, tasks from receivable follow-ups', 0, 0, 'migration', 'reference_seed');
