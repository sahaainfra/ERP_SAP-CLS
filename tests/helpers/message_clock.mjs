import { DatabaseSync } from 'node:sqlite';

// Leaving a conversation and sending a message use JavaScript time. Joining
// and rejoining use SQLite defaults and triggers, whose 'now' ignores the CI
// clock. Keep the two timelines together on this case's in-memory DB only.
export function useMessageClock(t, db) {
  if (!Date.__erpTestClock) return;
  // Use a second connection for native formatting to avoid calling ourselves.
  const formatter = new DatabaseSync(':memory:');
  t.after(() => formatter.close());
  const format = formatter.prepare('SELECT strftime(?, ?) AS stamp');
  db.function('strftime', (pattern, source) =>
    format.get(pattern, source === 'now' ? new Date().toISOString() : source).stamp);
}
