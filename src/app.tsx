import {
  artistChips,
  artistGenreObservations,
  consensusLookup,
  firstPaintGenre,
  isChipRendition,
  lookupChipGenre,
  ownRecordChips,
  provenanceChips,
  seedGenreNames,
  siblingChips,
  type ChipEvidence,
} from "./sources/chip-union";
import { findTrackInfoHost } from "./host";
import { bindCoverMenu, type CoverAction } from "./cover-menu";
import { popoverPosition } from "./layout";
import { pushLayer, popLayer } from "./layer-stack";
import { createShelf, watchShelf, type Shelf, type ShelfTrack } from "./shelf";
import "./styles.scss";
import "./tasting.scss";
import "./artist-panel.scss";
import "./track-family.scss";
import "./micro-character.scss";
import "./claude-surfaces.scss";
import "./shelf.scss";
import "./flyout-columns.scss";
import { paintSourceMark, sourceMark } from "./source-mark";
import {
  readTrackFamily,
  type FamilySeed,
  type TrackFamily,
} from "./sources/track-family";
import {
  familyReasonLabel,
  genreKey,
  type FamilyAttribution,
  type GenreEvidence,
} from "./sources/family-evidence";
import {
  beginPlay,
  isLiveSeed,
  nextSeed,
  resolvePlay,
  shelfStatus,
  type PlayIntent,
  type ShelfStatus,
} from "./sources/shelf-signals";
import { sourceStatus } from "./sources/health";
import {
  createNeighborRead,
  neighborDebug,
  publishNeighborDebug,
  readIncomplete,
  resetNeighborDebug,
  type NeighborReadStages,
} from "./sources/neighbor-debug";
import { readArtistPanel, type PanelArtist } from "./sources/artist-panel";
import type {
  ColumnArtist,
  ColumnGenre,
  ColumnTrack,
  ColumnsSource,
} from "./flyout-columns";
import {
  artistTastingUri,
  createTasting,
  genreTastingTracks,
  mountTastingButton,
} from "./tasting";
import {
  attachSettingsGestures,
  registerSettingsButton,
} from "./settings/panel";
import {
  fetchGenreInfo,
  savedGenreInfo,
  seedNoteFor,
  spotifyImage,
  safeHttps,
  type GenreInfo,
} from "./sources/genre-info";
import {
  findArtists,
  discoveryTargets,
  encodeDiscoveryTerm,
  findPlaylists,
  pathForGenreUri,
  resolveGenreUri,
  staleGenreUri,
  playlistFollowers,
  searchGenre,
  withinDiscoveryBudget,
  type PlaylistRow,
} from "./sources/genre-discovery";
import {
  curatorPlaylist,
  officialPlaylist,
  radioPlaylist,
  trackRadioContext,
} from "./sources/discovery-extras";
import {
  currentLang,
  familyChipLabel,
  getManualGenre,
  tr,
  type Lang,
} from "./settings/store";
import { isOnline, waitForGenreMiss } from "./sources/resilience";
import {
  cacheKeyFor,
  camelize,
  flushCacheIndex,
  savedTrackGenre,
  refineTrackGenre,
  isArtistGenre,
  trackGenreIsStale,
  runCanary,
  sourceBadge,
  sourceLabel,
  replaceAll,
  type GenreResult,
  type LookupDeps,
} from "./utils";

// https://developer.spotify.com/documentation/web-api
// https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/types/spotify-api/index.d.ts

// Explicit release metadata, not guesses based on song titles or artist names.
// Soundway: https://soundwayrecords.com/release/219892-flamingo-pier-flamingo-pier
const localTracks = new Map([
  [cacheKeyFor("Flamingo Pier", "Deeper Soul"), "Disco"],
]);
let trackLookup: AbortController | undefined;
const coverBindings = new WeakMap<HTMLElement, (host: HTMLElement) => void>();
const shelves = new WeakMap<HTMLElement, Shelf>();

/** The chip row lives in the shelf's 32 px bar; the shelf owns its placement. */
function mountShelf() {
  const shelf = createShelf(safeStorage);
  shelves.set(shelf.row, shelf);
  return shelf;
}

let teardownPrevious: (() => void) | undefined;
let disposed = false;
let settingsButtonRegistered = false;
/** Set by injectGenres: re-search the current track, ignoring the cache. */
let forceRefreshHook: (() => void) | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let genreRequestId = 0;
/** The URI the shelf itself asked the host to play, with its operation id. */
let shelfPlayIntent: PlayIntent | undefined;
let disposeGenreTasting: (() => void) | undefined;
let retireGenreCard: (() => void) | undefined;
let reconcileGenreCard: (() => void) | undefined;
let genreCardObserver: MutationObserver | undefined;

type PanelState = {
  artistId: string;
  historyIds: string[];
  scrollTop: number;
  at: number;
};
const panelState = new Map<string, PanelState>();
const panelArtists = new WeakMap<PanelState, Map<string, PanelArtist>>();
const panelTtl = 30 * 60 * 1000;

function expirePanelState(now: number) {
  for (const [genreId, entry] of panelState) {
    if (now - entry.at >= panelTtl) panelState.delete(genreId);
  }
}

function removeGenreCard(card: HTMLElement) {
  card.hidden = true;
  card.inert = true;
  card.remove();
}

function watchGenreCards() {
  if (genreCardObserver || typeof MutationObserver === "undefined") return;
  genreCardObserver = new MutationObserver(() => {
    if (reconcileGenreCard) reconcileGenreCard();
    else
      document
        .querySelectorAll<HTMLElement>("[data-wtg-popup]")
        .forEach(removeGenreCard);
  });
  genreCardObserver.observe(document.body, { childList: true, subtree: true });
}

export default async function main() {
  teardownPrevious?.();
  teardownPrevious = undefined;
  disposed = false;

  while (!Spicetify?.Player || !Spicetify?.showNotification) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (disposed) return;

  const shelf = mountShelf();
  const genreContainer = shelf.row;
  const stopShelf = watchShelf(
    shelf,
    () => {
      const host = findTrackInfoHost();
      if (host instanceof HTMLElement)
        coverBindings.get(genreContainer)?.(host);
    },
    () => layoutGenreContainer(genreContainer),
  );

  const panelHooks = {
    storage: safeStorage,
    refreshNow: () => forceRefreshHook?.(),
    changed: () => void refresh(),
  };
  attachSettingsGestures(genreContainer, panelHooks);
  if (!settingsButtonRegistered)
    settingsButtonRegistered = registerSettingsButton(panelHooks);

  const refresh = async (event?: Event) => {
    if (disposed) return;
    try {
      await injectGenres(
        genreContainer,
        event?.type === "online" || event?.type === "offline",
      );
    } catch (error) {
      console.error("[HermesGenre] render failed", error);
    }
  };

  Spicetify.Player.addEventListener("songchange", refresh);
  // The playing-row mark follows play/pause without a new lookup.
  Spicetify.Player.addEventListener("onplaypause", shelf.refresh);
  // Back online: re-validate the current track (offline/stale records).
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);

  // Spotify can restore a playing track without emitting songchange.
  const initialItem = Spicetify.Player.data?.item?.uri;
  const restoreTimer = setTimeout(() => {
    if (Spicetify.Player.data?.item?.uri !== initialItem) void refresh();
  }, 1200);

  teardownPrevious = () => {
    disposed = true;
    retireGenreCard?.();
    disposeGenreTasting?.();
    genreCardObserver?.disconnect();
    genreCardObserver = undefined;
    // Present at runtime (spicetify-cli Player) but missing from the bundled typings.
    (
      Spicetify.Player as unknown as {
        removeEventListener(t: string, f: () => void): void;
      }
    ).removeEventListener("songchange", refresh);
    Spicetify.Player.removeEventListener("onplaypause", shelf.refresh);
    clearTimeout(restoreTimer);
    window.removeEventListener("online", refresh);
    window.removeEventListener("offline", refresh);
    trackLookup?.abort();
    trackLookup = undefined;
    forceRefreshHook = undefined;
    flushCacheIndex(safeStorage());
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = undefined;
    stopShelf();
  };

  await refresh();
}

async function injectGenres(
  genreContainer: HTMLDivElement,
  connectionChanged = false,
) {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = undefined;

  const data = Spicetify.Player.data;
  const item = data?.item;
  if (!item) {
    genreContainer.replaceChildren();
    layoutGenreContainer(genreContainer);
    trackLookup?.abort();
    forceRefreshHook = undefined;
    if (!disposed)
      retryTimer = setTimeout(() => injectGenres(genreContainer), 1000);
    return;
  }

  const metadata = item.metadata || ({} as Spicetify.PlayerTrack["metadata"]);
  const title = item.name || metadata.title || "";
  let artist =
    item.artists?.[0]?.name ||
    metadata.artist_name ||
    metadata.album_artist_name ||
    "";
  if (!artist && String(metadata.title || "").includes(" • ")) {
    artist = String(metadata.title).split(" • ").at(-1) || "";
  }
  const album = item.album?.name || metadata.album_title || "";
  const durationMs =
    item.duration?.milliseconds || Number(metadata.duration || 0);
  const leadUri =
    (item.artists?.[0] as { uri?: string } | undefined)?.uri ??
    metadata.artist_uri;
  const artistId =
    /^spotify:artist:([A-Za-z0-9]{22})$/.exec(leadUri ?? "")?.[1] ?? "";
  const trackUri = item.uri;
  // Was this change the shelf's own Play? Only the URI the shelf asked for,
  // inside its window, counts. A manual skip or a device change is not ours,
  // so nothing from the previous seed may be presented as this one's.
  const attribution = resolvePlay(shelfPlayIntent, trackUri);
  shelfPlayIntent = attribution.intent;
  /** Native QA and the race test read the verdict without a debug flag. */
  if (attribution.verdict !== "none")
    genreContainer.dataset.playIntent = attribution.verdict;
  const albumUri =
    (item.album as { uri?: string } | undefined)?.uri ?? metadata.album_uri;
  trackLookup?.abort();
  const controller = new AbortController();
  trackLookup = controller;
  const artistNames = item.artists?.map(({ name }) => name).filter(Boolean);
  const track = {
    artistId,
    albumUri,
    title,
    artist,
    artistNames,
    album,
    durationMs,
    uri: trackUri,
  };
  const storage = safeStorage();
  const deps: LookupDeps = {
    fetch: (url, init) => fetch(url, init),
    storage,
  };
  const credits = [
    ...(item.artists ?? []),
    { name: artist, uri: metadata.artist_uri },
  ].flatMap((credit) => {
    const uri = (credit as { uri?: string }).uri;
    return uri && /^spotify:artist:[A-Za-z0-9]{22}$/.test(uri)
      ? [{ spotifyId: uri.slice(15), name: credit.name }]
      : [];
  });
  const familySeed: FamilySeed = {
    track,
    artist: credits[0],
    artistIds: new Set(credits.map((credit) => credit.spotifyId)),
    albumUri,
  };
  const manual = getManualGenre(storage, trackUri);
  const saved = manual ? undefined : savedTrackGenre(track, deps);
  // A verified host genre is also eligible for the offline dictionary. A title
  // that merely looks like a genre is not evidence about the recording.
  const local = [
    metadata.genre,
    localTracks.get(cacheKeyFor(artist, title)),
  ].find((name) => name && seedNoteFor("tr", name));
  let visible: GenreResult | undefined = manual
    ? { genres: [manual], source: "manual", confidence: 1 }
    : // 2.93 — nothing single-provider may be drawn as the row's title before
      // the vote is in. A cached *decision* paints on the first frame; iTunes'
      // lone «Ambient» from yesterday's record does not (live defect: title
      // Ambient, source line «Deezer + MusicBrainz»). The row shows its
      // skeleton until `run()` brings the decision.
      firstPaintGenre({
        storage,
        artist,
        title,
        saved: saved as GenreResult | undefined,
        local: local
          ? { genres: [local], source: "local", confidence: 1 }
          : undefined,
      });
  let running = false;
  const current = () => !disposed && !controller.signal.aborted;
  const lang = currentLang(storage);
  const family = setupTrackActions(
    genreContainer,
    item,
    controller.signal,
    lang,
    familySeed,
    deps,
  );
  let painted: string | undefined;
  // The seed's answer has arrived: until then the shelf is loading, not empty.
  let settled = false;
  const shelfState = (): ShelfStatus =>
    shelfStatus({
      inFlight: isOnline() && !settled && !manual,
      offline: !isOnline(),
      stale: genreContainer.dataset.genreCache === "stale",
      // At least one genre source is unhappy: the list is real, its coverage is
      // not whole. Health codes only, never a quality/fit claim.
      failedSources: ["Discogs", "Apple Music", "Deezer"].filter(
        (name) => sourceStatus(storage, name) !== "healthy",
      ),
    });
  const paint = (
    result?: GenreResult,
    observedAt?: number,
    rows?: ChipEvidence[],
  ) => {
    // 2.93 — a chip's badge is its *own* provider (`provenanceChips`), so the
    // «Ambient» chip can no longer borrow the title's «Deezer + MusicBrainz».
    const chips = provenanceChips(
      rows ?? artistChips(track, result, deps, observedAt),
      result,
    );
    // The neighbour path is gated on evidence, so it gets exactly what the
    // screen shows: the track's own answer *and* every chip row the artist /
    // Deezer path supplies. Feeding it the track result alone left it with
    // zero genres while the flyout showed «Hip-Hop/Rap · DEEZER», and it then
    // refused to ask the catalog at all («no-genres», no request).
    family.setGenres(
      chips.map(({ name, result: evidence }) => ({
        name,
        source: evidence.source,
      })),
      // 2.93 — the row the decision rests on, so the TUR column's seed can
      // leave out a name only the defeated provider gave (Ambient → Drone).
      result,
    );
    const primary = chips[0]?.result;
    if (!primary) return;
    const state = shelfState();
    const signature = JSON.stringify([
      chips.map(({ name, result }) => [
        name,
        result.source,
        result.confidence,
        result.corroboratedBy,
      ]),
      state.loading,
      state.partial,
    ]);
    if (signature === painted) return;
    painted = signature;
    return renderGenres(
      genreContainer,
      chips.map(({ name }) => name),
      primary.source,
      primary.confidence,
      family,
      primary.corroboratedBy,
      chips,
      state,
    );
  };
  const loading = () => {
    painted = undefined;
    genreContainer.replaceChildren();
    layoutGenreContainer(genreContainer);
  };
  const run = async (force = false) => {
    if (!current() || running || manual) return;
    running = true;
    settled = false;
    const started = performance.now();
    if (
      !visible &&
      !genreContainer.querySelector(".genre-tag") &&
      genreContainer.childElementCount > 0
    )
      loading();
    let found: GenreResult | undefined;
    try {
      found = await lookupChipGenre(
        track,
        {
          ...deps,
          signal: controller.signal,
          force,
          // 2.91 — the row's title is decided by provider consensus, not by
          // whichever provider the ladder finished first (Roosevelt: iTunes
          // answers «Ambient» for one of the same recording's two entries).
          consensus: true,
        },
        {
          // 2.94 — the vote is still open and the row may already be drawn on
          // the widest *safe* bucket («Electronic»), never on a lone provider's
          // fine name. Each late answer recomputes the decision and repaints
          // title, source line and (through `paint`) the TUR column's seed
          // together, so the row does not stay locked to the first voice.
          onProvisional: (partial) => {
            if (!current() || manual) return;
            if (genreContainer.contains(document.activeElement)) return;
            visible = partial;
            // No `observedAt`: a row drawn before the vote settled is not this
            // recording's memory (the artist store would keep one voice's chips).
            void paint(partial);
          },
        },
      );
      if (!found && !visible && !artistChips(track, undefined, deps).length)
        await waitForGenreMiss(started, controller.signal);
    } finally {
      running = false;
    }
    if (!current()) return;
    // The answer for this seed is in, whatever it was: the shelf stops loading.
    settled = true;
    if (
      found &&
      (!visible ||
        !isArtistGenre(found.source) ||
        isArtistGenre(visible.source))
    ) {
      visible = found;
      if (found.confidence >= 0.85) genreContainer.dataset.genreCache = "fresh";
      await paint(
        found,
        // 2.94 — a row drawn before the vote settled (the widest safe bucket)
        // is not this recording's memory, so it is not written to the store.
        (found as { provisional?: true }).provisional
          ? undefined
          : "cachedAt" in found && typeof found.cachedAt === "number"
            ? found.cachedAt
            : Date.now(),
      );
      if (!current()) return;
      const baseline = found;
      /**
       * 2.95 — a row drawn on the widest safe bucket is a mid-vote frame: the
       * background refinement would ask the same recording again a second later
       * (its own MB rung *and* a fresh `consensusLookup`), and on an unsettled
       * row the vote it re-runs is the one that just failed to settle (#3/#5).
       */
      if (!(baseline as { provisional?: true }).provisional)
        void refineTrackGenre(
          track,
          baseline,
          {
            ...deps,
            signal: controller.signal,
          },
          isChipRendition(track),
        )
          .then(async (refined) => {
            if (!refined || !current() || visible !== baseline) return;
            // Do not steal focus or rebuild the row while its controls are in use.
            if (genreContainer.contains(document.activeElement)) return;
            // 2.93 — a background refinement is one provider's answer again, so it
            // is re-decided, never painted raw: else iTunes' «Ambient» could take
            // the title back a second after the consensus named it «Electronic».
            const decided = await consensusLookup(track, refined, deps).catch(
              () => undefined,
            );
            if (!decided || !current() || visible !== baseline) return;
            visible = decided;
            // 2.95 — a provisional answer is not this recording's memory: it
            // used to be written as an observation with `Date.now()` (#3), which
            // is how an unsettled decision came back as a kept one.
            await paint(
              decided,
              (decided as { provisional?: true }).provisional
                ? undefined
                : Date.now(),
            );
          })
          .catch(() => undefined);
    } else if (!visible) {
      // 2.95 — the vote produced nothing (a blocked or stalled network): the row
      // may still show the artist's *other* recordings, never this recording's
      // own single-provider record. That record's first name becomes the row's
      // title and the shelf's heading — the live «Ambient · iTunes» defect that
      // 2.91–2.94 closed for the first frame (Jack's empty-state decision,
      // qa/genre-295/P0.md).
      const siblings = siblingChips(track, deps);
      if (siblings.length) {
        await paint(undefined, undefined, siblings);
        return;
      }
      painted = undefined;
      genreContainer.replaceChildren();
      layoutGenreContainer(genreContainer);
    } else if (!genreContainer.contains(document.activeElement)) {
      // Nothing better arrived: repaint the rows that stand, now that the
      // seed is settled, so the shelf's loading bit does not outlive the answer.
      await paint(visible, saved?.cachedAt);
    }
  };
  forceRefreshHook = () => void run(true);
  if (visible || siblingChips(track, deps).length)
    await paint(
      visible,
      saved?.cachedAt,
      // 2.93 — the first frame may draw the artist's *other* recordings (2.88's
      // sibling path) but never this recording's own single-provider record.
      visible ? undefined : siblingChips(track, deps),
    );
  else {
    // No cached decision and no evidence at all: the row keeps its skeleton and
    // titles nothing before the vote.
    loading();
  }
  if (!current()) return;
  // A fresh value is also revalidated on track entry. The TTL distinguishes
  // fresh/stale records for that entry; neither age is a deletion cutoff.
  if (saved)
    genreContainer.dataset.genreCache = trackGenreIsStale(saved)
      ? "stale"
      : "fresh";
  else delete genreContainer.dataset.genreCache;
  if (!connectionChanged || isOnline() || !visible) await run();
  if (current() && isOnline()) {
    // Run after the interactive lookup so the canary cannot consume its slot.
    void runCanary(deps).catch(() => undefined);
  }
}

function safeStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function layoutGenreContainer(strip: HTMLDivElement) {
  const tags = Array.from(
    strip.querySelectorAll<HTMLButtonElement>(".genre-tag"),
  );
  const host = findTrackInfoHost();
  if (host) coverBindings.get(strip)?.(host as HTMLElement);
  shelves.get(strip)?.show(tags.length > 0);
  if (!tags.length) return;
  const controls = tags[0].parentElement!;
  const family = controls.querySelector(".wtg-family-all");
  const badge = strip.querySelector<HTMLElement>(".genre-source-badge");
  if (badge) {
    // The capsule always shows the provider word as its micro line.
    paintSourceMark(badge, "provider");
    badge.hidden = badge.dataset.noMark === "true";
  }
  let chip = controls.querySelector<HTMLButtonElement>(".genre-more-chip");
  if (!chip) {
    chip = document.createElement("button");
    chip.type = "button";
    chip.className = "genre-more-chip";
    chip.setAttribute("aria-haspopup", "listbox");
    chip.setAttribute("aria-expanded", "false");
    const trigger = chip;
    trigger.addEventListener("click", () =>
      toggleHiddenGenres(
        trigger,
        tags.filter((tag) => tag.hidden),
        (genre) => shelves.get(strip)?.select(genre),
      ),
    );
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        trigger.click();
      }
    });
    controls.insertBefore(chip, family);
  }
  const show = (count: number) => {
    tags.forEach((tag, index) => {
      tag.hidden = index >= count;
    });
    const hidden = tags.length - count;
    // Nothing hidden means no chip: the live panel drew a button labelled
    // «0 hidden genres» that could never do anything. Zero hidden genres is not
    // a counter, it is an absence — so the control is not in the DOM at all.
    if (hidden === 0) {
      chip.remove();
      return;
    }
    if (!chip.isConnected) controls.insertBefore(chip, family);
    chip.hidden = false;
    chip.textContent = `+${hidden}`;
    chip.title = tags
      .slice(count)
      .map((tag) => tag.textContent)
      .join(", ");
    // 2.86: the counter speaks the reader's language. The Turkish wording lives
    // in the settings dictionary — app.tsx carries no Turkish text (the cache-v2
    // gate holds that) — and Turkish does not inflect after a number, so one
    // form covers every count.
    const lang = currentLang(safeStorage());
    chip.setAttribute(
      "aria-label",
      tr(
        hidden === 1 ? "{count} hidden genre" : "{count} hidden genres",
        lang,
      ).replace("{count}", String(hidden)),
    );
  };
  // The capsule clips its row, so fit is decided by real overflow, not by an
  // element's rect (a shrunk flex row would report a fitting last child).
  const fits = () => strip.scrollWidth <= strip.clientWidth + 1;
  // 2.59: the capsule is one genre pill wide; the rest live in the flyout.
  show(Math.min(1, tags.length));
  if (!fits() && badge) badge.hidden = true;
  if (!fits() && tags.length > 1) show(1);
}

/**
 * The open +N popover: the layer it put on the Escape stack, the list it drew,
 * and the document it belongs to. A new document (a reload, another window)
 * starts clean — a popover from a page that is gone cannot be "still open".
 */
let openGenreMore:
  | { list: HTMLElement; close: () => void; doc: Document | undefined }
  | undefined;

function toggleHiddenGenres(
  chip: HTMLButtonElement,
  hidden: HTMLElement[],
  pick: (genre: string) => void,
) {
  const previous = openGenreMore;
  openGenreMore = undefined;
  if (previous) {
    const same = previous.doc === globalThis.document;
    previous.close();
    chip.setAttribute("aria-expanded", "false");
    if (same) return;
  }
  const list = document.createElement("div");
  list.className = "genre-more-popover";
  list.setAttribute("role", "listbox");
  const close = (event?: Event) => {
    if (event && list.contains(event.target as Node)) return;
    if (event && event.target === chip) return;
    list.remove();
    chip.setAttribute("aria-expanded", "false");
    release();
    document.removeEventListener("pointerdown", onPress);
    window.removeEventListener("resize", onViewport);
    window.removeEventListener("scroll", onViewport, true);
    chip.focus();
  };
  const onPress = (event: Event) => close(event);
  const onViewport = () => close();
  hidden.forEach((tag) => {
    const item = document.createElement("button");
    item.type = "button";
    item.setAttribute("role", "option");
    item.textContent = tag.textContent ?? "";
    item.addEventListener("click", () => {
      const name = tag.getAttribute("genre") ?? item.textContent ?? "";
      close();
      pick(name);
    });
    list.appendChild(item);
  });
  document.body.appendChild(list);
  const { top, left } = popoverPosition(
    chip.getBoundingClientRect(),
    list.getBoundingClientRect(),
    { width: window.innerWidth, height: window.innerHeight },
  );
  list.style.top = `${top}px`;
  list.style.left = `${left}px`;
  chip.setAttribute("aria-expanded", "true");
  hidden[0] && list.querySelector<HTMLElement>("button")?.focus();
  // 2.82: the popover is one layer on the single Escape stack — the press that
  // closes it is the same press that would close Spotify's modal above it and
  // the shelf below it, in that order and one at a time.
  const release = pushLayer("genre-more", () => close(), list);
  openGenreMore = { list, close, doc: globalThis.document };
  window.addEventListener("resize", onViewport);
  window.addEventListener("scroll", onViewport, true);
  document.addEventListener("pointerdown", onPress);
}

async function renderGenres(
  genreContainer: HTMLDivElement,
  genres: string[],
  source: GenreResult["source"],
  confidence = 1,
  actions?: ReturnType<typeof setupTrackActions>,
  corroboratedBy?: string[],
  evidence?: ChipEvidence[],
  status?: ShelfStatus,
) {
  const controls = document.createElement("div");
  controls.className = "wtg-row-controls";
  genreContainer.replaceChildren(controls);

  const lang = currentLang(safeStorage());
  const sb = sourceBadge({ source, confidence, corroboratedBy }, lang);
  const shelf = shelves.get(genreContainer);
  const extras = actions?.shelf();
  const entries = genres.map((genre, index) => {
    const origin = evidence?.[index]?.result;
    return { genre, chipBadge: origin ? sourceBadge(origin, lang) : sb };
  });
  for (const { genre, chipBadge } of entries) {
    const genreTag = document.createElement("button");
    genreTag.type = "button";
    genreTag.className =
      "TextElement-marginal-textSubdued-text encore-text-marginal genre-tag";
    genreTag.textContent = camelize(genre);
    genreTag.setAttribute("genre", genre);
    const note = seedNoteFor(lang, genre);
    genreTag.title = note ? `${note}\n${chipBadge.title}` : chipBadge.title;
    genreTag.addEventListener("click", () => shelf?.select(genre));
    controls.appendChild(genreTag);
  }

  actions?.mount(controls);
  const label =
    source === "Deezer" ? `${tr("Track", lang)} · ${sb.text}` : sb.text;
  if (source?.trim() && label.trim()) {
    const badge = document.createElement("span");
    badge.className = "genre-source-badge";
    badge.lang = lang;
    badge.setAttribute("role", "img");
    badge.dataset.ariaTemplate = tr("source: {label}", lang);
    const mark = sourceMark(source, lang);
    if (mark) {
      badge.dataset.provider = mark.provider;
      badge.dataset.scope = mark.scope;
      badge.dataset.markLabel = mark.label;
    }
    badge.dataset.label = label;
    // Provider word for the capsule's micro line ("Deezer", "iTunes").
    badge.dataset.providerWord = (label.split("·").pop() ?? label).trim();
    badge.dataset.tooltip = sb.title;
    badge.tabIndex = 0;
    paintSourceMark(badge, "provider");
    genreContainer.appendChild(badge);
  }

  layoutGenreContainer(genreContainer);
  // The capsule's width settles after the first layout pass (font metrics,
  // icon boxes); re-fit once so a long genre never overflows its pill row.
  if (typeof requestAnimationFrame === "function")
    requestAnimationFrame(() => layoutGenreContainer(genreContainer));
  // Only fields with real data reach the shelf; it draws nothing for the rest.
  // 2.73: the one-line definition also carries its own language (2.72's
  // `definitionLang`), so a Turkish reader is told when the line is English.
  // The seed dictionary is Turkish by definition.
  const noteFor = (genre: string) => {
    const seed = seedNoteFor(lang, genre);
    if (seed) return { note: seed, definitionLang: "tr" as const };
    const info = savedGenreInfo(genre, lang)?.info;
    return {
      note: info?.description?.split("\n")[0],
      definitionLang: info?.definitionLang,
    };
  };
  shelf?.setModel({
    lang,
    track: extras?.track ?? "",
    // The shelf's S3 list is this track's neighbors, so it can name it.
    trackName: extras?.trackName,
    seedArtistId: extras?.seedArtistId,
    cover: rowImage,
    genres: entries.map(({ genre, chipBadge }) => ({
      name: genre,
      label: camelize(genre),
      ...noteFor(genre),
      source: chipBadge.text.trim() || undefined,
      count: extras?.counts.get(genreKey(genre)),
      explore: () => void clickGenreTag(genre, chipBadge),
    })),
    describe: async (genre) => {
      const info = await fetchGenreInfo(genre, lang, {
        interactive: true,
      }).catch(() => undefined);
      const text = info?.description?.split("\n")[0];
      return text ? { text, definitionLang: info?.definitionLang } : undefined;
    },
    // Never implied: a request in flight and a source that already fell are
    // separate facts from the list itself.
    loading: status?.loading,
    partial: status?.partial,
    ...extras?.actions,
  });
}

function hostFamilyGenres(item: Spicetify.PlayerTrack) {
  const artists = (item.artists ?? []) as Array<{ genres?: unknown }>;
  return [
    item.metadata?.genre,
    ...(Array.isArray(item.metadata?.genres) ? item.metadata.genres : []),
    ...artists.flatMap(({ genres }) => (Array.isArray(genres) ? genres : [])),
  ].filter(
    (value): value is string =>
      typeof value === "string" && Boolean(value.trim()),
  );
}

/**
 * One evidence row per genre name, in the order the screen shows them. The
 * neighbour path only needs names and their provenance; a chip that appears
 * twice (track answer + artist row) must not double the evidence.
 */
function mergeGenreEvidence(...groups: GenreEvidence[][]): GenreEvidence[] {
  const seen = new Set<string>();
  const merged: GenreEvidence[] = [];
  for (const entry of groups.flat()) {
    const key = entry.name.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(entry);
  }
  return merged;
}

/**
 * 2.88 — the live seed shape, readable from the running client. The last five
 * `columnsSource().genre` calls are published as `window.__wtgGenreDebug` so
 * Jack can read what the row was actually asked with (`seedGenres`,
 * `seedArtist`, `seedNeighbours`) on a live Nujabes seed. Names and genres
 * only: no ids, no track history, nothing personal.
 */
