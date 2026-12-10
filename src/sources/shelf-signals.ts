/**
 * Shelf data layer: what the capsule may trust and what it must say out loud.
 *
 * Three facts the shelf cannot get from a timestamp alone:
 *  - which playback the shelf itself asked for (`PlayIntent`), so a manual skip
 *    is never mistaken for the shelf's own action;
 *  - which seed the painted list belongs to (`SeedGeneration`), so a late
 *    answer for the previous seed cannot be shown as the new one;
 *  - whether a request is still in flight or a source already fell, so the
 *    model can carry `loading` / `partial` instead of an empty list.
 */

/** A shelf Play is trusted for the window the shelf used to guess with. */
export const PLAY_WINDOW_MS = 5000;

export type PlayIntent = { uri: string; id: number; at: number };
/** `own`: the shelf asked for exactly this URI; `manual`: anything else. */
export type PlayVerdict = "own" | "manual" | "none";

let operationId = 0;
let generationId = 0;
let generationUri = "";

/** Remember the URI the shelf asked the host to play, with an operation id. */
export function beginPlay(uri: string, now = Date.now()): PlayIntent {
  operationId += 1;
  return { uri, id: operationId, at: now };
}

/**
 * Attribute an arriving track. Only the URI this shelf requested, inside the
 * window, counts as its own play. A manual skip, a device change or an event
 * that arrives after the window is `manual`, so the neighbours are refreshed
 * rather than trusted. The intent is consumed either way.
 */
export function resolvePlay(
  intent: PlayIntent | undefined,
  incoming: string,
  now = Date.now(),
  window = PLAY_WINDOW_MS,
): { verdict: PlayVerdict; intent: PlayIntent | undefined } {
  if (!intent) return { verdict: "none", intent: undefined };
  const inside = now >= intent.at && now - intent.at <= window;
  const own = inside && Boolean(incoming) && incoming === intent.uri;
  return { verdict: own ? "own" : "manual", intent: undefined };
}

export type SeedGeneration = { id: number; uri: string };

/** Open a new generation for a seed. Every later seed invalidates this one. */
export function nextSeed(uri: string): SeedGeneration {
  if (uri !== generationUri) {
    generationId += 1;
    generationUri = uri;
  }
  return { id: generationId, uri };
}

/** True only for the newest seed, and only while it is still the live track. */
export function isLiveSeed(
  seed: SeedGeneration | undefined,
  playing: string,
): boolean {
  return Boolean(seed && seed.id === generationId && seed.uri === playing);
}

export type ShelfStatus = { loading: boolean; partial: boolean };
export type ShelfFacts = {
  /** A request for the shown seed is still in flight. */
  inFlight?: boolean;
  /** The host is offline right now. */
  offline?: boolean;
  /** The list was painted from a stale cache row. */
  stale?: boolean;
  /** Providers whose health ring says they are not healthy right now. */
  failedSources?: readonly string[];
};

/**
 * The model's two state bits. `partial` means at least one source already
 * failed or the answer is a stale row: the list is real, the coverage is not
 * whole — never a claim about how good the recommendation is.
 */
export function shelfStatus(facts: ShelfFacts): ShelfStatus {
  return {
    loading: Boolean(facts.inFlight),
    partial: Boolean(
      facts.offline || facts.stale || (facts.failedSources?.length ?? 0) > 0,
    ),
  };
}

/** Tests only: forget operation ids and seed generations. */
export function resetShelfSignalsForTests(): void {
  operationId = 0;
  generationId = 0;
  generationUri = "";
}
