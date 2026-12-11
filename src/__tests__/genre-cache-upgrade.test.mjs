/**
 * 2.90 — ÖNBELLEK GEÇİŞİ: bir önceki sürümün yazdığı kayıt bugünün satırını
 * cevaplayamaz.
 *
 * Kart `t_2b112b4a`; hakem `t_c4148fcc` P0/P1 #1-#2 ve P1 #7.
 *
 * 2.89'un canlıda «etkisiz» kalmasının tek nedeni sürüm numarasıydı: 2.88
 * `cacheRevision`'ı tr 10 / en 9 yaptı, 2.89 bu sayıyı ARTIRMADI, ve 2.88'in
 * yazdığı «Various Artists, U2, David Bowie…» kaydı 30 günlük ömrüyle taze
 * kalıp `interactive` yolda ağa hiç çıkmadan döndü. Bu dosya o durumu
 * DOLDURULMUŞ bir depoyla başlatır: test boş `localStorage` varsaymaz.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.env.WTG_SRC
  ? path.resolve(process.env.WTG_SRC)
  : path.resolve(here, "../..");

const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
    clear: () => memory.clear(),
    key: (at) => [...memory.keys()][at] ?? null,
    get length() {
      return memory.size;
    },
  },
});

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

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const gone = () => ({ ok: false, status: 404, json: async () => ({}) });

const ARTISTS = {
  "0cmWgDlu9CwTgxPhf403hb": {
    name: "Bonobo",
    mbid: "9c9b4b1e-1b1f-4b4b-9e2b-0d6a0e6c1a11",
  },
  "0xUDR9cZJN1S4UrPMK8cPn": {
    name: "Roosevelt",
    mbid: "84825fb6-4b0f-4b9e-9a5e-4c1f0a2b3c4d",
  },
  "4BqF2n7FQ6c9BHIkRSDRlr": {
    name: "Nujabes",
    mbid: "a5b7c1d2-1111-4222-8333-944455556666",
  },
};
const TAGS = {
  "9c9b4b1e-1b1f-4b4b-9e2b-0d6a0e6c1a11": [
    "downtempo",
    "trip hop",
    "nu jazz",
    "acid jazz",
    "ambient",
  ],
  "84825fb6-4b0f-4b9e-9a5e-4c1f0a2b3c4d": [
    "synth-pop",
    "nu-disco",
    "electronic",
  ],
  "a5b7c1d2-1111-4222-8333-944455556666": [
    "instrumental hip hop",
    "jazz hop",
    "boom bap",
  ],
};
const VARIOUS = [
  "Various Artists",
  "U2",
  "David Bowie",
  "Depeche Mode",
  "The Smashing Pumpkins",
];

const bonoboNeighbours = [
  { name: "Four Tet", genres: ["electronic", "downtempo", "idm"] },
  { name: "Nightmares on Wax", genres: ["downtempo", "trip hop"] },
  { name: "Tycho", genres: ["downtempo", "ambient"] },
  { name: "Maribou State", genres: ["electronic", "downtempo"] },
  { name: "Weval", genres: ["electronic", "downtempo"] },
  { name: "Jamie xx", genres: ["electronic", "house"] },
  { name: "Romare", genres: ["downtempo", "house"] },
  { name: "Lusine", genres: ["downtempo", "ambient"] },
];

const page = (description, topArtists, relatedGenres) => ({
  pageProps: {
    genresAdvancedInfo: { description },
    topArtists: topArtists.map((name) => ({ name })),
    relatedGenres: relatedGenres.map((genre) => ({ genre })),
  },
});

/** Canlı şeklin ağ yanıtları: mirror'da `electronic` yok, ince sayfalar var. */
function fetcher(log = []) {
  return async (url) => {
    log.push(url);
    const u = new URL(url);
    if (u.hostname === "lucasoe.github.io") {
      const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
      if (slug === "downtempo")
        return ok(
          page(
            "Downtempo is a genre of electronic music.",
            ["Nightmares on Wax", "Bonobo", "Tycho", "Four Tet"],
            [
              "trip hop",
              "electronica",
              "indietronica",
              "instrumental hip hop",
              "jazztronica",
            ],
          ),
        );
      if (slug === "instrumental-hip-hop")
        return ok(
          page(
            "Instrumental hip hop is hip hop music without vocals.",
            ["J Dilla", "Madlib", "Nujabes"],
            ["trip hop", "downtempo", "abstract hip hop"],
          ),
        );
      return gone();
    }
    if (u.hostname === "musicbrainz.org") {
      if (u.pathname === "/ws/2/url") {
        const resource = u.searchParams.get("resource") ?? "";
        const id = /\/([A-Za-z0-9]{22})$/.exec(resource)?.[1];
        const artist = ARTISTS[id];
        return ok({
          relations: artist
            ? [
                {
                  "target-type": "artist",
                  artist: { id: artist.mbid, name: artist.name },
                },
              ]
            : [],
        });
      }
      const detail = /^\/ws\/2\/artist\/([0-9a-f-]{36})$/.exec(u.pathname);
      if (detail) {
        const tags = TAGS[detail[1]] ?? [];
        return ok({
          id: detail[1],
          name: "seed",
          genres: tags.map((name, at) => ({ name, count: tags.length - at })),
          tags: tags.map((name, at) => ({ name, count: tags.length - at })),
        });
      }
      if (u.pathname === "/ws/2/artist") {
        const query = u.searchParams.get("query") ?? "";
        if (/^tag:/i.test(query))
          return ok({
            artists: VARIOUS.map((name, at) => ({
              id: `000000${at}${at}-1111-4222-8333-944455556666`,
              name,
              type: at === 0 ? "Other" : "Group",
              score: 100 - at,
              tags: [{ name: "electronic", count: 9 }],
            })),
          });
        return ok({ artists: [] });
      }
      return ok({});
    }
    return gone();
  };
}