type GenreDebugCall = {
  at: number;
  genre: string;
  seedGenres: string[];
  seedArtist?: string;
  seedNeighbours: string[];
  /**
   * 2.89 — what the row decided: `broad`, the seed's proven `fineGenres`, the
   * list it ended on (`artistSource` / `artistOrigin`) and each source's
   * candidate pool size. Filled by `genreDebugDecision` as soon as the row's
   * own lookup resolves.
   */
  decision?: {
    broad: boolean;
    fineGenres: string[];
    artistSource?: string;
    artistOrigin?: string;
    pool: {
      fine: number;
      neighbours: number;
      bucket: number;
      musicbrainz: number;
    };
  };
};
function genreDebugCall(input: {
  genre: string;
  seedGenres: string[];
  seedArtist?: string;
  seedNeighbours: (string | { name: string; genres?: string[] })[];
}): void {
  try {
    const scope = globalThis as { __wtgGenreDebug?: GenreDebugCall[] };
    const rows = Array.isArray(scope.__wtgGenreDebug)
      ? scope.__wtgGenreDebug
      : [];
    rows.push({
      at: Date.now(),
      genre: input.genre,
      seedGenres: [...input.seedGenres],
      seedArtist: input.seedArtist,
      seedNeighbours: input.seedNeighbours.map((neighbour) =>
        typeof neighbour === "string" ? neighbour : neighbour.name,
      ),
    });
    scope.__wtgGenreDebug = rows.slice(-5);
  } catch {
    /* the debug hook never breaks the row */
  }
}

/**
 * 2.89 — the row's own decision lands on the same debug record as the seed it
 * was asked with: `broad`, the fine genres the artist's identity proved, which
 * list the row ended on, and the per-source candidate pool sizes. Read live as
 * `window.__wtgGenreDebug.at(-1).decision`.
 */
function genreDebugDecision(info?: {
  diagnostics?: GenreDebugCall["decision"];
}): void {
  try {
    const scope = globalThis as { __wtgGenreDebug?: GenreDebugCall[] };
    const rows = Array.isArray(scope.__wtgGenreDebug)
      ? scope.__wtgGenreDebug
      : [];
    const last = rows[rows.length - 1];
    if (last && info?.diagnostics)
      last.decision = {
        ...info.diagnostics,
        pool: { ...info.diagnostics.pool },
        fineGenres: [...info.diagnostics.fineGenres],
      };
  } catch {
    /* the debug hook never breaks the row */
  }
}

/**
 * 2.90 — THE GENRE COLUMN'S ONE ENTRY POINT, and the only caller of
 * `fetchGenreInfo` that a genre *column* is allowed to use.
 *
 * Before this, the same genre was asked from three places with three different
 * amounts of seed (the column with its seed, the shelf's one-liner and the
 * card's intro without one), and when the seed proved no fine genre the seeded
 * and unseeded calls landed on the same cache key — the live defect's second
 * half. Now the column's shape (genre + seed evidence + neighbours) is built in
 * exactly one function, which also publishes the debug record and its decision
 * on every call, cache hit or not: `window.__wtgGenreDebug.at(-1)` always says
 * what the row was asked with and what it decided.
 */
export type GenreColumnRow = {
  description?: string;
  sourceNote?: string;
  artists: { id: string; name: string; image?: string }[];
  related: ColumnGenre[];
};

export async function genreColumnRow(input: {
  genre: string;
  lang: Lang;
  seedGenres: string[];
  seedArtist?: string;
  seedArtistId?: string;
  seedNeighbours: (string | { name: string; genres?: string[] })[];
  /**
   * 2.98 — the neighbour source failed or was cut (the flyout's family read
   * published an `err` step), so a row without neighbours is a weak list, not
   * this seed's family: the record is written provisional (1 hour) instead of
   * 30 days.
   */
  neighboursIncomplete?: boolean;
}): Promise<GenreColumnRow | undefined> {
  genreDebugCall({
    genre: input.genre,
    seedGenres: input.seedGenres,
    seedArtist: input.seedArtist,
    seedNeighbours: input.seedNeighbours,
  });
  const info = await fetchGenreInfo(input.genre, input.lang, {
    interactive: true,
    seedGenres: input.seedGenres,
    seedArtist: input.seedArtist,
    seedArtistId: input.seedArtistId,
    seedNeighbours: input.seedNeighbours,
    neighboursIncomplete: input.neighboursIncomplete === true,
  }).catch(() => undefined);
  genreDebugDecision(info);
  if (!info) return undefined;
  return {
    description: info.description?.split("\n")[0],
    // 2.88 rule 2: a row that never found a fine genre is the bucket's list,
    // and it says so («genel liste») instead of posing as the track's family.
    sourceNote:
      info.artistSource === "bucket"
        ? input.lang === "tr"
          ? "Genel liste"
          : "General list"
        : undefined,
    // Only the rows the source actually has: representative artists and
    // related genres. A genre column never invents tracks.
    artists: info.artists
      .filter((artist) => Boolean(artist.name))
      .slice(0, 5)
      .map((artist) => ({
        id: artist.spotifyId ?? artist.name,
        name: artist.name,
        image: artist.image,
      })),
    related: info.related.slice(0, 6).map((entry) => ({
      name: entry.name,
      label: camelize(entry.name),
    })),
  };
}

