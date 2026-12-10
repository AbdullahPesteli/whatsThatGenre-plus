/**
 * 2.85.0 — artist identity: MusicBrainz is asked by identity, not by name.
 *
 * Born-red fixtures are recorded MusicBrainz answers (qa/identity-285/fixtures),
 * not hand-written ones: the base path (first hit of `artist:"Roosevelt"`) is
 * Roosevelt Sykes, a US piano-blues singer, while the track's artist is the
 * German nu-disco producer on DE; and `artist:"Uyama Hiroto"` is empty while
 * MusicBrainz credits 宇山寛人.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

async function bundle(entry) {
  const { outputFiles } = await build({
    entryPoints: [here(entry)],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
  );
}

const identity = await bundle("../sources/artist-identity.ts");
const mb = await bundle("../sources/musicbrainz.ts");
const utils = await bundle("../utils.ts");

const FIXTURE_DIR = "../../qa/identity-285/fixtures/";
const fixture = async (name) =>
  JSON.parse(await readFile(here(FIXTURE_DIR + name), "utf8"));

const ROOSEVELT_DE = "84825fb6-c98c-4b43-a184-c7f70619f355";
const ROOSEVELT_BLUES = "99ab25d6-7c8e-4f0a-b168-44e0db6860c1";
const UYAMA = "ff139930-ec21-4c01-8737-4e4c05bdd472";
const UYAMA_SPOTIFY = "6AE5XsUcbWE2XrQccVVJyd";
const ROOSEVELT_SPOTIFY = "4AQrqVz6BYwy29iMxcGtx7";
const ROOSEVELT_DEEZER = 85901;

const files = [
  "roosevelt-name-search",
  "roosevelt-alias-search",
  "roosevelt-url-spotify",
  "roosevelt-url-deezer",
  "sykes-url-deezer",
  "uyama-name-search",
  "uyama-alias-search",
  "uyama-url-spotify",
  "uyama-url-deezer-404",
  "roosevelt-isrc",
  "roosevelt-recording-search",
  "roosevelt-name-recording-search",
  "uyama-arid-recording-search",
];
const F = {};
for (const name of files) F[name] = await fixture(`${name}.json`);

/** Detail payloads for every artist the recorded searches returned. */
const D = {};
const detailIds = (await fixture("index.json")).details;
for (const id of detailIds) D[id] = await fixture(`artist-${id}.json`);

/** Fake MusicBrainz: routes by substring (longest needle first), records every call. */
function server(routes) {
  const calls = [];
  const ordered = [...routes].sort((a, b) => b[0].length - a[0].length);
  const request = async (url) => {
    calls.push(url);
    for (const [needle, payload] of ordered)
      if (url.includes(needle))
        return typeof payload === "function" ? payload(url) : payload;
    return undefined;
  };
  return { request, calls };
}

const detailRoutes = (ids) => ids.map((id) => [`/ws/2/artist/${id}?`, D[id]]);

const allDetailRoutes = () => detailRoutes(detailIds);

/* ------------------------------------------------------------------ */
/* Born-red: the base path is wrong or empty                           */
/* ------------------------------------------------------------------ */

test("born-red: name-first «Roosevelt» is the blues singer; identity resolution finds the DE producer", async () => {
  // Base path today: `artist:"Roosevelt"&limit=1` → first hit.
  const base = F["roosevelt-name-search"].artists[0];
  assert.equal(base.id, ROOSEVELT_BLUES);
  assert.equal(base.name, "Roosevelt Sykes");
  assert.equal(base.country, "US");

  const { request, calls } = server([
    ["open.spotify.com", F["roosevelt-url-spotify"]],
    ["www.deezer.com", F["roosevelt-url-deezer"]],
    ["/ws/2/artist?", F["roosevelt-name-search"]],
    ...allDetailRoutes(),
  ]);
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", spotifyId: ROOSEVELT_SPOTIFY },
    request,
  );
  assert.equal(resolved?.mbid, ROOSEVELT_DE);
  assert.equal(resolved?.method, "url");
  assert.notEqual(resolved?.mbid, base.id);
  assert.match(resolved.evidence, /DE/);
  // The identity URL relation is the first and only question asked.
  assert.equal(calls.length, 1);
  assert.match(calls[0], /open.spotify.com%2Fartist%2F/);
});

