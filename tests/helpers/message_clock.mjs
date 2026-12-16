import { DatabaseSync } from 'node:sqlite';

// Message delivery, departures and call expiry use JavaScript time. Joining,
// rejoining and starting a call use SQLite defaults and triggers, whose 'now'
// ignores the CI clock. Align them only on this test's in-memory database.
export function useMessageClock(t, db) {
  if (!Date.__erpTestClock) return;
  // Use a second connection for native formatting to avoid calling ourselves.
  const formatter = new DatabaseSync(':memory:');
  t.after(() => formatter.close());
  const format = formatter.prepare('SELECT strftime(?, ?) AS stamp');
  db.function('strftime', (pattern, source) =>
    format.get(pattern, source === 'now' ? new Date().toISOString() : source).stamp);
}
