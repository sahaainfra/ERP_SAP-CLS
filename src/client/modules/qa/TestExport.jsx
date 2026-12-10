import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { qa } from './api.js';

export default function TestExport({ path, filename, testId, label, disabled = false, className = "btn" }) {
  const t = useT('qa');
  const common = useT('common');
  const [state, setState] = useState('idle');
  async function download() {
    setState('working');
    try {
      await qa.exportFile(typeof path === 'function' ? path() : path, filename);
      setState('ready');
    } catch {
      setState('error');
    }
  }
  return <span>
    <button className={className} type="button" disabled={disabled || state === 'working'} aria-busy={state === 'working'} onClick={download} data-testid={testId}>
      {state === 'working' ? common('working') : (label ?? t('export'))}
    </button>
    {state === 'error' && <span className="field-error" role="alert">{t('exportFailed')}</span>}
    {state === 'ready' && <span role="status">{t('tc.fileReady')}</span>}
  </span>;
}
