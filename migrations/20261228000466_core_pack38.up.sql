-- PACK-38 (external integrations, APIs and webhooks): the feature flag ff.core.pack38 (off). With it on: an inbound webhook is checked with its
-- provider's own signature method (erp, razorpay, meta, cashfree: connector setting webhookProvider) and only from the addresses the connector
-- allows (allowedIps); ZKTeco/eSSL devices may push their attendance log (ADMS, /iclock/cdata) to a zk_adms connector; Tally masters and day
-- books (XML) are read into the chart's mapping report and a voucher reconciliation (ADR-799).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.core.pack38', 'PACK-38: provider webhook signatures and IP allow-lists, ZKTeco/eSSL push, Tally XML import preview', 0, 0, 'migration', 'reference_seed');
