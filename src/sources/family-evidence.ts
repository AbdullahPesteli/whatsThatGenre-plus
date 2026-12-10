import breadth from "../data/genre-breadth.json";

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
/**
 * 2.89 — the provider buckets. Deezer and Spotify do not ship genres, they
 * ship *shelves*: Deezer's `/genre` answers Pop, Rap/Hip Hop, Rock, Dance,
 * Jazz, Metal, Electro, Folk, Reggae, Film/Games, Soul & Funk, Electronic,
 * Funk, Latin Music, Soundtrack, World, Classical, … and
 * `deezer-genre-names.ts` is the alias table the client normalizes them
 * through (Pop, Rock, Dance, Jazz, Electronic, Hip-Hop/Rap, Classical,
 * Alternative, Disco, Turkish Pop). A shelf is a class word by construction —
 * nobody's family — so it is broad whatever its mirror page happens to look
 * like. The list is ONE measure (`isBroadGenre`), not a second opinion next to
 * the umbrellas below: the two sets are read together.
 *
 * Measured, not guessed (`qa/dna-289/*`): the live defect's bucket
 * «Electronic» has no mirror page at all (`api/electronic.json` → 404,
 * 2026-12-10), and its `measuredBreadth` is therefore absent — an unmeasured
 * bucket is narrow by the rule below, which is exactly how a provider shelf
 * stayed a row of its own.
 */
const providerBuckets = new Set([
  "electronic",
  "electro",
  "pop",
  "rock",
  "dance",
  "alternative",
  "r&b",
  "r&b/soul",
  "soul & funk",
  "funk",
  "jazz",
  "classical",
  "hip hop/rap",
  "hip hop",
  "rap",
  "latin",
  "latin music",
  "world",
  "reggae",
  "metal",
  "folk",
  "country",
  "blues",
  "soundtrack",
  "film/games",
  "films/games",
  "turkish pop",
  "turkish",
]);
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
  // 2.88: «instrumental» is a descriptor, not a genre page — MusicBrainz tags
  // it as heavily as «instrumental hip hop» on exactly the seeds this row
  // cares about (Nujabes: instrumental 9, instrumental hip hop 10), and the
  // mirror has no page for it, so it would eat one of the two fine reads.
  "instrumental",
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

/**
 * The representative ladder for the TÜR column (2.84).
 *
 * The defect it answers: the column asked the mirror for the provider bucket
 * ("Hip-Hop/Rap" -> `hip-hop.json`) and drew its `topArtists` — Drake, Kanye
 * West, Kendrick Lamar, Tyler, Metro Boomin — for a Nujabes seed. The same
 * mirror answers `jazz-rap.json` with A Tribe Called Quest, Nujabes, The
 * Pharcyde, De La Soul, Digable Planets. The bucket was the wrong question,
 * not the wrong source (QA/DNA-282).
 *
 * Everything below is pure: names in, names out. The network work (asking the
 * fine page, ordering the two pools by what the pages actually contain) lives
 * in `genre-info.ts`.
 */

/**
 * The width threshold: measured generic share of a page's top artists.
 *
 * 2.84 shipped only the fully generic bucket (measured 100% for "Hip-Hop/Rap")
 * at 0.5. 2.87 lowers it to 0.2 — measured, not guessed (`qa/dna-287/sim.mjs`,
 * `qa/dna-287/olcum.json`): the two buckets that sat at 0.30 (Downtempo, House)
 * are exactly the ones whose rows the neighbours fix (Downtempo 30% → 3%, uyum
 * 0.90 → 0.92), while the buckets that must stay untouched sit well below the
 * line (Indie Pop 10%, Nu-Disco 0%) — a bucket that is 0.10 generic is already
 * listing the right artists, and 2.84 measured that swapping its list costs
 * generic share (Nu-Disco 1.7% → 33% under the unconditional variant).
 */
export const BROAD_FROM = 0.2;

/**
 * The line at which a coarse bucket has *no list of its own* and a genuinely
 * finer page may replace it (2.84's rule, unchanged). Between the two lines
 * (0.2–0.5) the bucket still lists plausible artists — measured on the 30
 * seeds, replacing those rows with a fine page cost agreement (Disclosure:
 * `garage-house` 0.80 → 0.60; Cantoma: `balearic` 0.90 → 0.375) — so those rows
 * take the seed's neighbours instead, which is where the family actually is.
 */
export const FINE_FROM = 0.5;

