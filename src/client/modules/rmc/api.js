import { api, authHeaders } from '../../platform/api/index.js';

// The data calls of the batching plant pages (part 20.01 onward). What a person may do and every result come from the server; the pages never work them out.
const idem = (key = globalThis.crypto.randomUUID()) => ({ headers: { 'idempotency-key': key } });
export { fmtDate } from '../inv/api.js';
export const RMC_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
const get = async (p) => (await api.get(`/rmc${p}`)).data; const post = async (p, b, key) => (await api.post(`/rmc${p}`, b ?? {}, idem(key))).data; const patch = async (p, b, key) => (await api.patch(`/rmc${p}`, b, idem(key))).data;
export const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o ?? {})) if (v !== '' && v != null) p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ''; };
export const rmc = {
  one: (kind, id) => get(`${kind}/${id}`), make: (kind, b) => post(kind, b), edit: (kind, id, b) => patch(`${kind}/${id}`, b), act: (kind, id, action, b) => post(`${kind}/${id}/${action}`, b), history: (kind, id) => get(`${kind}/${id}/history`),
  decide: async (taskId, action, comment) => (await api.post(`/workflow/tasks/${taskId}/act`, comment ? { action, comment } : { action }, idem())).data,
  get, post, patch,
  remove: async (p) => { const res = await fetch(`/api/v1/rmc${p}`, { method: 'DELETE', headers: authHeaders() }); if (!res.ok) throw new Error(String(res.status)); return (await res.json()).data; },
  exportFile: async (path, name) => { const res = await fetch(`/api/v1/rmc${path}`, { headers: authHeaders() }); if (!res.ok) throw new Error(String(res.status)); const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url); },
};
