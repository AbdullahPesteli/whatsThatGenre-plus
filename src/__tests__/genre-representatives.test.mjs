/**
 * 2.84 — TÜR sütununun temsilcileri: kova yerine seed'in en özgül ince türü.
 *
 * The live defect (Jack's screen, reproduced by QA/DNA-282): a Nujabes seed
 * showed "Hip-Hop/Rap" representatives — Drake, Kanye West, Kendrick Lamar,
 * Tyler, Metro Boomin — because the column asked the mirror for the *provider
 * bucket* (`hip-hop.json`). The same mirror answers the seed's own fine genre
 * (`jazz-rap.json`) with A Tribe Called Quest, Nujabes, The Pharcyde, De La
 * Soul, Digable Planets.
 *
 * These tests are fixture-only: the mirror's real answers are written out
 * below, so a run makes no network request and the expected lists are the
 * source's own, not invented. Against the 2.83 tree (no ladder) every fetch
 * test here is RED — `artistSource` does not exist and the bucket's list is
 * what comes back.
 *
 * 2.88 — SEED ŞEKLİ DÜZELTMESİ. The live client (Jack, 2.87 dist, real CDP
 * click on Nujabes) produces a seed whose track answer is *only* the bucket:
 * `seedGenres = ["Hip-Hop/Rap"]`, no fine genres at all. The 2.84/2.87 tests
 * fed the column a shape the client never produces (`jazz-rap`,
 * `instrumental hip hop` inside `seedGenres`), so they were green while the
 * live row was still Drake. Both shapes are kept here:
 *
 *   | test line                                              | seed shape (old)                       | seed shape (live)            |
 *   | ------------------------------------------------------ | -------------------------------------- | ---------------------------- |
 *   | «eski seed şekli (2.84/2.87) …»                        | Hip Hop + Jazz Rap + Instrumental …    | — (never produced live)      |
 *   | «canlı şekilli seed: ince tür sanatçı kimliğinden …»   | —                                      | only ["Hip-Hop/Rap"] + MBID  |
 *
 * The live-shape test is the born-red one: on f404fb9 the artist's tags are
 * never read, `fineGenreCandidates` returns empty, and the row is the bucket
 * (Drake, Kanye West, Kendrick Lamar, Tyler, Metro Boomin).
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
 * The mirror's real answers, 2026-12-10 (QA/DNA-282 `ayna-ince.json`): the
 * coarse bucket and the fine pages the seed's own genres name. Nothing here is
 * a placeholder — the names are the pages' own lists.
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
    "21 Savage",
    "Future",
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
    "Thievery Corporation",
    "Röyksopp",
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
    "Satin Jackets",
    "Tensnake",
  ],
  "hardcore-hip-hop": [
    "The Notorious B.I.G.",
    "Nas",
    "Wu-Tang Clan",
    "Mobb Deep",
    "DMX",
    "Big Pun",
    "KRS-One",
    "Jeru the Damaja",
    "O.C.",
    "Black Moon",
  ],
  "boom-bap": [
    "Westside Gunn",
    "Boldy James",
    "Benny The Butcher",
    "Conway the Machine",
    "Mach-Hommy",
    "Griselda",
    "Styles P",
    "Freddie Gibbs",
    "Elzhi",
    "Skyzoo",
  ],
  "pop-rap": [
    "Drake",
    "Mac Miller",
    "Kid Cudi",
    "Tory Lanez",
    "Don Toliver",
    "Post Malone",
    "Jack Harlow",
    "NF",
    "G-Eazy",
    "Machine Gun Kelly",
  ],
  "east-coast-hip-hop": [
    "Nas",
    "The Notorious B.I.G.",
    "Wu-Tang Clan",
    "Mobb Deep",
    "Jay-Z",
    "KRS-One",
    "Rakim",
    "Big Pun",
    "DMX",
    "Kool G Rap",
  ],
  "trip-hop": [
    "Björk",
    "FKA twigs",
    "Boards of Canada",
    "Portishead",
    "Massive Attack",
    "Tricky",
    "Sneaker Pimps",
    "UNKLE",
    "Lamb",
    "Morcheeba",
  ],
  dub: [
    "Eek-A-Mouse",
    "Yellowman",
    "Augustus Pablo",
    'Lee "Scratch" Perry',
    "King Tubby",
    "Scientist",
    "Mad Professor",
    "Prince Fatty",
    "The Upsetters",
    "Sly & Robbie",
  ],
};

/**
 * Each page's own neighbours, from the same mirror answers — the ladder uses
 * them to reject a fine tag that belongs to another family (`dub` is a fine
 * tag, not a downtempo one: QA/DNA-282 §6 measured that noise).
 */
