// PACK-71 (AUD-DEF-003, ADR-825): the generic record reads that the object, search, project-record and workflow adapters of many modules
// declared inline in their mount files, each with its own copy of the same SQL over a table chosen at registration. One copy here.
// Table and column names come from code (the registration of the adapter), never from a request; they are still checked to be plain
// identifiers before they are put into the SQL, and every value is a bound parameter.

const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (name) => {
  if (typeof name !== 'string' || !IDENT.test(name)) throw new Error(`Not a table or column name: ${String(name)}`);
  return name;
};
const columnList = (columns) => columns.split(',').map((c) => ident(c.trim())).join(', ');

/** @typedef {{ prepare: (sql: string) => any }} Db */
export const records = Object.freeze({
  /** the row with this id, whatever its company (the caller compares the company) @param {Db} db @param {string} table @param {number} id */
  byId: (db, table, id) => db.prepare(`SELECT * FROM ${ident(table)} WHERE id = ?`).get(id),
  /** the row with this id in the company, deleted or not @param {Db} db @param {string} table @param {number} id @param {number} companyId */
  ofCompany: (db, table, id, companyId) => db.prepare(`SELECT * FROM ${ident(table)} WHERE id = ? AND company_id = ?`).get(id, companyId),
  /** the row with this id in the company, not deleted @param {Db} db @param {string} table @param {number} id @param {number} companyId */
  liveOfCompany: (db, table, id, companyId) => db.prepare(`SELECT * FROM ${ident(table)} WHERE id = ? AND company_id = ? AND deleted_at IS NULL`).get(id, companyId),
  /** some columns of the row with this id in the company, not deleted @param {Db} db @param {string} table @param {string} columns @param {number} id @param {number} companyId */
  liveColumnsOfCompany: (db, table, columns, id, companyId) => db.prepare(`SELECT ${columnList(columns)} FROM ${ident(table)} WHERE id = ? AND company_id = ? AND deleted_at IS NULL`).get(id, companyId),
  /** ids of live rows of the company whose column matches a LIKE pattern, newest first @param {Db} db @param {string} table @param {string} column @param {number} companyId @param {string} pattern @param {number} limit */
  idsLike: (db, table, column, companyId, pattern, limit) => db.prepare(`SELECT id FROM ${ident(table)} WHERE company_id = ? AND deleted_at IS NULL AND ${ident(column)} LIKE ? ORDER BY id DESC LIMIT ?`).all(companyId, pattern, limit),
  /** ids of live rows of the company where any of the columns matches the LIKE pattern, newest first @param {Db} db @param {string} table @param {string[]} columns @param {number} companyId @param {string} pattern @param {number} limit */
  idsLikeAny: (db, table, columns, companyId, pattern, limit) => db.prepare(`SELECT id FROM ${ident(table)} WHERE company_id = ? AND deleted_at IS NULL AND (${columns.map((c) => `${ident(c)} LIKE ?`).join(' OR ')}) ORDER BY id DESC LIMIT ?`).all(companyId, ...columns.map(() => pattern), limit),
  /** the number of live rows whose column equals the value @param {Db} db @param {string} table @param {string} column @param {any} value */
  countLive: (db, table, column, value) => db.prepare(`SELECT COUNT(*) AS n FROM ${ident(table)} WHERE ${ident(column)} = ? AND deleted_at IS NULL`).get(value).n,
  /** ids of live rows of the company that belong to a project, newest first @param {Db} db @param {string} table @param {string} projectColumn @param {number} companyId @param {number} projectId @param {number} limit */
  idsOfProject: (db, table, projectColumn, companyId, projectId, limit) => db.prepare(`SELECT id FROM ${ident(table)} WHERE company_id = ? AND ${ident(projectColumn)} = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?`).all(companyId, projectId, limit),
});
