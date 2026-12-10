/**
 * Client-side request budgets. Requests over budget are QUEUED (delayed), never dropped.
 * Slots are reserved synchronously, so concurrent callers get distinct, ordered slots.
 *
 * 2.96 — MusicBrainz is NOT budgeted here any more: every MB read (ladder,
 * panel/identity, TÜR column, consensus vote) queues on `mb-gate.ts`'s single
 * counter, which is what «1 request/second/host» means across the whole
 * extension. The per-context split this file used to give it
 * (`MusicBrainz` vs `MusicBrainz:panel`) let two callers start in the same
 * millisecond.
 */
import { awaitMbStart, reserveMbStart, resetMbGate } from "./mb-gate";

/** The gate's planned gap, re-exported so tests state the contract once (2.97). */
export {
  MB_GAP_SLACK_MS,
  MB_MIN_GAP_MS,
  MB_SLOT_GAP_MS,
  noteMbStart,
} from "./mb-gate";

export type BudgetSpec = { minIntervalMs: number; maxPerMinute: number };

export const BUDGETS: Record<string, BudgetSpec> = {
  Discogs: { minIntervalMs: 2500, maxPerMinute: 20 },
};

const slots = new Map<string, number[]>();

/** Test hook. */
export function resetBudgets() {
  slots.clear();
  resetMbGate();
}

/**
 * Reserve the next slot for `source` and return how long the caller must wait (ms).
 * Unknown sources are unbudgeted (0).
 *
 * `MusicBrainz` is answered by the one shared gate; its `context` argument is
 * deliberately ignored there (2.96).
 */
export function reserveSlot(
  source: string,
  now: number,
  context?: "panel",
): number {
  if (source === "MusicBrainz") return reserveMbStart(now);
  const spec = BUDGETS[source];
  if (!spec) return 0;
  const queue = context ? `${source}:${context}` : source;
  const list = slots.get(queue) ?? [];
  let at = now;
  const last = list[list.length - 1];
  if (last !== undefined) at = Math.max(at, last + spec.minIntervalMs);
  if (list.length >= spec.maxPerMinute) {
    const nth = list[list.length - spec.maxPerMinute];
    at = Math.max(at, nth + 60_000);
  }
  list.push(at);
  if (list.length > spec.maxPerMinute)
    list.splice(0, list.length - spec.maxPerMinute);
  slots.set(queue, list);
  return Math.max(0, at - now);
}

export async function takeSlot(
  source: string,
  now: () => number,
  sleep: (ms: number) => Promise<void>,
  context?: "panel",
): Promise<void> {
  /**
   * 2.97 — MusicBrainz goes through the gate's full wait: it books the slot,
   * waits, re-checks against the *real* start of the previous request and then
   * reports its own start (`noteMbStart`), so a late wake-up delays the next
   * request instead of compressing the second.
   */
  if (source === "MusicBrainz") {
    await awaitMbStart(now, sleep);
    return;
  }
  const wait = reserveSlot(source, now(), context);
  if (wait > 0) await sleep(wait);
}