function setupTrackActions(
  container: HTMLDivElement,
  item: Spicetify.PlayerTrack,
  lifetime: AbortSignal,
  lang: Lang,
  seed: FamilySeed,
  deps: LookupDeps,
) {
  const title = item.name || item.metadata?.title;
  const validTrack = /^spotify:track:[A-Za-z0-9]{22}$/.test(item.uri);
  const hostEvidence = hostFamilyGenres(item).map((name) => ({
    name,
    source: "Spotify",
  }));
  let evidence = hostEvidence;
  /**
   * 2.93 — the result the row's evidence belongs to (the decision), so the seed
   * handed to the TUR column can be the names that decision rests on.
   */
  let seedRow: GenreResult | undefined;
  /**
   * The chips the row is drawn from are evidence too. `artistChips` reads the
   * same artist/Deezer store the screen's chips come from, so a track with no
   * lookup answer of its own still has genres to ask the catalog about — the
   * live case where the flyout showed «Hip-Hop/Rap · DEEZER» while the
   * neighbour path insisted there was no genre.
   */
  const chipEvidence = (): GenreEvidence[] =>
    artistChips(seed.track, undefined, deps).map(({ name, result }) => ({
      name,
      source: result.source,
    }));
  evidence = mergeGenreEvidence(hostEvidence, chipEvidence());
  let cached: TrackFamily | undefined;
  let empty = false;
  let opening = false;
  let playing = false;
  let chip: HTMLButtonElement | undefined;
  let cover: HTMLElement | null = null;
  let unbind: (() => void) | undefined;
  const active = () =>
    !lifetime.aborted &&
    container.isConnected &&
    Spicetify.Player.data?.item?.uri === item.uri;
  const hasGenres = () =>
    validTrack && Boolean(title && evidence.some(({ name }) => name.trim()));
  /**
   * Asking the catalog is gated by the evidence alone. The previous release
   * also gated it on `empty`, and that verdict never expired: one empty answer
   * (from the family modal or from a timed-out shelf lookup) silenced every
   * later ask for the same track — live: «no neighbours» with zero requests for
   * 15 s. An answer belongs to the question that produced it, not to the seed.
   */
  const canAsk = () => hasGenres();
  /** The chip and the family action step back after an empty answer. */
  const canDeep = () => canAsk() && !empty;
  const canOpen = () =>
    canDeep() && typeof Spicetify.PopupModal?.display === "function";
  const canPlay = () =>
    validTrack && typeof Spicetify.Player.playUri === "function";
  const canRadio = () =>
    canPlay() &&
    typeof Spicetify.Platform?.RequestBuilder?.build === "function";
  const dropChip = () => {
    empty = true;
    const focused = chip === document.activeElement;
    chip?.remove();
    layoutGenreContainer(container);
    if (focused) cover?.focus({ preventScroll: true });
  };
  const notify = (message: string) =>
    Spicetify.showNotification(tr(message, lang), true);
  /**
   * 2.98.1 — the neighbour verdict belongs to the read that produced it.
   *
   * 2.98 read `neighborDebug().steps` back (`app.tsx:1416`): one process-wide
   * array every read appends to, which `resetNeighborDebug` empties on each
   * ask. Two parts in the air at once — the seed's neighbour shelf and a
   * flyout's «Buradan devam et» flight — write into the same array, so one
   * part's cut stage made the OTHER part's row look provisional (and a fresh
   * ask could wipe the record of the answer that was just drawn). The verdict
   * now travels with this part's own read: the sink is created here, handed to
   * that read, and read back beside the answer it belongs to.
   */
  let neighbourRead: NeighborReadStages | undefined;
  const beginNeighbourRead = (): NeighborReadStages["steps"] => {
    neighbourRead = createNeighborRead(item.uri);
    return neighbourRead.steps;
  };
  async function openFamily(from: HTMLElement) {
    const debug = artistPanelDebug()?.family;
    if (debug) debug.calls++;
    if (!active()) {
      if (debug) debug.last = "stale";
      return;
    }
    if (opening) {
      if (debug) debug.last = "busy";
      return;
    }
    if (!canOpen() || !title) {
      if (debug) debug.last = empty ? "empty" : "disabled";
      notify("Could not find track family");
      return;
    }
    if (debug) debug.last = "loading";
    opening = true;
    const request = genreRequestId;
    const snapshot = evidence;
    try {
      const result =
        cached ??
        (await readTrackFamily(
          Spicetify.GraphQL,
          evidence,
          seed,
          discoveryLocale(),
          lifetime,
          deps,
          // 2.98.1 — this read's own diagnosis (see `neighbourRead`).
          { stages: beginNeighbourRead() },
        ));
      if (!active() || request !== genreRequestId) {
        if (debug) debug.last = "stale";
        return;
      }
      if (!result) {
        if (debug) debug.last = "empty";
        if (evidence === snapshot) dropChip();
        notify("No genre combination for this track");
        return;
      }
      if (evidence === snapshot) cached = result;
      const opened = showFamily(result, item, title, lang, from);
      if (debug) debug.last = opened ? "opened" : "error";
      if (!opened) notify("Could not find track family");
    } catch {
      if (debug)
        debug.last = active() && request === genreRequestId ? "error" : "stale";
      if (active() && request === genreRequestId)
        notify("Could not find track family");
    } finally {
      opening = false;
    }
  }
  /**
   * The live diagnosis: what this track's neighbour path knows right now.
   * Mirrors `window.__wtgNeighborDebug` (same field names, published object).
   */
  const neighborReport = (reason: string) => {
    const debug = neighborDebug();
    debug.lastReason = reason;
    debug.canDeep = canAsk();
    debug.empty = empty;
    debug.hasGenres = hasGenres();
    debug.validTrack = validTrack;
    debug.title = String(title ?? "");
    debug.evidenceCount = evidence.length;
    return publishNeighborDebug();
  };
  /**
   * A question can outlive the genre lookup that gates it. When the ask arrives
   * before the chips do, the honest answer is not «no genres» — it is to wait
   * for the row that is about to fill. Bounded, because a track with no genre
   * at all must still answer.
   */
  const GENRE_WAIT_MS = 4000;
  let genreArrived: (() => void) | undefined;
  const waitForGenres = (ms: number) =>
    new Promise<boolean>((resolve) => {
      if (canAsk()) return resolve(true);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        genreArrived = undefined;
        clearTimeout(timer);
        resolve(canAsk());
      };
      // Node must not be kept alive by a question nobody is waiting for.
      const timer = setTimeout(finish, ms);
      (timer as unknown as { unref?: () => void }).unref?.();
      genreArrived = finish;
    });
  /**
   * 2.80 — one question, one flight.
   *
   * Every ask used to start its own `readTrackFamily`: the shelf's first paint,
   * the deep ring, the flyout's «Buradan devam et» and every «Yeniden dene»
   * were independent requests for the *same* seed. Live (Jack, 2.75) one
   * opening produced 9× `overview` at 345–966 ms each — the same artist asked
   * nine times, none of them sharing an answer.
   *
   * Now a lane (`neighbours`, `reference`) holds at most one flight, keyed by
   * the seed it asks about. A caller for the same seed joins the promise
   * already in the air; `force` only means something when nothing is in the
   * air, so a retry while the question is pending joins it instead of opening
   * a second one. A *new* seed in the same lane is a different question: the
   * old flight is aborted at the request layer (an `AbortController` of its
   * own, not the track's `lifetime`) instead of running its budget out.
   */
  const RETRY_DEBOUNCE_MS = 1000;
  type FamilyLane = "neighbours" | "reference";
  type FamilyFlight = {
    seed: string;
    controller: AbortController;
    promise: Promise<TrackFamily | undefined>;
  };
  const flights = new Map<FamilyLane, FamilyFlight>();
  let lastRetryAt = Number.NEGATIVE_INFINITY;
  const familyFlight = (
    lane: FamilyLane,
    seedKey: string,
    run: (signal: AbortSignal) => Promise<TrackFamily | undefined>,
  ): Promise<TrackFamily | undefined> => {
    const live = flights.get(lane);
    if (live && !live.controller.signal.aborted) {
      if (live.seed === seedKey) return live.promise;
      live.controller.abort();
      flights.delete(lane);
    }
    const controller = new AbortController();
    const relay = () => controller.abort();
    if (lifetime.aborted) controller.abort();
    else lifetime.addEventListener("abort", relay, { once: true });
    const promise = run(controller.signal).finally(() => {
      lifetime.removeEventListener("abort", relay);
      if (flights.get(lane)?.controller === controller) flights.delete(lane);
    });
    flights.set(lane, { seed: seedKey, controller, promise });
    return promise;
  };
  /** The six rows the shelf draws, from a family answer (never invented). */
  const neighborRows = (family: TrackFamily | undefined): ShelfTrack[] =>
    (family?.tracks ?? []).slice(0, 6).map((track) => ({
      uri: track.uri,
      name: track.name,
      artist: track.artistName,
      artistId: track.artistId,
      image: track.image,
      duration: track.duration,
      // The row's own attribution, never a stronger claim than that.
      reason: familyReasonLabel(track, lang),
    }));
  /** The shelf's neighbor rows: the nearest tracks of the same family. */
  async function neighborTracks(again = false): Promise<ShelfTrack[]> {
    resetNeighborDebug(again ? "retry" : "ask");
    if (!active()) {
      neighborReport("stale");
      return [];
    }
    // A retry from the flyout is real: the empty verdict and the cached family
    // are dropped, and the catalog is asked again. A second retry inside the
    // same second is the same click arriving twice — it is answered from what
    // the first one has, never by a second request.
    if (again) {
      const now = Date.now();
      const live = flights.get("neighbours");
      const pending = Boolean(live && !live.controller.signal.aborted);
      if (!pending && now - lastRetryAt < RETRY_DEBOUNCE_MS) {
        neighborReport("retry-debounced");
        const rows = neighborRows(cached);
        neighborDebug().lastResultTracks = rows.length;
        return rows;
      }
      lastRetryAt = now;
      empty = false;
      cached = undefined;
    }
    // The earlier verdict never outlives the question it answered: a new ask —
    // a retry, a reopening, a first paint — starts clean.
    empty = false;
    if (!canAsk()) {
      // The chips may still be on their way (this is the live shape: the track
      // lookup answers nothing, the artist/Deezer row lands a moment later).
      // Waiting keeps the first question alive instead of answering «no
      // genres» to a screen that has one.
      const ready = await waitForGenres(GENRE_WAIT_MS);
      if (!active()) {
        neighborReport("stale");
        return [];
      }
      if (!ready) {
        neighborReport("no-genres");
        return [];
      }
    }
    // The list belongs to one seed generation: an answer that lands after the
    // seed changed is dropped instead of being shown as the new track's rows.
    const seedToken = nextSeed(item.uri);
    const snapshot = evidence;
    try {
      const result =
        cached ??
        (await familyFlight("neighbours", item.uri, (signal) =>
          readTrackFamily(
            Spicetify.GraphQL,
            evidence,
            seed,
            discoveryLocale(),
            signal,
            deps,
            // A retry is a real question: the cached verdict is skipped, not
            // re-served, so a «no neighbours» line from a timed-out lookup can
            // never survive its own retry. 2.98.1: this flight owns its own
            // diagnosis — `beginNeighbourRead` is only reached when a NEW
            // flight starts (a joined flight keeps the sink of the read it
            // joins), so this part's verdict never mixes with the reference
            // lane's.
            { force: again, stages: beginNeighbourRead() },
          ),
        ));
      if (!active() || !isLiveSeed(seedToken, item.uri)) {
        neighborReport("stale");
        return [];
      }
      if (evidence === snapshot) {
        if (result?.tracks.length) cached = result;
        else dropChip();
      }
      const rows = neighborRows(result);
      neighborDebug().lastResultTracks = rows.length;
      neighborReport(rows.length ? "rows" : "empty");
      return rows;
    } catch {
      neighborReport("error");
      return [];
    }
  }
  async function startRadio() {
    if (playing || !active()) return;
    playing = true;
    try {
      const context = await trackRadioContext(
        Spicetify.Platform?.RequestBuilder,
        item.uri,
      );
      if (!active()) return;
      if (!context) throw Error("Unavailable playback context");
      await Spicetify.Player.playUri(context);
    } catch {
      if (active()) notify("Could not start playback");
    } finally {
      playing = false;
    }
  }
  /**
   * 2.74 — the one connection object: what the flyout's child columns may ask
   * for and what they may do. Every provider is an existing source called with
   * the seed this row already owns; nothing is invented here.
   */
  const columnsSource = (): ColumnsSource => {
    /**
     * 2.87 — the seed's neighbours, taken from the family answer the flyout has
     * already read (its related-artist rows). No request of its own: the names
     * are in hand the moment the shelf draws, and the genre labels a neighbour
     * may carry are read from the *local* artist store (the same observations
     * the screen's chips come from), never from the network.
     */
    /**
     * 2.98 — did the neighbour source answer at all? A stage that was cut by
     * its budget or failed carries `err` (2.71's contract: `rows: 0,
     * err: undefined` is an empty answer, `err` is a failure). That is the only
     * difference between «this seed has no neighbours» and «this attempt could
     * not read them» — the second may not lock the row in for 30 days.
     *
     * 2.98.1 — the verdict is read from THIS part's read (`neighbourRead`), not
     * from the shared `neighborDebug().steps`: that array also holds a
     * concurrent flyout flight's stages, so its failures used to make this
     * seed's row provisional (and vice versa). Same seed key or it is not this
     * part's answer.
     */
    const neighboursIncomplete = (): boolean =>
      neighbourRead?.seed === item.uri && readIncomplete(neighbourRead);
    const neighbourSeeds = (): { name: string; genres?: string[] }[] =>
      (cached?.artists ?? [])
        .filter((artist) => artist.reason === "related")
        .flatMap((artist) => {
          const name = artist.name?.trim();
          if (!name) return [];
          const genres = artist.spotifyId
            ? artistGenreObservations(artist.spotifyId, deps).map(
                ([genre]) => genre,
              )
            : [];
          return [genres.length ? { name, genres } : { name }];
        });
    const toColumnTrack = (track: {
      uri: string;
      name: string;
      artist?: string;
      artistId?: string;
      image?: string;
      duration?: number;
      reason?: string;
    }): ColumnTrack => ({
      uri: track.uri,
      name: track.name,
      artist: track.artist,
      artistId: track.artistId,
      image: track.image,
      duration: track.duration,
      reason: track.reason,
    });
    const columnsGenre = (name: string): ColumnGenre => ({
      name,
      label: camelize(name),
    });
    return {
      lang,
      cover: rowImage,
      // The chain's first ring: the playing track, so its own column can open.
      playing: {
        uri: item.uri,
        name: item.name || item.metadata?.title || "",
        artist: seed.artist?.name,
        artistId: seed.artist?.spotifyId,
        image: item.metadata?.image_url,
        duration: (item as { duration?: { milliseconds?: number } }).duration
          ?.milliseconds,
      },
      artist: async (id: string, name: string) => {
        const panel = await readArtistPanel(
          Spicetify.GraphQL,
          { spotifyId: id, name },
          discoveryLocale(),
          lifetime,
        );
        if (!panel) return undefined;
        return {
          artist: {
            id,
            name: panel.artist.name,
            image: panel.artist.image,
          },
          genres: artistGenreObservations(id, deps)
            .slice(0, 6)
            .map(([genre]) => columnsGenre(genre)),
          topTracks: panel.tracks.slice(0, 5).map((track) => ({
            uri: track.uri,
            name: track.name,
            artist: panel.artist.name,
            artistId: id,
            image: track.image,
            duration: track.duration,
          })),
          similar: panel.related.slice(0, 4).map((artist) => ({
            id: artist.spotifyId,
            name: artist.name,
            image: artist.image,
          })),
        };
      },
      // 2.90 — the column asks through its one entry point (`genreColumnRow`),
      // which owns the seed shape, the debug record and the decision. This call
      // site only says what the seed is: the track's genre evidence, the playing
      // artist and the neighbours the flyout has already fetched.
      genre: async (name: string) =>
        genreColumnRow({
          genre: name,
          lang,
          // 2.93 — the names the row's decision backs: iTunes' lone «Ambient»
          // (title «Electronic» on Deezer + MusicBrainz) is a chip, not a seed.
          // Before a decision exists, this recording's own stored record is
          // excluded the same way — it is what the row refused to draw.
          seedGenres: seedGenreNames(evidence, seedRow, {
            stale: seedRow
              ? undefined
              : ownRecordChips(seed.track, deps).map((chip) => chip.name),
          }),
          seedArtist: seed.artist?.name,
          seedArtistId: seed.artist?.spotifyId,
          seedNeighbours: neighbourSeeds(),
          // 2.98 — the flyout's own verdict on the neighbour source: an empty
          // list after a failed/cut family read is «could not read them», not
          // «this seed has no neighbours». The row is drawn either way; the
          // difference is that the record only lives an hour (provisional) and
          // the next opening asks again (live Bonobo: MusicBrainz 503 → the
          // fine page's general list kept for 30 days).
          neighboursIncomplete: neighboursIncomplete(),
        }),
      // «Buradan devam et»: that track's neighbours, asked from its own seed.
      // 2.80: the same seed asked twice shares one flight; a different seed in
      // the column lane aborts the one it replaces.
      reference: async (track: ColumnTrack) => {
        const family = await familyFlight("reference", track.uri, (signal) =>
          readTrackFamily(
            Spicetify.GraphQL,
            [],
            {
              track: {
                title: track.name,
                artist: track.artist ?? "",
                album: "",
                durationMs: track.duration ?? 0,
                uri: track.uri,
              },
              artistIds: new Set(track.artistId ? [track.artistId] : []),
            },
            discoveryLocale(),
            signal,
            deps,
            { force: true },
          ),
        ).catch(() => undefined);
        return (family?.tracks ?? []).slice(0, 6).map((row) =>
          toColumnTrack({
            uri: row.uri,
            name: row.name,
            artist: row.artistName,
            artistId: row.artistId,
            image: row.image,
            duration: row.duration,
            reason: familyReasonLabel(row, lang),
          }),
        );
      },
      play: canPlay()
        ? (uri: string) => {
            shelfPlayIntent = beginPlay(uri);
            void Spicetify.Player.playUri(uri).catch(() =>
              notify("Could not start playback"),
            );
          }
        : undefined,
      queue:
        typeof Spicetify.addToQueue === "function"
          ? (uri: string) =>
              void Promise.resolve(Spicetify.addToQueue?.([{ uri }])).catch(
                () => notify("Could not add to queue"),
              )
          : undefined,
      radio: canRadio()
        ? (uri: string) => {
            void Promise.resolve(
              trackRadioContext(Spicetify.Platform?.RequestBuilder, uri),
            )
              .then((context) =>
                context ? Spicetify.Player.playUri(context) : undefined,
              )
              .catch(() => notify("Could not start playback"));
          }
        : undefined,
      profile: (artist: ColumnArtist) => {
        if (!/^[A-Za-z0-9]{22}$/.test(artist.id)) return;
        Spicetify.Platform?.History?.push?.(`/artist/${artist.id}`);
      },
      card: (name: string) => void clickGenreTag(name),
    };
  };
  const actions = (): CoverAction[] => {
    if (!active()) return [];
    const result: CoverAction[] = [];
    if (canOpen())
      result.push({
        label: tr("This track’s family", lang),
        run: (from) => void openFamily(from),
      });
    if (canRadio())
      result.push({
        label: tr("Start radio", lang),
        run: () => void startRadio(),
      });
    const artist = seed.artist;
    if (
      artist &&
      typeof Spicetify.PopupModal?.display === "function" &&
      typeof Spicetify.GraphQL?.Request === "function"
    )
      result.push({
        label: tr("Artist profile", lang),
        run: (from) => {
          if (!active()) return;
          const shell = openTrackPanel(
            tr("Artist profile", lang),
            lang,
            `track-artist:${item.uri}`,
            from,
          );
          if (shell) void shell.sidebar.openFromGrid(artist, from);
        },
      });
    return result;
  };
  coverBindings.set(container, (host) => {
    const scope =
      host.closest(
        '[data-testid="now-playing-widget"], .main-nowPlayingWidget',
      ) ??
      host.closest('[data-testid="now-playing-bar"]') ??
      host;
    const next = actions().length
      ? scope.querySelector<HTMLElement>(
          '[data-testid^="CoverSlot"], .main-nowPlayingWidget-coverArt',
        )
      : null;
    if (next === cover) return;
    unbind?.();
    cover = next;
    unbind = cover
      ? bindCoverMenu(cover, tr("Album cover", lang), actions, lifetime)
      : undefined;
  });
  lifetime.addEventListener(
    "abort",
    () => {
      coverBindings.delete(container);
      unbind?.();
    },
    { once: true },
  );
  // Publish as soon as the track is set up: a live probe must be able to read
  // the hook before a flyout was ever opened.
  neighborReport("idle");
  return {
    setGenres(genres: GenreEvidence[], row?: GenreResult) {
      // The screen's rows are the evidence: the handed-over genres plus the
      // chips the artist/Deezer path adds, never one without the other.
      evidence = mergeGenreEvidence(genres, chipEvidence(), hostEvidence);
      // 2.93 — the row whose decision the evidence belongs to: the TUR column's
      // seed leaves out names only a provider the decision did not rest on gave.
      seedRow = row;
      cached = undefined;
      empty = false;
      neighborReport("genres");
      // A question that was waiting on this evidence can now run.
      genreArrived?.();
    },
    shelf() {
      const queue = Spicetify.addToQueue;
      return {
        track: item.uri,
        // S3's list is this track's neighbors; the flyout names it, so the
        // host hands over the same title the capsule already shows.
        trackName: item.name || item.metadata?.title || "",
        seedArtistId: seed.artist?.spotifyId,
        counts: new Map(
          seed.artist
            ? artistGenreObservations(seed.artist.spotifyId, deps).map(
                ([name, count]) => [genreKey(name), count],
              )
            : [],
        ),
        actions: {
          playing: () =>
            Spicetify.Player.data?.isPaused === false
              ? Spicetify.Player.data.item?.uri
              : undefined,
          neighbors: (again?: boolean) => neighborTracks(again),
          radio: canRadio() ? () => void startRadio() : undefined,
          play: canPlay()
            ? (uri: string) => {
                // The shelf's own request, with its own operation id: a track
                // change inside the window is only "ours" for this exact URI.
                shelfPlayIntent = beginPlay(uri);
                void Spicetify.Player.playUri(uri).catch(() =>
                  notify("Could not start playback"),
                );
              }
            : undefined,
          queue:
            typeof queue === "function"
              ? (uri: string) =>
                  void queue([{ uri }]).catch(() =>
                    notify("Could not add to queue"),
                  )
              : undefined,
          // 2.74: the flyout's child columns — one connection object.
          columns: columnsSource(),
        },
      };
    },
    mount(target: HTMLElement = container) {
      chip = undefined;
      if (!canDeep() || !title) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "wtg-family-all";
      const label = document.createElement("span");
      label.textContent = familyChipLabel(safeStorage(), lang);
      button.dataset.label = label.textContent;
      button.lang = lang;
      button.append(label);
      button.title = tr("Artists, tracks and albums close to this track", lang);
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => shelves.get(container)?.deep());
      target.append(button);
      chip = button;
    },
  };
}

function mountGrain(surface: HTMLElement) {
  const grain = document.createElement("span");
  grain.className = "wtg-grain";
  grain.setAttribute("aria-hidden", "true");
  surface.append(grain);
}

function designSource(text: string) {
  const source = document.createElement("span");
  source.className = "wtg-design-source";
  source.textContent = text;
  return source;
}

function familySource(text: string, prefix = "") {
  const badge = document.createElement("span");
  badge.className = "wtg-family-source";
  badge.textContent = prefix + text;
  return badge;
}

function familyRowDetail(name: string, source: HTMLElement) {
  const detail = document.createElement("span");
  detail.className = "wtg-family-row-detail";
  detail.append(relatedName(name), source);
  return detail;
}

function openTrackPanel(
  label: string,
  lang: Lang,
  stateKey: string,
  from: HTMLElement,
  family = false,
) {
  retireGenreCard?.();
  disposeGenreTasting?.();
  const requestId = ++genreRequestId;
  const card = document.createElement("div");
  card.className = "wtg-info-card wtg-family-card";
  card.dataset.wtgPopup = String(requestId);
  const active = () => card.isConnected && requestId === genreRequestId;
  const sidebar = attachArtistPanel(
    card,
    lang,
    () => stateKey,
    active,
    undefined,
    (reason) => {
      retire(reason);
      Spicetify.PopupModal.hide();
      if (from.isConnected) from.focus({ preventScroll: true });
    },
  );
  sidebar.panel.classList.add("wtg-track-panel");
  if (family) {
    card.classList.add("wtg-design-neighbors");
    sidebar.panel.classList.add("wtg-family-panel");
  }
  let missing = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const replace = () => retire("replaced");
  const retire = (reason: PanelDismissReason) => {
    clearInterval(timer);
    sidebar.dismiss(reason);
    removeGenreCard(card);
    if (retireGenreCard === replace) retireGenreCard = undefined;
    if (reconcileGenreCard === reconcile) reconcileGenreCard = undefined;
  };
  const reconcile = () => {
    if (!active()) {
      const copy = document.querySelector(`[data-wtg-popup="${requestId}"]`);
      if (!copy) return;
      copy.replaceWith(card);
    }
    missing = 0;
    if (sidebar.needsAnchor()) sidebar.reanchor();
  };
  retireGenreCard = replace;
  reconcileGenreCard = reconcile;
  try {
    Spicetify.PopupModal.display({
      title: label.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
      content: card,
    });
  } catch {
    replace();
    return;
  }
  if (!active()) {
    replace();
    return;
  }
  if (typeof MutationObserver !== "undefined") {
    watchGenreCards();
    timer = setInterval(() => {
      reconcile();
      if (active()) missing = 0;
      else if (++missing === 2) retire("popup-detached");
    }, 500);
  }
  return { sidebar, active };
}

