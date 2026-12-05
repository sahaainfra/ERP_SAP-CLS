import { useEffect, useRef, useState } from 'react';
import CodeScanner from '../../platform/device/CodeScanner.jsx';
import { resolveCode } from '../../platform/device/api.js';
import { useOnline } from '../../platform/device/layout.js';
import { vibrate } from '../../platform/device/haptics.js';
import { confirmLeave } from '../../platform/forms/guard.js';
import Icon from '../../platform/design/Icon.jsx';
import { useT } from '../../platform/i18n/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

const RECENT_KEY = 'erp.scan.recent';
const readRecent = (key) => {
  try {
    const entries = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return Array.isArray(entries) ? entries.filter(entry => typeof entry?.route === 'string' && typeof entry.title === 'string') : [];
  } catch { return []; }
};
const open = (to) => {
  if (!confirmLeave()) return;
  window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

/** Scanner (Mobile): scan or type a code and be taken to the record it names (item, asset, GRN, employee badge as their parts register them). */
export default function ScannerPage({ session }) {
  const key = RECENT_KEY + '.' + JSON.stringify([session.companyId, session.user, session.roles]);
  return <ScopedScanner key={key} historyKey={key} company={session.companyId} />;
}

function ScopedScanner({ historyKey, company }) {
  const t = useT('field');
  const [state, setState] = useState({ busy: false, result: null, error: null, code: '' });
  const [recent, setRecent] = useState(() => readRecent(historyKey));
  const online = useOnline();
  const lookup = useRef(null);
  useEffect(() => {
    lookup.current = new AbortController();
    // The previous history has no owner information and cannot be assigned to a signed-in person.
    try { sessionStorage.removeItem(RECENT_KEY); } catch { /* Storage can be disabled. */ }
    return () => {
      lookup.current.abort();
      lookup.current = null;
    };
  }, []);

  const remember = (entry) => {
    const next = [entry, ...recent.filter((r) => r.route !== entry.route)].slice(0, 8);
    try { sessionStorage.setItem(historyKey, JSON.stringify(next)); } catch { /* the list lasts for this page view */ }
    setRecent(next);
  };

  const onCode = async (code) => {
    // A camera frame or photo may finish decoding after the person has left this scanner.
    if (!lookup.current) return;
    lookup.current.abort();
    const controller = new AbortController();
    lookup.current = controller;
    if (!navigator.onLine) {
      setState({ busy: false, result: null, error: { status: 0, message: t('scan.offline') }, code });
      return;
    }
    setState({ busy: true, result: null, error: null, code });
    try {
      const found = await resolveCode(code, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (found.status === 'found') {
        vibrate('success');
        remember({ title: found.title, label: found.label, route: found.route });
        setState({ busy: false, result: found, error: null, code });
        open(found.route);
      } else {
        vibrate('warning');
        setState({ busy: false, result: found, error: null, code });
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      vibrate('error');
      setState({ busy: false, result: null, error: err, code });
    }
  };

  const { busy, result, error, code } = state;
  const retryable = error && (error.status === 0 || error.status >= 500);
  return (
    <section aria-labelledby="page-title" className="scanner">
      <PageHeader id="page-title" title={t('scan.title')} subtitle={t('scan.intro')} meta={t('scan.scope', { company })} />
      <CodeScanner onCode={onCode} busy={busy} />
      {busy && <p role="status" data-testid="scan-busy">{t('scan.busy', { code })}</p>}
      {error && (
        <div className="state state-error" role="alert" data-testid="scan-error">
          <h2>{retryable ? t('scan.interrupted', { code }) : t('scan.errorTitle', { code })}</h2>
          <p>{error.message}</p>
          {retryable && <button type="button" className="btn btn-large" disabled={!online} onClick={() => onCode(code)}>{t('scan.retry')}</button>}
          {error.correlationId && <p className="muted small">{t('scan.correlation', { id: '' })}<code>{error.correlationId}</code></p>}
        </div>
      )}
      {result?.status === 'found' && <p role="status" data-testid="scan-found"><Icon name="erp.state.approved" size={16} /> {t('scan.found', { title: result.title, label: result.label })}</p>}
      {result?.status === 'ambiguous' && (
        <div role="group" aria-label={t('scan.ambiguous')} data-testid="scan-ambiguous">
          <h2>{t('scan.ambiguous')}</h2>
          <ul className="lp-list">{result.matches.map((m) => <li key={`${m.type}-${m.id}`}><button type="button" className="btn btn-large" onClick={() => { remember({ title: m.title, label: m.label, route: m.route }); open(m.route); }}>{m.title} <span className="muted small">{m.label}</span></button></li>)}</ul>
        </div>
      )}
      <h2>{t('scan.recent')}</h2>
      {recent.length === 0 ? <p className="muted" data-testid="no-scans">{t('scan.none')}</p> : (
        <ul className="lp-list" aria-label={t('scan.recentAria')}>
          {recent.map((r) => <li key={r.route}><button type="button" className="btn" onClick={() => open(r.route)}>{r.title}</button> <span className="muted small">{r.label}</span></li>)}
        </ul>
      )}
    </section>
  );
}
