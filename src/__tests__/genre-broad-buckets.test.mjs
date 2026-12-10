/**
 * 2.89 — «Electronic» kovası: sağlayıcı kovaları geniş say, MB yedeğinde
 * derleme sanatçısı yasak.
 *
 * CANLI DEFEKT (Jack, kurulu 465a133 dist, gerçek CDP; kareler
 * `qa/live-e2e/runs/2026-12-10-288/{bonobo,roosevelt}.png`):
 *
 *   Bonobo – Kerala ve Roosevelt – Moving On → flyout türü «Electronic»,
 *   TÜR sütunu «Temsilci sanatçılar: Various Artists, U2, David Bowie,
 *   Depeche Mode, The Smashing Pumpkins», İlgili türler: «Müzik».
 *
 * Kök neden ÖLÇÜLDÜ, varsayılmadı (bu koşuda canlı kaynaklardan):
 *
 *   1. Mirror'ın «Electronic» sayfası YOK —
 *      `api/electronic.json` → HTTP 404 (2026-12-10). `alternate` boş sayfada
 *      erken dönüyor, yani ince/komşu merdiveni hiç çalışmıyor.
 *   2. Bu yüzden `artistSource="musicbrainz"` yedeği devreye giriyor:
 *      `tag:"Electronic"` araması (MusicBrainz, inc=tags) tam olarak canlıdaki
 *      beşliyi döndürüyor — ilk sırada «Various Artists» (MBID
 *      89ad4ac3-39f7-470e-963a-56509c546377, type=Other: derleme sahte
 *      sanatçısı), sonra U2, David Bowie, Depeche Mode, The Smashing Pumpkins.
 *   3. Fine sayfalar kovayı akraba olarak adlandırmıyor: `downtempo` sayfasının
 *      relatedGenres'ı trip hop, electronica, indietronica, instrumental hip
 *      hop, jazztronica — «electronic» yok. Yani kova-bağlantısı kapısı
 *      (fit) umbrella bir kovada hiçbir ince sayfayı geçirmiyor.
 *
 * Bu testler fixture-only: mirror ve MusicBrainz yanıtları canlı kaynakların
 * kendi listeleridir (sayfa listeleri 2026-12-10, MB etiketleri aynı gün
 * `qa/dna-289/`), ağa çıkılmaz. 465a133 ağacında her «canlı şekil» testi
 * KIRMIZI: satır MusicBrainz'in derleme listesidir.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
const artist = (name, id = name.replace(/\W/g, "").toLowerCase()) => ({
  id,
  name,
  images: [],
});
const page = (topArtists, relatedGenres = [], description) => ({
  pageProps: {
    ...(description ? { genresAdvancedInfo: { description } } : {}),
    topArtists,
    relatedGenres: relatedGenres.map((genre) => ({ genre })),
  },
});

/**
 * The mirror's real answers, 2026-12-10 (fetched in this run, top 10 of each).
 * «electronic» is deliberately absent: `api/electronic.json` answers 404, and
 * that is the live fact the whole defect rests on.
 */
const PAGES = {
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
    "Björk",
    "FKA twigs",
    "Boards of Canada",
    "Portishead",
    "Massive Attack",
    "Air",
    "The Chemical Brothers",
    "Bonobo",
    "Burial",
    "DJ Shadow",
  ],
  "nu-disco": [
    "The Knocks",
    "Roosevelt",
    "Miami Horror",
    "Darius",
    "Flight Facilities",
    "RAC",
    "Le Youth",
    "Poolside",
    "Breakbot",
    "Chromeo",
  ],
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
  "instrumental-hip-hop": [
    "MF DOOM",
    "The Alchemist",
    "Nujabes",
    "J Dilla",
    "Flying Lotus",
    "Knxwledge",
    "Bonobo",
    "DJ Shadow",
    "Clams Casino",
    "Madlib",
  ],
};
const RELATED = {
  downtempo: [
    "trip hop",
    "electronica",
    "indietronica",
    "instrumental hip hop",
    "jazztronica",
  ],
  "trip-hop": [
    "electronica",
    "downtempo",
    "jazztronica",
    "nu jazz",
    "big beat",
  ],
  "nu-disco": [
    "filter house",
    "electrofox",
    "balearic",
    "indietronica",
    "indie soul",
  ],
  "hip-hop": [
    "rap",
    "pop rap",
    "gangster rap",
    "hardcore hip hop",
    "east coast hip hop",
  ],
  "instrumental-hip-hop": [
    "wonky",
    "alternative hip hop",
    "downtempo",
    "abstract beats",
  ],
};

