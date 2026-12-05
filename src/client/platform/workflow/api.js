import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/index.js';

// Data hooks of the workflow engine (part 04.01).
const unwrap = async (p) => (await p).data;
const idem = (key) => ({ headers: { 'idempotency-key': key ?? globalThis.crypto.randomUUID() } });
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString();
const KEY = ['workflow'];
const W = '/workflow';

export const useDefinitions = (filters) => useQuery({ queryKey: [...KEY, 'definitions', filters], queryFn: () => unwrap(api.get(`${W}/definitions?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev });
export const useDefinition = (id) => useQuery({ queryKey: [...KEY, 'definition', id], queryFn: () => unwrap(api.get(`${W}/definitions/${id}`)), enabled: Boolean(id), retry: false });
export const useDefinitionOptions = () => useQuery({ queryKey: [...KEY, 'options'], queryFn: () => unwrap(api.get(`${W}/definitions/options`)), retry: false, staleTime: 60_000 });
export const useCompare = (a, b) => useQuery({ queryKey: [...KEY, 'compare', a, b], queryFn: () => unwrap(api.get(`${W}/definitions/${a}/compare/${b}`)), enabled: Boolean(a && b && a !== b), retry: false });
export const useDocTypes = () => useQuery({ queryKey: [...KEY, 'doc-types'], queryFn: () => unwrap(api.get(`${W}/doc-types`)), retry: false, staleTime: 60_000 });
export const useInstance = (id, scope) => useQuery({ queryKey: [...KEY, 'instance', id, scope], queryFn: () => unwrap(api.get(`${W}/instances/${id}`)), enabled: Boolean(id), retry: false });
export const useInstances = (filters) => useQuery({ queryKey: [...KEY, 'instances', filters], queryFn: () => unwrap(api.get(`${W}/instances?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev });
export const useMonitor = (filters) => useQuery({ queryKey: [...KEY, 'monitor', filters], queryFn: () => unwrap(api.get(`${W}/monitor?${qs(filters)}`)), retry: false });
export const useTasks = (mine) => useQuery({ queryKey: [...KEY, 'tasks', mine], queryFn: () => unwrap(api.get(`${W}/tasks?mine=${mine}&limit=50`)), retry: false });
export const findDocument = (docType, docId) => unwrap(api.get(`${W}/documents/${encodeURIComponent(docType)}/${encodeURIComponent(docId)}`));
export const monitorUrl = (format, filters) => `/api/v1${W}/monitor?${qs({ ...filters, format })}`;

const useWrite = (fn, extraKeys = []) => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); for (const k of extraKeys) qc.invalidateQueries({ queryKey: k }); } });
};
export const useDraftFrom = () => useWrite(({ docType, key }) => unwrap(api.post(`${W}/definitions/draft`, { docType }, { headers: { 'idempotency-key': key } })));
export const useSaveDefinition = () => useWrite(({ id, definition, version }) => unwrap(api.put(`${W}/definitions/${id}`, { definition, version }, idem())));
export const useDeleteDefinition = () => useWrite((id) => unwrap(api.delete(`${W}/definitions/${id}`, idem())));
export const useActivate = () => useWrite((id) => unwrap(api.post(`${W}/definitions/${id}/activate`, {}, idem())));
export const useAct = () => useWrite(({ taskId, ...body }) => unwrap(api.post(`${W}/tasks/${taskId}/act`, body, idem())), [['eng']]);
export const useAssign = () => useWrite(({ taskId, ...body }) => unwrap(api.post(`${W}/tasks/${taskId}/assign`, body, idem())));
export const useInstanceAction = () => useWrite(({ id, action, ...body }) => unwrap(api.post(`${W}/instances/${id}/${action}`, body, idem())), [['eng']]);

