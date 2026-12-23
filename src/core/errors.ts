/** Dexie wraps the browser's quota error, sometimes one level down. */
export function errorText(e: unknown): string {
  for (let x = e as { name?: string; inner?: unknown } | undefined, depth = 0; x && depth < 4; x = x.inner as typeof x, depth++) {
    if (x.name === 'QuotaExceededError') return 'Storage is full, so nothing was saved. Free some disk space, then try again.';
  }
  return e instanceof Error && e.message ? e.message : 'Something went wrong';
}
