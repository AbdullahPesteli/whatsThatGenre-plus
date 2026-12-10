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
 *
 * 2.97 — a reserved slot is a PLAN, the start is the FACT (hakem 2.96 #1: the
 * shipped 1000 ms gap still measured 999 ms). A `setTimeout` that wakes half a
 * millisecond early makes the caller start before its slot, and the next
 * caller inherits the shortened gap. Two changes, both cheap:
 *
 *   1. the planned gap carries `MB_GAP_SLACK_MS` on top of the published
 *      second, so timer jitter can never eat into the contract;
 *   2. every caller reports its real start (`noteMbStart`) and the next grant
 *      is measured from that fact as well — a caller that wakes up late no
 *      longer lets the following request overtake it.
 */
export const MB_MIN_GAP_MS = 1000;
/** Reserve on top of the published gap against timer-wake jitter (2.97). */
export const MB_GAP_SLACK_MS = 50;
/** The gap the gate actually books between two planned starts. */
export const MB_SLOT_GAP_MS = MB_MIN_GAP_MS + MB_GAP_SLACK_MS;
/** MusicBrainz's own published limit: 1 request/second, 60/minute per IP. */
const MB_MAX_PER_MINUTE = 60;

/** Start times of the last `MB_MAX_PER_MINUTE` grants (the minute window). */
let starts: number[] = [];
/** The latest moment a request really went out (2.97). */
let lastActualStart: number | undefined;

/** Test hook: forget every granted slot. */
export function resetMbGate(): void {
  starts = [];
  lastActualStart = undefined;
}

/**
 * Reserve the next MusicBrainz start slot and return how long the caller must
 * wait (ms). Concurrent callers each get their own, ordered slot.
 */
export function reserveMbStart(now: number): number {
  const last = starts[starts.length - 1];
  let at = last === undefined ? now : Math.max(now, last + MB_SLOT_GAP_MS);
  if (lastActualStart !== undefined)
    at = Math.max(at, lastActualStart + MB_MIN_GAP_MS);
  if (starts.length >= MB_MAX_PER_MINUTE) {
    const nth = starts[starts.length - MB_MAX_PER_MINUTE];
    at = Math.max(at, nth + 60_000);
  }
  starts.push(at);
  if (starts.length > MB_MAX_PER_MINUTE)
    starts.splice(0, starts.length - MB_MAX_PER_MINUTE);
  return Math.max(0, at - now);
}

/** 2.97 — call the moment the request actually goes out. */
export function noteMbStart(now: number): void {
  if (lastActualStart === undefined || now > lastActualStart)
    lastActualStart = now;
}

/**
 * Reserve, then wait the granted delay with the caller's own sleep, then make
 * sure no *real* start is closer than the published gap (2.97): a caller whose
 * timer woke early waits the remainder instead of shortening the second.
 */
export async function awaitMbStart(
  now: () => number,
  sleep: (ms: number) => Promise<void>,
): Promise<void> {
  const wait = reserveMbStart(now());
  if (wait > 0) await sleep(wait);
  // Bounded: each pass waits for an actual start that already happened.
  for (let guard = 0; guard < 8; guard++) {
    if (lastActualStart === undefined) break;
    const left = lastActualStart + MB_MIN_GAP_MS - now();
    if (left <= 0) break;
    await sleep(left);
  }
  noteMbStart(now());
}