/** 2.88'in canlıda bıraktığı kayıt (rev 10, 30 gün taze). */
const poisoned = (lang) => ({
  revision: 10,
  until: Date.parse("2027-01-09T03:25:12Z"),
  value: {
    query: "Electronic",
    lang,
    definitionLang: lang,
    description:
      "Electronic music is music that employs electronic instruments.",
    artists: VARIOUS.map((name) => ({ name })),
    related: [{ name: "Müzik" }],
    attribution: [],
    artistSource: "musicbrainz",
  },
});

const columnShape = (seedArtist, seedArtistId) => ({
  interactive: true,
  seedGenres: ["Electronic"],
  seedArtist,
  seedArtistId,
  seedNeighbours: bonoboNeighbours,
});
const names = (result) => result.artists.map((artist) => artist.name);

test("2.88 kaydı (rev 10, «Various Artists») bugünün satırını cevaplayamaz", async () => {
  memory.clear();
  info.resetGenreInfoStateForTests();
  // Canlıdaki iki anahtar birebir: ince türlü olan sütunu, çıplak olanı
  // açıklama çağrısı yazmıştı.
  memory.set(
    "wtg:genre:v1:tr:electronic:downtempo|trip hop|nu jazz|acid jazz",
    JSON.stringify(poisoned("tr")),
  );
  memory.set("wtg:genre:v1:tr:electronic", JSON.stringify(poisoned("tr")));
  const log = [];
  const result = await info.fetchGenreInfo(
    "Electronic",
    "tr",
    Object.assign(columnShape("Bonobo", "0cmWgDlu9CwTgxPhf403hb"), {
      fetcher: fetcher(log),
    }),
  );
  for (const forbidden of VARIOUS)
    assert.ok(
      !names(result).includes(forbidden),
      `${forbidden} must not be a representative (a 2.88 record was served)`,
    );
  assert.ok(
    !result.related.some((entry) => /^müzik$|^music$/i.test(entry.name)),
    "the class word «Müzik» is not a related genre",
  );
  assert.notEqual(
    result.cached,
    true,
    "the old record must not answer the row",
  );
  assert.ok(result.diagnostics, "every answer publishes its decision");
  assert.ok(
    log.length > 0,
    "the row asked the network instead of the old record",
  );
  // Eski kayıt, okunabilir bir yol bırakmamalı: sürüm uyuşmazlığı onu siler
  // (seed'li satır artık kendi anahtarını okuyor, o yüzden eski anahtar orada
  // duruyor olabilir — ama okunamaz).
  assert.equal(
    info.savedGenreInfo("Electronic", "tr"),
    undefined,
    "a record holding the compilation list must not be readable any more",
  );
  assert.equal(
    [...memory.keys()].filter((key) => key === "wtg:genre:v1:tr:electronic")
      .length,
    0,
    "the stale record is removed on the first read",
  );
});

test("seed'li satır, seed'siz çağrının kaydını okumaz (kapsam)", async () => {
  memory.clear();
  info.resetGenreInfoStateForTests();
  // Seed'siz açıklama çağrısının yazacağı kayıt: bugünkü revizyon, ama sütun
  // değil. Sütun onu okumamalı.
  memory.set(
    "wtg:genre:v1:tr:electronic",
    JSON.stringify({
      revision: 11,
      until: Date.now() + 864e5,
      value: {
        query: "Electronic",
        lang: "tr",
        definitionLang: "tr",
        description: "Seed'siz açıklama kaydı.",
        artists: [{ name: "Various Artists" }],
        related: [],
        attribution: [],
        artistSource: "musicbrainz",
      },
    }),
  );
  const result = await info.fetchGenreInfo(
    "Electronic",
    "tr",
    Object.assign(columnShape("Bonobo", "0cmWgDlu9CwTgxPhf403hb"), {
      fetcher: fetcher([]),
    }),
  );
  assert.notEqual(
    names(result).join(", "),
    "Various Artists",
    "a seeded row never reads the unseeded record",
  );
  assert.ok(!names(result).includes("Various Artists"));
});