test("born-red: «Uyama Hiroto» name query is empty; identity/alias resolves 宇山寛人", async () => {
  const base = F["uyama-name-search"].artists;
  assert.equal(base.length, 0);

  const byUrl = await identity.resolveArtistIdentity(
    { name: "Uyama Hiroto", spotifyId: UYAMA_SPOTIFY },
    server([["open.spotify.com", F["uyama-url-spotify"]]]).request,
  );
  assert.equal(byUrl?.mbid, UYAMA);
  assert.equal(byUrl?.name, "宇山寛人");
  assert.equal(byUrl?.method, "url");

  // No identity anchor at all: the alias rung plus genre verification.
  const { request, calls } = server([
    ["/ws/2/artist?", F["uyama-name-search"]],
    [`alias%3A%22Uyama%20Hiroto%22`, F["uyama-alias-search"]],
    ...allDetailRoutes(),
  ]);
  const byAlias = await identity.resolveArtistIdentity(
    { name: "Uyama Hiroto", seedGenres: ["Hip Hop", "Downtempo"] },
    request,
  );
  assert.equal(byAlias?.mbid, UYAMA);
  assert.equal(byAlias?.method, "ad");
  assert.match(byAlias.evidence, /alias/);
  assert.match(byAlias.evidence, /hip hop/);
  assert.equal(calls.length, 3); // name hit (empty) → alias hit → one detail
});

/* ------------------------------------------------------------------ */
/* Verification: the same name is not the same artist                  */
/* ------------------------------------------------------------------ */

test("five artists share the name «Roosevelt»; only the genre-verified one is accepted", async () => {
  const sameName = F["roosevelt-name-search"].artists.filter(
    (artist) => artist.name === "Roosevelt",
  );
  assert.equal(sameName.length, 4); // 5 rows total incl. Roosevelt Sykes
  const { request, calls } = server([
    ["open.spotify.com", F["roosevelt-url-spotify"]],
    ["/ws/2/artist?", F["roosevelt-name-search"]],
    [`alias%3A%22Roosevelt%22`, F["roosevelt-alias-search"]],
    ...allDetailRoutes(),
  ]);
  const resolved = await identity.resolveArtistIdentity(
    {
      name: "Roosevelt",
      seedGenres: ["Synth-pop", "Nu-Disco", "Dance-pop", "Funk"],
    },
    request,
  );
  assert.equal(resolved?.mbid, ROOSEVELT_DE);
  assert.equal(resolved?.method, "ad");
  // The German producer's only MusicBrainz genre is synth-pop; the blues singer
  // and the two emo bands share nothing with this seed.
  assert.match(resolved.evidence, /Synth-pop ≈ synth pop/);
  // Two candidates were opened for verification, not the whole page.
  assert.equal(calls.filter((url) => url.includes("/ws/2/artist/")).length, 2);
});

test("without any genre evidence an ambiguous name resolves to null, never to the first hit", async () => {
  const { request } = server([
    ["/ws/2/artist?", F["roosevelt-name-search"]],
    [`alias%3A%22Roosevelt%22`, F["roosevelt-alias-search"]],
    ...allDetailRoutes(),
  ]);
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt" },
    request,
  );
  assert.equal(resolved, null);
});

test("a Deezer id that belongs to a stranger is rejected and the name is re-verified", async () => {
  // 54728 is Roosevelt Sykes' Deezer page — the kind of id a name search hands out.
  const { request } = server([
    ["www.deezer.com%2Fartist%2F54728", F["sykes-url-deezer"]],
    ["www.deezer.com", F["roosevelt-url-deezer"]],
    ["/ws/2/artist?", F["roosevelt-name-search"]],
    [`alias%3A%22Roosevelt%22`, F["roosevelt-alias-search"]],
    ...allDetailRoutes(),
  ]);
  const resolved = await identity.resolveArtistIdentity(
    {
      name: "Roosevelt",
      deezerId: 54728,
      seedGenres: ["Synth-pop", "Nu-Disco", "Dance-pop", "Funk"],
    },
    request,
  );
  assert.equal(resolved?.mbid, ROOSEVELT_DE);
  assert.equal(resolved?.method, "ad"); // the url rung was refused, not trusted

  const unresolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", deezerId: 54728 },
    server([
      ["www.deezer.com%2Fartist%2F54728", F["sykes-url-deezer"]],
      ["/ws/2/artist?", F["roosevelt-name-search"]],
      [`alias%3A%22Roosevelt%22`, F["roosevelt-alias-search"]],
      ...allDetailRoutes(),
    ]).request,
  );
  assert.equal(unresolved, null);
});

