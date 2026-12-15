import { useT } from '../i18n/index.js';
import { useEffect, useState } from 'react';

// Keep an open report current across Indian midnight and the greeting boundaries.
export function useDashboardClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer;
    function sync() {
      const time = Date.now();
      setNow(time);
      clearTimeout(timer);
      timer = setTimeout(sync, 3_600_000 - ((time + 1_800_000) % 3_600_000));
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return now;
}

/** The greeting of the hour in India: morning to noon, afternoon to five, then evening. */
export function useGreeting(name, now) {
  const t = useT('field');
  const h = (now.getUTCHours() + 5 + Math.floor((now.getUTCMinutes() + 30) / 60)) % 24;
  return h < 12 ? t('greet.morning', { name }) : h < 17 ? t('greet.afternoon', { name }) : t('greet.evening', { name });
}