function showFamily(
  family: TrackFamily,
  item: Spicetify.PlayerTrack,
  title: string,
  lang: Lang,
  from: HTMLElement,
) {
  const label = tr("Around {track}", lang).replace("{track}", () => title);
  const shell = openTrackPanel(label, lang, `family:${item.uri}`, from, true);
  if (!shell) return;
  const { sidebar, active } = shell;

  const buttonFor = (
    label: string,
    css: string,
    action: (button: HTMLButtonElement) => void,
    staysInPanel = false,
  ) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = css;
    button.textContent = label;
    button.addEventListener("click", (event) => {
      if (staysInPanel) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (active()) action(button);
    });
    return button;
  };
  const imageFor = (image: string | undefined, name: string, css: string) =>
    rowImage(image, Array.from(name)[0] ?? "", css);
  const disclose = (
    parent: HTMLElement,
    nodes: HTMLElement[],
    count: number,
    css: string,
    label: string,
  ) => {
    parent.append(...nodes);
    if (nodes.length <= count) return;
    const toggle = buttonFor(label, css, () =>
      paint(toggle.getAttribute("aria-expanded") !== "true"),
    );
    const paint = (expanded: boolean) => {
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.textContent = expanded ? tr("Show less", lang) : label;
      nodes.slice(count).forEach((node) => {
        node.hidden = !expanded;
      });
    };
    paint(false);
    parent.append(toggle);
  };
  const body = document.createElement("div");
  body.className = "wtg-family-body";
  const chips = document.createElement("div");
  chips.className = "wtg-family-chips";
  disclose(
    chips,
    family.genres.map(({ name, source, broad }) => {
      const chip = buttonFor(
        "",
        `wtg-family-chip${broad ? " wtg-family-chip--broad" : ""}`,
        () => void clickGenreTag(name),
      );
      const label = document.createElement("span");
      label.textContent = camelize(name);
      chip.append(label, familySource(sourceLabel(source, lang), " · "));
      return chip;
    }),
    4,
    "wtg-family-more-genres",
    `+${family.genres.length - 4}`,
  );
  if (family.genres.length) {
    const primary = family.genres[0];
    const context = document.createElement("div");
    context.className = "wtg-design-context";
    const source = sourceLabel(primary.source, lang);
    const why = document.createElement("p");
    const scope = tr(primary.broad ? "Broad genre" : "Fine genre", lang);
    const count = new Intl.NumberFormat(lang).format(family.tracks.length);
    why.textContent = `${camelize(primary.name)} · ${scope} · ${source} · ${count} ${tr("neighbors", lang)}`;
    context.append(chips, designSource(source), why);
    body.append(context);
  }
  const status = document.createElement("span");
  status.setAttribute("role", "status");
  const trackRows = new Map<string, HTMLButtonElement>();
  const player = Spicetify.Player;
  const syncPlayingRows = () => {
    const data = player.data;
    for (const [uri, row] of trackRows) {
      if (data?.item?.uri === uri && data.isPaused === false)
        row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
  };
  let playing = false;
  const play = async (uri: string, radio: boolean) => {
    if (playing) return;
    playing = true;
    status.textContent = "";
    try {
      const context = radio
        ? await trackRadioContext(Spicetify.Platform?.RequestBuilder, uri)
        : uri;
      if (!active()) return;
      if (!context) throw Error("Unavailable playback context");
      await player.playUri(context);
      if (active()) syncPlayingRows();
    } catch {
      if (active()) status.textContent = tr("Could not start playback", lang);
    } finally {
      playing = false;
    }
  };
  const attribution = ({ reason, source }: FamilyAttribution) => {
    const labels = {
      seed: "Artist",
      album: "Album",
      label: "Record label",
      fine: "Style",
      related: "Similar artists",
      broad: "Broad",
    } as const;
    return familySource(
      `${tr(labels[reason], lang)} · ${sourceLabel(source, lang)}`,
    );
  };
  if (family.tracks.length) {
    const count = new Intl.NumberFormat(lang).format(family.tracks.length);
    const { group, heading } = discoverySection(tr("Nearest tracks", lang));
    group.classList.add("wtg-design-neighbor-tracks");
    const pagination = document.createElement("div");
    pagination.className = "wtg-design-pagination";
    const counter = document.createElement("span");
    const limit = 6;
    const rows: HTMLButtonElement[] = [];
    heading.classList.add("wtg-track-count");

    family.tracks.forEach((track, index) => {
      const row = buttonFor(
        "",
        "wtg-artist-track wtg-family-track",
        () => void play(track.uri, false),
      );
      const rank = document.createElement("span");
      rank.className = "wtg-artist-rank";
      rank.textContent = String(index + 1);
      const duration = document.createElement("span");
      duration.className = "wtg-artist-duration";
      if (track.duration !== undefined) {
        const seconds = Math.floor(track.duration / 1000);
        duration.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      }
      row.title = track.name;
      trackRows.set(track.uri, row);
      const detail = document.createElement("span");
      detail.className = "wtg-family-row-detail";
      detail.append(relatedName(track.name));
      if (track.artistName) {
        const credit = document.createElement("span");
        credit.className = "wtg-family-credit";
        credit.textContent = track.artistName;
        detail.append(credit);
      }
      detail.append(attribution(track));
      row.append(
        rank,
        imageFor(track.image, track.name, "wtg-info-cover"),
        detail,
        duration,
      );
      rows.push(row);
      group.append(row);
    });
    const more = buttonFor("", "wtg-design-more", () =>
      paint(more.getAttribute("aria-expanded") !== "true"),
    );
    const paint = (expanded: boolean) => {
      const visible = expanded ? rows.length : Math.min(limit, rows.length);
      rows.forEach((row, i) => {
        row.hidden = i >= visible;
      });
      heading.textContent = `${tr("Nearest tracks", lang)} · ${new Intl.NumberFormat(lang).format(visible)}`;
      counter.textContent = `${visible} / ${count} ${tr("neighbors", lang)}`;
      more.setAttribute("aria-expanded", String(expanded));
      more.textContent = expanded
        ? tr("Show less", lang)
        : tr("Show more", lang);
    };
    pagination.append(counter);
    if (rows.length > limit) pagination.append(more);
    paint(false);
    group.append(pagination);
    body.append(group);
  }
  if (family.artists.length) {
    const { group } = discoverySection(tr("Similar artists", lang));
    const rows = family.artists.map((artist) => {
      const row = buttonFor(
        "",
        "wtg-info-related-artist wtg-family-artist",
        () => sidebar.openFromGrid(artist, from),
        true,
      );
      row.title = artist.name;
      row.append(
        imageFor(artist.image, artist.name, "wtg-info-related-avatar"),
        familyRowDetail(artist.name, attribution(artist)),
      );
      return row;
    });
    disclose(
      group,
      rows,
      6,
      "wtg-family-more-artists",
      tr("+{count} more", lang).replace(
        "{count}",
        String(family.artists.length - 6),
      ),
    );
    body.append(group);
  }
  if (family.albums.length) {
    const { group } = discoverySection(tr("Albums", lang));
    for (const album of family.albums) {
      const row = infoLink("", album.uri, `/album/${album.uri.slice(14)}`);
      row.className = "wtg-info-related-artist wtg-family-album";
      row.title = album.name;
      row.append(
        imageFor(album.image, album.name, "wtg-info-cover"),
        familyRowDetail(album.name, attribution(album)),
      );
      group.append(row);
    }
    body.append(group);
  }
  const artist =
    item.artists
      ?.map((a) => a.name)
      .filter(Boolean)
      .join(", ") ||
    item.metadata?.artist_name ||
    "";
  const byline = document.createElement("span");
  byline.className = "wtg-family-byline";
  const trackTitle = document.createElement("span");
  trackTitle.className = "wtg-artist-name wtg-family-title";
  trackTitle.textContent = trackTitle.title = tr("Neighbors", lang);
  byline.textContent = [title, artist].filter(Boolean).join(" · ");
  const cover = imageFor(
    spotifyImage(item.metadata?.image_url) ??
      spotifyImage(item.metadata?.image_xlarge_url),
    title,
    "wtg-info-cover wtg-family-cover",
  );
  const radio = buttonFor(
    tr("Start radio", lang),
    "wtg-artist-radio wtg-family-radio",
    () => void play(item.uri, true),
  );
  const paintFamily = () =>
    sidebar.showCustom(
      from,
      label,
      cover,
      [trackTitle, byline],
      body,
      [radio, status],
      paintFamily,
      () => {
        syncPlayingRows();
        for (const event of ["songchange", "onplaypause"])
          player.addEventListener?.(event, syncPlayingRows);
        return () => {
          for (const event of ["songchange", "onplaypause"])
            player.removeEventListener?.(event, syncPlayingRows);
        };
      },
    );
  paintFamily();
  return true;
}

const genreTranslations = {
  englishSource: "English source",
  source: "Source",
  topArtists: "Top Artists",
  related: "Related genres",
} as const;

const spotifyId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9]{22}$/.test(id);