test("a matching Deezer identity resolves through the URL relation", async () => {
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", deezerId: ROOSEVELT_DEEZER },
    server([["www.deezer.com", F["roosevelt-url-deezer"]]]).request,
  );
  assert.equal(resolved?.mbid, ROOSEVELT_DE);
  assert.equal(resolved?.method, "url");
});

test("ISRC is the last rung: blues-only name hit is refused, the playing track's ISRC proves identity", async () => {
  // Only Sykes answers a name/alias search here, so both text rungs must fail.
  const bluesOnly = { artists: [F["roosevelt-name-search"].artists[0]] };
  const { request, calls } = server([
    ["/ws/2/artist?", bluesOnly],
    [`alias%3A%22Roosevelt%22`, bluesOnly],
    ["isrc%3AGBRTB1600006", F["roosevelt-isrc"]],
    ...allDetailRoutes(),
  ]);
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", isrc: "GBRTB1600006", seedGenres: ["Nu-Disco"] },
    request,
  );
  assert.equal(resolved?.mbid, ROOSEVELT_DE);
  assert.equal(resolved?.method, "isrc");
  assert.match(calls.at(-1), /recording\?query=isrc/);
});

test("nothing verifies → null (the row is hidden, not attributed)", async () => {
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", seedGenres: ["Piano Blues"] },
    server([["www.deezer.com", F["uyama-url-deezer-404"]]]).request,
  );
  // No ISRC, no alias genre match: Sykes exists but the seed is not a blues seed.
  assert.equal(resolved, null);
});

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

test("genre overlap is phrase-aware, not prefix-aware", () => {
  const overlap = identity.genreOverlap;
  assert.ok(overlap(["Hip Hop"], ["instrumental hip-hop"]));
  assert.ok(overlap(["Nu-Disco"], ["nu disco", "funk"]));
  assert.ok(overlap(["Synth-pop"], ["synth-pop"]));
  assert.equal(overlap(["Dub"], ["dubstep"]), undefined);
  assert.ok(overlap(["Blues"], ["piano blues"]));
  assert.ok(overlap(["Blues"], ["piano blues", "blues"]));
});

test("URL builders keep MusicBrainz shapes", () => {
  const url = identity.mbArtistRecordingUrl(ROOSEVELT_DE, 'Wait "Up"');
  assert.match(url, /^https:\/\/musicbrainz\.org\/ws\/2\/recording\?query=/);
  const query = new URL(url).searchParams.get("query");
  assert.equal(query, `recording:"Wait \\"Up\\"" AND arid:${ROOSEVELT_DE}`);
  assert.match(
    identity.mbUrlRelationUrl("https://open.spotify.com/artist/X"),
    /\/url\?resource=https%3A%2F%2Fopen\.spotify\.com%2Fartist%2FX&inc=artist-rels&fmt=json$/,
  );
  assert.match(
    identity.mbArtistSearchUrl("Uyama Hiroto", "alias"),
    /artist\?query=alias%3A%22Uyama%20Hiroto%22/,
  );
});

test("parsers read recorded payloads: relations, ISRC credits, artist ids on recordings", async () => {
  assert.deepEqual(
    identity.parseUrlRelationArtists(F["uyama-url-deezer-404"]),
    [],
  );
  const refs = identity.parseUrlRelationArtists(F["roosevelt-url-spotify"]);
  assert.deepEqual(
    refs.map((ref) => ref.id),
    [ROOSEVELT_DE],
  );
  assert.equal(refs[0].country, "DE");
  assert.deepEqual(
    identity.parseIsrcRecordingArtists(F["roosevelt-isrc"]).map((r) => r.id),
    [ROOSEVELT_DE],
  );
  const detail = identity.parseArtistDetail(D[ROOSEVELT_DE]);
  assert.ok(
    detail.urls.includes(
      "https://open.spotify.com/artist/4AQrqVz6BYwy29iMxcGtx7",
    ),
  );
  assert.ok(detail.urls.includes("https://www.deezer.com/artist/85901"));
  const recordings = mb.parseMbSearch(F["uyama-arid-recording-search"]);
  assert.ok(recordings.every((row) => row.artistIds.includes(UYAMA)));
  assert.equal(recordings[0].title, "Waltz for Life Will Born");
});

