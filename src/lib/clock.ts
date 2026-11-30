/**
 * Client "now" for time-relative UI (waiting time on new requests, NFR-23 · overdue finish, NFR-20).
 * The mock layer shifts fixtures to today, so the real clock is right in the app; tests pin it to the
 * fixture anchor so the copy is deterministic.
 */
let override: (() => number) | null = null;

export function clientNow(): number {
  return override ? override() : Date.now();
}

/** Tests only: pin the client clock (null restores the real one). */
export function setClientClockForTests(now: (() => number) | null): void {
  override = now;
}