// The sample document type (module eng): the reference for how a module uses the engine.
const E = '/eng/sample-docs';
export const useSampleDocs = (filters) => useQuery({ queryKey: ['eng', 'sample-docs', filters], queryFn: () => unwrap(api.get(`${E}?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev });
export const useSampleDoc = (id) => useQuery({ queryKey: ['eng', 'sample-doc', id], queryFn: () => unwrap(api.get(`${E}/${id}`)), enabled: Boolean(id), retry: false });
const useEng = (fn) => {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ['eng'] }); qc.invalidateQueries({ queryKey: KEY }); } });
};
// `key` (optional): the page keeps one idempotency key for an attempt, so pressing the button again after a lost answer gets the first answer back instead of a second document
export const useCreateSampleDoc = () => useEng(({ key, ...body }) => unwrap(api.post(E, body, idem(key))));
export const useUpdateSampleDoc = () => useEng(({ id, key, ...body }) => unwrap(api.put(`${E}/${id}`, body, idem(key))));
export const useSubmitSampleDoc = () => useEng(({ id, key, ...body }) => unwrap(api.post(`${E}/${id}/submit`, body, idem(key))));
export const useAmendSampleDoc = () => useEng((arg) => { const { id, key } = typeof arg === 'object' ? arg : { id: arg }; return unwrap(api.post(`${E}/${id}/amend`, {}, idem(key))); });

// Part 04.02: the approval matrix, authority limits, delegations, escalation paths and SLA settings.
export const useMatrixList = (filters) => useQuery({ queryKey: [...KEY, 'matrix', 'list', filters], queryFn: () => unwrap(api.get(`${W}/matrix?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev });
export const useMatrix = (id) => useQuery({ queryKey: [...KEY, 'matrix', 'one', id], queryFn: () => unwrap(api.get(`${W}/matrix/${id}`)), enabled: Boolean(id), retry: false });
export const useMatrixCompare = (a, b) => useQuery({ queryKey: [...KEY, 'matrix', 'compare', a, b], queryFn: () => unwrap(api.get(`${W}/matrix/${a}/compare/${b}`)), enabled: Boolean(a && b && a !== b), retry: false });
export const useMatrixHistory = (docType) => useQuery({ queryKey: [...KEY, 'matrix', 'history', docType], queryFn: () => unwrap(api.get(`${W}/matrix/history/${encodeURIComponent(docType)}`)), enabled: Boolean(docType), retry: false });
export const useCreateMatrix = () => useWrite(({ key, ...body }) => unwrap(api.post(`${W}/matrix`, body, key ? { headers: { 'idempotency-key': key } } : idem())));
export const useSaveMatrix = () => useWrite(({ id, ...body }) => unwrap(api.put(`${W}/matrix/${id}`, body, idem())));
export const useDeleteMatrix = () => useWrite((id) => unwrap(api.delete(`${W}/matrix/${id}`, idem())));
export const useActivateMatrix = () => useWrite(({ id, effectiveFrom }) => unwrap(api.post(`${W}/matrix/${id}/activate`, { effectiveFrom }, idem())));
export const validateMatrix = (id) => unwrap(api.post(`${W}/matrix/${id}/validate`, {}));
export const simulate = (body) => unwrap(api.post(`${W}/matrix/simulate`, body));
export const useLimits = () => useQuery({ queryKey: [...KEY, 'limits'], queryFn: () => unwrap(api.get(`${W}/authority-limits`)), retry: false });
export const useLimitHistory = (filters) => useQuery({ queryKey: [...KEY, 'limits', 'history', filters], queryFn: () => unwrap(api.get(`${W}/authority-limits/history?${qs(filters)}`)), retry: false });
export const useProposeLimits = () => useWrite((body) => unwrap(api.post(`${W}/authority-limits/changes`, body, idem())));
export const useDelegations = (filters) => useQuery({ queryKey: [...KEY, 'delegations', filters], queryFn: () => unwrap(api.get(`${W}/delegations?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev });
export const useCreateDelegation = () => useWrite(({ key, ...body }) => unwrap(api.post(`${W}/delegations`, body, key ? { headers: { 'idempotency-key': key } } : idem())));
export const useRevokeDelegation = () => useWrite(({ id, reason }) => unwrap(api.post(`${W}/delegations/${id}/revoke`, { reason }, idem())));
export const usePaths = () => useQuery({ queryKey: [...KEY, 'paths'], queryFn: () => unwrap(api.get(`${W}/escalation-paths`)), retry: false });
export const useSla = () => useQuery({ queryKey: [...KEY, 'sla'], queryFn: () => unwrap(api.get(`${W}/sla-settings`)), retry: false });
// A retry after a lost response must refer to the same pending approval.
function useSettingsProposal(endpoint) {
  const previous = useRef(null);
  return useWrite(async body => {
    const payload = JSON.stringify(body);
    if (previous.current?.payload !== payload) previous.current = { payload, options: idem() };
    const result = await unwrap(api.post(endpoint, body, previous.current.options));
    previous.current = null;
    return result;
  });
}
export const useProposePath = () => useSettingsProposal(`${W}/escalation-paths/changes`);
export const useProposeSla = () => useSettingsProposal(`${W}/sla-settings/changes`);

// Part 04.03: the approval inbox, the evidence panel, bulk approval, secure links, approval policies.
export const useInbox = (filters, scope) => useQuery({ queryKey: [...KEY, 'inbox', filters, scope], queryFn: () => unwrap(api.get(`${W}/inbox?${qs(filters)}`)), retry: false, placeholderData: (prev) => prev, refetchInterval: 60_000 });
export const useInboxCounts = () => useQuery({ queryKey: [...KEY, 'inbox', 'counts'], queryFn: () => unwrap(api.get(`${W}/inbox/counts`)), retry: false });
export const useSubmissions = (filters, scope) => useQuery({ queryKey: [...KEY, 'submissions', filters, scope], queryFn: () => unwrap(api.get(`${W}/inbox/submissions?${qs(filters)}`)), retry: false });
export const useEvidence = (taskId, scope) => useQuery({ queryKey: [...KEY, 'evidence', taskId, scope], queryFn: () => unwrap(api.get(`${W}/tasks/${taskId}/evidence`)), enabled: Boolean(taskId), retry: false });
export const useBulkAct = () => useWrite((body) => unwrap(api.post(`${W}/tasks/bulk-act`, body, idem())), [['eng']]);
export const useIssueLink = () => useWrite((taskId) => unwrap(api.post(`${W}/tasks/${taskId}/links`, {}, idem())));
export const peekLink = (token) => unwrap(api.get(`${W}/links/${encodeURIComponent(token)}`));
export const decideLink = (token, body) => unwrap(api.post(`${W}/links/${encodeURIComponent(token)}/decide`, body));
export const confirmLink = (token, body) => unwrap(api.post(`${W}/links/${encodeURIComponent(token)}/confirm`, body, idem()));
export const usePolicies = () => useQuery({ queryKey: [...KEY, 'policies'], queryFn: () => unwrap(api.get(`${W}/approval-policies`)), retry: false });
export const useProposePolicies = () => useSettingsProposal(`${W}/approval-policies/changes`);
