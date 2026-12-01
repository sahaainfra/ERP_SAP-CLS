// Data access for core_holiday_calendars and core_holidays. PACK-54: the first module on the async data access layer (ADR-809); the SQL
// here is the subset SQLite and PostgreSQL read alike (see platform/db/async.js), and tests/db-async-holidays.test.js runs it on both.
const list = (ids) => ids.map(() => '?').join(',');

/** @param {ReturnType<typeof import('../../../platform/db/async.js').sqliteDriver>} q the layer, or a transaction handle from it */
export function createHolidayRepository(q) {
  return {
    calendars: (companyId) =>
      q.many(
        `SELECT c.*, (SELECT COUNT(*) FROM core_holidays h WHERE h.calendar_id = c.id AND h.is_active = 1) AS holiday_count
         FROM core_holiday_calendars c WHERE c.company_id = ? AND c.is_active = 1 ORDER BY c.code`,
        [companyId],
      ),
    calendar: (id, companyId) => q.one('SELECT * FROM core_holiday_calendars WHERE id = ? AND company_id = ? AND is_active = 1', [id, companyId]),
    calendarByCode: (companyId, code) => q.one('SELECT id FROM core_holiday_calendars WHERE company_id = ? AND code = ?', [companyId, code]),
    async insertCalendar(companyId, v, actor) {
      const r = await q.one(
        'INSERT INTO core_holiday_calendars (company_id, code, name, state_code, site_id, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        [companyId, v.code, v.name, v.stateCode ?? null, v.siteId ?? null, actor, 'holiday_calendar'],
      );
      return r.id;
    },
    async updateCalendar(id, version, v, actor, now) {
      const r = await q.query(
        'UPDATE core_holiday_calendars SET name = ?, state_code = ?, site_id = ?, is_active = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?',
        [v.name, v.stateCode ?? null, v.siteId ?? null, v.isActive ? 1 : 0, actor, now, id, version],
      );
      return r.changes === 1;
    },

    holidays: (calendarId, from, to) =>
      q.many('SELECT * FROM core_holidays WHERE calendar_id = ? AND is_active = 1 AND holiday_date >= ? AND holiday_date <= ? ORDER BY holiday_date', [calendarId, from, to]),
    holiday: (id, companyId) => q.one('SELECT * FROM core_holidays WHERE id = ? AND company_id = ? AND is_active = 1', [id, companyId]),
    holidayOn: (calendarId, date) => q.one('SELECT * FROM core_holidays WHERE calendar_id = ? AND holiday_date = ? AND is_active = 1', [calendarId, date]),
    async insertHoliday(companyId, calendarId, v, actor) {
      const r = await q.one(
        'INSERT INTO core_holidays (company_id, calendar_id, holiday_date, name, type, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
        [companyId, calendarId, v.date, v.name, v.type, actor, v.source ?? 'holiday'],
      );
      return r.id;
    },
    async updateHoliday(id, version, v, actor, now) {
      const r = await q.query('UPDATE core_holidays SET name = ?, type = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?', [v.name, v.type, actor, now, id, version]);
      return r.changes === 1;
    },
    async softDeleteHoliday(id, actor, now) {
      await q.query('UPDATE core_holidays SET is_active = 0, deleted_at = ?, deleted_by = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?', [now, actor, actor, now, id]);
    },

    /** Calendars that apply to a place: company-wide ones, the state's, and the site's. */
    applicable: (companyId, stateCode, siteId) =>
      q.many(
        `SELECT id, code, name FROM core_holiday_calendars
         WHERE company_id = ? AND is_active = 1 AND ((state_code IS NULL AND site_id IS NULL) OR (state_code = ?) OR (site_id = ?))`,
        [companyId, stateCode ?? null, siteId ?? null],
      ),
    holidaysBetween: async (calendarIds, from, to) =>
      calendarIds.length
        ? q.many(`SELECT h.holiday_date, h.name, h.type, c.name AS calendar FROM core_holidays h JOIN core_holiday_calendars c ON c.id = h.calendar_id WHERE h.calendar_id IN (${list(calendarIds)}) AND h.holiday_date >= ? AND h.holiday_date <= ? AND h.is_active = 1 ORDER BY h.holiday_date`, [...calendarIds, from, to])
        : [],
    holidayMatches: async (calendarIds, date) =>
      calendarIds.length
        ? q.many(`SELECT h.name, h.type, c.name AS calendar FROM core_holidays h JOIN core_holiday_calendars c ON c.id = h.calendar_id WHERE h.calendar_id IN (${list(calendarIds)}) AND h.holiday_date = ? AND h.is_active = 1 ORDER BY c.code`, [...calendarIds, date])
        : [],
  };
}

/**
 * The synchronous reads other modules still make inside their own `db.prepare` transactions (attendance, engineering controls): the same
 * queries as applicable() and holidayMatches() above, on the SQLite connection. They move to the layer with those modules.
 */
export function holidayMatchesSync(db, { companyId, date, stateCode = null, siteId = null }) {
  const ids = db
    .prepare('SELECT id FROM core_holiday_calendars WHERE company_id = ? AND is_active = 1 AND ((state_code IS NULL AND site_id IS NULL) OR (state_code = ?) OR (site_id = ?))')
    .all(companyId, stateCode ?? null, siteId ?? null)
    .map((c) => c.id);
  return ids.length
    ? db.prepare(`SELECT h.name, h.type, c.name AS calendar FROM core_holidays h JOIN core_holiday_calendars c ON c.id = h.calendar_id WHERE h.calendar_id IN (${list(ids)}) AND h.holiday_date = ? AND h.is_active = 1 ORDER BY c.code`).all(...ids, date)
    : [];
}
