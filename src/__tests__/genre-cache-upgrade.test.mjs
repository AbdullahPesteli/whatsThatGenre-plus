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
 * 2.90 — KALICI MEKANİZMA: karar mantığı değişirse revizyon da artmak zorunda.
 *
 * Revizyon sayısı elle tutuluyor ve 2.89'da unutuldu; sonuç canlıda 30 gün
 * yanlış veriydi. Burada temsilci/seed kararını üreten fonksiyonların kaynak
 * metni hash'lenir ve hash → revizyon tablosuna bağlanır. Mantık değişip
 * `cacheRevision` aynı kalırsa tablo eşleşmez ve test KIRMIZI olur.
 */
test("karar mantığı değiştiyse cacheRevision artmalı (hash ↔ revizyon tablosu)", async () => {
  const source = readFileSync(
    path.join(root, "src/sources/genre-info.ts"),
    "utf8",
  );
  const evidence = readFileSync(
    path.join(root, "src/sources/family-evidence.ts"),
    "utf8",
  );
  const take = (text, start, end) => {
    const at = text.indexOf(start);
    assert.ok(at >= 0, `${start} is missing`);
    const to = text.indexOf(end, at + start.length);
    return text.slice(at, to < 0 ? undefined : to);
  };
  const decision = [
    take(
      source,
      "async function representativeLadder()",
      "  /**\n   * The seed's fine genre pages",
    ),
    take(
      source,
      "  function neighbourArtists(",
      "  try {\n    const alternate",
    ),
    take(
      source,
      "export async function artistSeedGenres(",
      "export async function fetchGenreInfo(",
    ),
    take(
      evidence,
      "export function isCompilationArtist(",
      "/**\n * 2.89 — the row of a *bucketless*",
    ),
    take(evidence, "export function bucketlessFamilyArtists(", "\n}"),
  ]
    .join("\n")
    // Yalnız biçim boşlukları normalize edilir; kelime değişikliği hash'i değiştirir.
    .replace(/\s+/g, " ")
    .trim();
  const hash = createHash("sha256").update(decision).digest("hex").slice(0, 16);
  /**
   * hash → { tr, en } — temsilci kararının hangi kayıt sürümüne ait olduğu.
   * Karar mantığını bilerek değiştiren kişi buraya yeni satırı ekler VE
   * `cacheRevision`'ı artırır. Unutursa bu test kırmızı olur.
   */
  const REVISION_BY_DECISION = {
    // 2.90 — tr 11 / en 10: seed kapsamlı anahtar, sütunun tek girişi,
    // derleme sanatçısı kapısı, ince sayfanın kendi relatedGenres'ı, kanıtlı
    // seed'de komşuların kova listesinin önüne geçmesi.
    bad3061cf62624aa: { tr: 11, en: 10 },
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
      source,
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