const RELATED = {
  "hip-hop": [
    "rap",
    "pop rap",
    "gangster rap",
    "hardcore hip hop",
    "east coast hip hop",
  ],
  "jazz-rap": [
    "alternative hip hop",
    "east coast hip hop",
    "hip hop",
    "hardcore hip hop",
  ],
  "instrumental-hip-hop": [
    "wonky",
    "alternative hip hop",
    "downtempo",
    "abstract beats",
  ],
  downtempo: [
    "trip hop",
    "electronica",
    "indietronica",
    "instrumental hip hop",
    "jazztronica",
  ],
  "nu-disco": [
    "filter house",
    "electrofox",
    "balearic",
    "indietronica",
    "indie soul",
  ],
  "hardcore-hip-hop": [
    "hip hop",
    "east coast hip hop",
    "gangster rap",
    "queens hip hop",
  ],
  "boom-bap": [
    "alternative hip hop",
    "drumless hip hop",
    "underground boom bap",
    "upstate ny rap",
  ],
  "pop-rap": ["rap", "trap", "hip hop", "southern hip hop", "dance pop"],
  "east-coast-hip-hop": [
    "hip hop",
    "east coast hip hop",
    "boom bap",
    "hardcore hip hop",
  ],
  dub: ["roots reggae", "rocksteady", "dancehall", "dub poetry", "ska"],
  "trip-hop": [
    "electronica",
    "downtempo",
    "jazztronica",
    "nu jazz",
    "big beat",
  ],
};

/** A fetch stub: the mirror serves PAGES, every other host answers "no page". */
function mirror(calls) {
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
    return response({}, false);
  };
}
const ARTIST_NAMES = (x) => x.artists.map((row) => row.name);
const GENERIC_BUCKET = [
  "Drake",
  "Kanye West",
  "Kendrick Lamar",
  "Tyler, The Creator",
  "Metro Boomin",
];
const mirrorCalls = (calls) =>
  calls.filter((u) => u.includes("lucasoe.github.io"));

/**
 * The playing artist's MusicBrainz answers (2.88). The tag list is the one
 * DNA-282 recorded for Nujabes (inlined below, unchanged): the same identity
 * the measurement drew the fine page from (`ayna-ince.json`).
 */
const NUJABES_MBID = "1595addf-f76b-450a-a097-af852ff35f27";
const MB_ARTIST_TAGS = [
  ["instrumental hip hop", 10],
  ["instrumental", 9],
  ["hip hop", 9],
  ["alternative hip hop", 6],
  ["jazz fusion", 4],
  ["japan", 2],
  ["electronic", 1],
  ["downtempo", 1],
  ["chillout", 1],
  ["jazz", 1],
  ["trip hop", 1],
  ["boom bap", 1],
  ["jazz rap", 1],
];
const mbRows = (rows) => rows.map(([name, count]) => ({ name, count }));
const mbArtist = (id, name, tags) => ({
  id,
  name,
  type: "Person",
  tags: mbRows(tags),
});
const mbSearch = (artists) => response({ artists });

/** `mirror(calls)` plus one artist's MusicBrainz identity and tags. */
function mirrorWithMb(
  calls,
  { id = NUJABES_MBID, name = "Nujabes", tags = MB_ARTIST_TAGS } = {},
) {
  const base = mirror(calls);
  return async (url) => {
    if (url.includes("musicbrainz.org")) {
      calls.push(url);
      if (url.includes("/artist?query="))
        return mbSearch([{ id, name, score: 100, type: "Person" }]);
      if (url.includes(`/artist/${id}?`))
        return response(mbArtist(id, name, tags));
      return response({}, false);
    }
    return base(url);
  };
}
const mbCalls = (calls) => calls.filter((u) => u.includes("musicbrainz.org"));

// --- the pure ladder --------------------------------------------------------

