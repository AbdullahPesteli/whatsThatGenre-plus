export type GenreEvidence = { name: string; source: string; broad?: boolean };

const providers = [
  "Discogs",
  "MusicBrainz",
  "Last.fm",
  "Spotify",
  "Apple Music",
  "Deezer",
  "deezer-album",
  "deezer-artist",
  "album",
  "artist",
  "local",
];
export const genreKey = (name: string) =>
  name
    .trim()
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[-\s]+/g, " ");
const parentStyles = new Set(["house", "techno", "disco", "punk", "soul"]);
const umbrellas = new Set([
  "pop",
  "dance",
  "rock",
  "electronic",
  "electronica",
  "hip hop",
  "rap",
  "r&b/soul",
  "r&b",
  "alternative",
  "jazz",
  "classical",
  "folk",
  "world",
  "country",
  "blues",
  "latin",
  "metal",
  "soundtrack",
  "music",
]);

export function rankFamilyGenres(values: GenreEvidence[]) {
  const names = values.map(({ name }) => genreKey(name));
  const isParent = (key: string) =>
    parentStyles.has(key) &&
    names.some((name) => name !== key && name.endsWith(` ${key}`));
  const ranked = values
    .map(({ name, source, broad }) => ({
      name: name.trim(),
      source,
      broad:
        broad ??
        ([
          "Apple Music",
          "album",
          "artist",
          "deezer-album",
          "deezer-artist",
        ].includes(source) ||
          umbrellas.has(genreKey(name)) ||
          isParent(genreKey(name))),
    }))
    .filter(({ name }) => Boolean(name));
  const priority = (source: string) =>
    source === "manual"
      ? -1
      : providers.indexOf(source) + 1 || providers.length + 1;
  ranked.sort(
    (a, b) =>
      Number(a.broad) - Number(b.broad) ||
      priority(a.source) - priority(b.source),
  );
  const seen = new Set<string>();
  return ranked.filter(({ name }) => {
    const key = genreKey(name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const familyReasons = [
  "seed",
  "album",
  "label",
  "fine",
  "related",
  "broad",
] as const;
export type FamilyReason = (typeof familyReasons)[number];
export type FamilyAttribution = { reason: FamilyReason; source: string };

/** Playable Spotify identities are the bridge between provider rows. Never merge display names. */
export function mergeFamilyRows<
  K extends string,
  T extends Record<K, string> & { reason: FamilyReason },
>(rows: T[], key: K): T[] {
  const merged = new Map<string, T>();
  for (const row of [...rows].sort(
    (a, b) => familyReasons.indexOf(a.reason) - familyReasons.indexOf(b.reason),
  )) {
    if (!merged.has(row[key])) merged.set(row[key], row);
  }
  return [...merged.values()];
}
