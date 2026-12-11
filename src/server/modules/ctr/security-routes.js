import { notFound } from '../../platform/http/errors.js';
import * as v from './validators.js';
import { documentRoutes } from '../../platform/http/doc-routes.js';

/** /api/v1/ctr securities: bank guarantees, insurance, bank limits and exposure (part 21.02, flag ff.ctr.p2102). */
export function securityRoutes(r, svc, { ok, pid, file, idempotent, idempotentRequired, flags }) {
  const { guarantees, insurances, limits } = svc; const q = (req) => req.query;
  r.use(['/bank-guarantees', '/bg-requests', '/insurances', '/insurance-claims', '/bank-limits', '/securities'], (req, _res, next) => (flags.isOn(req.actor, 'ff.ctr.p2102') ? next() : next(notFound('Securities tracking is not enabled for your company yet.'))));
  const doc = documentRoutes(r, { ok, file, pid, idempotent, idempotentRequired, parseReason: v.parseReason });
  doc('/bank-guarantees', guarantees, v.parseBgCreate, v.parseBgUpdate, { filteredExport: true });
  r.post('/bank-guarantees/:id/requests', idempotentRequired, (req, res) => ok(res, guarantees.request(req.actor, pid(req), v.parseBgRequest(req.body)), 201));
  r.get('/bank-guarantees/:id/letter', (req, res) => file(res, guarantees.letter(req.actor, pid(req), v.parseLetterQ(q(req)))));
  r.post('/bg-requests/:id/decide', idempotentRequired, (req, res) => ok(res, guarantees.decideRequest(req.actor, pid(req), v.parseBgDecide(req.body))));
  doc('/insurances', insurances, v.parseInsCreate, v.parseInsUpdate, { filteredExport: true });
  r.post('/insurances/:id/renew', idempotentRequired, (req, res) => ok(res, insurances.renew(req.actor, pid(req), v.parseReason(req.body)), 201));
  r.post('/insurances/:id/claims', idempotentRequired, (req, res) => ok(res, insurances.addClaim(req.actor, pid(req), v.parseClaim(req.body)), 201));
  r.patch('/insurance-claims/:id', idempotent, (req, res) => ok(res, insurances.updateClaim(req.actor, pid(req), v.parseClaimUpdate(req.body))));
  r.get('/bank-limits', (req, res) => ok(res, limits.list(req.actor)));
  r.put('/bank-limits', idempotent, (req, res) => ok(res, limits.set(req.actor, v.parseLimit(req.body))));
  r.delete('/bank-limits/:id', (req, res) => ok(res, limits.remove(req.actor, pid(req))));
  r.get('/securities/exposure', (req, res) => ok(res, svc.exposure(req.actor, v.parseExposureQ(q(req)))));
  r.get('/securities/position', (req, res) => ok(res, svc.position(req.actor, v.parseId(q(req).contractId))));
}
