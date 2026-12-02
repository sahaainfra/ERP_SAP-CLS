-- D-963: include the PACK-62 page in the existing UI migration tracker.
INSERT INTO ui_page_migration
  (page_code, module, label, old_route, new_route, page_type, status, owner_role, migrated_in_part,
   migrated_by, migrated_at, defects_json, notes, created_by, source_type)
VALUES
  ('bi.governed', 'ui', 'Governed Reports', '/bi/governed', '/bi/governed', 'REPORT', 'MIGRATED',
   'SYSADM', '27.02', 'system', CURRENT_TIMESTAMP, '[]', 'Certified dataset reports and schedules.',
   'migration', 'w03_tracker_seed')
ON CONFLICT(page_code) DO NOTHING;
