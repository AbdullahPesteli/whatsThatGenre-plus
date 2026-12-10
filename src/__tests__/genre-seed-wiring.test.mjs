/**
 * 2.87 — the TÜR column is opened with its seed: the track's genre evidence,
 * the playing artist, and the neighbours the flyout has already fetched.
 *
 * The two open numbers of 2.84 (QA/DNA-284 §4) needed exactly this: the column
 * asked `fetchGenreInfo(genre)` with nothing but the genre name, so the ladder
 * had no seed and the row fell back to the provider bucket. The third variant
 * measured in QA/DNA-282 §4 — the seed's Deezer neighbours joined to the
 * candidate pool and ranked by evidence — was the one that lifted agreement to
 * 0.92, and it was never reachable from the product because the caller never
 * passed the neighbours it already had.
 *
 * Every test below fails on the 2.84 tree: the wiring section parses the
 * production call site (which carries only `{ interactive: true }` there), and
 * the module section uses options and a source name (`seedNeighbours`,
 * `neighbourEvidence`, `artistSource: "neighbours"`) that do not exist yet.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
  },
});

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");
const load = async (entry) => {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
};
const info = await load("src/sources/genre-info.ts");
const evidence = await load("src/sources/family-evidence.ts");

const response = (data, ok = true) => ({
  ok,
  status: ok ? 200 : 404,
  json: async () => data,
});
const artist = (name) => ({ id: name.replace(/\W/g, "").toLowerCase(), name });
const page = (topArtists, relatedGenres = [], description) => ({
  pageProps: {
    ...(description ? { genresAdvancedInfo: { description } } : {}),
    topArtists: topArtists.map(artist),
    relatedGenres: relatedGenres.map((genre) => ({ genre })),
  },
});

// --- 1. the wiring: the column is opened with its seed -----------------------

const app = readFileSync(path.join(root, "src/app.tsx"), "utf8");

/** The `genre:` provider of `columnsSource()` — its body, braces balanced. */
function genreProviderBody() {
  // 2.90 — the provider is a one-expression delegation to the column's entry
  // point, so the body ends at the closing `}),` of that call.
  const at = app.indexOf("      genre: async (name: string) =>");
  assert.ok(at >= 0, "columnsSource().genre is missing from app.tsx");
  let depth = 0;
  let opened = false;
  for (let i = at; i < app.length; i++) {
    if (app[i] === "{") {
      depth++;
      opened = true;
    } else if (app[i] === "}" && --depth === 0 && opened) {
      return app.slice(at, i + 1);
    }
  }
  throw new Error("columnsSource().genre is unterminated");
}