test("önbellek isabeti de karar (diagnostics) yayınlar", async () => {
  memory.clear();
  info.resetGenreInfoStateForTests();
  const shape = {
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: "0cmWgDlu9CwTgxPhf403hb",
    seedNeighbours: bonoboNeighbours,
    fetcher: fetcher([]),
  };
  const first = await info.fetchGenreInfo("Electronic", "tr", shape);
  assert.ok(first.diagnostics, "first answer carries its decision");
  assert.ok(
    [...memory.keys()].some((key) =>
      key.startsWith("wtg:genre:v1:tr:electronic"),
    ),
    "the row wrote its record",
  );
  const second = await info.fetchGenreInfo(
    "Electronic",
    "tr",
    Object.assign({}, shape, { interactive: true }),
  );
  assert.equal(
    second.cached,
    true,
    "the second open is served from the record",
  );
  assert.ok(
    second.diagnostics,
    "a cache hit must publish a decision too — the live defect was invisible because it did not",
  );
  assert.ok(Array.isArray(second.diagnostics.fineGenres));
  assert.equal(second.diagnostics.artistSource, first.diagnostics.artistSource);
});

test("Nujabes: ilgili türler kovanın listesi değil, ince sayfanın kendi listesi", async () => {
  memory.clear();
  info.resetGenreInfoStateForTests();
  const result = await info.fetchGenreInfo("Hip-Hop/Rap", "tr", {
    // `interactive` değil: 5 sn'lik etkileşim bütçesi bu fixture'ın 1 sn'lik
    // MusicBrainz aralıklarıyla merdiveni tamamlamaya yetmez; kural burada
    // ilgili türlerin kaynağı.
    seedGenres: ["Hip-Hop/Rap"],
    seedArtist: "Nujabes",
    seedArtistId: "4BqF2n7FQ6c9BHIkRSDRlr",
    seedNeighbours: [
      { name: "MF DOOM", genres: ["hip hop", "east coast hip hop"] },
      { name: "The Alchemist", genres: ["hip hop", "east coast hip hop"] },
    ],
    fetcher: fetcher([]),
  });
  const related = result.related.map((entry) => entry.name.toLowerCase());
  for (const bucketWord of [
    "rap",
    "pop rap",
    "gangster rap",
    "hardcore hip hop",
  ])
    assert.ok(
      !related.includes(bucketWord),
      `the bucket's related list («${bucketWord}») must not be shown`,
    );
  assert.ok(related.length > 0, "the fine page's own relatives are shown");
});

/**
 * 2.90 — ISRC kimliği de adla doğrulanır (hakem `t_c4148fcc` #8).
 *
 * `artist-credit` bir kaydın kredileridir: featuring/ortak kredi ve derleme
 * kredisi yabancı bir ad taşır. MusicBrainz bu aramayı ad süzgeci olmadan
 * yanıtlar, ve eski kod ad eşleşmesi olmasa da `refs[0]`'ı kabul ediyordu —
 * yani «Roosevelt» araması «Some Stranger»ı Roosevelt diye döndürebiliyordu.
 * Yanlış kimliktense kimliksizlik: eşleşme yoksa null.
 */
test("ISRC kredisi adda eşleşmiyorsa kimlik yok (refs[0] yedeği kaldırıldı)", async () => {
  const identity = await load("src/sources/artist-identity.ts");
  const requested = [];
  const request = async (url) => {
    requested.push(url);
    if (url.includes("/ws/2/recording?query=isrc")) {
      return {
        recordings: [
          {
            id: "11111111-2222-3333-4444-555555555555",
            title: "Moving On",
            "artist-credit": [
              {
                name: "Tribute Band",
                artist: {
                  id: "aaaaaaaa-1111-2222-3333-444444444444",
                  name: "Tribute Band",
                },
              },
            ],
          },
        ],
      };
    }
    if (url.includes("/ws/2/artist?query=")) return { artists: [] };
    return { relations: [] };
  };
  const resolved = await identity.resolveArtistIdentity(
    { name: "Roosevelt", isrc: "GBRTB1600006", seedGenres: ["Nu-Disco"] },
    request,
  );
  assert.equal(
    resolved,
    null,
    "a credit whose name is not the seed's is not the seed's identity",
  );
  assert.ok(requested.some((url) => url.includes("isrc")));
});

/**
 * 2.92 — DERLEME SANATÇISI KOVANIN KENDİ LİSTESİNDEN DE TEMSİLCİ OLAMAZ.
 *
 * Hakem `t_06e42dc4` P2 #8: `representativeArtists` (genre-info.ts) içindeki
 * `isCompilationArtist` kapısı silinse de mevcut iki dosya YEŞİL kalıyordu.
 * Sebep ölçüldü: kova satırları ve ince sayfa satırları bugün yukarıda da
 * süzülüyor (genre-info.ts `mirrorArtists(...).filter(isCompilationArtist)` ve
 * `mirrorFinePages`), yani havuzun kendi kapısı yalnız *savunma derinliği* —
 * tek başına silinmesi davranışı değiştirmediği için hiçbir davranış testi
 * kırmızıya dönmüyordu. Bu test, kapının sınıfını (derleme pseudo-sanatçısı
 * temsilci olamaz) YÜRÜTÜLEN yoldan sınar: kova sayfası «Various Artists»
 * taşıyor, ince sayfa taşımıyor; iki üst süzgeç de kaldırıldığında satır o
 * adı gösterir ve bu test KIRMIZI olur (qa/genre-292/MUTANT.md, M1-B).
 */