export async function clickGenreTag(
  genre: string,
  badge?: ReturnType<typeof sourceBadge>,
) {
  retireGenreCard?.();
  disposeGenreTasting?.();
  const requestId = ++genreRequestId;
  // Provisional identity is for genres without a verified Spotify ID and for
  // selections made while the existing genre lookup is still in flight.
  const fallbackId = `term:${genre.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ")}`;
  let genreId = fallbackId;
  const stateKey = () => genreId;
  expirePanelState(Date.now());
  const title = camelize(genre);
  const lang = currentLang(safeStorage());
  const oneLiner = seedNoteFor(lang, genre);
  const fallback: PopupInfo = {
    query: genre,
    lang,
    description: null,
    fallbackNote: false,
    attribution: [],
  };
  const card = document.createElement("div");
  card.className = "wtg-info-card wtg-design-genre";
  card.dataset.wtgPopup = String(requestId);
  const main = document.createElement("div");
  main.className = "wtg-info-main";
  const header = document.createElement("header");
  const head = document.createElement("div");
  head.className = "wtg-design-head";
  const eyebrow = document.createElement("span");
  eyebrow.className = "wtg-design-label";
  eyebrow.textContent = tr("Genre", lang);
  const name = document.createElement("h2");
  name.textContent = title;
  const summary = document.createElement("div");
  summary.className = "wtg-design-summary";
  head.append(eyebrow, name, summary);
  if (badge?.text) {
    const source = designSource(badge.text);
    source.title = badge.title;
    head.append(source);
  }
  const close = document.createElement("button");
  close.type = "button";
  close.className = "wtg-design-close";
  close.textContent = "×";
  close.setAttribute("aria-label", tr("Close", lang));
  close.addEventListener("click", () => {
    if (!current()) return;
    retire("popup-detached");
    Spicetify.PopupModal.hide();
  });
  head.append(close);
  const intro = document.createElement("div");
  const cachedInfo = savedGenreInfo(genre, lang)?.info;
  if (oneLiner || cachedInfo)
    renderIntro(intro, cachedInfo ?? fallback, oneLiner);
  header.append(head, intro);
  const artists = discoverySection(tr(genreTranslations.topArtists, lang));
  const artistHead = document.createElement("div");
  artistHead.className = "wtg-design-section-head";
  artistHead.append(artists.heading);
  artists.group.prepend(artistHead);
  const playlists = discoverySection(tr("Community playlists", lang));
  artists.group.className += " wtg-design-artists";
  playlists.group.className += " wtg-design-playlists";
  const artistBody = document.createElement("div");
  artists.group.appendChild(artistBody);
  const showArtistLoading = () => {
    artists.group.setAttribute("aria-busy", "true");
    artistBody.replaceChildren(artistSkeleton());
  };
  showArtistLoading();
  playlists.group.setAttribute("aria-busy", "true");
  const discovery = discoverySection(tr("Explore", lang));
  const links = document.createElement("div");
  links.className = "wtg-info-links";
  const targets = discoveryTargets(genre, lang);
  targets.forEach((target) => links.appendChild(discoveryLink(target, lang)));
  const footer = discovery.group;
  footer.className += " wtg-design-footer";
  const explore = document.createElement("details");
  const trigger = document.createElement("summary");
  trigger.textContent = `${tr("Explore", lang)} →`;
  explore.append(trigger, links);
  footer.replaceChildren(explore);
  const column = document.createElement("div");
  column.className = "wtg-design-column";
  main.append(header, artists.group, playlists.group);
  column.append(main);
  if (targets.length) column.append(footer);
  card.append(column);
  mountGrain(card);
  // The host interpolates the title into HTML and an attribute.
  Spicetify.PopupModal.display({
    title: title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`),
    content: card,
  });
  const cardNetwork = new AbortController();
  let activeCard = true;
  const current = () =>
    activeCard &&
    requestId === genreRequestId &&
    document.contains?.(card) !== false;
  const player = Spicetify.Player;
  const tasting =
    typeof player?.playUri === "function" && typeof player?.pause === "function"
      ? createTasting(player, current)
      : undefined;
  const sidebar = attachArtistPanel(card, lang, stateKey, current, tasting);
  let shell = card.closest("generic-modal");
  let popup = card.closest(".spicetify-popup-content");
  const onHostClose = (event: MouseEvent) => {
    const target = event.target as Element | null;
    if (
      shell?.contains(target) &&
      (target?.closest(".spicetify-popup-closeBtn") ||
        target?.matches(".GenericModal__overlay"))
    )
      retire("popup-detached");
  };
  document.addEventListener?.("click", onHostClose, true);
  let missing = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  function retire(reason: "popup-detached" | "replaced") {
    activeCard = false;
    cardNetwork.abort();
    window.removeEventListener?.("online", onCardOnline);
    window.removeEventListener?.("offline", onCardOffline);
    clearInterval(timer);
    document.removeEventListener?.("click", onHostClose, true);
    sidebar.dismiss(reason);
    disposeGenreTasting?.();
    if (retireGenreCard === replace) retireGenreCard = undefined;
    if (reconcileGenreCard === reconcile) reconcileGenreCard = undefined;
    removeGenreCard(card);
  }
  const replace = () => retire("replaced");
  function reconcile() {
    if (!activeCard) return;
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>("[data-wtg-popup]"),
    );
    if (!current()) {
      const copy = candidates.find(
        (node) => node.dataset.wtgPopup === String(requestId),
      );
      if (copy) copy.replaceWith(card);
      else {
        // The host can replace all inner content without copying our marker.
        // Only reclaim a blank surface inside the same, still-open popup.
        const host = popup?.isConnected
          ? popup
          : shell?.querySelector(".spicetify-popup-content");
        const liveTitle = shell?.querySelector(
          ".spicetify-popup-title",
        )?.textContent;
        if (
          host &&
          liveTitle === title &&
          !host.textContent?.trim() &&
          !host.querySelector("button, a, input")
        ) {
          (host.querySelector("main") ?? host).append(card);
        }
      }
      if (current()) {
        missing = 0;
        shell = card.closest("generic-modal");
        popup = card.closest(".spicetify-popup-content");
        sidebar.reanchor();
      }
    } else if (column.parentElement !== card || sidebar.needsAnchor()) {
      card.replaceChildren(column, sidebar.backdrop, sidebar.panel);
      sidebar.reanchor();
    }
    for (const node of candidates) if (node !== card) removeGenreCard(node);
  }
  retireGenreCard = replace;
  reconcileGenreCard = reconcile;
  if (typeof MutationObserver !== "undefined") {
    watchGenreCards();
    reconcile();
    timer = setInterval(() => {
      reconcile();
      if (current()) missing = 0;
      else if (++missing === 2) retire("popup-detached");
    }, 500);
  }
  if (tasting) {
    const changed = () => tasting.check();
    const dispose = () => {
      player.removeEventListener?.("songchange", changed);
      player.removeEventListener?.("onplaypause", changed);
      tasting.stop();
      if (disposeGenreTasting === dispose) disposeGenreTasting = undefined;
    };
    disposeGenreTasting = dispose;
    player.addEventListener?.("songchange", changed);
    player.addEventListener?.("onplaypause", changed);
  }
  const api = Spicetify.GraphQL;
  let cardLookup = new AbortController();
  const cardSignal = () =>
    AbortSignal.any([cardNetwork.signal, cardLookup.signal]);
  const resolveMapping = (signal: AbortSignal) =>
    resolveGenreUri(api, genre, safeStorage(), Date.now(), signal);
  const getDescription = (signal: AbortSignal) =>
    fetchGenreInfo(genre, lang, { interactive: true, signal }).catch(
      () => undefined,
    );
  const syncPanel = (uri?: string | null) => {
    if (!current()) return;
    const resolvedId = pathForGenreUri(uri)?.slice("/genre/".length);
    if (resolvedId) {
      const provisional = panelState.get(fallbackId);
      const canonical = panelState.get(resolvedId);
      if (provisional && (!canonical || provisional.at >= canonical.at)) {
        panelState.set(resolvedId, provisional);
      }
      panelState.delete(fallbackId);
      genreId = resolvedId;
    }
    sidebar.restore();
  };
  const cardStart = cardSignal();
  const genreUri = resolveMapping(cardStart);
  const savedUri = staleGenreUri(genre, safeStorage());
  const restorePanel = savedUri
    ? (syncPanel(savedUri), Promise.resolve())
    : genreUri.then((uri) => {
        if (!cardStart.aborted) syncPanel(uri);
      });
  const description = getDescription(cardStart);
  let notes = cachedInfo;
  const updateDetails = (found?: GenreInfo) => {
    if (!current()) return;
    if (found?.description || !notes?.description) notes = found;
    const info = notes ?? fallback;
    renderIntro(intro, info, oneLiner);
    discovery.group.querySelector(".wtg-info-related")?.remove();
    if (found?.related.length && targets.length) {
      const related = document.createElement("div");
      related.className = "wtg-info-related";
      const label = document.createElement("span");
      label.className = "wtg-design-label";
      label.textContent = tr(genreTranslations.related, lang);
      const strip = document.createElement("div");
      strip.className = "wtg-design-related-strip";
      related.append(label, strip);
      for (const item of found.related) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = item.name;
        chip.addEventListener("click", () => void clickGenreTag(item.name));
        strip.append(chip);
      }
      footer.prepend(related);
    }
  };
  const updateIntro = description.then((found) => {
    if (!cardStart.aborted) updateDetails(found);
  });
  const loadArtists = async () => {
    const rows = await withinDiscoveryBudget(async (signal) => {
      const info = await description;
      if (signal.aborted || !current()) return;
      return findArtists(
        api,
        genre,
        info?.artists ?? [],
        discoveryLocale(),
        signal,
      );
    }, 8000);
    if (!current()) return;
    artists.group.removeAttribute("aria-busy");
    if (rows?.length) {
      artistCount = rows.length;
      updateSummary();
      artists.heading.textContent = `${tr(genreTranslations.topArtists, lang)} ${rows.length}`;
      const radio = artistRadio(rows[0], lang, current, "wtg-info-radio");
      if (radio) {
        const icon = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "svg",
        );
        icon.setAttribute("viewBox", "0 0 16 16");
        icon.setAttribute("width", "14");
        icon.setAttribute("height", "14");
        icon.setAttribute("aria-hidden", "true");
        const waves = document.createElementNS(icon.namespaceURI, "path");
        waves.setAttribute(
          "d",
          "M5.2 10.8a4 4 0 0 1 0-5.6m5.6 0a4 4 0 0 1 0 5.6M3.1 12.9a7 7 0 0 1 0-9.8m9.8 0a7 7 0 0 1 0 9.8M8 8h.01",
        );
        waves.setAttribute("fill", "none");
        waves.setAttribute("stroke", "currentColor");
        waves.setAttribute("stroke-width", "1.5");
        waves.setAttribute("stroke-linecap", "round");
        icon.append(waves);
        radio[0].prepend(icon);
        radio[0].title = radio[0].ariaLabel ?? "";
        artistHead.append(radio[0]);
        artists.group.append(radio[1]);
      }
      artistBody.replaceChildren(
        renderArtists(rows, lang, current, sidebar, tasting),
      );
      return;
    }
    const row = document.createElement("div");
    row.className = "wtg-info-artists-state";
    const status = document.createElement("span");
    status.setAttribute("role", "status");
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "wtg-info-artists-retry";
    retry.textContent =
      lang === "tr" ? tr("Retry artist search", lang) : "Try again";
    retry.addEventListener(
      "click",
      () => {
        if (!current()) return;
        showArtistLoading();
        void loadArtists();
      },
      { once: true },
    );
    row.append(status, retry);
    artistBody.replaceChildren(row);
    status.textContent = tr(
      rows ? "No artists found for this genre" : "Could not load artists",
      lang,
    );
  };
  let artistCount: number | undefined;
  let trackCount: number | undefined;
  const updateSummary = () => {
    const format = new Intl.NumberFormat(lang);
    summary.textContent = [
      trackCount === undefined
        ? ""
        : `${format.format(trackCount)} ${tr("tracks", lang)}`,
      artistCount === undefined
        ? ""
        : `${format.format(artistCount)} ${tr("artists", lang)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  };
  const updateArtists = loadArtists();
  if (tasting)
    void genreTastingTracks(api, genre).then((result) => {
      if (!current() || !result?.tracks.length) return;
      trackCount = result.total;
      updateSummary();
      const { group } = discoverySection(tr("Top tracks · 30 sec taste", lang));
      group.className += " wtg-design-tastes";
      result.tracks.forEach((track, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "wtg-artist-track";
        button.setAttribute("aria-pressed", "false");
        const rank = document.createElement("span");
        rank.className = "wtg-artist-rank";
        rank.textContent = String(index + 1);
        rank.setAttribute("aria-hidden", "true");
        const identity = document.createElement("span");
        identity.className = "wtg-design-identity";
        identity.append(relatedName(track.name));
        if (track.album) {
          const album = document.createElement("small");
          album.className = "wtg-design-meta";
          album.textContent = track.album;
          identity.append(album);
        }
        const time = document.createElement("span");
        time.className = "wtg-artist-duration";
        time.textContent = "0:30";
        button.append(
          rank,
          rowImage(track.image, "♫", "wtg-info-cover"),
          identity,
          time,
        );
        let ticker: ReturnType<typeof setInterval> | undefined;
        const paint = (state: "idle" | "playing") => {
          clearInterval(ticker);
          button.setAttribute("aria-pressed", String(state === "playing"));
          time.textContent = state === "playing" ? "0:00 / 0:30" : "0:30";
          if (state === "playing") {
            const start = performance.now();
            ticker = setInterval(() => {
              const seconds = Math.min(
                30,
                Math.floor((performance.now() - start) / 1000),
              );
              time.textContent = `0:${String(seconds).padStart(2, "0")} / 0:30`;
            }, 250);
          }
        };
        button.addEventListener(
          "click",
          () => void tasting.toggle(track.uri, paint),
        );
        group.append(button);
      });
      artists.group.after(group);
    });
  const curated = targets.length
    ? curatorPlaylist(api, genre)
    : Promise.resolve(undefined);
  const updateOfficial = (
    targets.length
      ? officialPlaylist(genre, safeStorage())
      : Promise.resolve(undefined)
  ).then((id) => {
    if (!current() || !targets.length) return;
    links.prepend(
      discoveryLink(
        id
          ? { key: "official", href: `/playlist/${id}` }
          : {
              key: "playlistSearch",
              href: `/search/${encodeDiscoveryTerm(genre.trim())}/playlists`,
            },
        lang,
      ),
    );
  });
  const updatePlaylists = withinDiscoveryBudget((signal) =>
    findPlaylists(
      (term) => searchGenre(api, "playlists", term, signal),
      genre,
      description.then((info) => info?.related ?? []),
      signal,
    ),
  ).then(async (result) => {
    const curatedRow = await curated;
    if (!current()) return;
    playlists.group.removeAttribute("aria-busy");
    const rows = result?.rows.filter((row) => row.id !== curatedRow?.id) ?? [];
    if (!rows.length && !curatedRow) return playlists.group.remove();
    if (result?.near)
      playlists.heading.textContent = tr(
        "No results for {genre} — {near} playlists",
        lang,
      )
        .replace("{genre}", () => title)
        .replace("{near}", () => result.near!);
    const grid = renderPlaylists(rows, lang, current, false, tasting);
    if (curatedRow) {
      const featured = renderPlaylists([curatedRow], lang, current, true);
      grid.prepend(...Array.from(featured.children));
    }
    playlists.group.append(grid);
  });
  let genreLink: HTMLElement | undefined;
  let genreLinkPath: string | undefined;
  const updateMapping = (uri?: string | null) => {
    if (!current() || !targets.length) return;
    const path = pathForGenreUri(uri);
    if (path === genreLinkPath) return;
    genreLinkPath = path;
    genreLink?.remove();
    genreLink = undefined;
    if (!path) return;
    const target = discoveryTargets(genre, lang, path).find(
      (item) => item.key === "genre",
    );
    if (target) {
      genreLink = discoveryLink(target, lang);
      links.prepend(genreLink);
    }
  };
  if (savedUri) updateMapping(savedUri);
  const updateGenre = genreUri.then((uri) => {
    if (!cardStart.aborted) updateMapping(uri);
  });
  function onCardOffline() {
    cardLookup.abort();
  }
  function onCardOnline() {
    if (!current()) return;
    cardLookup.abort();
    cardLookup = new AbortController();
    const signal = cardSignal();
    void getDescription(signal).then((info) => {
      if (!signal.aborted) updateDetails(info);
    });
    void resolveMapping(signal).then((uri) => {
      if (!signal.aborted && current()) {
        updateMapping(uri);
        if (genreId === fallbackId && pathForGenreUri(uri)) syncPanel(uri);
      }
    });
  }
  window.addEventListener?.("offline", onCardOffline);
  window.addEventListener?.("online", onCardOnline);
  await Promise.all([
    updateIntro,
    restorePanel,
    updateArtists,
    updatePlaylists,
    updateGenre,
    updateOfficial,
  ]);
}

type PopupInfo = Pick<
  GenreInfo,
  "query" | "lang" | "description" | "fallbackNote" | "attribution"
> &
  Partial<Pick<GenreInfo, "descUrl" | "descSource" | "descLang">>;

function discoverySection(label: string) {
  const group = document.createElement("section");
  const heading = document.createElement("h3");
  heading.textContent = label;
  group.appendChild(heading);
  return { group, heading };
}

function artistSkeleton() {
  const grid = document.createElement("div");
  grid.className = "wtg-info-artists";
  grid.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) {
    const cell = document.createElement("div");
    cell.className = "wtg-info-artist-skeleton";
    const circle = document.createElement("span");
    circle.className = "wtg-info-avatar";
    const bar = document.createElement("span");
    bar.className = "wtg-info-artist-skeleton-bar";
    cell.append(circle, bar);
    grid.appendChild(cell);
  }
  return grid;
}

function infoLink(name: string, href: string, path?: string) {
  const a = document.createElement("a");
  a.textContent = name;
  a.href = href;
  if (path) {
    a.addEventListener("click", (event) => {
      if (
        event?.defaultPrevented ||
        event?.metaKey ||
        event?.ctrlKey ||
        event?.altKey ||
        event?.shiftKey
      )
        return;
      const history = Spicetify.Platform?.History;
      if (typeof history?.push === "function") {
        try {
          history.push(path);
          event?.preventDefault();
        } catch {
          /* Keep the native link as a fallback. */
        }
      }
      Spicetify.PopupModal.hide();
    });
  } else {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  }
  return a;
}

const discoveryActions: Record<string, [string, string]> = {
  official: ["Genre’s official playlist", "♫"],
  playlistSearch: ["Search genre playlists", "♫"],
  genre: ["Genre page", "▦"],
  wiki: ["Wikipedia", "W"],
  discogs: ["Discogs", "◉"],
  search: ["Search on Spotify", "⌕"],
};

function discoveryLink(target: { key: string; href: string }, lang: Lang) {
  const [label, glyph] = discoveryActions[target.key];
  const path = target.href.startsWith("/") ? target.href : undefined;
  const a = infoLink(
    tr(label, lang),
    path ? `https://open.spotify.com${path}` : target.href,
    path,
  );
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = glyph;
  a.prepend(icon);
  return a;
}

function renderIntro(
  container: HTMLElement,
  info: PopupInfo,
  oneLiner?: string,
) {
  container.replaceChildren();
  const label = (key: keyof typeof genreTranslations) =>
    tr(genreTranslations[key], info.lang);
  if (oneLiner?.trim()) {
    const line = document.createElement("p");
    line.className = "wtg-info-oneliner";
    line.textContent = oneLiner.trim();
    line.lang = info.lang === "tr" ? "tr" : "en";
    container.appendChild(line);
  }
  if (!info.description && !info.attribution.length && !info.fallbackNote)
    return;
  const desc = document.createElement("p");
  desc.className = "wtg-info-description";
  const bilingual =
    info.lang === "tr" && info.descLang === "tr" && info.fallbackNote;
  const split = bilingual ? (info.description?.indexOf("\n") ?? -1) : -1;
  if (split >= 0 && info.description) {
    const lead = document.createElement("p");
    lead.className = "wtg-info-lead";
    lead.lang = "tr";
    lead.textContent = info.description.slice(0, split);
    container.appendChild(lead);
  }
  desc.lang = split >= 0 ? "en" : (info.descLang ?? info.lang);
  if (info.description) {
    desc.textContent = info.description.slice(split + 1);
    desc.tabIndex = 0;
    desc.title = desc.textContent;
    container.appendChild(desc);
  }
  if (info.attribution.length || info.fallbackNote) {
    const attribution = document.createElement("small");
    attribution.className = "wtg-info-attribution";
    attribution.append(`${label("source")}: `);
    const credits = [
      ...info.attribution.map((name) => [
        info.lang === "tr" && name.startsWith("Wikipedia")
          ? name.replace("Wikipedia", "Vikipedi")
          : name,
        name.startsWith("Wikipedia")
          ? safeHttps(info.descUrl)
          : name.startsWith("Wikidata")
            ? info.descSource === "wikidata"
              ? safeHttps(info.descUrl)
              : "https://www.wikidata.org/"
            : name.startsWith("Musicalyst")
              ? info.descSource === "musicalyst"
                ? safeHttps(info.descUrl)
                : "https://lucasoe.github.io/spicetify-genres/"
              : "https://musicbrainz.org/",
      ]),
    ];
    credits.forEach(([name, href], index) => {
      if (!name) return;
      if (index) attribution.append(" · ");
      if (href) attribution.appendChild(infoLink(name, href));
      else attribution.append(name);
    });
    if (info.fallbackNote) attribution.append(` · ${label("englishSource")}`);
    container.appendChild(attribution);
  }
}

function rowImage(
  image: string | undefined,
  fallback: string,
  className: string,
) {
  const circle = document.createElement("div");
  circle.className = className;
  circle.setAttribute("aria-hidden", "true");
  circle.textContent = fallback;
  if (image) {
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.addEventListener("error", () => img.remove(), { once: true });
    img.src = image;
    circle.appendChild(img);
  }
  return circle;
}

function relatedIcon(kind: "panel" | "profile") {
  const icon = document.createElement("span");
  icon.className = `wtg-info-related-icon wtg-info-related-icon-${kind}`;
  icon.setAttribute("aria-hidden", "true");
  return icon;
}

function relatedName(name: string) {
  const label = document.createElement("span");
  label.className = "wtg-info-related-name";
  label.textContent = name;
  return label;
}

function relatedAvatar(
  name: string,
  lang: Lang,
  getPhoto: (
    signal: AbortSignal,
  ) => string | undefined | Promise<string | undefined>,
  current: () => boolean,
) {
  const circle = document.createElement("span");
  circle.className = "wtg-info-related-avatar";
  circle.setAttribute("aria-hidden", "true");
  const letters = document.createElement("span");
  letters.textContent =
    (name.normalize("NFC").match(/\p{L}\p{M}*/gu) ?? Array.from(name))
      .slice(0, 2)
      .join("")
      .toLocaleUpperCase(lang) || "?";
  let hash = 0;
  for (const char of name.normalize("NFC").toLowerCase())
    hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  circle.dataset.color = String(hash % 6);
  circle.appendChild(letters);
  // Keep initials painted until the CDN image loads, within the same budget
  // as the lookup. Late or failed responses cannot replace the fallback.
  void withinDiscoveryBudget(async (signal) => {
    const url = await getPhoto(signal);
    if (!url || signal.aborted || !current()) return;
    await new Promise<void>((resolve) => {
      const img = document.createElement("img");
      img.alt = "";
      img.hidden = true;
      img.draggable = false;
      const discard = () => {
        img.remove();
        finish();
      };
      const finish = () => {
        signal.removeEventListener("abort", discard);
        resolve();
      };
      signal.addEventListener("abort", discard, { once: true });
      img.addEventListener("error", discard, { once: true });
      img.addEventListener(
        "load",
        () => {
          if (signal.aborted || !current()) return discard();
          img.hidden = false;
          finish();
        },
        { once: true },
      );
      circle.appendChild(img);
      img.src = url;
    });
  });
  return circle;
}

function renderRelatedArtists(
  panel: HTMLElement,
  rows: PanelArtist[],
  lang: Lang,
  current: () => boolean,
) {
  const body = document.createElement("div");
  body.className = "wtg-info-related-body";
  const heading = document.createElement("h5");
  heading.textContent = tr("Similar artists", lang);
  const related = document.createElement("div");
  related.className = "wtg-info-artist-related-list";
  function createRow(row: PanelArtist) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "wtg-info-related-artist";
    button.title = tr("Open {artist} panel", lang).replace(
      "{artist}",
      () => row.name,
    );
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-controls", panel.id);
    button.dataset.artistUri = `spotify:artist:${row.spotifyId}`;
    button.dataset.artistId = row.spotifyId;
    button.append(
      relatedAvatar(row.name, lang, () => row.image, current),
      relatedName(row.name),
      relatedIcon("panel"),
    );
    return button;
  }
  const initialLimit = 6;
  related.append(...rows.slice(0, initialLimit).map(createRow));
  body.append(heading, related);
  if (rows.length > initialLimit) {
    const more = document.createElement("button");
    const collapsedLabel = tr("+{count} more", lang).replace(
      "{count}",
      String(rows.length - initialLimit),
    );
    related.id = `${panel.id}-list`;
    more.type = "button";
    more.className = "wtg-info-related-more";
    more.textContent = collapsedLabel;
    more.setAttribute("aria-controls", related.id);
    more.setAttribute("aria-expanded", "false");
    let expanded = false;
    let extra: HTMLButtonElement[] | undefined;
    more.addEventListener("click", () => {
      expanded = !expanded;
      more.setAttribute("aria-expanded", String(expanded));
      more.textContent = expanded ? tr("Show less", lang) : collapsedLabel;
      if (expanded) {
        extra ??= rows.slice(initialLimit).map(createRow);
        related.append(...extra);
        const first = extra[0];
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: "nearest" });
      } else {
        extra?.forEach((link) => link.remove());
        more.focus({ preventScroll: true });
        more.scrollIntoView({ block: "nearest" });
      }
    });
    body.append(more);
  }
  return body;
}

