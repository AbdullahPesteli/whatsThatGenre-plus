// Provider input aliases, not interface translations.
const genreNames = new Map([
  ["pop", "Pop"],
  ["rock", "Rock"],
  ["dance", "Dance"],
  ["jazz", "Jazz"],
  ["electronic", "Electronic"],
  ["hip hop rap", "Hip-Hop/Rap"],
  ["rap hip hop", "Hip-Hop/Rap"],
  ["dans", "Dance"],
  ["caz", "Jazz"],
  ["klasik", "Classical"],
  ["elektronik", "Electronic"],
  ["alternatif", "Alternative"],
  ["disko", "Disco"],
  ["türkçe pop", "Turkish Pop"],
]);
const genreNameKey = (name: string) =>
  name
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[-/\s]+/g, " ");
const nonGenres = new Set(["turkish", "british", "east coast"]);
export function canonicalGenreNames(names: string[]): string[] {
  const distinct = new Map<string, string>();
  for (const raw of names) {
    const key = genreNameKey(raw);
    if (!key || nonGenres.has(key)) continue;
    const name = genreNames.get(key) ?? raw.trim();
    const canonical = genreNameKey(name);
    if (!distinct.has(canonical)) distinct.set(canonical, name);
  }
  return [...distinct.values()];
}
