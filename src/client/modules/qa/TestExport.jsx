import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { qa } from './api.js';

export default function TestExport({ path, filename, testId }) {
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
    <button className="btn" type="button" disabled={state === 'working'} aria-busy={state === 'working'} onClick={download} data-testid={testId}>
      {state === 'working' ? common('working') : t('export')}
    </button>
    {state === 'error' && <span className="field-error" role="alert">{t('exportFailed')}</span>}
    {state === 'ready' && <span role="status">{t('tc.fileReady')}</span>}
  </span>;
}