test("the TÜR column's genre call carries the seed it belongs to", () => {
  // 2.90 — the column has ONE entry point: `columnsSource().genre` hands the
  // seed to `genreColumnRow`, and that function owns the lookup, the debug hook
  // and the row shape. (Executed for real in genre-column-entry.test.mjs.)
  const body = genreProviderBody();
  assert.match(body, /genreColumnRow\(\{/, body);
  // The three seed inputs of 2.87 plus 2.88's identity anchor, each read from
  // this row's own state.
  // 2.93 — the seed is the row's own evidence, minus the names only a provider
  // the decision did not rest on gave (`seedGenreNames`, proved in
  // genre-consensus-first-paint.test.mjs).
  assert.match(body, /seedGenres:\s*seedGenreNames\(evidence, seedRow/, body);
  assert.match(body, /seedArtist:\s*seed\.artist\?\.name/, body);
  assert.match(body, /seedArtistId:\s*seed\.artist\?\.spotifyId/, body);
  assert.match(body, /seedNeighbours:\s*neighbourSeeds\(\)/, body);
  const entry = app.slice(
    app.indexOf("export async function genreColumnRow("),
    app.indexOf("function setupTrackActions("),
  );
  assert.ok(entry.length > 0, "genreColumnRow is missing from app.tsx");
  // The seed travels to the source unchanged.
  assert.match(entry, /fetchGenreInfo\(input\.genre, input\.lang, \{/, entry);
  assert.match(entry, /seedGenres: input\.seedGenres/, entry);
  assert.match(entry, /seedArtist: input\.seedArtist/, entry);
  assert.match(entry, /seedArtistId: input\.seedArtistId/, entry);
  assert.match(entry, /seedNeighbours: input\.seedNeighbours/, entry);
  // 2.88/2.90: the live shape is published for Jack (last five calls, no PII),
  // and 2.90 fills the decision on every call, cache hit or not.
  assert.match(entry, /genreDebugCall\(\{/, entry);
  assert.match(entry, /genreDebugDecision\(info\)/, entry);
  // The honest label for a row that never found a fine genre.
  assert.match(entry, /sourceNote:/, entry);
});

test("the live seed shape is published for the client, five calls deep", () => {
  const at = app.indexOf("function genreDebugCall(");
  assert.ok(at >= 0, "the genre debug hook is missing from app.tsx");
  const body = app.slice(at, app.indexOf("export type GenreColumnRow", at));
  assert.match(body, /__wtgGenreDebug/, body);
  assert.match(body, /rows\.slice\(-5\)/, body);
  // Genres and artist names only: no ids, no track history.
  assert.ok(
    !/spotifyId|uri|isrc/i.test(body),
    `no identifiers in the hook: ${body}`,
  );
  // 2.90 — a cache hit publishes its decision too; the field carries what the
  // row was asked with and what it ended on.
  assert.match(body, /function genreDebugDecision/, body);
});

test("the neighbours come from the family answer already in hand — no new request", () => {
  const at = app.indexOf(
    "const neighbourSeeds = (): { name: string; genres?: string[] }[] =>",
  );
  assert.ok(at >= 0, "the neighbour collector is missing from app.tsx");
  const body = app.slice(at, app.indexOf("const toColumnTrack", at));
  // The rows the shelf's neighbour list is drawn from: the family answer's
  // related artists. Reading them is free — nothing is fetched here.
  assert.match(body, /cached\?\.artists/, body);
  assert.match(body, /reason === "related"/, body);
  // The labels a neighbour may carry come from the local observation store.
  assert.match(body, /artistGenreObservations\(/, body);
  assert.ok(
    !/fetch|await|deezerRelatedNames|api\.deezer\.com/i.test(body),
    `the neighbour collector must not ask the network: ${body}`,
  );
  // The genre column itself asks the mirror only; the Deezer neighbour route
  // belongs to the family answer, not to this column.
  const genre = genreProviderBody();
  assert.ok(
    !/deezerRelatedNames|artist\/\$\{|api\.deezer\.com/.test(genre),
    "the genre column must not read Deezer on open",
  );
});

// --- 2. the module: neighbours join the pool, by evidence --------------------

test("a neighbour's tier is its own labels against the seed's fine genres", () => {
  // Labels that overlap a non-umbrella seed genre are evidence.
  assert.equal(
    evidence.neighbourEvidence(["trip hop", "downtempo"], ["Downtempo"]),
    0,
  );
  // An umbrella alone proves nothing: "hip hop" is the class, not the family.
  assert.equal(evidence.neighbourEvidence(["hip hop"], ["Hip Hop"]), 1);
  // Read and unrelated: last, behind the bucket.
  assert.equal(
    evidence.neighbourEvidence(["pop rap"], ["Downtempo", "Trip Hop"]),
    2,
  );
  // Not read at all: the middle rank, never the first.
  assert.equal(evidence.neighbourEvidence(undefined, ["Downtempo"]), 1);
  assert.equal(evidence.neighbourEvidence([], ["Downtempo"]), 1);
});

/**
 * The mirror's real answers (2026-12-10): the hip-hop bucket, the fine `jazz-rap`
 * page it is replaced by, the `downtempo` bucket whose fine `trip-hop` page only
 * repeats it, and the `trip-hop` page itself.
 */
const PAGES = {
  "hip-hop": [
    "Drake",
    "Kanye West",
    "Kendrick Lamar",
    "Tyler, The Creator",
    "Metro Boomin",
    "Travis Scott",
    "Mac Miller",
    "J. Cole",
    "Eminem",
    "Lil Uzi Vert",
  ],
  "jazz-rap": [
    "A Tribe Called Quest",
    "Nujabes",
    "The Pharcyde",
    "De La Soul",
    "Digable Planets",
    "Guru",
    "Kero One",
    "Nitsua",
    "Marcus D",
    "Pase Rock",
  ],
  downtempo: [
    "Flume",
    "Nujabes",
    "Massive Attack",
    "The xx",
    "Moby",
    "Air",
    "Bonobo",
    "I Monster",
    "DJ Shadow",
    "Little Dragon",
  ],
  "trip-hop": [
    "Massive Attack",
    "Flume",
    "Nujabes",
    "Moby",
    "Portishead",
    "Tricky",
    "Morcheeba",
    "Air",
    "Bonobo",
    "Sneaker Pimps",
  ],
  // A page that lists the coarse bucket's own names under a finer title.
  wonky: [
    "Drake",
    "Kanye West",
    "Kendrick Lamar",
    "Tyler, The Creator",
    "Metro Boomin",
    "Travis Scott",
    "Mac Miller",
    "J. Cole",
    "Eminem",
    "Lil Uzi Vert",
  ],
};
const RELATED = {
  "hip-hop": ["rap", "pop rap", "hip hop", "hardcore hip hop"],
  "jazz-rap": ["alternative hip hop", "hip hop", "hardcore hip hop"],
  downtempo: [
    "trip hop",
    "electronica",
    "indietronica",
    "instrumental hip hop",
  ],
  "trip-hop": ["downtempo", "electronica", "nu jazz"],
  wonky: ["abstract beats", "instrumental hip hop", "downtempo"],
};

function mirror(calls) {
  return async (url) => {
    calls.push(url);
    if (url.includes("lucasoe.github.io")) {
      const slug = /\/api\/([\w-]+)\.json$/.exec(url)?.[1];
      const top = PAGES[slug];
      if (!top) return response({}, false);
      return response(page(top, RELATED[slug] ?? [], `${slug} page`));
    }
    return response({}, false);
  };
}
const mirrorCalls = (calls) =>
  calls.filter((url) => url.includes("lucasoe.github.io"));

/** The five names the live row opened with (Jack's screen, QA/DNA-282 §1). */
const GENERIC_BUCKET = new Set([
  "Drake",
  "Kanye West",
  "Kendrick Lamar",
  "Tyler, The Creator",
  "Metro Boomin",
  "Travis Scott",
]);

test("Nujabes: the row's first five are the family, at most one generic name", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Hip Hop", "Jazz Rap", "Instrumental Hip Hop"],
    seedArtist: "Nujabes",
    // The neighbours the flyout showed for this seed (QA/DNA-282 §2.1).
    seedNeighbours: ["Uyama Hiroto", "Nomak", "Cise Starr"],
  });
  const names = x.artists.map((row) => row.name);
  const firstFive = names.slice(0, 5);
  const family = new Set([
    "A Tribe Called Quest",
    "Nujabes",
    "The Pharcyde",
    "De La Soul",
    "Digable Planets",
    "Uyama Hiroto",
    "Nomak",
    "Cise Starr",
  ]);
  const relatives = firstFive.filter((name) => family.has(name)).length;
  const generic = firstFive.filter((name) => GENERIC_BUCKET.has(name)).length;
  assert.ok(
    relatives >= 3,
    `first five must be the family (got ${relatives}): ${firstFive.join(", ")}`,
  );
  assert.ok(
    generic <= 1,
    `at most one generic name in the first five: ${firstFive.join(", ")}`,
  );
  // The seed artist itself never opens the row.
  assert.notEqual(names[0], "Nujabes");
});

test("a broad-but-plausible bucket hands the row to the neighbours, not to a page", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Downtempo", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Downtempo", "Trip Hop", "Dub"],
    seedArtist: "Tosca",
    seedNeighbours: [
      // Read, and carrying the seed's own genres.
      { name: "Thievery Corporation", genres: ["trip hop", "downtempo"] },
      { name: "Kruder & Dorfmeister", genres: ["downtempo", "trip hop"] },
      // Not read: still ahead of the bucket, behind the evidenced neighbours.
      "Uyama Hiroto",
      // Read, and unrelated — the seed's family it is not.
      { name: "Drake", genres: ["pop rap"] },
      "Tosca",
    ],
  });
  const names = x.artists.map((row) => row.name);
  assert.equal(x.artistSource, "neighbours");
  // The evidenced neighbours lead, in the caller's own order.
  assert.deepEqual(names.slice(0, 2), [
    "Thievery Corporation",
    "Kruder & Dorfmeister",
  ]);
  // The row is ten: the bucket's own list follows the evidence, and a neighbour
  // that carries no labels does not take a slot from it.
  assert.ok(PAGES.downtempo.includes(names[2]), names.join(", "));
  assert.ok(!names.includes("Uyama Hiroto"), names.join(", "));
  assert.ok(
    !names.slice(0, 2).includes("Flume"),
    `the bucket's own names must not lead: ${names.join(", ")}`,
  );
  // ...and the unrelated one never reaches the ten.
  assert.ok(!names.includes("Drake"), names.join(", "));
  // The seed artist is not the row's opening name either.
  assert.notEqual(names[0], "Tosca");
  // A bucket that still lists plausible artists is not re-asked under a finer
  // title: only its own spelling is read (2.87 measured the fine page worse).
  assert.deepEqual(mirrorCalls(calls), [
    "https://lucasoe.github.io/spicetify-genres/api/downtempo.json",
  ]);
});

test("a fine page that only repeats the bucket is not evidence — neighbours are", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Wonky"],
    seedArtist: "Flying Lotus",
    seedNeighbours: [
      // The one row that carries its own labels: without a single readable
      // neighbour the flyout's list is not evidence at all (see the next test).
      { name: "Madlib", genres: ["wonky"] },
      "J Dilla",
      "Knxwledge",
    ],
  });
  const names = x.artists.map((row) => row.name);
  // The `wonky` page is the hip-hop bucket's own list under another title:
  // repeating it would be the defect 2.84 removed, so the row takes the seed's
  // neighbours instead.
  assert.equal(x.artistSource, "neighbours");
  assert.equal(names[0], "Madlib");
  // The bucket's list only fills what the evidenced neighbour leaves (the row
  // is ten), and the neighbours without labels wait behind it.
  assert.ok(PAGES["hip-hop"].includes(names[1]), names.join(", "));
  assert.ok(!names.includes("J Dilla"), names.join(", "));
  assert.ok(
    mirrorCalls(calls).some((url) => url.endsWith("/wonky.json")),
    `the page was read: ${mirrorCalls(calls).join(", ")}`,
  );
  // …and the row still spends at most two extra reads on top of the bucket.
  const bucketRead = /\/api\/(?:hip-hop-rap|hiphoprap|hip-hop)\.json$/;
  const extra = mirrorCalls(calls).filter((url) => !bucketRead.test(url));
  assert.ok(extra.length <= 2, `extra=${extra.length}: ${extra.join(", ")}`);
});

