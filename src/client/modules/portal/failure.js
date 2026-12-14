// P768: how the portal and its workspaces say a request that failed. A request that never reached the server, or that the server could not
// answer (5xx), is said in the portal's words; too many attempts (429) is said as such, to wait and try again; any other answer is the server's own.
// A session the server no longer knows (401) is not said here: the portal returns to signing in (Portal's sessionEnded).

/** The request could not be made, or the server could not answer it: nothing about the request is known. */
export const unreachable = (err) => !err?.status || err.status >= 500;
/** Unreachable, or turned away for too many attempts: worth trying again as it is. */
export const passing = (err) => unreachable(err) || err.status === 429;

export function portalFailure(err, t) {
  if (err?.status === 429) return { status: 429, message: t('Too many attempts came from your connection. Wait a minute, then try again.'), correlationId: err.correlationId };
  if (unreachable(err)) return { message: t('Could not reach the portal. Check your connection and try again.'), correlationId: err?.correlationId };
  return err;
}
