import { DatabaseSync } from 'node:sqlite';

// Test-only. SQLite defaults and triggers use strftime('...', 'now'), while
// the app builds quota windows, membership periods and expiry dates in JS.
// A separate native formatter avoids recursion and preserves other inputs.
let format;
export function useSqliteClock(db) {
  db.function('strftime', (pattern, source) => {
    const value = source === 'now' ? new Date().toISOString() : source;
    if (source === 'now' && pattern === '%Y-%m-%dT%H:%M:%fZ') return value;
    format ??= new DatabaseSync(':memory:').prepare('SELECT strftime(?, ?) AS stamp');
    return format.get(pattern, value).stamp;
  });
}
