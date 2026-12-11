// PACK-71 (duplicate-code report): the standard routes of a document service (options, export, import, list, create, read, update, delete,
// submit, withdraw, cancel, amend, history, print), copied verbatim in ctr/routes.js, ctr/security-routes.js and rmc/routes.js until now.
// The routes, their order and their middleware are those of the copies; the route policy and OpenAPI are unchanged.

/**
 * Returns doc(path, service, parseCreate, parseUpdate), which registers the standard routes of a document service on the router.
 * @param {import('express').Router} r
 * @param {{ ok: Function, file: Function, pid: Function, idempotent: any, idempotentRequired: any, parseReason: Function }} o
 */
export function documentRoutes(r, { ok, file, pid, idempotent, idempotentRequired, parseReason }) {
  const q = (req) => req.query;
  return (path, s, parseCreate, parseUpdate, { filteredExport = false } = {}) => {
    r.get(`${path}/options`, (req, res) => ok(res, s.options(req.actor)));
    r.get(`${path}/export`, (req, res) => {
      const out = filteredExport ? s.exportCsv(req.actor, req.query) : s.exportCsv(req.actor);
      if (filteredExport && typeof out.rows === 'number') res.set('X-Export-Rows', String(out.rows));
      return file(res, out);
    });
    r.post(`${path}/import`, idempotentRequired, (req, res) => ok(res, s.importRows(req.actor, { rows: Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 500) : [] }), 201));
    r.get(path, (req, res) => res.json(s.list(req.actor, q(req))));
    r.post(path, idempotentRequired, (req, res) => ok(res, s.create(req.actor, parseCreate(req.body)), 201));
    r.get(`${path}/:id`, (req, res) => ok(res, s.get(req.actor, pid(req))));
    r.patch(`${path}/:id`, idempotent, (req, res) => ok(res, s.update(req.actor, pid(req), parseUpdate(req.body))));
    r.delete(`${path}/:id`, (req, res) => ok(res, s.remove(req.actor, pid(req))));
    r.post(`${path}/:id/submit`, idempotentRequired, (req, res) => ok(res, s.submit(req.actor, pid(req)), 202));
    r.post(`${path}/:id/withdraw`, idempotent, (req, res) => ok(res, s.withdraw(req.actor, pid(req), parseReason(req.body))));
    r.post(`${path}/:id/cancel`, idempotent, (req, res) => ok(res, s.cancel(req.actor, pid(req), parseReason(req.body))));
    r.post(`${path}/:id/amend`, idempotent, (req, res) => ok(res, s.amend(req.actor, pid(req), parseReason(req.body))));
    r.get(`${path}/:id/history`, (req, res) => ok(res, s.history(req.actor, pid(req))));
    r.get(`${path}/:id/print`, (req, res) => file(res, s.print(req.actor, pid(req))));
  };
}
