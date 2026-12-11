import { Router } from 'express';
import { notFound } from '../../platform/http/errors.js';
import * as v from './validators.js';
import { documentRoutes } from '../../platform/http/doc-routes.js';

/** /api/v1/rmc: batching plants and mix designs (part 20.01), later production and dispatch (20.02) and costing (20.03). Each part behind its own flag. */
export function rmcRoutes(svc, { idempotent, idempotentRequired, flags, parts = {} }) {
  const r = Router(); const ok = (res, data, status = 200) => res.status(status).json({ data }); const pid = (req) => v.parseId(req.params.id);
  const file = (res, out) => res.status(200).set({ 'content-type': out.contentType, 'content-disposition': `attachment; filename="${out.fileName}"`, ...(out.rows !== undefined && out.contentType.startsWith('text/csv') ? { 'x-export-rows': String(out.rows) } : {}), 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' }).send(out.buffer);
  const { plants, mixes } = svc;
  r.use((req, _res, next) => (flags.isOn(req.actor, 'ff.rmc.p2001') ? next() : next(notFound('Batching plant management is not enabled for your company yet.'))));
  const doc = documentRoutes(r, { ok, file, pid, idempotent, idempotentRequired, parseReason: v.parseReason });
  doc('/plants', plants, v.parsePlantCreate, v.parsePlantUpdate, { filteredExport: true });
  r.post('/plants/:id/silos', idempotentRequired, (req, res) => ok(res, plants.addSilo(req.actor, pid(req), v.parseSiloCreate(req.body)), 201));
  r.patch('/silos/:id', idempotent, (req, res) => ok(res, plants.updateSilo(req.actor, pid(req), v.parseSiloUpdate(req.body))));
  r.post('/silos/:id/level', idempotent, (req, res) => ok(res, plants.setLevel(req.actor, pid(req), v.parseSiloLevel(req.body))));
  r.post('/plants/:id/scales', idempotentRequired, (req, res) => ok(res, plants.addScale(req.actor, pid(req), v.parseScaleCreate(req.body)), 201));
  r.patch('/scales/:id', idempotent, (req, res) => ok(res, plants.updateScale(req.actor, pid(req), v.parseScaleUpdate(req.body))));
  r.post('/mix-designs/check', (req, res) => ok(res, mixes.check(req.actor, v.parseMixCheck(req.body))));
  doc('/mix-designs', mixes, v.parseMixCreate, v.parseMixUpdate, { filteredExport: true });
  for (const mount of Object.values(parts)) mount(r, { ok, pid, file, idempotent, idempotentRequired, flags });
  return r;
}
