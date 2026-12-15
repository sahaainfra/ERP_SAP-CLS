import { useEffect, useMemo, useState } from 'react';
import { useLang, useT } from '../../platform/i18n/index.js';

// Display only. Keep ticks local so they never refresh a camera, form or punch.
export default function GateClock({ children }) {
  const lang = useLang();
  const t = useT('hr');
  const [now, setNow] = useState(() => new Date());
  const clock = useMemo(() => new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }), [lang]);
  useEffect(() => {
    let timer;
    function tick() {
      const date = new Date();
      setNow(date);
      clearTimeout(timer);
      timer = setTimeout(tick, 60000 - date.getTime() % 60000);
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return (
    <div className="att-clock">
      <time dateTime={now.toISOString()}>{clock.format(now)} <small>{t('gate.ist')}</small></time>
      <strong role="status">{children}</strong>
    </div>
  );
}