test("derleme sanatçısı kovanın kendi listesinden temsilci olamaz (representativeArtists)", async () => {
  memory.clear();
  info.resetGenreInfoStateForTests();
  const asked = [];
  const fetcher = async (url) => {
    asked.push(url);
    const u = new URL(url);
    if (u.hostname !== "lucasoe.github.io") return ok({});
    const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
    if (slug === "electronic")
      return ok(
        page(
          "Electronic music is music that employs electronic instruments.",
          ["Various Artists", "U2", "Bonobo"],
          ["house", "downtempo"],
        ),
      );
    if (slug === "downtempo")
      return ok(
        page(
          "Downtempo is a genre of electronic music.",
          ["Nightmares on Wax", "Tycho", "Four Tet"],
          ["house", "electronica"],
        ),
      );
    return gone();
  };
  const result = await info.fetchGenreInfo("Electronic", "tr", {
    seedGenres: ["Downtempo"],
    seedArtist: "Bonobo",
    fetcher,
  });
  const shown = names(result);
  assert.ok(
    !shown.some((name) => /^various artists?$/i.test(name)),
    `a compilation pseudo-artist is no one's representative: ${shown.join(", ")}`,
  );
  assert.ok(
    shown.includes("Four Tet"),
    "the fine page's own artists still fill the row",
  );
  assert.ok(
    asked.some((url) => url.includes("/api/downtempo.json")),
    "the row read the seed's fine page",
  );
});

/**
 * 2.90 — KALICI MEKANİZMA: karar mantığı değişirse revizyon da artmak zorunda.
 *
 * Revizyon sayısı elle tutuluyor ve 2.89'da unutuldu; sonuç canlıda 30 gün
 * yanlış veriydi. Burada karar kodunun kaynak metni hash'lenir ve hash →
 * revizyon tablosuna bağlanır. Mantık değişip `cacheRevision` aynı kalırsa
 * tablo eşleşmez ve test KIRMIZI olur.
 *
 * 2.92 — KAPSAM GENİŞLEDİ (hakem `t_06e42dc4` P2 #8). 2.90'ın listesi beş
 * işlevi kapsıyordu ve `representativeArtists` içindeki derleme kapısı gibi
 * kararlar kapsam dışıydı: silindiğinde hiçbir kapı kırmızıya dönmüyordu.
 * Kapsam artık kaydın kendisini üreten bölgeleri de içeriyor: temsilci havuzu,
 * kayıt anahtarı (`cacheKey`), seed kapsamı (`seedScope`), TTL sabitleri ve
 * kimlik katmanının karar fonksiyonları (ad eşleşmesi, URL ilişkisi, ISRC
 * kredisi). Liste TEK yerde: `DECISION_SCOPE`.
 */
const sourceFiles = new Map();
const hashedSource = (file) => {
  if (!sourceFiles.has(file))
    sourceFiles.set(
      file,
      readFileSync(path.join(root, "src/sources", file), "utf8"),
    );
  return sourceFiles.get(file);
};
/**
 * Sınır işaretleri ZORUNLU: bir işlev adı değişip blok bulunamazsa test kırmızı
 * olur, sessizce kapsam dışına çıkamaz.
 */
const takeBlock = (file, start, end, name) => {
  const text = hashedSource(file);
  const at = text.indexOf(start);
  assert.ok(
    at >= 0,
    `${name}: start marker ${JSON.stringify(start)} is missing in ${file}`,
  );
  const to = text.indexOf(end, at + start.length);
  assert.ok(
    to > at,
    `${name}: end marker ${JSON.stringify(end)} is missing in ${file}`,
  );
  return text.slice(at, to);
};

