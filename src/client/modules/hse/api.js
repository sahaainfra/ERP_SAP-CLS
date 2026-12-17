import { api, authHeaders } from '../../platform/api/index.js';

// The data calls of the HSE pages (part 19.01 onward). What a person may do and every result come from the server; the pages never work them out.
const idem = (key = globalThis.crypto.randomUUID()) => ({ headers: { 'idempotency-key': key } });
export { fmtDate } from '../inv/api.js';
export const HSE_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', RETURNED: 'RETURNED', APPROVED: 'APPROVED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
export const RISK_TONE = { LOW: 'APPROVED', MEDIUM: 'IN_REVIEW', HIGH: 'RETURNED', EXTREME: 'REJECTED' };
const get = async (p) => (await api.get(`/hse${p}`)).data; const post = async (p, b, key) => (await api.post(`/hse${p}`, b ?? {}, idem(key))).data; const patch = async (p, b, key) => (await api.patch(`/hse${p}`, b, idem(key))).data;
export const qs = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o ?? {})) if (v !== '' && v != null) p.set(k, String(v)); const s = p.toString(); return s ? `?${s}` : ''; };
export const hse = {
  one: (kind, id) => get(`${kind}/${id}`), make: (kind, b, key) => post(kind, b, key), edit: (kind, id, b) => patch(`${kind}/${id}`, b), act: (kind, id, action, b) => post(`${kind}/${id}/${action}`, b), history: (kind, id) => get(`${kind}/${id}/history`),
  decide: async (taskId, action, comment, key) => (await api.post(`/workflow/tasks/${taskId}/act`, comment ? { action, comment } : { action }, idem(key))).data,
  get, post, patch,
  exportFile: async (path, name) => {
    const res = await fetch(`/api/v1/hse${path}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(String(res.status));
    const url = URL.createObjectURL(await res.blob());
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
    } finally {
      // As in the Excel exporter, let the browser consume the URL after the click returns.
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
  },
};
