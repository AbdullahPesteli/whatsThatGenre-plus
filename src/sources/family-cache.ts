/**
 * The track-family (neighbour) result cache.
 *
 * Three rules make this cache unable to hide a real answer:
 *  - the key carries `FAMILY_CACHE_VERSION`, so a verdict written by an older
 *    release is never read back by a newer one;
 *  - the key carries a fingerprint of the genre evidence the family was ranked
 *    with, so a changed genre list asks a fresh question;
 *  - an empty answer is never stored. A "no neighbours" line is the one value
 *    that must not outlive the failure that produced it, and the reason for the
 *    failure (a slow query, a rotated persisted query) is exactly what a retry
 *    is meant to overcome.
 */
import {
  FAMILY_CACHE_TTL_MS,
  FAMILY_CACHE_VERSION,
  familyCacheKey,
} from "../settings/store";
import type { GenreEvidence } from "./family-evidence";
import type { TrackFamily } from "./track-family";

type Store = Pick<Storage, "getItem" | "setItem">;

export type FamilyCacheEntry = {
  v: number;
  at: number;
  family: TrackFamily;
};

const rows = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/**
 * The evidence that produced the family. A cached family carries the genre
 * rows it was ranked with, so the record only answers for the same evidence:
 * a user who changes the track's genre chips must not be served the old list.
 */
export function evidenceFingerprint(evidence: GenreEvidence[]): string {
  const text = evidence
    .map(
      (row) =>
        `${row.source}:${String(row.name ?? "")
          .trim()
          .toLowerCase()}`,
    )
    .sort()
    .join("|");
  // FNV-1a, 32 bit: short, stable, and never read by a human.
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** True when the family carries at least one row a panel could draw. */
export function familyHasRows(family: TrackFamily | undefined): boolean {
  return Boolean(
    family &&
    (rows(family.tracks).length ||
      rows(family.artists).length ||
      rows(family.albums).length),
  );
}

export function readFamilyCache(
  storage: Store | undefined,
  trackUri: string | undefined,
  evidence: GenreEvidence[],
  now = Date.now(),
): TrackFamily | undefined {
  if (!storage || !trackUri) return;
  let entry: Partial<FamilyCacheEntry> | null = null;
  try {
    entry = JSON.parse(
      storage.getItem(
        familyCacheKey(trackUri, evidenceFingerprint(evidence ?? [])),
      ) ?? "null",
    );
  } catch {
    return;
  }
  if (!entry || typeof entry !== "object") return;
  if (entry.v !== FAMILY_CACHE_VERSION) return;
  if (typeof entry.at !== "number" || !Number.isFinite(entry.at)) return;
  const age = now - entry.at;
  // A clock that jumped backwards must not extend a record's life.
  if (age < 0 || age >= FAMILY_CACHE_TTL_MS) return;
  return familyHasRows(entry.family) ? entry.family : undefined;
}

export function writeFamilyCache(
  storage: Store | undefined,
  trackUri: string | undefined,
  evidence: GenreEvidence[],
  family: TrackFamily | undefined,
  now = Date.now(),
): void {
  if (!storage || !trackUri || !familyHasRows(family)) return;
  const entry: FamilyCacheEntry = {
    v: FAMILY_CACHE_VERSION,
    at: now,
    family: family as TrackFamily,
  };
  try {
    storage.setItem(
      familyCacheKey(trackUri, evidenceFingerprint(evidence ?? [])),
      JSON.stringify(entry),
    );
  } catch {
    // A full or disabled storage must not fail the lookup that produced this.
  }
}
