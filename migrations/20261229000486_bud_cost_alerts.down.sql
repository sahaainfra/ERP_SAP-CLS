-- PACK-69 down: the cost alerts go; the budget ledger and its figures are untouched (the alerts are derived from them and raised again
-- when the flag ff.bud.pack69 is on and the table is back).
DELETE FROM ntf_templates WHERE code = 'bud.cost.threshold' AND source_type = 'reference_seed';
DROP INDEX IF EXISTS ux_bud_cost_alerts_live;
DROP INDEX IF EXISTS ix_bud_cost_alerts_cost_code;
DROP INDEX IF EXISTS ix_bud_cost_alerts_project;
DROP INDEX IF EXISTS ix_bud_cost_alerts_company_status;
DROP TABLE IF EXISTS bud_cost_alerts;
