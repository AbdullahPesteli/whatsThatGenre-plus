import type { Lang } from "./settings/store";

type Scope = "A" | "T" | "L" | "";

/** Interpret provenance IDs, never translated badge text or playback context. */
export function sourceMark(source: string, lang: Lang) {
  const album = lang === "tr" ? "Albüm" : "Album";
  const track = lang === "tr" ? "Parça" : "Track";
  const list = lang === "tr" ? "Liste" : "Playlist";
  const artist = lang === "tr" ? "Sanatçı" : "Artist";
  const mark = (provider: string, scope: Scope, label: string) => ({
    provider,
    scope,
    label,
  });
  switch (source) {
    case "Deezer":
      return mark("D", "T", `${track} · Deezer`);
    case "deezer-album":
      return mark("D", "A", `${album} · Deezer`);
    case "deezer-artist":
      return mark("D", "", `${artist} · Deezer`);
    case "Apple Music":
      return mark("i", "T", `${track} · iTunes`);
    case "MusicBrainz":
      return mark("M", "", "MusicBrainz"); // Recording and release share one ID.
    case "album":
      return mark("S", "A", `${album} · Spotify`);
    case "artist":
      return mark("S", "", `${artist} · Spotify`);
    case "Spotify":
      return mark("S", "", "Spotify");
    case "spotify-playlist":
      return mark("S", "L", `${list} · Spotify`);
    case "Discogs":
      return mark("C", "A", `${album} · Discogs`);
    default:
      return undefined;
  }
}

/**
 * How the badge reads: the whole provenance label, the compact provider mark
 * (16 px letter box) or just the provider word for a micro line. `true`/`false`
 * remain the historical compact/full booleans.
 */
export type SourceMarkMode = "full" | "mark" | "provider";

export function paintSourceMark(
  badge: HTMLElement,
  mode: SourceMarkMode | boolean = "full",
) {
  const next: SourceMarkMode =
    mode === true ? "mark" : mode === false ? "full" : mode;
  const {
    provider,
    scope,
    markLabel,
    label,
    tooltip,
    providerWord,
    mode: was,
  } = badge.dataset;
  const ariaLabel = next === "mark" ? markLabel : label;
  if (ariaLabel)
    badge.setAttribute(
      "aria-label",
      badge.dataset.ariaTemplate!.replace("{label}", () => ariaLabel),
    );
  if (next === "provider") {
    // The capsule's micro line: the provider name, nothing invented.
    badge.removeAttribute("data-compact");
    badge.dataset.noMark = "false";
    badge.dataset.mode = next;
    badge.textContent = providerWord ?? label ?? "";
    badge.title = tooltip ?? "";
    return;
  }
  const showMark = next === "mark" && Boolean(provider);
  if (
    was === next &&
    badge.hasAttribute("data-compact") === showMark &&
    badge.hasChildNodes()
  )
    return;
  badge.dataset.mode = next;
  badge.dataset.noMark = String(next === "mark" && !provider);
  badge.toggleAttribute("data-compact", showMark);
  if (!showMark) {
    badge.textContent = label ?? "";
    badge.title = tooltip ?? "";
    return;
  }
  const letter = (className: string, text: string) => {
    const el = document.createElement("span");
    el.className = className;
    el.textContent = text;
    el.setAttribute("aria-hidden", "true");
    return el;
  };
  badge.replaceChildren(letter("wtg-source-provider", provider!));
  if (scope) badge.append(letter("wtg-source-scope", scope));
  badge.title = markLabel ?? "";
}
