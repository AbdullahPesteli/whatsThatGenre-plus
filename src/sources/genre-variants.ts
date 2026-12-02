const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

export function splitGenreArtists(credit: string): string[] {
  // Preserve initials such as W&W; split all other ampersands and separated words.
  return credit
    .split(/,|(?<!\b\p{L})&|&(?!\p{L}\b)|\s+(?:and|x)\s+/giu)
    .map(tidy)
    .filter(Boolean);
}

export function stripReleaseSuffix(title: string): string {
  return tidy(title.replace(/\s+[-–—]\s+(?:single|ep|album)\s*$/i, ""));
}

export function cleanGenreTitle(title: string): string {
  let clean = stripReleaseSuffix(title);
  let previous;
  do {
    previous = clean;
    clean = clean.replace(/\([^()[\]]*\)|\[[^()[\]]*\]/g, " ");
  } while (clean !== previous);
  return stripReleaseSuffix(clean) || tidy(title);
}

export type GenreVariant = { title: string; artist: string; term: string };

export function genreSearchVariants(
  title: string,
  credit: string,
): GenreVariant[] {
  const original = tidy(title);
  if (!original) return [];
  const clean = cleanGenreTitle(original);
  const artists = [
    ...new Map(
      splitGenreArtists(credit).map((name) => [name.toLowerCase(), name]),
    ).values(),
  ];
  const first = artists[0] ?? "";
  const second = artists.slice(0, 2).join(" ");
  const candidates = first
    ? [
        [original, first],
        [original, second],
        [clean, first],
        [clean, ""],
      ]
    : [[clean, ""]];
  const seen = new Set<string>();
  return candidates.flatMap(([title, artist]) => {
    const term = tidy(`${title} ${artist}`);
    if (seen.has(term)) return [];
    seen.add(term);
    return [{ title, artist, term }];
  });
}