/** The live junk list — the five names the failing row showed. */
const MB_JUNK = [
  "Various Artists",
  "U2",
  "David Bowie",
  "Depeche Mode",
  "The Smashing Pumpkins",
];
const VA_MBID = "89ad4ac3-39f7-470e-963a-56509c546377";

/** Bonobo's own MusicBrainz tags (genres, weighted), 2026-12-10. */
const BONOBO = {
  id: "9a709693-b4f8-4da9-8cc1-038c911a61be",
  name: "Bonobo",
  tags: [
    ["downtempo", 15],
    ["trip hop", 9],
    ["electronic", 8],
    ["electronica", 7],
    ["nu jazz", 4],
    ["ambient", 1],
    ["acid jazz", 1],
    ["chillout", 1],
    ["lounge", 1],
  ],
};
/** Roosevelt (German producer, Cologne) — his only MB tag. */
const ROOSEVELT = {
  id: "84825fb6-c98c-4b43-a184-c7f70619f355",
  name: "Roosevelt",
  tags: [["synth-pop", 1]],
};
/** Nujabes, unchanged from 2.88 (the recorded MusicBrainz tags, inlined). */
const NUJABES = {
  id: "1595addf-f76b-450a-a097-af852ff35f27",
  name: "Nujabes",
  tags: [
    ["instrumental hip hop", 10],
    ["instrumental", 9],
    ["hip hop", 9],
    ["alternative hip hop", 6],
    ["jazz fusion", 4],
    ["electronic", 1],
    ["downtempo", 1],
    ["trip hop", 1],
    ["jazz rap", 1],
  ],
};

const BONOBO_NEIGHBOURS = [
  "Nightmares On Wax",
  "Catching Flies",
  "Maribou State",
  "Zero 7",
  "Four Tet",
  "Kiasmos",
  "Caribou",
  "Thievery Corporation",
];
const ROOSEVELT_NEIGHBOURS = [
  "Miami Horror",
  "Poolside",
  "Satin Jackets",
  "Paco Versailles",
  "The Knocks",
  "Franc Moody",
  "Kraak & Smaak",
  "SG Lewis",
];

const mbRows = (rows) => rows.map(([name, count]) => ({ name, count }));

/**
 * A fetch stub: the mirror serves PAGES (everything else is a 404, «Electronic»
 * included), MusicBrainz serves one artist's identity and tags, and a tag search
 * answers the live junk list when the code asks for it.
 */
function fetcherFor(calls, seedArtist) {
  return async (url) => {
    calls.push(url);
    if (url.includes("lucasoe.github.io")) {
      const slug = /\/api\/([\w-]+)\.json$/.exec(url)?.[1];
      const top = PAGES[slug];
      if (!top) return response({}, false);
      return response(
        page(
          top.map((name) => artist(name)),
          RELATED[slug] ?? [],
          `${slug} page`,
        ),
      );
    }
    if (url.includes("musicbrainz.org")) {
      if (url.includes("tag%3A") || url.includes('tag:"'))
        return response({
          artists: MB_JUNK.map((name, at) => ({
            id: at === 0 ? VA_MBID : `junk-${at}`,
            name,
            type: at === 0 ? "Other" : "Group",
            score: 100 - at,
            tags: mbRows([["electronic", 1]]),
          })),
        });
      if (url.includes("/artist?query="))
        return response({
          artists: [
            {
              id: seedArtist.id,
              name: seedArtist.name,
              score: 100,
              type: "Person",
            },
          ],
        });
      if (url.includes(`/artist/${seedArtist.id}?`))
        return response({
          id: seedArtist.id,
          name: seedArtist.name,
          type: "Person",
          tags: mbRows(seedArtist.tags),
        });
    }
    return response({}, false);
  };
}
const mirrorCalls = (calls) =>
  calls.filter((url) => url.includes("lucasoe.github.io"));
