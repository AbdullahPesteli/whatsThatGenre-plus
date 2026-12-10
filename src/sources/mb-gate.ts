/**
 * 2.96 — ONE request-start limiter for musicbrainz.org.
 *
 * Live defect (#1, hakem 2.95): the shared «1 request/second/host» contract was
 * closed inside each queue, never end to end. The consensus vote read through
 * `genre-info.ts`'s per-host queue (1 s), the ladder's recording step and the
 * TÜR column's artist step through `budget.ts` (a *separate* slot list per
 * context: `MusicBrainz` and `MusicBrainz:panel`), and the identity/family
 * reads through the panel context. Measured on base `d44371c`: two vote reads
 * 1002 ms apart, but a `queuedJson` (artist) + `fetchJson` (track) pair started
 * 0 ms apart. MusicBrainz asks for one request per second per IP, so every
 * caller has to queue on the same counter.
 *
 * The reservation is synchronous (call order = slot order) and only covers the
 * request *start*: what the caller does with the slot (429 backoff, abort,
 * timeout) stays each caller's own business.
 */
export const MB_MIN_GAP_MS = 1000;
/** MusicBrainz's own published limit: 1 request/second, 60/minute per IP. */
const MB_MAX_PER_MINUTE = 60;

/** Start times of the last `MB_MAX_PER_MINUTE` grants (the minute window). */
let starts: number[] = [];

/** Test hook: forget every granted slot. */
export function resetMbGate(): void {
  starts = [];
}

/**
 * Reserve the next MusicBrainz start slot and return how long the caller must
 * wait (ms). Concurrent callers each get their own, ordered slot.
 */
export function reserveMbStart(now: number): number {
  const last = starts[starts.length - 1];
  let at = last === undefined ? now : Math.max(now, last + MB_MIN_GAP_MS);
  if (starts.length >= MB_MAX_PER_MINUTE) {
    const nth = starts[starts.length - MB_MAX_PER_MINUTE];
    at = Math.max(at, nth + 60_000);
  }
  starts.push(at);
  if (starts.length > MB_MAX_PER_MINUTE)
    starts.splice(0, starts.length - MB_MAX_PER_MINUTE);
  return Math.max(0, at - now);
}

/** Reserve, then wait the granted delay with the caller's own sleep. */
export async function awaitMbStart(
  now: () => number,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  const wait = reserveMbStart(now());
  if (wait > 0) await sleep(wait);
}
