import { useCallback, useEffect, useState } from 'react';

export function useAuditListLocation(onNavigate) {
  const [search, setSearch] = useState(() => window.location.search);
  const params = new URLSearchParams(search);
  const number = Number(params.get('page'));
  const page = Number.isSafeInteger(number) && number > 0 ? number : 1;
  useEffect(() => {
    const restore = () => {
      setSearch(window.location.search);
      onNavigate?.();
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [onNavigate]);
  const update = useCallback((fields, push = false) => {
    const url = new URL(window.location.href);
    for (const [key, val] of Object.entries(fields)) {
      if (val === '' || (key === 'page' && val === 1)) url.searchParams.delete(key);
      else url.searchParams.set(key, val);
    }
    if (url.href === window.location.href) return;
    if (push) window.history.pushState(null, '', url);
    else window.history.replaceState(window.history.state, '', url);
    setSearch(url.search);
    onNavigate?.();
  }, [onNavigate]);
  return { page, value: (key) => params.get(key) ?? '', update,
    setPage: (next) => update({ page: next }), set: (name, next) => update({ [name]: next, page: 1 }) };
}

export function useAuditPageBounds(list, page, update) {
  const lastPage = list.isPlaceholderData ? undefined : list.data?.meta.totalPages;
  useEffect(() => {
    if (lastPage !== undefined && page > Math.max(1, lastPage)) {
      update({ page: Math.max(1, lastPage) });
    }
  }, [lastPage, page, update]);
}