test("MBID cache: 30 days, validated, corruption-safe", () => {
  const store = new Map();
  const storage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, value),
  };
  const key = identity.mbidCacheKey(ROOSEVELT_SPOTIFY);
  assert.equal(key, `wtg:mbid:${ROOSEVELT_SPOTIFY}`);
  const T0 = 1_800_000_000_000;
  identity.writeCachedIdentity(
    storage,
    key,
    {
      mbid: ROOSEVELT_DE,
      name: "Roosevelt",
      method: "url",
      evidence: "spotify url",
    },
    T0,
  );
  assert.equal(
    identity.readCachedIdentity(storage, key, T0 + 29 * 86_400_000)?.mbid,
    ROOSEVELT_DE,
  );
  assert.equal(
    identity.readCachedIdentity(storage, key, T0 + 31 * 86_400_000),
    null,
  );
  store.set(key, "{not json");
  assert.equal(identity.readCachedIdentity(storage, key, T0), null);
  store.set(key, JSON.stringify({ mbid: "nope", method: "url", at: T0 }));
  assert.equal(identity.readCachedIdentity(storage, key, T0), null);
});

/* ------------------------------------------------------------------ */
/* Wired path: familyMusicBrainzRecording asks by identity             */
/* ------------------------------------------------------------------ */

const memStorage = () => {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};
const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function deps(fetchImpl) {
  let now = 1_800_000_000_000;
  return {
    storage: memStorage(),
    sleep: async () => {},
    now: () => (now += 2000),
    fetch: fetchImpl,
  };
}

test("family album row: a Uyama Hiroto track is found through the artist MBID, not the credit spelling", async () => {
  utils.resetLookupState();
  const calls = [];
  const d = deps(async (url) => {
    calls.push(url);
    if (url.includes("/ws/2/url?")) return jsonResponse(F["uyama-url-spotify"]);
    if (url.includes("/ws/2/recording?"))
      return jsonResponse(F["uyama-arid-recording-search"]);
    return jsonResponse({}, 404);
  });
  const found = await utils.familyMusicBrainzRecording(
    {
      artist: "Uyama Hiroto",
      artistId: UYAMA_SPOTIFY,
      title: "Waltz for Life Will Born",
      album: "A Son of the Sun",
      durationMs: 292000,
    },
    d,
  );
  assert.equal(found?.title, "Waltz for Life Will Born");
  assert.ok(found.releases.some((release) => release.status === "Official"));
  assert.equal(calls.length, 2);
  assert.match(calls[1], /arid%3Aff139930|arid:ff139930/);
  // The MBID is cached for 30 days under the Spotify identity key.
  const cached = JSON.parse(d.storage.getItem(`wtg:mbid:${UYAMA_SPOTIFY}`));
  assert.equal(cached.mbid, UYAMA);
  // A second call asks nothing again.
  calls.length = 0;
  const again = await utils.familyMusicBrainzRecording(
    {
      artist: "Uyama Hiroto",
      artistId: UYAMA_SPOTIFY,
      title: "Waltz for Life Will Born",
      album: "A Son of the Sun",
      durationMs: 292000,
    },
    d,
  );
  assert.equal(again?.title, "Waltz for Life Will Born");
  assert.equal(calls.length, 1); // only the scoped recording search
  assert.match(calls[0], /arid/);
});

test("family album row: an unresolved identity produces no row instead of the blues singer's album", async () => {
  utils.resetLookupState();
  const calls = [];
  const d = deps(async (url) => {
    calls.push(url);
    if (url.includes("/ws/2/url?")) return jsonResponse({}, 404);
    if (url.includes("/ws/2/artist?"))
      return jsonResponse(F["roosevelt-name-search"]);
    const detail = detailIds.find((id) => url.includes(id));
    if (detail) return jsonResponse(D[detail]);
    // A name query would have returned Sykes' recordings here.
    if (url.includes("/ws/2/recording?"))
      return jsonResponse(F["roosevelt-name-recording-search"]);
    return jsonResponse({}, 404);
  });
  const found = await utils.familyMusicBrainzRecording(
    {
      artist: "Roosevelt",
      title: "Wait Up",
      album: "Roosevelt",
      durationMs: 262000,
    },
    d,
  );
  assert.equal(found, undefined);
  assert.ok(
    !calls.some((url) => url.includes("/ws/2/recording?")),
    calls.join("\n"),
  );
});

test("family album row: a transport failure falls back to the plain name search", async () => {
  utils.resetLookupState();
  const d = deps(async (url) =>
    url.includes("/ws/2/recording?")
      ? jsonResponse(F["roosevelt-recording-search"])
      : jsonResponse({}, 503),
  );
  const found = await utils.familyMusicBrainzRecording(
    {
      artist: "Roosevelt",
      title: "Wait Up",
      album: "Roosevelt",
      durationMs: 262295,
    },
    d,
  );
  assert.equal(found?.title, "Wait Up");
});