const tagSearchCalls = (calls) =>
  calls.filter((url) => url.includes("tag%3A") || url.includes('tag:"'));
const names = (x) => x.artists.map((row) => row.name);

/** The families the acceptance names: the flyout's neighbours + the fine pages. */
const bonoboFamily = [
  ...BONOBO_NEIGHBOURS,
  ...PAGES.downtempo,
  ...PAGES["trip-hop"],
];
const rooseveltFamily = [...ROOSEVELT_NEIGHBOURS, ...PAGES["nu-disco"]];

const liveSeed = async (seedArtist, bucket, neighbours, calls) =>
  info.fetchGenreInfo(bucket, "en", {
    fetcher: fetcherFor(calls, seedArtist),
    // The live shape (Jack, 2.88/2.89 dist): the track answer is the bucket,
    // and only the bucket — no fine genre rides inside the seed.
    seedGenres: [bucket],
    seedArtist: seedArtist.name,
    seedNeighbours: neighbours,
  });

// --- the one width measure ------------------------------------------------

test("sağlayıcı kovaları geniş sayılır: Deezer/Spotify kovaları tek listede", () => {
  // The buckets the providers actually ship (deezer-genre-names.ts, Deezer
  // /genre, Spotify's own buckets). «Electronic» is the live defect's bucket.
  for (const bucket of [
    "Electronic",
    "Pop",
    "Rock",
    "Dance",
    "Alternative",
    "R&B",
    "R&B/Soul",
    "Jazz",
    "Classical",
    "Hip-Hop/Rap",
    "Latin",
    "World",
    "Reggae",
    "Funk",
    "Soul & Funk",
    "Metal",
    "Folk",
    "Country",
    "Blues",
    "Soundtrack",
    "Turkish Pop",
  ])
    assert.equal(evidence.isBroadGenre(bucket), true, bucket);
  // The narrow buckets 2.84/2.87 protected stay narrow — this rule is one
  // measure, not a second opinion.
  assert.equal(evidence.isBroadGenre("Nu-Disco"), false);
  assert.equal(evidence.isBroadGenre("Indie Pop"), false);
  assert.equal(evidence.isBroadGenre("Zydeco test"), false);
});

// --- compilation pseudo-artists ------------------------------------------

test("«Various Artists» hiçbir kaynaktan temsilci olamaz", () => {
  // By MBID, by name, and by MusicBrainz's own `type=Other` — the compilation
  // artist is not a family member of anything.
  assert.equal(evidence.isCompilationArtist("Various Artists"), true);
  assert.equal(evidence.isCompilationArtist("various artists"), true);
  assert.equal(evidence.isCompilationArtist("Various Artists", VA_MBID), true);
  assert.equal(
    evidence.isCompilationArtist("Some Comp", undefined, "Other"),
    true,
  );
  assert.equal(evidence.isCompilationArtist("Bonobo"), false);
  assert.equal(evidence.isCompilationArtist("U2", undefined, "Group"), false);
  // The row builder itself drops it, whatever pool it arrives in.
  const rows = evidence.bucketlessFamilyArtists(
    ["Various Artists", "Poolside", "Miami Horror"],
    [
      { name: "Various Artists", spotifyId: "va" },
      { name: "The Knocks", spotifyId: "knocks" },
    ],
    undefined,
  );
  assert.deepEqual(
    rows.map((row) => row.name),
    ["Poolside", "Miami Horror", "The Knocks"],
  );
});

// --- the live defect, born red -------------------------------------------