/**
 * The "this page is the bucket again" line: share of a fine page's artists that
 * the bucket page does *not* list. Below it the fine page adds no family of its
 * own (measured, `qa/dna-287/sim.mjs`: the Downtempo seeds' `trip-hop` page
 * repeats 4/10 of the bucket's names → 0.60), so the row takes the seed's
 * neighbours instead. At or above it the page is a genuinely different list
 * (Hip-Hop/Rap → `hardcore-hip-hop` 1.00, `pop-rap` 0.80) and stays as 2.84
 * drew it.
 */
export const FINE_REPEAT_FROM = 0.7;
const broadSuffix = /(?:^| )(?:pop|rock)$/;
/**
 * 2.95 — the `-pop` names that are a page of their own, not another name for
 * the Pop shelf.
 *
 * `broadSuffix` is right about the provider tags it was written for: a «dance
 * pop» or «indie pop» tag is the Pop bucket again. It was wrong about the fine
 * ones: Roosevelt's identity's ONLY label is «synth-pop», the filter dropped it,
 * `fineGenres` stayed empty, the mirror's `synthpop` page (HTTP 200, 2026-12-10:
 * new romantic, new wave pop, new wave, sophisti-pop, dance rock) was never
 * read, and the row showed no «İlgili türler» at all — the one thing the user
 * saw missing. These are the `-pop` names with a family of their own; «pop»,
 * «rock», «k-pop», «turkish pop», «pop rap» stay filtered.
 */
const narrowPopNames = new Set([
  "synth pop",
  "synthpop",
  "electropop",
  "electro pop",
  "sophisti pop",
  "chillwave",
  "synthwave",
  "darkwave",
  "indie dance",
  "nu disco",
  "nu-disco",
  "indietronica",
]);
const measuredWidth = new Map<string, number>(
  (breadth as { rows: { slug: string; genericOran: number }[] }).rows.map(
    (row) => [genreKey(row.slug), row.genericOran],
  ),
);

/** The umbrella list `rankFamilyGenres` already uses, exported for the ladder. */
export function isUmbrellaGenre(name: string): boolean {
  const key = genreKey(name);
  return umbrellas.has(key) || parentStyles.has(key);
}

/**
 * 2.89 — is this name a provider *shelf* (Deezer/Spotify bucket) rather than a
 * genre page of its own? A shelf's mirror page speaks in class words: the
 * `hip-hop` page's relatives are «rap, pop rap, gangster rap, hardcore hip hop,
 * east coast hip hop» — the live row that was wrong. A bucket that is itself a
 * genre page (`downtempo`, `house`) has relatives that ARE the seed's family,
 * and 2.87 measured exactly that, so the two must not be treated alike.
 */
export function isProviderBucket(name: string): boolean {
  return providerBuckets.has(genreKey(name));
}

/**
 * The measured generic share of a bucket's own page, or `undefined` when the
 * bucket was never measured (an unmeasured genre can only keep today's list).
 */
export function measuredBreadth(name: string): number | undefined {
  return measuredWidth.get(genreKey(name));
}

/** A provider bucket's own sides: "Hip-Hop/Rap" -> ["hip hop rap","hip hop","rap"]. */
function bucketParts(name: string): string[] {
  return [name, ...name.split(/[,\/&]/)].map(genreKey).filter(Boolean);
}

/**
 * The *one* width measure (rule 3). A genre is broad when the providers built
 * it out of class words ("Hip-Hop/Rap", "R&B/Soul"), or when its mirror page
 * was measured generic-heavy (>= BROAD_FROM of its top artists cross the
 * generic line). Unknown slugs are narrow on purpose: an unmeasured genre can
 * only keep today's list, never lose it.
 */
export function isBroadGenre(name: string): boolean {
  const key = genreKey(name);
  if (!key) return false;
  if (umbrellas.has(key) || providerBuckets.has(key)) return true;
  const sides = name
    .split(/[,\/&]/)
    .map(genreKey)
    .filter(Boolean);
  if (
    sides.length > 1 &&
    sides.every((part) => umbrellas.has(part) || parentStyles.has(part))
  )
    return true;
  const width = measuredWidth.get(key);
  return width !== undefined && width >= BROAD_FROM;
}

/**
 * The seed's own fine genres, most specific first: what the track answer and
 * the screen's chips (2.75) say, minus the umbrellas, minus the bucket itself,
 * minus the wide `-pop`/`-rock` tags that are only another name for the bucket
 * (QA/DNA-282's refined variant skips exactly these). Order is the seed's own
 * evidence order — it is the only order the sources actually stated.
 */