/** Karar kodunun kapsamı — TEK liste (2.92). */
const DECISION_SCOPE = [
  // --- havuz / satır kararı (2.90) ---------------------------------------
  {
    name: "representativeLadder",
    file: "genre-info.ts",
    start: "async function representativeLadder()",
    end: "  /**\n   * The seed's fine genre pages",
  },
  {
    name: "neighbourArtists",
    file: "genre-info.ts",
    start: "  function neighbourArtists(",
    end: "  try {\n    const alternate",
  },
  {
    name: "artistSeedGenres",
    file: "genre-info.ts",
    start: "export async function artistSeedGenres(",
    end: "export async function fetchGenreInfo(",
  },
  {
    name: "isCompilationArtist",
    file: "family-evidence.ts",
    start: "export function isCompilationArtist(",
    end: "/**\n * 2.89 — the row of a *bucketless*",
  },
  {
    name: "bucketlessFamilyArtists",
    file: "family-evidence.ts",
    start: "export function bucketlessFamilyArtists(",
    end: "export const familyReasons",
  },
  // --- 2.92: kaydı üreten bölgeler ---------------------------------------
  {
    name: "representativeArtists",
    file: "genre-info.ts",
    start: "  function representativeArtists(",
    end: "  /**\n   * The neighbour pool (2.87)",
  },
  {
    name: "cacheKey",
    file: "genre-info.ts",
    start: "function cacheKey(",
    end: "/**\n * The cached record a reader may draw from",
  },
  {
    name: "savedGenreInfo",
    file: "genre-info.ts",
    start: "export function savedGenreInfo(",
    end: "export function resetGenreInfoStateForTests(",
  },
  {
    name: "isGenreClassOnly",
    file: "genre-info.ts",
    start: "export function isGenreClassOnly(",
    end: "const genreNameKey =",
  },
  {
    name: "seedScope",
    file: "genre-info.ts",
    start: "  const seedScope =",
    end: "  const key = cacheKey(query, lang, fineGenres, seedScope);",
  },
  {
    name: "ttl",
    file: "genre-info.ts",
    start: "const ttl = {",
    end: "const queues = new Map",
  },
  {
    name: "seedTagTtl",
    file: "genre-info.ts",
    start: "export const SEED_TAG_CACHE_PREFIX",
    end: "export function readSeedTags(",
  },
  {
    name: "seedArtistIdentity",
    file: "genre-info.ts",
    start: "export async function seedArtistIdentity(",
    end: "export async function artistSeedGenres(",
  },
  // --- 2.92: kimlik katmanı ----------------------------------------------
  {
    name: "nameMatches",
    file: "artist-identity.ts",
    start: "export function nameMatches(",
    end: "const cleanGenres =",
  },
  {
    name: "resolveArtistIdentity",
    file: "artist-identity.ts",
    start: "export async function resolveArtistIdentity(",
    end: "export function readCachedIdentity(",
  },
  // --- 2.94: satırın BAŞLIĞI ve ne zaman çizileceği ----------------------
  {
    name: "consensusGenre",
    file: "genre-consensus.ts",
    start: "type NameTally = {",
    end: "/* The decision survives the next opening",
  },
  {
    name: "consensusLookup",
    file: "chip-union.ts",
    start: "export async function consensusLookup(",
    end: "/**\n * 2.93 — FIRST PAINT",
  },
  {
    name: "firstPaintGenre",
    file: "chip-union.ts",
    start: "export function firstPaintGenre(input: {",
    end: "/** A cached decision as the row's result",
  },
  // --- 2.95: kaydı okuyan/yazan yol ve kaydın gövdesini kuran yardımcılar ---
  // (2.94 hakemi M2: `keepConsensus` ters çevrildiğinde hash YEŞİL kalıyordu.)
  {
    name: "consensusResultOf",
    file: "chip-union.ts",
    start: "export function consensusResultOf(",
    end: "/**\n * A provider's word for the badge",
  },
  {
    name: "provenanceChips",
    file: "chip-union.ts",
    start: "export function provenanceChips(",
    end: "/**\n * 2.93 — the TÜR column's seed",
  },
  {
    name: "seedGenreNames",
    file: "chip-union.ts",
    start: "export function seedGenreNames(",
    end: "/** Cold and explicit retries retain the full ladder",
  },
  {
    name: "readConsensusDecision",
    file: "genre-consensus.ts",
    start: "export function readConsensusDecision(",
    end: "export function writeConsensusDecision(",
  },
  {
    name: "writeConsensusDecision",
    file: "genre-consensus.ts",
    start: "export function writeConsensusDecision(",
    end: "/**\n * 2.95 — how long an *unsettled* opening is remembered.",
  },
  {
    name: "keepConsensus",
    file: "genre-consensus.ts",
    start: "export function keepConsensus(",
    end: "/* --- end of the decision code",
  },
  // --- 2.96: geçici karar, ince tür adayları, `-pop` izin kümesi ----------
  // (2.95 hakemi M3: geçici kaydın okuma/yazma/TTL bloğu kapsam dışıydı, yani
  // TTL 1→2 saat olunca hash YEŞİL kalıyordu — karar kaydı sessizce değişti.)
  {
    name: "provisionalDecision",
    file: "genre-consensus.ts",
    start: "/**\n * 2.95 — how long an *unsettled* opening is remembered.",
    end: "/**\n * The one rule the caller applies when both a cached and a fresh decision exist:",
  },
  {
    name: "decideConsensus",
    file: "chip-union.ts",
    start: "async function decideConsensus(",
    end: "/**\n * 2.93 — FIRST PAINT",
  },
  {
    name: "fineGenreCandidates",
    file: "family-evidence.ts",
    start: "export function fineGenreCandidates(",
    end: "/**\n * 2.88 — which of the artist's own tags the seed's *family* actually carries.",
  },
  {
    name: "narrowPopNames",
    file: "family-evidence.ts",
    start: "const narrowPopNames = new Set([",
    end: "]);\nconst measuredWidth",
  },
  // --- 2.97: tam girişin boş-sonuç kapısı ---------------------------------
  // (2.96 hakemi #4: negatif kayıt yalnız oyu durduruyordu; TAM giriş yine
  // merdiveni koşuyordu. Kapı `lookupChipGenre` içinde: kapsam dışı kalırsa
  // merdiven kapısı sessizce değiştirilebilirdi.)
  {
    name: "lookupChipGenre",
    file: "chip-union.ts",
    start: "export async function lookupChipGenre(",
    end: "/* --- end of the full-entry ladder",
  },
  // --- 2.98: eksik girdili satır KISA ömürlü (provisional) ----------------
  // (Jack, 2026-12-10: kesintide üretilen zayıf liste 30 gün kalıyordu.
  // Kapılar kapsam dışı kalırsa ÖMÜR kararı sessizce 30 güne dönebilirdi:
  // 2.96 hakemi #3'ün TTL dersi burada da geçerli.)
  {
    name: "provisionalLifetime",
    file: "genre-info.ts",
    start: "  const provisionalSaved = saved?.fresh === true",
    end: "  try {\n    const raw = opts.interactive ? undefined : store?.getItem(key);",
  },
  // 2.98.1 — RETRY PENCERESİ: taze provisional satır, penceresi dolmadan ağa
  // çıkmaz (kimlik okuması dahil). Bu blok kapsam dışı kalırsa pencere
  // sessizce kaldırılabilir ve 5 açılış yeniden 32/25 istek olurdu.
  {
    name: "provisionalRetryWindow",
    file: "genre-info.ts",
    start: "  const recent = opts.interactive",
    end: "  /**\n   * 2.88 — the live gap",
  },
  {
    name: "provisionalWrite",
    file: "genre-info.ts",
    start: "  const settled = !deadline.aborted;",
    end: "  return info;\n}",
  },
];

