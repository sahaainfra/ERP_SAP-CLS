import { DatabaseSync } from 'node:sqlite';

// Test only. Replace the time source, leaving SQLite to apply modifiers
// (including the IST offset), parse explicit dates and format the result.
// A separate native connection avoids calling our overrides recursively.
let native;
function clockSource(source) {
  return source === 'now' ? new Date().toISOString() : source;
}
export function useSqliteClock(db) {
  if (!native) {
    const sqlite = new DatabaseSync(':memory:');
    native = {
      shifted: sqlite.prepare('SELECT strftime(?, ?, ?) AS stamp'),
      format: sqlite.prepare('SELECT strftime(?, ?) AS stamp'),
      date: sqlite.prepare('SELECT date(?, ?) AS day'),
      date2: sqlite.prepare('SELECT date(?, ?, ?) AS day'),
    };
  }
  db.function('strftime', (pattern, source) => {
    const value = clockSource(source);
    if (source === 'now' && pattern === '%Y-%m-%dT%H:%M:%fZ') return value;
    return native.format.get(pattern, value).stamp;
  });
  db.function('strftime', (pattern, source, modifier) => native.shifted.get(pattern, clockSource(source), modifier).stamp);
  db.function('date', (source, modifier) => native.date.get(clockSource(source), modifier).day);
  db.function('date', (source, first, second) => native.date2.get(clockSource(source), first, second).day);
}