test("names alone are not evidence: the bucket's own list stands", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const x = await info.fetchGenreInfo("Downtempo", "en", {
    fetcher: mirror([]),
    seedGenres: ["Downtempo", "Trip Hop"],
    seedArtist: "Tosca",
    // What the app can hand over when its local store holds nothing about the
    // neighbours: names, no labels. The row keeps today's list — a neighbour
    // with no evidence never displaces a bucket name.
    seedNeighbours: ["Thievery Corporation", "Kruder & Dorfmeister", "Tosca"],
  });
  assert.equal(x.artistSource, "bucket");
  assert.deepEqual(
    x.artists.map((row) => row.name),
    PAGES.downtempo.slice(0, 10),
  );
});

test("without neighbours the repeating page keeps today's bucket list", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const x = await info.fetchGenreInfo("Downtempo", "en", {
    fetcher: mirror([]),
    seedGenres: ["Downtempo", "Trip Hop"],
    seedArtist: "Tosca",
  });
  assert.equal(x.artistSource, "bucket");
  assert.deepEqual(
    x.artists.map((row) => row.name),
    PAGES.downtempo.slice(0, 10),
  );
});

test("the neighbour list does not enter the cache key", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const first = [];
  await info.fetchGenreInfo("Downtempo", "en", {
    fetcher: mirror(first),
    seedGenres: ["Downtempo", "Trip Hop"],
    seedArtist: "Tosca",
    seedNeighbours: ["Thievery Corporation"],
  });
  // Same genre, same seed: a different neighbour list is the same question and
  // must not spend a second round of mirror reads (the record is the answer).
  const second = [];
  await info.fetchGenreInfo("Downtempo", "en", {
    fetcher: mirror(second),
    seedGenres: ["Downtempo", "Trip Hop"],
    seedArtist: "Tosca",
    seedNeighbours: ["Nightmares on Wax", "DJ Cam"],
  });
  assert.deepEqual(mirrorCalls(second), []);
  assert.ok(mirrorCalls(first).length > 0, "the first run must have asked");
});