export function fineGenreCandidates(
  bucket: string,
  seedGenres: string[],
  limit = 2,
): string[] {
  const seen = new Set(bucketParts(bucket));
  const fine: string[] = [];
  for (const raw of seedGenres) {
    const name = typeof raw === "string" ? raw.trim() : "";
    const key = genreKey(name);
    if (!key || seen.has(key)) continue;
    if (
      umbrellas.has(key) ||
      parentStyles.has(key) ||
      // 2.95 — a `-pop`/`-rock` word is the bucket again *unless* it names a
      // page of its own (`synth-pop`): see `narrowPopNames`.
      (broadSuffix.test(key) && !narrowPopNames.has(key))
    )
      continue;
    seen.add(key);
    fine.push(name);
    if (fine.length >= limit) break;
  }
  return fine;
}

/**
 * 2.88 — which of the artist's own tags the seed's *family* actually carries.
 *
 * The tags arrive in MusicBrainz's own order (curated genres first, then crowd
 * votes). That order is not the seed's family: for Jay-Z the top-voted label is
 * «pop rap» — a crossover label whose page is Drake, Mac Miller, Kid Cudi —
 * while his own neighbours carry «hardcore hip hop», «boom bap». A tag the
 * flyout's neighbours also carry is this seed's fine genre; a tag only the
 * wider world votes for is not. Equally-supported tags keep their own order.
 * No neighbours read (or none labelled) changes nothing: the artist's own
 * weight order stands, which is all the evidence there is.
 */
export function orderSeedTags(
  tags: readonly string[],
  neighbourGenres: readonly string[],
): string[] {
  if (!tags.length) return [];
  const neighbours = new Set(neighbourGenres.map(genreKey).filter(Boolean));
  const supported = (name: string) => {
    const key = genreKey(name);
    if (!key) return false;
    for (const other of neighbours)
      if (other === key || ` ${other} `.includes(` ${key} `)) return true;
    return false;
  };
  return tags
    .map((name, at) => ({ name, at, hit: supported(name) }))
    .sort((a, b) => Number(b.hit) - Number(a.hit) || a.at - b.at)
    .map(({ name }) => name);
}

export type RepresentativeCandidate = {
  name: string;
  /** 0 = carries the seed's fine genre, 1 = unreadable, 2 = no evidence. */
  evidence: 0 | 1 | 2;
};

/**
 * A seed neighbour: the Deezer related artist the flyout already fetched. A
 * name alone is enough — the row never asks the network for it. When the caller
 * does carry the neighbour's own genre labels (the measurement harness reads
 * them from MusicBrainz), the overlap with the seed's fine genres decides the
 * tier instead of the "unreadable" one.
 */
export type SeedNeighbour = string | { name: string; genres?: string[] };

/**
 * A neighbour's evidence tier, the same three ranks `rankFamilyArtists` sorts
 * by: 0 = its own labels overlap the seed's non-umbrella genres, 1 = its labels
 * could not be read, 2 = read and no overlap (behind the bucket, i.e. last).
 * Umbrellas are dropped from the seed side: a neighbour sharing only "music"
 * or "hip hop" with the seed proves nothing (QA/DNA-282 §4's «filtre» rule).
 */
export function neighbourEvidence(
  genres: readonly string[] | undefined,
  seedGenres: readonly string[],
): 0 | 1 | 2 {
  if (!genres?.length) return 1;
  const seed = new Set(
    seedGenres.map(genreKey).filter((key) => key && !isUmbrellaGenre(key)),
  );
  if (!seed.size) return 1;
  return genres.some((genre) => seed.has(genreKey(genre))) ? 0 : 2;
}

/**
 * Evidence-gated order (rule 2), never popularity: a candidate that carries the
 * seed's fine genre first, one whose labels could not be read in the middle,
 * one with no evidence last. Ties keep the pool's own order (fine page before
 * the bucket page). The seed artist itself is never put first — the row is the
 * seed's family, not the seed.
 */
export function rankFamilyArtists<T extends RepresentativeCandidate>(
  rows: T[],
  seedArtist?: string,
): T[] {
  const seed = genreKey(seedArtist ?? "");
  const ordered = rows
    .map((row, at) => ({ row, at }))
    .sort((a, b) => a.row.evidence - b.row.evidence || a.at - b.at)
    .map(({ row }) => row);
  if (seed && ordered.length > 1 && genreKey(ordered[0].name) === seed) {
    const [first, ...rest] = ordered;
    return [rest[0], first, ...rest.slice(1)];
  }
  return ordered;
}