test("Bonobo/Electronic: derleme listesi değil seed'in ailesi", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await liveSeed(BONOBO, "Electronic", BONOBO_NEIGHBOURS, calls);
  const row = names(x);
  // Born-red on 465a133: there the row IS these five names.
  for (const junk of MB_JUNK)
    assert.ok(!row.includes(junk), `${junk} must not be a representative`);
  // The family: the flyout's neighbours (and the fine pages' own lists).
  const firstFive = row.slice(0, 5);
  const family = new Set(bonoboFamily);
  assert.ok(
    firstFive.filter((name) => family.has(name)).length >= 3,
    `first five: ${firstFive.join(", ")}`,
  );
  // And no tag search was made at all: the row was built from evidence.
  assert.deepEqual(tagSearchCalls(calls), []);
  // The mirror has no «electronic» page, so the row leans on the seed's own
  // fine page — asked by the seed's tag, never by the bucket's spelling of it.
  assert.ok(
    mirrorCalls(calls).some((url) => url.endsWith("/downtempo.json")),
    mirrorCalls(calls).join(", "),
  );
  // 2.89 addendum: the related genres are the fine page's own (downtempo →
  // trip hop, electronica, indietronica…), not a bucket list.
  const showedRelated = x.related.map((entry) => entry.name.toLowerCase());
  assert.ok(
    showedRelated.some((name) => name.includes("trip hop")),
    showedRelated.join(", "),
  );
  // «Müzik» is the class, not a related genre — the live Electronic row showed
  // it as its only chip.
  assert.ok(!showedRelated.includes("music"), showedRelated.join(", "));
});

test("Roosevelt/Electronic: aynı kural, nu-disco akrabaları", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await liveSeed(
    ROOSEVELT,
    "Electronic",
    ROOSEVELT_NEIGHBOURS,
    calls,
  );
  const row = names(x);
  for (const junk of MB_JUNK)
    assert.ok(!row.includes(junk), `${junk} must not be a representative`);
  const firstFive = row.slice(0, 5);
  const family = new Set(rooseveltFamily);
  assert.ok(
    firstFive.filter((name) => family.has(name)).length >= 3,
    `first five: ${firstFive.join(", ")}`,
  );
  assert.deepEqual(tagSearchCalls(calls), []);
});

test("Nujabes/Hip-Hop/Rap: 2.88 sonucu değişmez (regresyon)", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await liveSeed(NUJABES, "Hip-Hop/Rap", [], calls);
  const row = names(x);
  // The 2.88 row: the instrumental hip hop page, not the bucket.
  assert.equal(x.artistSource, "fine");
  assert.ok(
    mirrorCalls(calls).some((url) =>
      url.endsWith("/instrumental-hip-hop.json"),
    ),
    mirrorCalls(calls).join(", "),
  );
  const relatives = new Set(PAGES["instrumental-hip-hop"]);
  assert.ok(
    row.slice(0, 5).filter((name) => relatives.has(name)).length >= 3,
    `first five: ${row.slice(0, 5).join(", ")}`,
  );
  for (const generic of PAGES["hip-hop"].slice(0, 5))
    assert.ok(
      !row.includes(generic),
      `${generic} must not be a representative`,
    );
  // Jack's addendum: the related genres belong to the list the row shows. The
  // live screenshot read «Rap, Pop Rap, Gangster Rap, Hardcore Hip Hop, East
  // Coast Hip Hop» — the bucket page's relatives. Born-red on 465a133.
  const showedRelated = x.related.map((entry) => entry.name.toLowerCase());
  for (const bucketRelative of ["rap", "pop rap", "gangster rap"])
    assert.ok(
      !showedRelated.includes(bucketRelative),
      `bucket relative «${bucketRelative}» in: ${showedRelated.join(", ")}`,
    );
  const fineRelatives = RELATED["instrumental-hip-hop"].map((name) =>
    name.replace(/\b\w/g, (c) => c.toUpperCase()),
  );
  assert.ok(
    showedRelated.filter((name) =>
      fineRelatives.map((n) => n.toLowerCase()).includes(name),
    ).length >= 2,
    showedRelated.join(", "),
  );
  // Two MusicBrainz reads at most (2.88's budget), two mirror reads at most.
  assert.ok(
    calls.filter((url) => url.includes("musicbrainz.org")).length <= 2,
    calls.filter((url) => url.includes("musicbrainz.org")).join(", "),
  );
});