function artistRadio(
  artist: PanelArtist,
  lang: Lang,
  current: () => boolean,
  className: string,
) {
  const builder = Spicetify.Platform?.RequestBuilder;
  const history = Spicetify.Platform?.History;
  if (!builder?.build || !history?.push) return;
  const radio = document.createElement("button");
  radio.type = "button";
  radio.className = className;
  radio.textContent = tr("Radio", lang);
  radio.setAttribute("aria-label", `${tr("Radio", lang)} · ${artist.name}`);
  const status = document.createElement("p");
  status.className = "wtg-info-radio-status";
  status.setAttribute("role", "status");
  radio.addEventListener("click", async () => {
    if (radio.disabled) return;
    radio.disabled = true;
    status.textContent = tr("Opening artist radio…", lang);
    const playlist = await radioPlaylist(builder, artist.spotifyId);
    if (!current()) return;
    radio.disabled = false;
    if (playlist) {
      try {
        history.push!(`/playlist/${playlist}`);
        status.textContent = "";
        Spicetify.PopupModal.hide();
        return;
      } catch {
        /* A host navigation failure is recoverable. */
      }
    }
    status.textContent = tr("Could not open artist radio", lang);
  });
  return [radio, status] as const;
}

type PanelDismissReason =
  "escape" | "close" | "backdrop" | "popup-detached" | "replaced";
type PanelDebug = {
  click: number;
  select: number;
  dismiss: Partial<Record<PanelDismissReason, number>>;
  refetch: number;
  render: number;
  family: {
    calls: number;
    last:
      | "idle"
      | "loading"
      | "opened"
      | "empty"
      | "disabled"
      | "busy"
      | "stale"
      | "error";
  };
};

function artistPanelDebug() {
  try {
    if (safeStorage()?.getItem("wtg:debug") !== "1") return;
    const host = window as Window & { __wtgPanelDebug?: PanelDebug };
    return (host.__wtgPanelDebug ??= {
      click: 0,
      select: 0,
      dismiss: {},
      refetch: 0,
      render: 0,
      family: { calls: 0, last: "idle" },
    });
  } catch {
    // Storage can be unavailable in the host.
  }
}

