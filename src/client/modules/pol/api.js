import { api } from '../../platform/api/index.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { authHeaders } from '../../platform/api/index.js';

// The data calls of the policy pages (part 05.05).
// a page that may send the same request again (a lost answer, a second press) passes its own key, so the server answers it once
const idem = (key) => ({ headers: { 'idempotency-key': key || globalThis.crypto.randomUUID() } });
const q = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== '' && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
export const CATEGORIES = [['HR', 'HR'], ['FINANCE', 'Finance'], ['PROCUREMENT', 'Procurement'], ['HSE', 'HSE'], ['QUALITY', 'Quality'], ['IT', 'IT'], ['CONDUCT', 'Code of conduct'], ['OTHER', 'Other']];
export const STATUS = { DRAFT: ['DRAFT', 'Draft'], IN_APPROVAL: ['IN_REVIEW', 'In approval'], REJECTED: ['REJECTED', 'Rejected'], PUBLISHED: ['IN_REVIEW', 'Published, not yet in force'], ACTIVE: ['COMPLETED', 'Active'], UNDER_REVISION: ['IN_REVIEW', 'Under revision'], SUPERSEDED: ['DRAFT', 'Superseded'], ARCHIVED: ['DRAFT', 'Archived'] };
export const pol = {
  list: async (f) => (await api.get(`/pol/policies?${q(f)}`)).data,
  get: async (id) => (await api.get(`/pol/policies/${id}`)).data,
  create: async (b, key) => (await api.post('/pol/policies', b, idem(key))).data,
  update: async (vid, b, key) => (await api.put(`/pol/versions/${vid}`, b, idem(key))).data,
  revise: async (id, key) => (await api.post(`/pol/policies/${id}/versions`, {}, idem(key))).data,
  submit: async (vid, comment, key) => (await api.post(`/pol/versions/${vid}/submit`, comment ? { comment } : {}, idem(key))).data,
  compare: async (id, from, to) => (await api.get(`/pol/policies/${id}/compare?from=${from}&to=${to}`)).data,
  archive: async (id, reason, key) => (await api.post(`/pol/policies/${id}/archive`, { reason }, idem(key))).data,
  preview: async (applicability) => (await api.post('/pol/policies/preview', { applicability })).data,
  acks: async (id, f = {}) => (await api.get(`/pol/policies/${id}/acknowledgements?${q(f)}`)).data,
  my: async () => (await api.get('/pol/my')).data,
  read: async (vid) => (await api.post(`/pol/versions/${vid}/read`, {})).data,
  acknowledge: async (versionId, answers, key) => (await api.post('/pol/acknowledge', { versionId, answers }, idem(key))).data,
  requirements: async (versionId) => (await api.get(`/pol/requirements?${q({ versionId })}`)).data,
  addRequirement: async (b, key) => (await api.post('/pol/requirements', b, idem(key))).data,
  removeRequirement: async (id) => (await api.delete(`/pol/requirements/${id}`, idem())).data,
  convert: async (id, key) => (await api.post(`/pol/requirements/${id}/convert`, {}, idem(key))).data,
  drafts: async (f) => (await api.get(`/pol/drafts?${q(f)}`)).data,
  dismiss: async (id, reason, key) => (await api.post(`/pol/requirements/${id}/dismiss`, { reason }, idem(key))).data,
  upload: (file, versionId) => uploadFile(file, { transport: browserTransport(authHeaders), entity: 'pol_version', entityId: versionId }),
};
/** A file the server makes (CSV): a failure says why instead of saving the error as the file. */
export async function download(path, name, fallback) {
  const res = await fetch(path, { headers: authHeaders() });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? fallback);
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
/** One idempotency key per request body, for as long as the body does not change. */
export const keyMaker = () => { let last = { body: '', key: '' }; return (body) => { if (last.body !== body) last = { body, key: globalThis.crypto.randomUUID() }; return last.key; }; };