test("a bucket is wide only when the sources said so: class words or a measured page", () => {
  // Provider buckets are class words joined by the source.
  assert.equal(evidence.isBroadGenre("Hip-Hop/Rap"), true);
  assert.equal(evidence.isBroadGenre("R&B/Soul"), true);
  // Measured at 100% generic (QA/DNA-282): the live defect's bucket.
  assert.equal(evidence.isBroadGenre("Hip Hop"), true);
  // 2.87 lowered the measured line from 0.5 to 0.2 (QA/DNA-287): the two
  // buckets at 0.30 are the ones whose rows the seed's neighbours carry. The
  // regression ban does not weaken — it is the same measure that keeps the
  // buckets 2.84 protected below the line.
  assert.equal(evidence.isBroadGenre("Downtempo"), true);
  assert.equal(evidence.isBroadGenre("House"), true);
  // At 0.10 (Indie Pop) and 0.00 (Nu-Disco) the bucket already lists the right
  // artists; 2.84 measured that swapping those lists costs generic share.
  assert.equal(evidence.isBroadGenre("Nu-Disco"), false);
  assert.equal(evidence.isBroadGenre("Indie Pop"), false);
  assert.equal(evidence.isBroadGenre("Zydeco test"), false);
});

test("the seed's own fine genres come first, without umbrellas or wider pop/rock tags", () => {
  assert.deepEqual(
    evidence.fineGenreCandidates("Hip-Hop/Rap", [
      "Hip Hop",
      "Jazz Rap",
      "Downtempo",
      "Trip Hop",
      "Instrumental Hip Hop",
    ]),
    ["Jazz Rap", "Downtempo"],
  );
  // A wide tag that is only another name for the bucket is not fine evidence.
  assert.deepEqual(
    evidence.fineGenreCandidates("Pop", [
      "Pop",
      "K-Pop",
      "Dance Pop",
      "Indie Pop",
      "Dream Pop",
      "Psychedelic Rock",
      "Indie Rock",
    ]),
    [],
  );
  // 2.95 — a `-pop` word that names a page of its own IS fine evidence:
  // «synth-pop» is Roosevelt's only tag, and the mirror ships `synthpop.json`
  // (new romantic, new wave pop, sophisti-pop). Filtering it left the row with
  // no «İlgili türler» at all.
  assert.deepEqual(
    evidence.fineGenreCandidates("Electronic", ["Electronic", "Synth-pop"]),
    ["Synth-pop"],
  );
  // The bucket's own sides are never candidates for the bucket itself.
  assert.deepEqual(
    evidence.fineGenreCandidates("Hip-Hop/Rap", ["rap", "hip hop", "Rap"]),
    [],
  );
  assert.equal(
    evidence.fineGenreCandidates("Hip-Hop/Rap", ["Jazz Rap", "Boom Bap"])
      .length,
    2,
  );
});

test("evidence decides the order, popularity never, and the seed is never first", () => {
  const rows = [
    { name: "Drake", evidence: 2 },
    { name: "Morcheeba", evidence: 1 },
    { name: "Nujabes", evidence: 0 },
    { name: "A Tribe Called Quest", evidence: 0 },
  ];
  assert.deepEqual(
    evidence.rankFamilyArtists(rows).map((row) => row.name),
    ["Nujabes", "A Tribe Called Quest", "Morcheeba", "Drake"],
  );
  // The seed's own row opens the family nowhere.
  assert.deepEqual(
    evidence.rankFamilyArtists(rows, "Nujabes").map((row) => row.name),
    ["A Tribe Called Quest", "Nujabes", "Morcheeba", "Drake"],
  );
});

// --- the TÜR column, end to end (fixtures) ---------------------------------

test("eski seed şekli (2.84/2.87 fixture — canlıda üretilmez): the TÜR column asks the fine page and shows no bucket name", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: [
      "Hip Hop",
      "Jazz Rap",
      "Downtempo",
      "Trip Hop",
      "Instrumental Hip Hop",
    ],
    seedArtist: "Nujabes",
  });
  const names = ARTIST_NAMES(x);
  for (const generic of GENERIC_BUCKET)
    assert.ok(
      !names.includes(generic),
      `${generic} must not be a representative`,
    );
  // The column did not stop at the bucket: it asked the seed's fine genre.
  assert.equal(x.artistSource, "fine");
  assert.ok(
    mirrorCalls(calls).some((url) => url.endsWith("/jazz-rap.json")),
    `asked: ${mirrorCalls(calls).join(", ")}`,
  );
  // The seed artist itself opens no row.
  assert.notEqual(names[0], "Nujabes");
  assert.ok(names.includes("A Tribe Called Quest"));
});

