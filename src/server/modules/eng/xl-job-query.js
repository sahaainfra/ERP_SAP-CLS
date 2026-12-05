export function jobHistoryQuery(actor, q, all) {
  const where = ['j.company_id = :c', 'j.is_active = 1'];
  const p = { c: actor.companyId };
  if (!all) { where.push('j.started_by = :me'); p.me = actor.user; }
  if (q.importType) { where.push('j.import_type = :t'); p.t = q.importType; }
  if (q.status) { where.push('j.status = :s'); p.s = q.status; }
  if (q.from) { where.push('j.started_at >= :from'); p.from = `${q.from}T00:00:00.000Z`; }
  if (q.to) { where.push('j.started_at <= :to'); p.to = `${q.to}T23:59:59.999Z`; }
  if (q.q) { where.push("(j.file_name LIKE :q ESCAPE '\\' OR j.started_by LIKE :q ESCAPE '\\')"); p.q = `%${String(q.q).replace(/[\\%_]/g, '\\$&')}%`; }
  const w = where.join(' AND ');
  const sorts = { newest: 'j.started_at DESC, j.id DESC', oldest: 'j.started_at ASC, j.id ASC', type: 'j.import_type ASC, j.id DESC', status: 'j.status ASC, j.id DESC' };
  return { where: w, params: p, order: sorts[q.sort] ?? sorts.newest };
}