const scopeNames = new Set(DECISION_SCOPE.map((entry) => entry.name));

/**
 * Kayıt şeması → onu üreten kapsam üyesi.
 *
 * `covered`: bu alanın kayda yazılan hâline karar veren kapsam üyeleri; her ad
 * `DECISION_SCOPE` içinde olmak zorunda. `unscoped`: karar değil, kaynağın ham
 * etiketi/telemetrisi — sebebi yazılır. Kayda YENİ bir alan eklenirse bu tablo
 * onu tanımadığı için test kırmızı olur: alanı sınıflandırmadan (ve karar
 * taşıyorsa üreticisini kapsama almadan) geçilemez.
 */
const RECORD_FIELD_PRODUCER = {
  // zarf (genre-info.ts `store?.setItem(...)`)
  revision: { revisionTable: true },
  until: { covered: ["ttl"] },
  // 2.98 — `provisional: true` zarf alanı: ömrü KISALTAN kararın işareti.
  provisional: { covered: ["provisionalWrite"] },
  // 2.98.1 — `triedAt`: provisional kaydın son DENENME zamanı. Açılışın ağa
  // çıkıp çıkmayacağını belirleyen okuma kapısı (`provisionalLifetime`) onu
  // okur, yazma anı ise `provisionalWrite`dır; ikisi de kapsamda.
  triedAt: { covered: ["provisionalWrite", "provisionalLifetime"] },
  value: {
    unscoped: "kaydın gövdesi; alanları aşağıda tek tek sınıflandırılır",
  },
  // gövde (genre-info.ts `empty()` + okuma yolu)
  query: { covered: ["cacheKey"] },
  lang: { covered: ["cacheKey"] },
  descLang: { unscoped: "kaynağın ham dil etiketi (provenance)" },
  definitionLang: { covered: ["savedGenreInfo"] },
  fallbackNote: { unscoped: "kaynağın kendi fallback etiketi (provenance)" },
  title: { unscoped: "kaynağın başlığı (provenance)" },
  description: { covered: ["savedGenreInfo"] },
  descSource: { unscoped: "kaynağın adı (provenance)" },
  descUrl: { unscoped: "kaynağın adresi (provenance)" },
  related: { covered: ["representativeLadder"] },
  artists: {
    covered: [
      "representativeArtists",
      "neighbourArtists",
      "bucketlessFamilyArtists",
      "isCompilationArtist",
    ],
  },
  wikidataId: { unscoped: "kaynağın kimliği (provenance)" },
  attribution: { unscoped: "kaynağın atfı (provenance)" },
  playlistHint: { unscoped: "kaynağın çalma listesi ipucu (provenance)" },
  cached: { unscoped: "okuma yolunun işareti" },
  tried: { unscoped: "kaynak telemetrisi" },
};

