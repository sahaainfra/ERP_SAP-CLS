import { useEffect, useState } from 'react';

// Shell breakpoints are independent of the device layouts used by individual pages.
export function useShellWidth(min) {
  const query = '(min-width: ' + min + 'px)';
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [query]);
  return matches;
}
