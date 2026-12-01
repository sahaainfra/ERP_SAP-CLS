import { parseCalendarCreate, parseCalendarUpdate, parseCheck, parseHolidayCreate, parseHolidayUpdate, parseId, parseImport, parseRange, parseBetween } from './validators.js';

export function createHolidayController(service) {
  return {
    listCalendars: async (req, res) => res.json({ data: await service.listCalendars(req.actor) }),
    getCalendar: async (req, res) => res.json({ data: await service.getCalendar(req.actor, parseId(req.params.id), parseRange(req.query)) }),
    createCalendar: async (req, res) => res.status(201).json({ data: await service.createCalendar(req.actor, parseCalendarCreate(req.body), req.correlationId) }),
    updateCalendar: async (req, res) => res.json({ data: await service.updateCalendar(req.actor, parseId(req.params.id), parseCalendarUpdate(req.body), req.correlationId) }),
    addHoliday: async (req, res) => res.status(201).json({ data: await service.addHoliday(req.actor, parseId(req.params.id), parseHolidayCreate(req.body), req.correlationId) }),
    updateHoliday: async (req, res) => res.json({ data: await service.updateHoliday(req.actor, parseId(req.params.id), parseHolidayUpdate(req.body), req.correlationId) }),
    deleteHoliday: async (req, res) => res.json({ data: await service.deleteHoliday(req.actor, parseId(req.params.id), req.correlationId) }),
    importHolidays: async (req, res) => res.json({ data: await service.importHolidays(req.actor, parseId(req.params.id), parseImport(req.body).rows, req.correlationId) }),
    between: async (req, res) => res.json({ data: await service.between(req.actor, parseBetween(req.query)) }),
    check: async (req, res) => res.json({ data: await service.check(req.actor, parseCheck(req.query)) }),
  };
}
