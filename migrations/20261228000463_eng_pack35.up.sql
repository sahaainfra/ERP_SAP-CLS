-- PACK-35 (approvals, delegation and audit trails): the feature flag ff.eng.pack35 (off). With it on, a decision from an approval link is made with the
-- person as they are now (a deactivated user or a removed role does not decide), the person who prepared or submitted a wage run does not also record its
-- payment, and the delegation that a leave makes or ends is written to the audit trail (ADR-796).
INSERT OR IGNORE INTO core_feature_flags (key, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.eng.pack35', 'PACK-35: approval links decide with the current user, wage payment by another person, leave delegations audited', 0, 0, 'migration', 'reference_seed');
