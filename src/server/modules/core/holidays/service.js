import { asyncDbOf } from '../../../platform/db/async.js';
import { writeAuditAsync } from '../../../platform/audit/async.js';
import { publishEventAsync } from '../../../platform/events/async.js';
import { assertPermission } from '../../../platform/auth/index.js';
import { assertVersion } from '../../../platform/db/repository.js';
import { companyScope } from '../../../platform/db/scope.js';
import { badRequest, conflict, notFound, unprocessable } from '../../../platform/http/errors.js';
import { parseBusinessDate } from '../../../../shared/dates.js';
import { isStateCode } from '../../../../shared/gst.js';
import { createHolidayRepository, holidayMatchesSync } from './repository.js';

export const MAX_IMPORT_ROWS = 400;
export const HOLIDAY_TYPES = ['national', 'state', 'company', 'optional', 'site'];

const presentCalendar = (c) => ({ id: c.id, code: c.code, name: c.name, stateCode: c.state_code, siteId: c.site_id, holidayCount: c.holiday_count ?? null, version: c.version });
const presentHoliday = (h) => ({ id: h.id, calendarId: h.calendar_id, date: h.holiday_date, name: h.name, type: h.type, version: h.version });

/** Is the date a holiday for a place? Company-wide calendars always apply; state and site calendars when they match. */
// Synchronous, on the SQLite connection: attendance and engineering controls call it inside their own transactions (PACK-54 keeps it as is).
export function holidaysOn(db, ctx) {
  return holidayMatchesSync(db, ctx);
}
export const isHoliday = (db, ctx) => holidaysOn(db, ctx).length > 0;

/** A working day is neither a weekly off (parameter core.calendar.week_off_days; 0 = Sunday) nor a holiday. */
export function isWorkingDay(db, store, ctx) {
  const weekday = new Date(`${ctx.date}T00:00:00Z`).getUTCDay();
  const weekOff = store.get('core.calendar.week_off_days', { companyId: ctx.companyId, siteId: ctx.siteId ?? null, date: ctx.date });
  return !weekOff.includes(weekday) && !isHoliday(db, ctx);
}

/**
 * The holiday service (part 03.02). PACK-54: every method is async and goes through the async data access layer (ADR-809), so the
 * module runs on SQLite (the application's database, the default) or on PostgreSQL (`adb` made with postgresDriver).
 */