function attachArtistPanel(
  card: HTMLElement,
  lang: Lang,
  stateKey: () => string,
  current: () => boolean,
  tasting?: ReturnType<typeof createTasting>,
  closeCard?: (reason: "close" | "escape") => void,
) {
  const backdrop = document.createElement("div");
  backdrop.className = "wtg-artist-backdrop";
  backdrop.hidden = true;
  backdrop.setAttribute("aria-hidden", "true");
  const panel = document.createElement("div");
  panel.className = "wtg-info-artist-panel";
  panel.hidden = true;
  panel.id = `wtg-related-${genreRequestId}`;
  const player = Spicetify.Player;
  const debug = artistPanelDebug();
  let open = false;
  let custom = false;
  let returnToCustom: (() => void) | undefined;
  const customBack = document.createElement("button");
  customBack.type = "button";
  customBack.className = "wtg-artist-back wtg-family-return";
  customBack.textContent = "←";
  customBack.setAttribute("aria-label", tr("Back to track family", lang));
  customBack.hidden = true;
  customBack.addEventListener("click", (event) => {
    event.stopPropagation();
    returnToCustom?.();
  });
  let changedVisibility = false;
  const isOpen = () => open;
  const state = () => panelState.get(stateKey());
  const similarArtists = new Map<string, PanelArtist>();
  let opener: HTMLElement | undefined;
  const gridButtons = new Map<string, HTMLButtonElement>();
  let readyToScroll = false;
  // Render data, not navigation state: retained across a host redraw so a
  // redraw need not repeat a request or restart playback.
  let repaint: (() => void) | undefined;
  let request: AbortController | undefined;
  let owned:
    | {
        artist: string;
        track: string;
        playbackId?: string | null;
        sessionId?: string;
      }
    | undefined;
  let pendingPlayback = false;
  let detach: (() => void) | undefined;
  const header = document.createElement("header");
  header.className = "wtg-artist-header";
  const heading = document.createElement("h4");
  heading.className = "wtg-artist-heading";
  heading.tabIndex = -1;
  const back = document.createElement("button");
  back.type = "button";
  back.className = "wtg-artist-back";
  back.textContent = "←";
  back.title = tr("Previous artist", lang);
  back.setAttribute("aria-label", back.title);
  back.setAttribute("aria-keyshortcuts", "Alt+ArrowLeft Backspace");
  back.hidden = true;
  const content = document.createElement("div");
  content.className = "wtg-artist-content";
  const scroll = document.createElement("div");
  scroll.className = "wtg-artist-scroll";
  scroll.append(content);
  const syncHeader = () => {
    header.className =
      (custom ? scroll.scrollTop : (state()?.scrollTop ?? 0)) > 0
        ? "wtg-artist-header wtg-artist-header-scrolled"
        : "wtg-artist-header";
  };
  scroll.addEventListener(
    "scroll",
    () => {
      const entry = state();
      if (!open || !current()) return;
      if (custom) return syncHeader();
      if (!readyToScroll || !entry) return;
      const top = scroll.scrollTop;
      if (top !== entry.scrollTop) {
        entry.scrollTop = top;
        entry.at = Date.now();
      }
      syncHeader();
    },
    { passive: true },
  );
  const actions = document.createElement("div");
  actions.className = "wtg-artist-actions";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "wtg-artist-close";
  close.textContent = "×";
  close.setAttribute("aria-label", tr("Close artist panel", lang));
  panel.setAttribute("role", "complementary");
  // DOM order gives Tab heading → back; CSS places back on the left.
  header.append(heading, back, customBack);
  panel.append(header, scroll, actions, close);

  mountGrain(panel);
  card.append(backdrop, panel);

  function publish() {
    const host = window as Window & {
      __wtgPanel?: {
        open: boolean;
        genreId: string;
        artistId: string | null;
        history: string[];
      };
    };
    if (safeStorage()?.getItem("wtg:debug") !== "1") {
      delete host.__wtgPanel;
      return;
    }
    const entry = state();
    host.__wtgPanel = {
      open,
      genreId: stateKey(),
      artistId: entry?.artistId ?? null,
      history: entry?.historyIds.slice() ?? [],
    };
  }

  function projectNavigation() {
    const entry = state();
    back.hidden = custom || !entry?.historyIds.length;
    customBack.hidden = custom || !returnToCustom || !back.hidden;
    for (const [id, button] of gridButtons) {
      if (open && id === entry?.artistId)
        button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    panel.hidden = !open;
    backdrop.hidden = !open;
    publish();
  }

  function dismiss(reason: PanelDismissReason, returnFocus = false) {
    if (!open) return;
    open = false;
    changedVisibility = true;
    if (debug) debug.dismiss[reason] = (debug.dismiss[reason] ?? 0) + 1;
    similarArtists.clear();
    request?.abort();
    request = undefined;
    detach?.();
    detach = undefined;
    repaint = undefined;
    readyToScroll = false;
    projectNavigation();
    document.removeEventListener?.("keydown", onPanelKey, true);
    popLayer("card");
    content.removeAttribute("aria-busy");
    content.replaceChildren();
    actions.replaceChildren();
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "false");
    if (returnFocus && opener?.isConnected !== false)
      opener?.focus({ preventScroll: true });
    opener = undefined;
  }
  function goBack() {
    const entry = state();
    const previous = entry?.historyIds.at(-1);
    const artist = entry && previous && panelArtists.get(entry)?.get(previous);
    if (artist && open && current()) void select(artist, false);
  }
  back.addEventListener("click", (event) => {
    event.stopPropagation();
    goBack();
  });
  close.addEventListener("click", () =>
    closeCard ? closeCard("close") : dismiss("close", true),
  );
  backdrop.addEventListener("click", () => dismiss("backdrop", true));
  panel.addEventListener("click", (event) => {
    // Use the original path: the host may redraw the content earlier in this click.
    const path = event.composedPath();
    const row = path.find(
      (node): node is HTMLButtonElement =>
        (node as Element).matches?.(
          "button.wtg-info-related-artist[data-artist-id]",
        ) === true,
    );
    if (!row || !path.includes(content)) return;
    event.preventDefault();
    // Loading removes the target synchronously; the host overlay would see it as outside.
    event.stopPropagation();
    if (debug) debug.click++;
    const id = row.dataset.artistId;
    const artist = similarArtists.get(id ?? "");
    if (artist) return select(artist);
  });
  function onPanelKey(event: KeyboardEvent) {
    if (!isOpen() || !current()) return;
    // 2.82: Escape is the layer stack's (`show` registers this panel there), so
    // one press never closes both the panel and the shelf behind it.
    if (
      state()?.historyIds.length &&
      !event.defaultPrevented &&
      !event.isComposing &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      (event.altKey ? event.key === "ArrowLeft" : event.key === "Backspace") &&
      !(
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.matches("input, textarea, select"))
      )
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) goBack();
    } else if (event.key === "Tab") {
      const controls = Array.from(
        panel.querySelectorAll<HTMLElement>(
          "button:not(:disabled):not([hidden]), a[href]",
        ),
      );
      const first = controls[0];
      const last = controls.at(-1);
      const active = document.activeElement;
      const outside = !panel.contains(active);
      if (
        outside ||
        (event.shiftKey
          ? active === first || active === heading
          : active === last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  }

  function headerFor(artist: PanelArtist, active: () => boolean) {
    const name = document.createElement("span");
    name.className = "wtg-artist-name";
    name.textContent = artist.name;
    name.title = artist.name;
    panel.setAttribute(
      "aria-label",
      tr("{artist} panel", lang).replace("{artist}", () => artist.name),
    );
    heading.replaceChildren(name);
    if (artist.monthlyListeners !== undefined) {
      const listeners = document.createElement("span");
      listeners.className = "wtg-artist-listeners";
      listeners.textContent = `${new Intl.NumberFormat(lang).format(artist.monthlyListeners)} ${tr("monthly listeners", lang)}`;
      heading.append(listeners);
    }
    header.querySelector(".wtg-family-cover")?.remove();
    const avatar = relatedAvatar(artist.name, lang, () => artist.image, active);
    header.querySelector(".wtg-info-related-avatar")?.remove();
    heading.before(avatar);
  }

  async function select(artist: PanelArtist, remember = true) {
    // The owning card retires/dismisses on replacement. Physical attachment
    // can temporarily be false during a host redraw, even for a valid click.
    if (!open) return;
    const wasCustom = custom;
    custom = false;
    const previous = wasCustom ? undefined : state();
    if (previous?.artistId === artist.spotifyId && request) {
      heading.focus({ preventScroll: true });
      return;
    }
    const historyIds = previous?.historyIds.slice() ?? [];
    if (previous?.artistId !== artist.spotifyId) {
      if (!remember) historyIds.pop();
      else if (previous) historyIds.push(previous.artistId);
      if (historyIds.length > 10) historyIds.shift();
    }
    const entry: PanelState = {
      artistId: artist.spotifyId,
      historyIds,
      scrollTop:
        previous?.artistId === artist.spotifyId ? previous.scrollTop : 0,
      at: Date.now(),
    };
    const metadata = previous && panelArtists.get(previous);
    const knownArtists = new Map<string, PanelArtist>();
    for (const id of historyIds) {
      const prior = metadata?.get(id);
      if (prior) knownArtists.set(id, prior);
    }
    knownArtists.set(artist.spotifyId, artist);
    panelArtists.set(entry, knownArtists);
    panelState.set(stateKey(), entry);
    if (debug) debug.select++;
    projectNavigation();
    await loadArtist(artist, true);
  }

  function restoreScroll() {
    scroll.scrollTop = state()?.scrollTop ?? 0;
    syncHeader();
  }

  async function loadArtist(artist: PanelArtist, focus: boolean) {
    request?.abort();
    detach?.();
    detach = undefined;
    readyToScroll = false;
    const controller = new AbortController();
    request = controller;
    const active = () => isOpen() && !controller.signal.aborted;
    similarArtists.clear();
    const loading = () => {
      headerFor(artist, active);
      content.setAttribute("aria-busy", "true");
      content.replaceChildren(artistSkeleton());
      if (debug) debug.render++;
      scroll.scrollTop = 0;
      syncHeader();
    };
    repaint = loading;
    loading();
    actions.replaceChildren();
    const radio = artistRadio(artist, lang, active, "wtg-artist-radio");
    if (radio) actions.append(...radio);
    const profile = infoLink(
      "",
      `spotify:artist:${artist.spotifyId}`,
      `/artist/${artist.spotifyId}`,
    );
    profile.className = "wtg-info-related-profile";
    profile.append(relatedIcon("profile"), tr("Open profile", lang));
    actions.append(profile);
    if (focus) heading.focus({ preventScroll: true });
    const result = await readArtistPanel(
      Spicetify.GraphQL,
      artist,
      discoveryLocale(),
      controller.signal,
    );
    if (!active()) return;
    repaint = () => {
      if (!active()) return;
      if (result) headerFor(result.artist, active);
      else headerFor(artist, active);
      detach?.();
      detach = undefined;
      paintContent();
      readyToScroll = !!result;
      if (readyToScroll) restoreScroll();
    };
    repaint();
    function paintContent() {
      content.removeAttribute("aria-busy");
      content.replaceChildren();
      if (debug) debug.render++;
      if (!result) {
        const failure = document.createElement("div");
        failure.className = "wtg-artist-failure";
        const status = document.createElement("span");
        status.setAttribute("role", "status");
        status.textContent = `${tr("Could not load artist information", lang)} · `;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "wtg-info-artists-retry";
        retry.textContent =
          lang === "tr" ? tr("Retry artist search", lang) : "Try again";
        retry.addEventListener(
          "click",
          (event) => {
            event.stopPropagation();
            if (!active()) return;
            if (debug) debug.refetch++;
            void loadArtist(artist, true);
          },
          { once: true },
        );
        failure.append(status, retry);
        content.append(failure);
        return;
      }
      const artistUri = `spotify:artist:${artist.spotifyId}`;
      if (result.biography) {
        const bio = document.createElement("p");
        bio.className = "wtg-artist-bio";
        bio.textContent = result.biography;
        content.append(bio);
      }
      if (result.tracks.length) {
        const tracks = document.createElement("div");
        tracks.className = "wtg-artist-tracks";
        const title = document.createElement("h5");
        title.className = "wtg-track-count";
        const count = new Intl.NumberFormat(lang).format(result.tracks.length);
        title.textContent = `${tr("Top tracks", lang)} · ${count}`;
        const status = document.createElement("p");
        status.setAttribute("role", "status");
        tracks.append(title);
        function playing(uri: string) {
          const data = player?.data;
          return (
            data?.item?.uri === uri &&
            data.context?.uri === artistUri &&
            data.isPaused === false
          );
        }
        const renderers = result.tracks.map((track, index) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "wtg-artist-track";
          button.title = track.name;
          const rank = document.createElement("span");
          rank.className = "wtg-artist-rank";
          rank.textContent = String(index + 1);
          rank.setAttribute("aria-hidden", "true");
          const label = document.createElement("span");
          label.className = "wtg-design-identity";
          label.append(relatedName(track.name));
          if (track.albumName) {
            const album = document.createElement("small");
            album.className = "wtg-design-meta";
            album.textContent = track.albumName;
            label.append(album);
          }
          const duration = document.createElement("span");
          duration.className = "wtg-artist-duration";
          if (track.duration !== undefined) {
            const seconds = Math.floor(track.duration / 1000);
            duration.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
          }
          const paint = () => {
            const active = playing(track.uri);
            button.setAttribute("aria-pressed", String(active));
            button.setAttribute(
              "aria-label",
              `${tr(active ? "Pause track" : "Play track", lang)} · ${track.name}`,
            );
          };
          button.append(
            rank,
            rowImage(track.image, "♫", "wtg-info-cover"),
            label,
            duration,
          );
          button.addEventListener("click", async () => {
            if (!active() || pendingPlayback) return;
            const data = player?.data;
            status.textContent = "";
            pendingPlayback = true;
            try {
              const own = owned;
              if (
                playing(track.uri) &&
                own?.artist === artistUri &&
                own.track === track.uri &&
                own.playbackId === data?.playbackId &&
                own.sessionId === data?.sessionId
              ) {
                await player.pause();
              } else {
                tasting?.relinquish();
                owned = undefined;
                await player.playUri(
                  artistUri,
                  {},
                  { seekTo: 0, skipTo: { uri: track.uri } },
                );
                // Spotify updates Player.data asynchronously after the command.
                const started = await withinDiscoveryBudget(async (signal) => {
                  while (!signal.aborted) {
                    const observed = player.data;
                    if (observed !== data && playing(track.uri))
                      return observed;
                    await new Promise<void>((resolve) =>
                      setTimeout(resolve, 50),
                    );
                  }
                });
                if (
                  started?.item?.uri === track.uri &&
                  started.context?.uri === artistUri
                ) {
                  owned = {
                    artist: artistUri,
                    track: track.uri,
                    playbackId: started.playbackId,
                    sessionId: started.sessionId,
                  };
                }
              }
            } catch {
              status.textContent = tr("Could not play track", lang);
            } finally {
              pendingPlayback = false;
              paintAll();
            }
          });
          tracks.append(button);
          paint();
          return paint;
        });
        const paintAll = () => renderers.forEach((paint) => paint());
        for (const event of ["songchange", "onplaypause"])
          player?.addEventListener?.(event, paintAll);
        detach = () => {
          for (const event of ["songchange", "onplaypause"])
            player?.removeEventListener?.(event, paintAll);
        };
        tracks.append(status);
        content.append(tracks);
      }
      const genres = artistGenreObservations(artist.spotifyId, {
        storage: safeStorage(),
      });
      if (genres.length) {
        const block = document.createElement("aside");
        block.className = "wtg-design-artist-genres";
        const label = document.createElement("h5");
        label.textContent = tr("Genres", lang);
        block.append(label);
        for (const [name, count] of genres) {
          const row = document.createElement("div");
          const total = document.createElement("span");
          total.textContent = `${new Intl.NumberFormat(lang).format(count)} ${tr(count === 1 ? "track" : "tracks", lang)}`;
          total.title = tr("Observed tracks in memory", lang);
          row.append(camelize(name), total);
          block.append(row);
        }
        content.append(block);
      }
      if (result.related.length) {
        for (const row of result.related)
          similarArtists.set(row.spotifyId, row);
        content.append(
          renderRelatedArtists(panel, result.related, lang, active),
        );
      }
    }
  }
  function setOpener(from: HTMLElement | undefined) {
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "false");
    opener = from;
    if (opener?.getAttribute?.("aria-haspopup") !== "menu")
      opener?.setAttribute("aria-expanded", "true");
  }
  function show() {
    open = true;
    projectNavigation();
    document.addEventListener?.("keydown", onPanelKey, true);
    // 2.82: the card is the top of the one Escape stack while it stands — the
    // host's modal owns the press above it, the shelf waits below it.
    pushLayer(
      "card",
      () => {
        if (closeCard) closeCard("escape");
        else dismiss("escape", true);
      },
      panel,
    );
  }
  function openFromGrid(artist: PanelArtist, from: HTMLElement) {
    if (!current()) return;
    changedVisibility = true;
    setOpener(from);
    if (!open) show();
    return select(artist);
  }
  function registerGridButton(id: string, button: HTMLButtonElement) {
    gridButtons.set(id, button);
    const entry = state();
    if (open && entry?.artistId === id) {
      button.setAttribute("aria-current", "true");
      if (!changedVisibility) setOpener(button);
    } else if (open && !opener && entry?.historyIds.includes(id)) {
      setOpener(button);
    }
  }
  function restore() {
    expirePanelState(Date.now());
    if (!changedVisibility) {
      const entry = state();
      const artist = entry && panelArtists.get(entry)?.get(entry.artistId);
      if (artist) {
        setOpener(
          gridButtons.get(artist.spotifyId) ??
            entry.historyIds.map((id) => gridButtons.get(id)).find(Boolean),
        );
        show();
        void loadArtist(artist, true);
      }
    }
    publish();
  }
  publish();
  return {
    backdrop,
    panel,
    openFromGrid,
    showCustom(
      from: HTMLElement,
      label: string,
      cover: HTMLElement,
      title: HTMLElement[],
      body: HTMLElement,
      footer: HTMLElement[],
      returnToFamily: () => void,
      subscribe: () => () => void,
    ) {
      request?.abort();
      request = undefined;
      detach?.();
      detach = undefined;
      repaint = undefined;
      readyToScroll = false;
      custom = true;
      returnToCustom = returnToFamily;
      setOpener(from);
      if (!open) show();
      else projectNavigation();
      panel.setAttribute("aria-label", label);
      header
        .querySelector(".wtg-info-related-avatar, .wtg-family-cover")
        ?.remove();
      heading.before(cover);
      heading.replaceChildren(...title);
      content.removeAttribute("aria-busy");
      content.replaceChildren(body);
      actions.replaceChildren(...footer);
      scroll.scrollTop = 0;
      syncHeader();
      detach = subscribe();
      heading.focus({ preventScroll: true });
    },
    registerGridButton,
    restore,
    dismiss,
    needsAnchor: () =>
      panel.parentElement !== card || backdrop.parentElement !== card,
    reanchor() {
      projectNavigation();
      if (open) repaint?.();
    },
  };
}

function discoveryLocale() {
  try {
    const locale = Spicetify.Locale?.getUrlLocale?.();
    if (locale) return `intl-${locale}`;
  } catch {}
  return "";
}

function renderArtists(
  artists: Awaited<ReturnType<typeof findArtists>>,
  lang: Lang,
  current: () => boolean,
  {
    openFromGrid,
    registerGridButton,
    panel,
  }: ReturnType<typeof attachArtistPanel>,
  tasting?: ReturnType<typeof createTasting>,
) {
  const row = document.createElement("div");
  row.className = "wtg-info-artists";
  for (const artist of artists.slice(0, 8)) {
    const a = document.createElement("button");
    a.type = "button";
    a.className = "wtg-info-artist";
    a.title = artist.name;
    a.dataset.artistUri = `spotify:artist:${artist.spotifyId}`;
    a.setAttribute("aria-label", artist.name);
    a.setAttribute("aria-controls", panel.id);
    a.setAttribute("aria-expanded", "false");
    registerGridButton(artist.spotifyId, a);
    const circle = rowImage(
      artist.image,
      Array.from(artist.name)[0]?.toLocaleUpperCase(lang) ?? "?",
      "wtg-info-avatar",
    );
    const photo = document.createElement("span");
    photo.className = "wtg-artist-photo";
    photo.append(circle);
    const name = document.createElement("span");
    name.textContent = artist.name;
    name.className = "wtg-design-name";
    const identity = document.createElement("span");
    identity.className = "wtg-design-identity";
    identity.append(name);
    if (artist.monthlyListeners !== undefined) {
      const listeners = document.createElement("small");
      listeners.className = "wtg-design-meta";
      listeners.textContent = `${new Intl.NumberFormat(lang, { notation: "compact", maximumFractionDigits: 1 }).format(artist.monthlyListeners)} ${tr("monthly listeners", lang)}`;
      listeners.title = listeners.textContent;
      identity.append(listeners);
    }
    circle.dataset.tint = String(
      (artist.name.toLocaleUpperCase(lang).codePointAt(0) ?? 0) % 6,
    );
    a.append(photo, identity);
    a.addEventListener("click", () => {
      if (current()) return openFromGrid(artist, a);
    });
    const tile = document.createElement("div");
    tile.className = "wtg-info-artist-tile";
    tile.append(a);
    if (tasting) {
      const overlay = document.createElement("div");
      overlay.className = "wtg-tasting-overlay wtg-tasting-overlay-artist";
      void mountTastingButton(
        overlay,
        artistTastingUri(Spicetify.GraphQL, artist, discoveryLocale()),
        artist.name,
        lang,
        tasting,
        current,
        tile,
      );
    }
    row.appendChild(tile);
  }
  return row;
}

function renderPlaylists(
  rows: PlaylistRow[],
  lang: Lang,
  current: () => boolean,
  curated = false,
  tasting?: ReturnType<typeof createTasting>,
) {
  const list = document.createElement("div");
  list.className = "wtg-info-playlists";
  const format = new Intl.NumberFormat(lang, {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  for (const row of rows) {
    const a = infoLink("", `spotify:playlist:${row.id}`, `/playlist/${row.id}`);
    a.className = "wtg-info-playlist";
    a.title = row.name;
    a.setAttribute("aria-label", row.name);
    const cover = rowImage(row.image, "♫", "wtg-info-cover");
    const body = document.createElement("div");
    const name = document.createElement("span");
    name.className = "wtg-info-playlist-name";
    name.textContent = row.name;
    body.appendChild(name);
    const meta = document.createElement("small");
    meta.className = "wtg-info-playlist-meta";
    const showMeta = (count?: number) => {
      const countLabel = !count
        ? ""
        : `${format.format(count).replace(/\s+(?=[BMK]$)/, "")} ${tr(count === 1 ? "follower" : "followers", lang)}`;
      const text = [row.owner, countLabel].filter(Boolean).join(" · ");
      if (text) {
        meta.textContent = text;
        body.appendChild(meta);
      }
    };
    if (row.trackCount !== undefined && !curated) {
      meta.textContent = `Spotify · ${new Intl.NumberFormat(lang).format(row.trackCount)} ${tr("tracks", lang)}`;
      body.append(meta);
    } else if (curated) {
      meta.textContent = tr("Spotify curator", lang);
      body.appendChild(meta);
    } else {
      showMeta();
      void withinDiscoveryBudget(async () =>
        playlistFollowers(Spicetify.Platform?.PlaylistAPI, row.id),
      ).then((count) => {
        if (current() && count !== undefined) showMeta(count);
      });
    }
    a.append(cover, body);
    const wrapper = document.createElement("div");
    wrapper.className = "wtg-tasting-playlist-row";
    wrapper.appendChild(a);
    if (tasting && spotifyId(row.id)) {
      const overlay = document.createElement("div");
      overlay.className = "wtg-tasting-overlay wtg-tasting-overlay-playlist";
      void mountTastingButton(
        overlay,
        `spotify:playlist:${row.id}`,
        row.name,
        lang,
        tasting,
        current,
        wrapper,
      );
    }
    list.appendChild(wrapper);
  }
  return list;
}

// Legacy API helper; the discovery card does not call it.
export async function fetchSpotifyPlaylistURI(
  genre: string,
): Promise<SpotifyApi.SinglePlaylistResponse | undefined> {
  const name = `The Sound of ${camelize(genre)}`;
  try {
    const search: SpotifyApi.PlaylistSearchResponse =
      await Spicetify.CosmosAsync.get(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(name)}&type=playlist&limit=10`,
      );
    for (const item of search?.playlists?.items ?? []) {
      if (
        item?.owner?.id === "thesoundsofspotify" &&
        item.name.toLowerCase() === name.toLowerCase()
      ) {
        return await Spicetify.CosmosAsync.get(
          `https://api.spotify.com/v1/playlists/${encodeURIComponent(item.id)}`,
        );
      }
    }
  } catch {
    /* No playlist is an ordinary absence. */
  }
}
