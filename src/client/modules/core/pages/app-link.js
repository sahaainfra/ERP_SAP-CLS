// Router links can come from server data. Use the same local path for
// browser navigation (including opening a new tab) and history.pushState.
export function appLinkPath(to, current) {
  if (typeof to !== 'string' || !to.trim()) return null;
  try {
    const url = new URL(to, current);
    if (url.origin !== current.origin || !['https:', 'http:'].includes(url.protocol)) return null;
    // A double slash would become a network-path reference after removing the origin.
    if (url.username || url.password || url.pathname.startsWith('//')) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}
