/**
 * 2.97.3 — «this recording has no genre» is a verdict ABOUT THE RECORDING, so
 * it may only be remembered when EVERY REQUEST of this search ended with a
 * definite answer.
 *
 * Live defect (hakem 2.97.2, third time the same rule broke on an edge case):
 * a skipped track aborts its lookup; a stage budget cuts a slow request; a
 * provider 404s once and then goes silent. Each of those produced the same
 * `undefined` as «everybody answered and nobody knows it», and a 15-minute
 * negative record was written. Coming back to the recording inside those 15
 * minutes asked nobody — the row stayed blank.
 *
 * 2.97.1/2.97.2 tried to model the wire as a set of *providers*: hosts that had
 * answered, hosts that had a gap. That model is what kept leaking — one 404
 * from MusicBrainz marked the host «answered», so the very next cut-off request
 * to the same host stopped counting as a gap, and the half-finished search
 * looked like a definite «nobody knows this recording».
 *
 * 2.97.3 — Jack's decision: there is no host bookkeeping. The ledger counts
 * REQUESTS, one by one:
 *
 *   completedRequests — the request ended with a definite answer: a parsed
 *                       body (2xx) or a «no such recording» 4xx (404/410).
 *   incompleteRequests — anything else: timeout, abort (ours or the caller's),
 *                       network/DNS failure, 429/5xx, 401/403, unparsable body.
 *
 * The record may be written only when `incompleteRequests === 0` and at least
 * one request completed. ONE half-finished request in the whole search is
 * enough to withhold it — no matter which host it belonged to and no matter
 * that other requests to that same host answered.
 *
 * «hepsi boş» (everything came back empty) is not a wire fact and is not
 * counted here: the two negative writers only ask this predicate after their
 * own result check already said the search produced nothing (the ladder came
 * back without genres; the vote drew no decision and no safe bucket).
 */

export type WireLedger = {
  /** Requests of this search that ended with a definite answer about the recording. */
  completedRequests: number;
  /** Requests of this search that ended without one (timeout, abort, network, 429/5xx, parse). */
  incompleteRequests: number;
  /** Sources the client itself never asked (health breaker, source settings). */
  skipped: Set<string>;
};

export const createWireLedger = (): WireLedger => ({
  completedRequests: 0,
  incompleteRequests: 0,
  skipped: new Set<string>(),
});

/**
 * A request came back with a definite answer about the recording: a parsed body
 * (2xx) or a definite «no such recording» (404/410). Whether the answer
 * contained genres is not this ledger's business — the caller's own result
 * decides that.
 */
export function noteWireComplete(wire: WireLedger | undefined): void {
  if (!wire) return;
  wire.completedRequests++;
}

/**
 * A request produced no answer about the recording: timeout, abort (a stage
 * budget or the caller's signal), network/DNS failure, 429/5xx, 401/403, or a
 * body that could not be parsed. One of these is enough to withhold the
 * negative record for the whole search — it does not matter how many other
 * requests (even to the same host) answered (hakem 2.97.2).
 */
export function noteWireIncomplete(wire: WireLedger | undefined): void {
  if (!wire) return;
  wire.incompleteRequests++;
}

/** A source was not even asked, so its silence says nothing about the recording. */
export function noteWireSkip(
  wire: WireLedger | undefined,
  source: string,
): void {
  wire?.skipped.add(source);
}

/**
 * The one rule both negative writers ask: every request of this search ended
 * with a definite answer, at least one request actually happened, and no source
 * was left unasked. Only then is «no genre» a fact about the recording instead
 * of about this attempt.
 *
 * `callerAborted` is the caller's own signal (a skipped track aborts the
 * lookup). A request cut by one of *our* stage budgets is already booked as
 * incomplete by `fetchJson`, so it needs no second rule: a mixed sweep in which
 * MusicBrainz timed out and the others 404'd is «one request never came back»,
 * not «everybody said nothing» (hakem 2.97.1/2.97.2).
 */
export function wireAnsweredEmpty(
  wire: WireLedger | undefined,
  callerAborted = false,
): boolean {
  if (!wire || callerAborted) return false;
  if (wire.incompleteRequests > 0) return false;
  if (wire.skipped.size > 0) return false;
  return wire.completedRequests > 0;
}
