/** A late response must never replace the state of a newer request. */
export function createLatestRequest() {
  let revision = 0;
  return {
    begin() { const current = ++revision; return () => current === revision; },
    invalidate() { revision++; },
  };
}
