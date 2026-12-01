-- PACK-45 (large datasets): two indexes found with EXPLAIN QUERY PLAN on the perf-baseline data (20,000 bills, 100,000 events).
-- core_sample_bills: the list (company, not deleted, newest first) sorted every row of the company in a temporary B-tree; with (company_id, deleted_at, id)
--   it reads the page from the index (12 ms to 0.1 ms per page at 20,000 rows).
-- core_outbox: the event log counts the events of the caller's company (companyId in the JSON payload, or none) in the last 20,000; json_extract parsed
--   every payload. The expression index holds the company with the id, type and published time, so the count reads the index only (15 ms to 2 ms).
CREATE INDEX IF NOT EXISTS ix_core_sample_bills_company_list ON core_sample_bills (company_id, deleted_at, id);
CREATE INDEX IF NOT EXISTS ix_core_outbox_company ON core_outbox (json_extract(payload, '$.companyId'), id, event_type, published_at);