test("Nujabes seed costs at most two extra mirror reads", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Jazz Rap", "Instrumental Hip Hop", "Downtempo"],
    seedArtist: "Nujabes",
  });
  // The bucket's own lookup tries its spellings (that is unchanged); the ladder
  // may add at most two reads on top of it (rule 4).
  const bucketReads = /\/api\/(?:hip-hop-rap|hiphoprap|hip-hop)\.json$/;
  const extra = mirrorCalls(calls).filter((url) => !bucketReads.test(url));
  assert.ok(extra.length <= 2, `extra=${extra.length}: ${extra.join(", ")}`);
});

test("canlı şekilli seed (yalnız kova): ince tür sanatçı kimliğinden gelir, kova listesi görünmez", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirrorWithMb(calls),
    // The live shape (Jack, 2.87 dist): the track answer is the bucket, and
    // only the bucket. No jazz rap, no instrumental hip hop inside the seed —
    // the 2.84/2.87 fixtures fed the column a shape the client never produces.
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Nujabes",
  });
  const names = ARTIST_NAMES(x);
  // Born-red on f404fb9: there the tags are never read, fineGenreCandidates is
  // empty and the row is the bucket — all five of these names.
  for (const generic of GENERIC_BUCKET)
    assert.ok(
      !names.includes(generic),
      `${generic} must not be a representative`,
    );
  assert.equal(x.artistSource, "fine");
  // The fine page the artist's own tags named (DNA-282 measured the same slug
  // for this seed: `ayna-ince.json`, generic 0, artist agreement 1.00).
  assert.ok(
    mirrorCalls(calls).some((url) =>
      url.endsWith("/instrumental-hip-hop.json"),
    ),
    `asked: ${mirrorCalls(calls).join(", ")}`,
  );
  // The row opens with the seed's own family, not with the seed.
  assert.notEqual(names[0], "Nujabes");
  const relatives = new Set(PAGES["instrumental-hip-hop"]);
  const firstFive = names.slice(0, 5);
  assert.ok(
    firstFive.filter((name) => relatives.has(name)).length >= 3,
    `first five: ${firstFive.join(", ")}`,
  );
  // Identity + tags: two MusicBrainz reads at most (2.88 network budget).
  assert.ok(mbCalls(calls).length <= 2, `mb=${mbCalls(calls).join(", ")}`);
  // The mirror ladder keeps its own two-read bound.
  const extra = mirrorCalls(calls).filter(
    (url) => !/\/api\/(?:hip-hop-rap|hiphoprap|hip-hop)\.json$/.test(url),
  );
  assert.ok(extra.length <= 2, `extra=${extra.length}: ${extra.join(", ")}`);
});

test("canlı şekil: sanatçı etiketi önbellekten okunur — ikinci açılış sanatçıya sormaz", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const first = [];
  await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirrorWithMb(first),
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Nujabes",
  });
  const askedFirst = mbCalls(first).length;
  assert.ok(askedFirst >= 1 && askedFirst <= 2, `ilk açılış mb=${askedFirst}`);
  info.resetGenreInfoStateForTests();
  const second = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirrorWithMb(second),
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Nujabes",
  });
  assert.deepEqual(
    mbCalls(second),
    [],
    "ikinci açılış MusicBrainz'e gitmemeli",
  );
  assert.equal(x.artistSource, "fine");
});

test("sanatçı kimliği Spotify id'siyle çözülür — ad sorgusu hiç yapılmaz", async () => {
  const calls = [];
  const request = async (url) => {
    calls.push(url);
    if (url.includes("/ws/2/url?"))
      return {
        relations: [
          {
            "target-type": "artist",
            artist: { id: NUJABES_MBID, name: "Nujabes", type: "Person" },
          },
        ],
      };
    return undefined;
  };
  const identity = await info.seedArtistIdentity(
    "Nujabes",
    "3BqO2vMTHMVN37WCFdEfML",
    request,
  );
  assert.equal(identity?.mbid, NUJABES_MBID);
  // The URL relation is identity itself: no name search on top of it (2.88's
  // two-read budget depends on this).
  assert.equal(calls.length, 1, calls.join(", "));
  assert.ok(!calls[0].includes("/artist?query="), calls[0]);
});