const recordShape = (text, start, end, label) => {
  const block = takeBlockText(text, start, end, label);
  return [...block.matchAll(/(?:^|[{,])\s*([A-Za-z_]\w*)\s*:/g)].map(
    (match) => match[1],
  );
};
const takeBlockText = (text, start, end, name) => {
  const at = text.indexOf(start);
  assert.ok(
    at >= 0,
    `${name}: start marker ${JSON.stringify(start)} is missing`,
  );
  const to = text.indexOf(end, at + start.length);
  assert.ok(to > at, `${name}: end marker ${JSON.stringify(end)} is missing`);
  return text.slice(at, to);
};

test("kayda yazılan her alanın üreticisi kapsam listesinde (şema ↔ kapsam)", () => {
  const source = hashedSource("genre-info.ts");
  const envelope = recordShape(
    source,
    "JSON.stringify({\n          revision: cacheRevision(lang),",
    "value: info,",
    "cache write envelope",
  );
  const body = recordShape(
    source,
    "function empty(query: string, lang: Lang): GenreInfo {",
    "\n}\n",
    "empty()",
  );
  const fields = [...envelope, ...body];
  assert.ok(fields.includes("revision"), "the record envelope was read");
  assert.ok(fields.includes("artists"), "the record body was read");
  const unmapped = fields.filter((field) => !(field in RECORD_FIELD_PRODUCER));
  assert.deepEqual(
    unmapped,
    [],
    "a record field has no producer decision: classify it in " +
      "RECORD_FIELD_PRODUCER and, if it carries a decision, add its producer " +
      "to DECISION_SCOPE",
  );
  const claimed = Object.entries(RECORD_FIELD_PRODUCER)
    .filter(([, producer]) => producer.covered)
    .flatMap(([field, producer]) =>
      producer.covered.map((name) => ({ field, name })),
    );
  const outside = claimed.filter(({ name }) => !scopeNames.has(name));
  assert.deepEqual(
    outside,
    [],
    "a record field claims a producer that is not in DECISION_SCOPE (its code " +
      "would change without changing the revision)",
  );
});

test("karar mantığı değiştiyse cacheRevision artmalı (hash ↔ revizyon tablosu)", async () => {
  const decision = DECISION_SCOPE.map(
    (entry) =>
      `### ${entry.name} (${entry.file})\n` +
      takeBlock(entry.file, entry.start, entry.end, entry.name),
  )
    .join("\n")
    // Yalnız biçim boşlukları normalize edilir; kelime değişikliği hash'i değiştirir.
    .replace(/\s+/g, " ")
    .trim();
  const hash = createHash("sha256").update(decision).digest("hex").slice(0, 16);
  /**
   * hash → { tr, en } — karar kodunun hangi kayıt sürümüne ait olduğu.
   * Karar mantığını bilerek değiştiren kişi buraya yeni satırı ekler VE
   * `cacheRevision`'ı artırır. Unutursa bu test kırmızı olur.
   */
  const REVISION_BY_DECISION = {
    // 2.90 — tr 11 / en 10: seed kapsamlı anahtar, sütunun tek girişi,
    // derleme sanatçısı kapısı, ince sayfanın kendi relatedGenres'ı, kanıtlı
    // seed'de komşuların kova listesinin önüne geçmesi.
    bad3061cf62624aa: { tr: 11, en: 10 },
    // 2.92 — tr 11 / en 10: yalnız KAPSAM büyüdü, karar kodu değişmedi
    // (temsilci havuzu, cacheKey, seedScope, TTL, kimlik katmanı hash'e
    // girdi). Revizyon artmaz: kullanıcı verisi boşuna silinmez.
    "8da68fd0a94d0d1d": { tr: 11, en: 10 },
    // 2.94 — tr 12 / en 11: başlık kararı değişti (tek sağlayıcı başlık
    // olamaz, geç gelen sağlayıcı yeniden hesaplar) VE kapsam
    // `genre-consensus.ts` + `chip-union.ts` karar fonksiyonlarını içerecek
    // şekilde büyüdü.
    "277d737709d6e818": { tr: 12, en: 11 },
    // 2.95 — tr 13 / en 12: kova sayfası olmayan satırın «İlgili türler»i
    // (`synth-pop` ince sayfası) ve ince sayfanın temsilci katkısı değişti;
    // kapsam ayrıca `keepConsensus`, `consensusResultOf`, `provenanceChips`,
    // `seedGenreNames`, okuma/yazma yollarını içerecek şekilde büyüdü.
    "1189dcdd9d851e65": { tr: 13, en: 12 },
    // 2.96 — tr 14 / en 13: geçici kaydın (güvenli kova + boş sonuç) okuma,
    // yazma ve TTL blokları, `fineGenreCandidates` ve `-pop` izin kümesi
    // (`narrowPopNames`) artık kapsamda. Hakem #3: tabanda geçici TTL 1→2 saat
    // olunca hash YEŞİL kalıyordu, yani karar kaydı sessizce değişebiliyordu.
    "1e4677b0067c7398": { tr: 14, en: 13 },
    // 2.97 — tr 15 / en 14: TAM giriş (`lookupChipGenre`) boş sonucu kısa
    // süreli negatif kayıt olarak tutuyor ve 2. açılışta merdiveni hiç
    // sormuyor; kapsam bu kapıyı da içeriyor (hakem 2.96 #4).
    "3b087470eac4c6db": { tr: 15, en: 14 },
    // 2.97.1 — tr 16 / en 15: negatif kayıt artık YALNIZ sağlayıcılar gerçekten
    // cevap verip boş döndüğünde yazılıyor (iptal, ağ hatası, 429/503, zaman
    // aşımı → kayıt yok); oy yolu da aynı sözleşmeye bağlı. `lookupChipGenre`,
    // `consensusLookup` ve `decideConsensus` karar blokları değişti (hakem 2.97
    // #4b).
    d77d08994e66daf7: { tr: 16, en: 15 },
    // 2.97.3 — tr 17 / en 16: negatif kayıt kararı HOST bazından İSTEK bazına
    // geçti (hakem 2.97.2, üçüncü delik): aramadaki tek bir cevapsız/kesilen
    // istek bile kaydı engeller ve istemci kuyruğunda kesilen iş «istek»
    // sayılmaz. Karar blokları (`lookupChipGenre`, `consensusLookup`,
    // `decideConsensus`) değişti; eski host kuralıyla yazılmış kayıt yeni
    // kuralın sorması gereken sağlayıcıları sustururdu.
    b0aa7b4810d9948b: { tr: 17, en: 16 },
    // 2.98 — tr 18 / en 17: satırın ÖMRÜ artık girdilerinin bütünlüğüne bağlı.
    // Kesintide (komşu kaynağı hata/zaman aşımı, cevapsız liste isteği) yazılan
    // zayıf liste `provisional` ve 1 SAAT yaşar; taze provisional kayıt bir
    // açılışı CEVAPLAMAZ, sonraki açılış yeniden sorar ve sağlıklı tam sonuç
    // 30 günlük kaydı üstüne yazar. Kapsam: `provisionalLifetime` +
    // `provisionalWrite` (+ `ttl`, `savedGenreInfo`). Eski kuralın 30 günlük
    // zayıf kaydı canlıdaki kusurun ta kendisi (Bonobo → Flume/Massive Attack).
    "43e7fbe08b8723f3": { tr: 18, en: 17 },
    // 2.97.4 — tr 18 / en 17: «türü bulunamadı» (negatif) kaydı TÜMDEN
    // kaldırıldı (Jack'in kapanış kararı, hakem 2.97.3): `lookupChipGenre` ve
    // `decideConsensus` artık boş sonucu ne yazıyor ne okuyor, 2. açılış her
    // durumda yeniden soruyor. Eski sürümlerin bıraktığı negatif kayıtlar da
    // dikkate alınmaz; o yüzden satırların yeniden hesaplanması gerekir.
    c23939af0724e7f9: { tr: 18, en: 17 },
    // 2.98.1 — tr 19 / en 18: 2.97.4 (A) ve 2.98 (B) AYNI zarfı (18/17)
    // kullanıyordu; birleşik karar yeni bir zarfa geçiyor ki A'nın 30 günlük
    // zayıf kaydı birleşik uçta «taze ve provisional değil» diye tam kayıt
    // sayılmasın. Hash, A'nın negatif kayıt kaldırması + B'nin değişken ömür
    // kararının BİRLEŞİK metnidir (hakem 2.97.4+2.98 §B).
    df3d309ac0d2f6fa: { tr: 19, en: 18 },
    // 2.98.1 (düzeltme turu) — aynı zarf (tr 19 / en 18): birleşik karara
    // kesinti fırtınasını kesen RETRY PENCERESİ eklendi (`provisionalRetryWindow`
    // + `triedAt` alanı + `savedGenreInfo`nun anahtar-bazlı okuyucusu). Karar
    // değişti ama zarf aynı sürümün içinde: ilk hash birleşimin, bu hash
    // düzeltilmiş birleşimin metnidir.
    ef1e0acdc729b1b4: { tr: 19, en: 18 },
    // 2.98.3 — AYNI zarf (tr 19 / en 18): pencere artık yalnız ağı kısıyor,
    // kararı da tazeliyor. Pencere içinde SAĞLIKLI komşu girdisi çağrıyla
    // geldiyse temsilciler ondan yeniden seçilir ve TAM (30 gün, provisional
    // değil) kayıt yazılır; girdi yoksa eski davranış (geçici liste, 0 istek).
    // Kayıt ŞEMASI ve okuma kuralı değişmedi — 19/18 ile yazılmış bir kayıt
    // 2.98.3'te de aynı okunur —, o yüzden revizyon artmaz.
    "95f05a9ac5ae898c": { tr: 19, en: 18 },
  };
  const expected = REVISION_BY_DECISION[hash];
  assert.ok(
    expected,
    `representative decision changed (hash ${hash}) but no cache revision is ` +
      "recorded for it: bump `cacheRevision` and add the new hash to " +
      "REVISION_BY_DECISION in this test",
  );
  const line =
    /const cacheRevision = \(lang: Lang\) => \(lang === "tr" \? (\d+) : (\d+)\)/.exec(
      hashedSource("genre-info.ts"),
    );
  assert.ok(
    line,
    'genre-info.ts states cacheRevision as `lang === "tr" ? N : M`',
  );
  assert.deepEqual(
    { tr: Number(line[1]), en: Number(line[2]) },
    expected,
    "cacheRevision must match the recorded decision revision",
  );
});