// --- the tag route's own rules -------------------------------------------

test("MB tür-sanatçı yedeği: derleme sanatçısı süzülür, kanıt yoksa «genel liste»", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  // No seed artist, no neighbours, no fine genre: the last resort answers.
  const x = await info.fetchGenreInfo("Electronic", "en", {
    fetcher: fetcherFor(calls, BONOBO),
    seedGenres: ["Electronic"],
  });
  const row = names(x);
  assert.ok(!row.includes("Various Artists"), row.join(", "));
  // The list has no evidence behind it, so the row says what it is.
  assert.equal(x.artistSource, "bucket");
  assert.equal(x.diagnostics?.artistOrigin, "musicbrainz-general");
  assert.ok(tagSearchCalls(calls).length >= 1);
});

test("MB tür-sanatçı yedeği: seed'in ince türü sayfayı açar, yedeğe düşülmez", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Electronic", "en", {
    fetcher: fetcherFor(calls, BONOBO),
    // A seed whose fine genre is proven but which has no neighbours at all:
    // the fine page (the artist's own tag) answers, not the tag search.
    seedGenres: ["Electronic", "Downtempo"],
  });
  const row = names(x);
  assert.ok(!row.includes("Various Artists"), row.join(", "));
  assert.equal(x.artistSource, "fine");
  assert.deepEqual(tagSearchCalls(calls), []);
  assert.ok(
    row.some((name) => PAGES.downtempo.includes(name)),
    row.join(", "),
  );
});

test("MB tür-sanatçı yedeği: kanıt kesişen satır aile olur, kesişmeyen satır düşer", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  // The seed's fine tag has no mirror page («zydeco test» → 404), so the last
  // resort answers — with one row that carries the seed's tag and two that only
  // carry the bucket's.
  const x = await info.fetchGenreInfo("Electronic", "en", {
    fetcher: async (url) => {
      calls.push(url);
      if (url.includes("tag%3A") || url.includes('tag:"'))
        return response({
          artists: [
            {
              id: "rare-1",
              name: "Rare Artist",
              type: "Person",
              score: 100,
              tags: mbRows([
                ["zydeco test", 3],
                ["electronic", 1],
              ]),
            },
            {
              id: "u2",
              name: "U2",
              type: "Group",
              score: 90,
              tags: mbRows([["electronic", 2]]),
            },
            {
              id: VA_MBID,
              name: "Various Artists",
              type: "Other",
              score: 88,
              tags: mbRows([["zydeco test", 1]]),
            },
          ],
        });
      if (url.includes("/artist?query=")) return response({ artists: [] });
      return response({}, false);
    },
    seedGenres: ["Electronic", "Zydeco Test"],
  });
  assert.deepEqual(names(x), ["Rare Artist"]);
  assert.equal(x.artistSource, "musicbrainz");
  assert.equal(x.diagnostics?.artistOrigin, "musicbrainz-evidence");
});

// --- the diagnostics Jack reads ------------------------------------------

test("__wtgGenreDebug teşhisi: broad, fineGenres, artistSource, havuz boyutları", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await liveSeed(BONOBO, "Electronic", BONOBO_NEIGHBOURS, calls);
  const debug = x.diagnostics;
  assert.ok(debug, "diagnostics must be published");
  assert.equal(debug.broad, true);
  assert.ok(debug.fineGenres.length >= 1, debug.fineGenres.join(", "));
  // The bucket page is gone: no bucket candidates, and the pool sizes say so.
  assert.equal(debug.pool.bucket, 0);
  assert.ok(debug.pool.neighbours >= 5, JSON.stringify(debug.pool));
  assert.ok(debug.pool.fine >= 1, JSON.stringify(debug.pool));
  assert.ok(debug.artistSource, "artistSource must be published");
});