export function createHolidayService({ db, adb = asyncDbOf(db) }) {
  const repo = createHolidayRepository(adb);
  const companyOf = (actor) => companyScope(actor).params._company_scope;
  const calendarOrThrow = async (r, id, companyId) => (await r.calendar(id, companyId)) ?? (() => { throw notFound('That holiday calendar does not exist.'); })();
  const holidayOrThrow = async (r, id, companyId) => (await r.holiday(id, companyId)) ?? (() => { throw notFound('That holiday does not exist.'); })();
  /** A transaction with its own repository over the transaction handle. */
  const tx = (fn) => adb.tx((t) => fn(createHolidayRepository(t), t));

  function checkRow(v) {
    try {
      parseBusinessDate(v.date);
    } catch {
      return 'the date is not a real date (use YYYY-MM-DD)';
    }
    if (!v.name || v.name.length > 120) return 'the name is missing or longer than 120 characters';
    if (!HOLIDAY_TYPES.includes(v.type)) return `the type must be one of ${HOLIDAY_TYPES.join(', ')}`;
    return null;
  }

  return {
    async listCalendars(actor) {
      return (await repo.calendars(companyOf(actor))).map(presentCalendar);
    },

    async getCalendar(actor, id, { from, to }) {
      const companyId = companyOf(actor);
      const c = await calendarOrThrow(repo, id, companyId);
      return { ...presentCalendar(c), holidays: (await repo.holidays(id, from, to)).map(presentHoliday) };
    },

    async createCalendar(actor, v, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      if (v.stateCode && !isStateCode(v.stateCode)) throw unprocessable(`${v.stateCode} is not a GST state code.`);
      return tx(async (r, t) => {
        if (await r.calendarByCode(companyId, v.code)) throw conflict(`A holiday calendar with the code ${v.code} already exists.`);
        const id = await r.insertCalendar(companyId, v, actor.user);
        await writeAuditAsync(t, { entity: 'core_holiday_calendars', entityId: id, action: 'create', newValues: v, reason: v.reason, actor: actor.user, correlationId });
        await publishEventAsync(t, { type: 'core.holiday_calendar.created', entity: 'holiday_calendar', entityId: id, actorId: actor.user, companyId, data: { code: v.code } });
        return presentCalendar({ ...(await r.calendar(id, companyId)), holiday_count: 0 });
      });
    },

    async updateCalendar(actor, id, v, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      if (v.stateCode && !isStateCode(v.stateCode)) throw unprocessable(`${v.stateCode} is not a GST state code.`);
      return tx(async (r, t) => {
        const c = await calendarOrThrow(r, id, companyId);
        assertVersion(c.version, v.version, `The calendar ${c.code}`, 'Refresh the page and try again.');
        const next = { name: v.name ?? c.name, stateCode: v.stateCode === undefined ? c.state_code : v.stateCode, siteId: v.siteId === undefined ? c.site_id : v.siteId, isActive: v.isActive ?? true };
        if (!(await r.updateCalendar(id, c.version, next, actor.user, new Date().toISOString()))) throw conflict('The calendar was changed by someone else. Refresh and try again.');
        await writeAuditAsync(t, { entity: 'core_holiday_calendars', entityId: id, action: 'update', oldValues: presentCalendar(c), newValues: next, reason: v.reason, actor: actor.user, correlationId });
        return presentCalendar({ ...((await r.calendar(id, companyId)) ?? { ...c, is_active: 0 }), holiday_count: null });
      });
    },

    async addHoliday(actor, calendarId, v, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      const problem = checkRow(v);
      if (problem) throw badRequest(`The holiday is not valid: ${problem}.`, [{ field: 'date', message: problem }]);
      return tx(async (r, t) => {
        await calendarOrThrow(r, calendarId, companyId);
        if (await r.holidayOn(calendarId, v.date)) throw conflict(`There is already a holiday on ${v.date} in this calendar. Edit it instead.`);
        const id = await r.insertHoliday(companyId, calendarId, v, actor.user);
        await writeAuditAsync(t, { entity: 'core_holidays', entityId: id, action: 'create', newValues: v, actor: actor.user, correlationId });
        return presentHoliday(await r.holiday(id, companyId));
      });
    },

    async updateHoliday(actor, id, v, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      return tx(async (r, t) => {
        const h = await holidayOrThrow(r, id, companyId);
        assertVersion(h.version, v.version, 'The holiday', 'Refresh the page and try again.');
        const next = { name: v.name ?? h.name, type: v.type ?? h.type };
        const problem = checkRow({ date: h.holiday_date, ...next });
        if (problem) throw badRequest(`The holiday is not valid: ${problem}.`, [{ field: 'name', message: problem }]);
        if (!(await r.updateHoliday(id, h.version, next, actor.user, new Date().toISOString()))) throw conflict('The holiday was changed by someone else. Refresh and try again.');
        await writeAuditAsync(t, { entity: 'core_holidays', entityId: id, action: 'update', oldValues: { name: h.name, type: h.type }, newValues: next, actor: actor.user, correlationId });
        return presentHoliday(await r.holiday(id, companyId));
      });
    },

    async deleteHoliday(actor, id, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      return tx(async (r, t) => {
        const h = await holidayOrThrow(r, id, companyId);
        await r.softDeleteHoliday(id, actor.user, new Date().toISOString());
        await writeAuditAsync(t, { entity: 'core_holidays', entityId: id, action: 'delete', oldValues: { date: h.holiday_date, name: h.name }, actor: actor.user, correlationId });
        return { id };
      });
    },

    /**
     * Import many holidays at once (from a spreadsheet read in the browser). All or nothing: if any row is wrong,
     * nothing is saved and every problem is listed with its row number. Existing dates are updated, new ones added.
     */
    async importHolidays(actor, calendarId, rows, correlationId) {
      assertPermission(actor, 'core.holiday.configure');
      const companyId = companyOf(actor);
      if (rows.length === 0) throw badRequest('The file has no holidays to import.', [{ field: 'rows', message: 'is empty' }]);
      if (rows.length > MAX_IMPORT_ROWS) throw badRequest(`Import at most ${MAX_IMPORT_ROWS} holidays at a time.`, [{ field: 'rows', message: `has ${rows.length} rows` }]);
      const problems = [];
      const seen = new Set();
      rows.forEach((row, i) => {
        const p = checkRow(row);
        if (p) problems.push({ field: `rows.${i}`, message: `Row ${i + 1}: ${p}` });
        else if (seen.has(row.date)) problems.push({ field: `rows.${i}`, message: `Row ${i + 1}: ${row.date} appears twice in the file` });
        seen.add(row.date);
      });
      if (problems.length) throw badRequest(`The file has ${problems.length} problem(s); nothing was imported.`, problems.slice(0, 50));
      return tx(async (r, t) => {
        await calendarOrThrow(r, calendarId, companyId);
        let added = 0;
        let updated = 0;
        let unchanged = 0;
        for (const row of rows) {
          const ex = await r.holidayOn(calendarId, row.date);
          if (!ex) {
            await r.insertHoliday(companyId, calendarId, { ...row, source: 'holiday_import' }, actor.user);
            added++;
          } else if (ex.name !== row.name || ex.type !== row.type) {
            await r.updateHoliday(ex.id, ex.version, row, actor.user, new Date().toISOString());
            updated++;
          } else unchanged++;
        }
        await writeAuditAsync(t, { entity: 'core_holiday_calendars', entityId: calendarId, action: 'import', newValues: { added, updated, unchanged }, actor: actor.user, correlationId });
        await publishEventAsync(t, { type: 'core.holiday_calendar.imported', entity: 'holiday_calendar', entityId: calendarId, actorId: actor.user, companyId, data: { added, updated, unchanged } });
        return { added, updated, unchanged };
      });
    },

    /** The holidays between two dates for a place (any signed-in user: the date picker marks them, part 03.02). At most 400 days. */
    async between(actor, { from, to, stateCode, siteId }) {
      if (to < from) throw badRequest('Some fields are invalid.', [{ field: 'to', message: 'The end date cannot be before the start date.' }]);
      if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 > 400) throw badRequest('Some fields are invalid.', [{ field: 'to', message: 'Ask for at most 400 days at a time.' }]);
      const companyId = companyOf(actor);
      const calendars = await repo.applicable(companyId, stateCode ?? null, siteId ?? null);
      return (await repo.holidaysBetween(calendars.map((c) => c.id), from, to)).map((h) => ({ date: h.holiday_date, name: h.name, type: h.type, calendar: h.calendar }));
    },

    /** Is a date a holiday for a place? (any signed-in user: used by screens that grey out days). */
    async check(actor, { date, stateCode, siteId }) {
      const companyId = companyOf(actor);
      const calendars = await repo.applicable(companyId, stateCode ?? null, siteId ?? null);
      const matches = await repo.holidayMatches(calendars.map((c) => c.id), date);
      return { date, isHoliday: matches.length > 0, matches };
    },
  };
}
