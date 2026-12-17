-- Track the registered work queue without enabling the preview or seeding a menu entry.
INSERT INTO ui_page_migration
  (page_code, module, label, old_route, new_route, page_type, status, owner_role, migrated_in_part,
   migrated_by, migrated_at, defects_json, notes, created_by, source_type)
VALUES
  ('agentic', 'ui', 'Agentic Work Management', '/agentic', '/agentic', 'WORKLIST', 'MIGRATED',
   'PCMGR', '03.07', 'system', CURRENT_TIMESTAMP, '[]', 'Preview work queue and record details.',
   'migration', 'work_preview_tracker_seed')
ON CONFLICT(page_code) DO NOTHING;
