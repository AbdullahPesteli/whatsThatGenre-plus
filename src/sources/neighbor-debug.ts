/**
 * The neighbour path's live diagnosis surface.
 *
 * 2.70 fixed every cause that could be measured headlessly and the live panel
 * still said «no neighbours» while the same 15 s window saw zero requests. The
 * three remaining candidates — a sticky `empty`, a stuck `loading`, an empty
 * evidence list — all look identical from outside the client, so the path now
 * reports what it actually did.
 *
 * `window.__wtgNeighborDebug` is always published (no debug flag, no storage
 * write): it only holds counters and the last step of the lookup, never user
 * data beyond the playing track's own title. Reading it is the live check:
 *
 *   window.__wtgNeighborDebug
 *   → { calls, lastReason, steps: [{ name, ms, rows, err }], canDeep, empty,
 *       hasGenres, validTrack, title, evidenceCount, lastResultTracks }
 *
 * Field names are the published contract (a live probe reads them verbatim);
 * `steps` is bounded so a long session cannot grow it without limit.
 */
export type NeighborDebugStep = {
  name: string;
  ms: number;
  rows: number;
  err?: string;
};

export type NeighborDebugState = {
  calls: number;
  lastReason: string;
  steps: NeighborDebugStep[];
  canDeep: boolean;
  empty: boolean;
  hasGenres: boolean;
  validTrack: boolean;
  title: string;
  evidenceCount: number;
  lastResultTracks: number;
};

/** Enough steps for one full lookup (overview + names + rows), not a log. */
const MAX_STEPS = 40;

const state: NeighborDebugState = {
  calls: 0,
  lastReason: "idle",
  steps: [],
  canDeep: false,
  empty: false,
  hasGenres: false,
  validTrack: false,
  title: "",
  evidenceCount: 0,
  lastResultTracks: 0,
};

/** The single state object; the same one `window.__wtgNeighborDebug` points at. */
export function neighborDebug(): NeighborDebugState {
  return state;
}

/** Publish the state on the live window when there is one (no-op in node). */
export function publishNeighborDebug(): NeighborDebugState {
  const host = globalThis as unknown as {
    window?: Record<string, unknown>;
  };
  try {
    if (host.window && typeof host.window === "object")
      host.window.__wtgNeighborDebug = state;
  } catch {
    // A frozen window must not fail the lookup that is being described.
  }
  return state;
}

/**
 * Record one stage of a lookup. `rows` is the number of candidates the stage
 * produced — 0 with no `err` means "answered, nothing to show", which is the
 * difference between a timeout and an empty answer.
 *
 * 2.98.1 — `sink` is that READ's own list (`createNeighborRead`). The live
 * surface above is one process-wide array of every stage every read ran, so
 * two reads in the air at once (the seed's neighbours and a flyout's
 * «Buradan devam et» flight) interleave: reading the shared array back cannot
 * say whose failure it was. A caller that needs the verdict of ITS read passes
 * the sink it owns and reads that.
 */
export function neighborDebugStep(
  name: string,
  ms: number,
  rows: number,
  err?: string,
  sink?: NeighborDebugStep[],
): NeighborDebugState {
  const step: NeighborDebugStep = {
    name,
    ms: Math.max(0, Math.round(ms)),
    rows: Number.isFinite(rows) ? rows : 0,
  };
  if (err) step.err = err;
  state.steps.push(step);
  if (state.steps.length > MAX_STEPS)
    state.steps.splice(0, state.steps.length - MAX_STEPS);
  if (sink) {
    sink.push(step);
    if (sink.length > MAX_STEPS) sink.splice(0, sink.length - MAX_STEPS);
  }
  return publishNeighborDebug();
}

/**
 * 2.98.1 — one read's diagnosis: the seed it was asked for and the stages THAT
 * read ran. It is created by the caller, handed to the read, and read back
 * next to the answer it belongs to — never picked out of the shared surface.
 */
export type NeighborReadStages = {
  seed: string;
  steps: NeighborDebugStep[];
};

export function createNeighborRead(seed: string): NeighborReadStages {
  return { seed, steps: [] };
}

/**
 * Did this read miss an input? A stage that answered `rows: 0` without `err`
 * is an answer («this seed has no neighbours»); a stage that was cut or failed
 * carries `err` («could not read them»). The difference is the whole point of
 * 2.71's record, and 2.98 spends it on the row's lifetime.
 */
export function readIncomplete(read: NeighborReadStages | undefined): boolean {
  return Boolean(read?.steps.some((step) => Boolean(step.err)));
}

/** Reset for a fresh question; keeps one record of what the previous one did. */
export function resetNeighborDebug(reason = "ask"): NeighborDebugState {
  state.calls += 1;
  state.lastReason = reason;
  state.steps = [];
  return publishNeighborDebug();
}

/** Rows a stage's value stands for: an array, or a family's track list. */
export function stageRows(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  const tracks = (value as { tracks?: unknown } | undefined)?.tracks;
  return Array.isArray(tracks) ? tracks.length : 0;
}
