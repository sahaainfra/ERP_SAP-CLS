import { api } from '../../platform/api/index.js';

// The data calls of the project budget pages (part 12.01).
const idem = () => ({ headers: { 'idempotency-key': globalThis.crypto.randomUUID() } });
export const STATUS_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
export const KINDS = ['DIRECT', 'OVERHEAD', 'CONTINGENCY', 'RESERVE'];
export const TYPES = ['MATERIAL', 'LABOUR', 'EQUIPMENT', 'TRANSPORT', 'SUBCONTRACT', 'OTHER'];
export const DIMENSIONS = ['wbs', 'cost_head', 'resource', 'work_package', 'control_account'];
export const PROFILES = ['SCURVE', 'LINEAR', 'FRONT', 'BACK'];
export const inr = (v) => (v == null || v === '' ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export const CHANGE_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
export const CHANGE_TYPES = ['REVISION', 'TRANSFER', 'DRAWDOWN'];
export const REASONS = { REVISION: ['RATE_ESCALATION', 'SCOPE_CHANGE', 'RE_ESTIMATE', 'VARIATION'], TRANSFER: ['TRANSFER'], DRAWDOWN: ['RISK_REALISED'], VARIATION: ['VARIATION'] };
export const bc = {
  options: async (projectId) => (await api.get(`/bud/change-options?projectId=${projectId}`)).data,
  preview: async (b) => (await api.post('/bud/changes/preview', b)).data,
  create: async (b) => (await api.post('/bud/changes', b, idem())).data,
  get: async (id) => (await api.get(`/bud/changes/${id}`)).data,
  update: async (id, b) => (await api.patch(`/bud/changes/${id}`, b, idem())).data,
  remove: async (id) => (await api.delete(`/bud/changes/${id}`)).data,
  act: async (id, action, b = {}) => (await api.post(`/bud/changes/${id}/${action}`, b, idem())).data,
  history: async (id) => (await api.get(`/bud/changes/${id}/history`)).data,
  compare: async (q) => (await api.get(`/bud/compare?${q}`)).data,
};
export const CHECK_TONE = { OK: 'APPROVED', WARNING: 'AT_RISK', BLOCK: 'REJECTED' };
export const CFG_TONE = { PENDING: 'IN_REVIEW', ACTIVE: 'ACTIVE', SUPERSEDED: 'CANCELLED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
export const STAGES = ['PR', 'PO', 'WO', 'OTHER'];
export const lg = {
  report: async (projectId, by) => (await api.get(`/bud/ledger?projectId=${projectId}&by=${by}`)).data,
  documents: async (q) => (await api.get(`/bud/ledger/documents?${q}`)).data,
  availability: async (q) => (await api.get(`/bud/availability?${q}`)).data,
  check: async (b) => (await api.post('/bud/check', b)).data,
  config: async () => (await api.get('/bud/check-config')).data,
  propose: async (b) => (await api.post('/bud/check-config', b, idem())).data,
  cancelConfig: async (id, reason) => (await api.post(`/bud/check-config/${id}/cancel`, { reason }, idem())).data,
  configHistory: async (id) => (await api.get(`/bud/check-config/${id}/history`)).data,
};
// PACK-69 (ff.bud.pack69): budget control per cost code and its alerts
export const cc = {
  view: async (projectId) => (await api.get(`/bud/cost-control?projectId=${projectId}`)).data,
  alerts: async (projectId) => (await api.get(`/bud/cost-alerts?projectId=${projectId}`)).data,
  acknowledge: async (id, b) => (await api.post(`/bud/cost-alerts/${id}/acknowledge`, b, idem())).data,
};
/** P356-P367: a file of the budget API (a print or an export) fetched with what went wrong said in the person's language and a reference for support; `open` shows it in a new tab. */
export async function fetchBudFile(path, { open = false, name = 'download', t }) {
  const { ApiError, authHeaders } = await import('../../platform/api/index.js');
  const win = open ? window.open('', '_blank') : null;
  let res;
  try { res = await fetch(`/api/v1/bud${path}`, { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } }); } catch { win?.close(); throw new ApiError({ status: 0, code: 'OFFLINE', message: t('cls.offline') }); }
  if (!res.ok) { win?.close(); const e = await res.json().catch(() => null); throw new ApiError({ status: res.status, code: e?.error?.code ?? 'ERROR', message: e?.error?.message ?? t('cls.answered', { status: res.status }), correlationId: e?.error?.correlationId ?? null }); }
  const url = URL.createObjectURL(await res.blob());
  if (win) { win.location.href = url; return null; }
  const file = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? name;
  Object.assign(document.createElement('a'), { href: url, download: file }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return file;
}
export async function download(path, name) {
  const { authHeaders } = await import('../../platform/api/index.js');
  const res = await fetch(`/api/v1/bud${path}`, { headers: authHeaders() }); if (!res.ok) throw new Error(String(res.status));
  const url = URL.createObjectURL(await res.blob()); const a = document.createElement('a'); a.href = url; a.download = name; a.click();
}
export const bd = {
  projects: async () => (await api.get('/bud/project-options')).data,
  preview: async (projectId) => (await api.get(`/bud/generate/preview?projectId=${projectId}`)).data,
  previewWith: async (b) => (await api.post('/bud/generate/preview', b)).data,
  generate: async (b) => (await api.post('/bud/generate', b, idem())).data,
  create: async (b) => (await api.post('/bud/budgets', b, idem())).data,
  get: async (id) => (await api.get(`/bud/budgets/${id}`)).data,
  update: async (id, b) => (await api.patch(`/bud/budgets/${id}`, b, idem())).data,
  remove: async (id) => (await api.delete(`/bud/budgets/${id}`)).data,
  act: async (id, action, b = {}) => (await api.post(`/bud/budgets/${id}/${action}`, b, idem())).data,
  views: async (id, by) => (await api.get(`/bud/budgets/${id}/views?by=${by}`)).data,
  margin: async (id) => (await api.get(`/bud/budgets/${id}/margin`)).data,
  history: async (id) => (await api.get(`/bud/budgets/${id}/history`)).data,
  phasing: async (id) => (await api.get(`/bud/budgets/${id}/phasing`)).data,
  phase: async (id, b) => (await api.post(`/bud/budgets/${id}/phasing/generate`, b, idem())).data,
  addLine: async (id, b) => (await api.post(`/bud/budgets/${id}/lines`, b, idem())).data,
  updateLine: async (lineId, b) => (await api.patch(`/bud/lines/${lineId}`, b, idem())).data,
  removeLine: async (lineId, reason) => (await api.delete(`/bud/lines/${lineId}?reason=${encodeURIComponent(reason)}`)).data,
  wbs: async (projectId) => (await api.get(`/bud/structure-options?projectId=${projectId}`)).data,
};
export async function openPrint(path, name) {
  const { authHeaders } = await import('../../platform/api/index.js');
  const w = window.open('', '_blank');
  try { const res = await fetch(`/api/v1/bud${path}`, { headers: authHeaders() }); if (!res.ok) throw new Error(String(res.status)); const url = URL.createObjectURL(await res.blob()); if (w) w.location.href = url; else { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); } } catch (e) { if (w) w.close(); throw e; }
}

export const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

// Part 12.04: department budgets, the report against actual, the allocation rules and runs.
export const DEPT_TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', APPROVED: 'APPROVED', RETURNED: 'RETURNED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED', SUPERSEDED: 'CANCELLED' };
export const RULE_TONE = { DRAFT: 'DRAFT', ACTIVE: 'ACTIVE', SUPERSEDED: 'CANCELLED', CANCELLED: 'CANCELLED' };
export const RUN_TONE = { POSTED: 'APPROVED', REVERSED: 'CANCELLED' };
export const BASES = ['REVENUE', 'DIRECT_COST', 'FIXED_PCT'];
export const SPREADS = ['LINEAR', 'SCURVE', 'FRONT', 'BACK'];
export const dp = {
  options: async () => (await api.get('/bud/dept-options')).data,
  spread: async (b) => (await api.post('/bud/dept-budgets/spread', b)).data,
  create: async (b) => (await api.post('/bud/dept-budgets', b, idem())).data,
  get: async (id) => (await api.get(`/bud/dept-budgets/${id}`)).data,
  update: async (id, b) => (await api.patch(`/bud/dept-budgets/${id}`, b, idem())).data,
  remove: async (id) => (await api.delete(`/bud/dept-budgets/${id}`)).data,
  act: async (id, action, b = {}) => (await api.post(`/bud/dept-budgets/${id}/${action}`, b, idem())).data,
  history: async (id) => (await api.get(`/bud/dept-budgets/${id}/history`)).data,
  compare: async (id, withId) => (await api.get(`/bud/dept-budgets/${id}/compare${withId ? `?with=${withId}` : ''}`)).data,
  report: async (q) => (await api.get(`/bud/dept-report?${q}`)).data,
  docs: async (q) => (await api.get(`/bud/dept-report/documents?${q}`)).data,
};
export const al = {
  rules: async (q = '') => (await api.get(`/bud/alloc-rules${q}`)).data,
  createRule: async (b) => (await api.post('/bud/alloc-rules', b, idem())).data,
  activate: async (id) => (await api.post(`/bud/alloc-rules/${id}/activate`, {}, idem())).data,
  cancelRule: async (id, reason) => (await api.post(`/bud/alloc-rules/${id}/cancel`, { reason }, idem())).data,
  ruleHistory: async (id) => (await api.get(`/bud/alloc-rules/${id}/history`)).data,
  preview: async (b) => (await api.post('/bud/alloc/preview', b)).data,
  post: async (b) => (await api.post('/bud/alloc/runs', b, idem())).data,
  runs: async (q = '') => (await api.get(`/bud/alloc/runs${q}`)).data,
  reverse: async (id, reason) => (await api.post(`/bud/alloc/runs/${id}/reverse`, { reason }, idem())).data,
};
