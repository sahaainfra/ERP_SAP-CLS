// PACK-71 (duplicate-code report): the route handler that starts a list export (a file straight away, or a background job for a large one),
// copied verbatim in 13 route files of bd and hr until now.

/**
 * exportRouteOf(exportsOf)(code) is an Express handler that exports the list `code` with the request's filters.
 * @param {() => ({ start: (actor: any, code: string, query: any) => any } | null)} exportsOf the list export service, once it is running
 */
export const exportRouteOf = (exportsOf) => (code) => (req, res) => {
  const svc = exportsOf();
  if (!svc) throw new Error('The list export service is not running');
  const out = svc.start(req.actor, code, req.query);
  if (out.kind === 'job') return res.status(202).json({ data: out });
  res.set({ 'content-type': out.contentType, 'content-disposition': `attachment; filename="${out.fileName}"`, 'x-export-rows': String(out.rows), 'cache-control': 'no-store' });
  return res.send(out.buffer);
};
