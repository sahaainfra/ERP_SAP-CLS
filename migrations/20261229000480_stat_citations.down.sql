-- PACK-65 down: the citations go, and the draft and to-confirm rows seeded by the up script (never approved by the migration).
DELETE FROM pay_statutory_params WHERE company_id IS NULL AND doc_no IN ('SYS/PF/ALL/2026-09-17', 'SYS/LWF/AP/2021-01-01', 'SYS/LWF/TS/2026-12-01') AND status = 'DRAFT' AND source_type = 'reference_seed';
DELETE FROM stat_rules WHERE company_id IS NULL AND source_type = 'reference_seed' AND rule_status = 'TO_CONFIRM' AND ((rule_type = 'PT' AND state_code = 'TS' AND effective_from = '2014-06-02') OR (rule_type = 'LWF' AND state_code = 'TS' AND effective_from = '2020-01-01') OR (rule_type = 'LWF' AND state_code = 'AP' AND effective_from = '2021-01-01'));
UPDATE stat_rules SET params_json = '{"dueMonth":5,"dueDay":15,"yearShift":1}', legal_ref = 'Income-tax Rule 31A: quarterly statement, Jan-Mar, by 15 May', version = version + 1
  WHERE company_id IS NULL AND rule_type = 'TDS_24Q_Q4' AND state_code = 'ALL' AND effective_from = '2025-04-01' AND params_json = '{"dueMonth":5,"dueDay":31,"yearShift":1}';
DROP TABLE IF EXISTS stat_citations;
