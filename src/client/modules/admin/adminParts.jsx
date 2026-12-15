import './admin.css';
// Shared by the admin consoles (P738–P740): the parts of the AI pages (one action with the shared runner and its field messages, a file made on
// the server with its outcome, tab panels and the error summary), so the three consoles check, say and recover the same way.
export { ExportOutcome, FormErrors, Scroll, Tabs, check, onFields, summary, useAiAct as useAdmAct, useExport } from '../ai/aiParts.jsx';
