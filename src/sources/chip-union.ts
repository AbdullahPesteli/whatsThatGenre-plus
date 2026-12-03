import { normalizeText, type GenreResult, type TrackQuery } from "../utils";

export type ChipEvidence = { name: string; result: GenreResult };
type ChipTrack = TrackQuery & { albumUri?: string };
const rendition =
  /\b(?:dj mix(?:ed)?|continuous mix|live at|live from|recorded live)\b|(?:[([{]|\s[-–—]\s)\s*(?:live\b|remix\b|acoustic\b|demo\b)/i;

/** Session-only presentation evidence; never write sibling genres into a track cache. */
export function createChipUnion() {
  const groups = new Map<string, Map<string, GenreResult>>();
  return (track: ChipTrack, result: GenreResult): ChipEvidence[] => {
    const own = result.genres.map((name) => ({ name, result }));
    if (
      !track.artistId ||
      !/^[A-Za-z0-9]{22}$/.test(track.artistId) ||
      !track.albumUri ||
      !/^spotify:album:[A-Za-z0-9]{22}$/.test(track.albumUri) ||
      !track.uri ||
      !/^spotify:track:[A-Za-z0-9]{22}$/.test(track.uri) ||
      !track.album.trim() ||
      !track.title.trim() ||
      rendition.test(track.album) ||
      rendition.test(track.title)
    )
      return own;
    const key = `${track.artistId}/${track.albumUri}`;
    const group = groups.get(key);
    if (
      result.source === "manual" ||
      result.source === "local" ||
      result.confidence < 0.85
    ) {
      group?.delete(track.uri);
      return own;
    }
    if (!group && groups.size >= 64) groups.delete(groups.keys().next().value!);
    const entries = group ?? new Map<string, GenreResult>();
    groups.delete(key);
    groups.set(key, entries);
    entries.delete(track.uri);
    if (entries.size >= 100) entries.delete(entries.keys().next().value!);
    entries.set(track.uri, result);
    const chips = new Map(own.map((chip) => [normalizeText(chip.name), chip]));
    for (const evidence of entries.values()) {
      for (const name of evidence.genres) {
        const label = normalizeText(name);
        if (label && !chips.has(label))
          chips.set(label, { name, result: evidence });
      }
    }
    return [...chips.values()];
  };
}