test("sanatçının etiketleri seed'in ailesiyle süzülür: kova etiketi değil aile etiketi", () => {
  // Jay-Z's MusicBrainz order (crowd votes) opens with «pop rap»; his
  // neighbours carry hardcore/boom bap. The family wins, its own order kept.
  assert.deepEqual(
    evidence.orderSeedTags(
      ["pop rap", "east coast hip hop", "boom bap", "hardcore hip hop"],
      ["hip hop", "hardcore hip hop", "boom bap", "east coast hip hop"],
    ),
    ["east coast hip hop", "boom bap", "hardcore hip hop", "pop rap"],
  );
  // Phrase-aware: a neighbour's «instrumental hip hop» supports «hip hop», and
  // «dub» never supports «dubstep».
  assert.deepEqual(
    evidence.orderSeedTags(["dub", "hip hop"], ["instrumental hip hop"]),
    ["hip hop", "dub"],
  );
  // No neighbour labels: the artist's own order stands, unchanged.
  assert.deepEqual(evidence.orderSeedTags(["a", "b"], []), ["a", "b"]);
});

test("canlı şekil + aile: ince sayfa komşuların doğruladığı sayfadır", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirrorWithMb(calls, {
      id: "f82bcf78-5b69-4622-a5ef-73800768d9ac",
      name: "Jay-Z",
      tags: [
        ["pop rap", 10],
        ["east coast hip hop", 9],
      ],
    }),
    // The live shape again: bucket only.
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Jay-Z",
    // The flyout's family, already in hand: Nas and B.I.G. are the row the
    // «pop rap» page (Drake, Post Malone) never names.
    seedNeighbours: [
      { name: "Nas", genres: ["hip hop", "east coast hip hop", "boom bap"] },
      {
        name: "The Notorious B.I.G.",
        genres: ["hip hop", "east coast hip hop"],
      },
    ],
  });
  const names = ARTIST_NAMES(x);
  assert.equal(x.artistSource, "fine");
  assert.ok(names.includes("Nas"), names.join(", "));
  // The crossover page is not this seed's family, however many votes it has.
  assert.ok(!names.includes("Drake"), names.join(", "));
  assert.ok(!names.includes("Post Malone"), names.join(", "));
  // Still two mirror reads at most.
  const extra = mirrorCalls(calls).filter(
    (url) => !/\/api\/(?:hip-hop-rap|hiphoprap|hip-hop)\.json$/.test(url),
  );
  assert.ok(extra.length <= 2, `extra=${extra.length}: ${extra.join(", ")}`);
});

test("aynı adlı yabancı sanatçı kimlik sayılmaz: «Jungle» Jungle Brothers'a çözülmez", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const fetcher = async (url) => {
    if (url.includes("musicbrainz.org")) {
      calls.push(url);
      // The name query's top hit is a different artist (2.85's Roosevelt Sykes
      // lesson, same shape): the exact-name gate must refuse it.
      return mbSearch([
        {
          id: "ce3bc975-a76f-415b-a6cd-1e568c5714dd",
          name: "Jungle Brothers",
          score: 100,
        },
      ]);
    }
    return mirror(calls)(url);
  };
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher,
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Jungle",
  });
  // No fine genre was proven, so the honest answer is the bucket list — and no
  // fine page of a stranger's family was read.
  assert.equal(x.artistSource, "bucket");
  assert.deepEqual(ARTIST_NAMES(x), PAGES["hip-hop"].slice(0, 10));
  assert.ok(
    !mirrorCalls(calls).some((url) =>
      /(?:boom-bap|hardcore|jazz-rap)/.test(url),
    ),
  );
});

test("Nu-Disco seed keeps today's list exactly — a narrow bucket is not second-guessed", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const seedGenres = ["Disco", "Dance-pop", "Funk", "Synth-pop", "Nu-Disco"];
  const x = await info.fetchGenreInfo("Nu-Disco", "en", {
    fetcher: mirror(calls),
    seedGenres,
    seedArtist: "Roosevelt",
  });
  assert.deepEqual(ARTIST_NAMES(x), PAGES["nu-disco"].slice(0, 10));
  assert.equal(x.artistSource, "bucket");
  // No fine page was even asked for: the bucket was narrow, so no extra read.
  assert.deepEqual(mirrorCalls(calls), [
    "https://lucasoe.github.io/spicetify-genres/api/nu-disco.json",
  ]);
});

