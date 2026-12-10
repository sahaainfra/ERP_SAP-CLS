import { useState } from 'react';
import { useT } from '../../platform/i18n/index.js';
import { hse } from './api.js';

export default function HseDownload({ getPath, filename, label, testId }) {
  const t = useT('hse');
  const common = useT('common');
  const [state, setState] = useState('idle');
  async function download() {
    setState('working');
    try {
      await hse.exportFile(getPath(), filename);
      setState('idle');
    } catch {
      setState('error');
    }
  }
  return <span><button type="button" className="btn" data-testid={testId} aria-busy={state === 'working'} disabled={state === 'working'} onClick={download}>
    {state === 'working' ? common('working') : label}
  </button>{state === 'error' && <span className="field-error" role="alert">{t('exportFailed')}</span>}</span>;
}