/**
 * 2.89 — MusicBrainz's compilation pseudo-artist is never a representative.
 *
 * «Various Artists» (MBID `89ad4ac3-39f7-470e-963a-56509c546377`) is a
 * special-purpose artist: it is the empty artist of every compilation release,
 * not a performer, and it carries every tag the crowd ever voted on. The
 * provider tag route (`tag:"Electronic"`) answers it *first* — it is the whole
 * reason the live row read «Various Artists, U2, David Bowie, Depeche Mode,
 * The Smashing Pumpkins» for a Bonobo seed. The MB search result also carries
 * `type`; «Other» is exactly the special-purpose class.
 */
export const COMPILATION_ARTIST_MBID = "89ad4ac3-39f7-470e-963a-56509c546377";
const pseudoArtistNames = new Set([
  "various artists",
  "various artist",
  "various",
  "various performers",
  "unknown artist",
]);
export function isCompilationArtist(
  name: string,
  mbid?: string,
  type?: string,
): boolean {
  if (mbid && mbid.trim().toLowerCase() === COMPILATION_ARTIST_MBID)
    return true;
  if ((type ?? "").trim().toLowerCase() === "other") return true;
  return pseudoArtistNames.has(genreKey(name ?? ""));
}

/**
 * 2.89 — the row of a *bucketless* bucket: the provider bucket has no page of
 * its own (the mirror answers 404 for `electronic`), so there is no coarse list
 * to stand on. What the screen does have is the family the flyout already
 * showed — the seed's Deezer neighbours — and the seed's own fine pages. The
 * flyout's family leads; the fine page's rows fill what is left, and a name
 * that appears in both keeps the fine page's artwork and id. Nothing else is
 * invented, and a compilation pseudo-artist is refused from both pools.
 */
export function bucketlessFamilyArtists(
  neighbours: readonly string[],
  fineRows: readonly { name: string; spotifyId?: string; image?: string }[],
  seedArtist?: string,
): { name: string; spotifyId?: string; image?: string }[] {
  const byName = new Map<
    string,
    { name: string; spotifyId?: string; image?: string }
  >();
  const seen = new Set<string>();
  const push = (
    name: string,
    known?: { name: string; spotifyId?: string; image?: string },
  ) => {
    const key = genreKey(name);
    if (!key || seen.has(key) || isCompilationArtist(name)) return;
    seen.add(key);
    byName.set(key, {
      name: (known?.name ?? name).trim(),
      ...(known?.spotifyId ? { spotifyId: known.spotifyId } : {}),
      ...(known?.image ? { image: known.image } : {}),
    });
  };
  const fine = new Map(fineRows.map((row) => [genreKey(row.name), row]));
  for (const name of neighbours) push(name, fine.get(genreKey(name)));
  for (const row of fineRows) push(row.name, row);
  const ordered = [...byName.values()];
  const seed = genreKey(seedArtist ?? "");
  if (seed && ordered.length > 1 && genreKey(ordered[0].name) === seed) {
    const [first, ...rest] = ordered;
    return [rest[0], first, ...rest.slice(1)];
  }
  return ordered;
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

const REASON_LABELS = {
  tr: {
    album: "Aynı albüm",
    label: "Aynı plak şirketi",
    fine: "Ortak ince tür · MB",
    broad: "Geniş tür eşleşmesi",
  },
  en: {
    album: "Same album",
    label: "Same record label",
    fine: "Shared fine genre · MB",
    broad: "Broad genre match",
  },
} as const;
const SIMILAR_LABELS = {
  tr: {
    spotify: "Benzer sanatçı · Spotify",
    deezer: "Benzer sanatçı · Deezer",
  },
  en: {
    spotify: "Similar artist · Spotify",
    deezer: "Similar artist · Deezer",
  },
} as const;

/**
 * The shelf's one-line "why this track" label. It never claims more than the
 * row's own attribution: a record-label row is a company link (not a sound
 * similarity), a fine-genre row is MusicBrainz's, and a reason whose source is
 * unknown gets no label at all rather than a guess.
 */
export function familyReasonLabel(
  { reason, source }: FamilyAttribution,
  lang: "tr" | "en",
): string | undefined {
  if (reason === "related") {
    const similar = SIMILAR_LABELS[lang];
    if (source === "Spotify") return similar.spotify;
    if (source === "Deezer") return similar.deezer;
    return undefined;
  }
  if (reason === "fine")
    return source === "MusicBrainz" ? REASON_LABELS[lang].fine : undefined;
  if (reason === "album") return REASON_LABELS[lang].album;
  if (reason === "label") return REASON_LABELS[lang].label;
  if (reason === "broad") return REASON_LABELS[lang].broad;
  // `seed` rows are the seed artist's own tracks, not a neighbour reason.
  return undefined;
}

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