test("Jay-Z seed: generic but related is the accepted case, not the defect", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Hardcore Hip-Hop", "Boom Bap", "Gangsta", "Jazzy Hip-Hop"],
    seedArtist: "Jay-Z",
  });
  const names = ARTIST_NAMES(x);
  // This case is asserted separately from Nujabes on purpose: these artists are
  // big, and they are still the right family (QA/DNA-282 §4 — Nas rather than
  // the bucket's global pop names is the point).
  assert.equal(x.artistSource, "fine");
  assert.ok(names.includes("Nas"), `names=${names.join(", ")}`);
  assert.ok(names.includes("The Notorious B.I.G."));
  // What makes the row right is the evidence, not the size: the bucket's pop
  // list is not what the row shows.
  for (const name of ["Travis Scott", "Lil Uzi Vert", "21 Savage", "Future"])
    assert.ok(!names.includes(name), `${name} is the bucket's list`);
});

test("a fine tag from another family never leads the row", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  // The measured noise (QA/DNA-282 §6): `dub` is a fine tag on a seed's row, but
  // its page is Eek-A-Mouse. Its neighbours do not name the bucket, so the ladder
  // skips it and spends its second read on the genre that does — two reads total.
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    seedGenres: ["Dub", "Jazz Rap", "Instrumental Hip Hop"],
    seedArtist: "Tosca",
  });
  const names = ARTIST_NAMES(x);
  assert.equal(x.artistSource, "fine");
  assert.ok(!names.includes("Eek-A-Mouse"), `names=${names.join(", ")}`);
  assert.ok(names.includes("A Tribe Called Quest"));
  const extra = mirrorCalls(calls).filter(
    (url) => !/\/api\/(?:hip-hop-rap|hiphoprap|hip-hop)\.json$/.test(url),
  );
  assert.ok(extra.length <= 2, `extra=${extra.length}: ${extra.join(", ")}`);
});

test("two seeds on the same bucket never share their representatives", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  // The cache is keyed by genre *and* seed evidence: Jay-Z's hardcore page is
  // not Doja Cat's pop-rap page, even though both rows ask "Hip-Hop/Rap".
  const jayZ = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror([]),
    seedGenres: ["Hardcore Hip-Hop", "Boom Bap"],
    seedArtist: "Jay-Z",
  });
  const doja = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror([]),
    seedGenres: ["pop", "pop rap", "hip hop"],
    seedArtist: "Doja Cat",
  });
  assert.ok(ARTIST_NAMES(jayZ).includes("Nas"), ARTIST_NAMES(jayZ).join(", "));
  assert.ok(
    ARTIST_NAMES(doja).includes("Drake"),
    ARTIST_NAMES(doja).join(", "),
  );
  assert.notDeepEqual(ARTIST_NAMES(jayZ), ARTIST_NAMES(doja));
});

test("a silent mirror falls back to today's bucket list and says so", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const fetcher = async (url) => {
    if (url.endsWith("/hip-hop.json"))
      return response(
        page(
          PAGES["hip-hop"].map((name) => artist(name)),
          [],
          "hip hop",
        ),
      );
    return response({}, false);
  };
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher,
    seedGenres: ["Jazz Rap", "Instrumental Hip Hop"],
    seedArtist: "Nujabes",
  });
  assert.deepEqual(ARTIST_NAMES(x), PAGES["hip-hop"].slice(0, 10));
  // Not a silent fallback: the record says which list the row is showing.
  assert.equal(x.artistSource, "bucket");
});

test("without seed evidence the column answers exactly as before 2.84", async () => {
  info.resetGenreInfoStateForTests();
  memory.clear();
  const calls = [];
  const x = await info.fetchGenreInfo("Hip-Hop/Rap", "en", {
    fetcher: mirror(calls),
    // No host item, no seed genres: nothing to be specific with.
  });
  assert.deepEqual(ARTIST_NAMES(x), PAGES["hip-hop"].slice(0, 10));
  assert.equal(x.artistSource, "bucket");
  // No fine page was asked for: without seed evidence there is nothing to be
  // more specific with, and the bucket's own spellings are all that is read.
  assert.ok(
    !mirrorCalls(calls).some((url) => /(?:jazz-rap|instrumental)/.test(url)),
  );
});
