/**
 * 2.90 — DIST'E KARŞI BORN-RED: «canlıda etkisiz» durumu.
 *
 *   node qa/dna-290/dist-live-shape.mjs [scratch]
 *
 * Neden ayrı bir koşu: kusur ürün modülünde değil, ÜRÜN PAKETİNİN okuduğu
 * DURUMDA. Kurulu istemcide (Jack, 2026-12-10) localStorage'da 2.88'in yazdığı
 * rev 10 kaydı duruyordu; 2.89 aynı revizyonu kullandığı için kayıt «taze»
 * sayıldı ve sütun ağa hiç çıkmadan «Various Artists, U2, David Bowie…»
 * gösterdi. Bu betik iki ağacı da (taban `cecb75f` + aday çalışma ağacı)
 * KENDİ dist'iyle derler ve aynı doldurulmuş depoyla ölçer:
 *
 *   taban  → zehirli kayıt servis edilir (Various Artists)          KIRMIZI
 *   aday   → kayıt reddedilir, satır seed'in ailesi olur            YEŞİL
 *
 * Ayrıca paketlerin kendi üzerinde iki artefakt imzası aranır: revizyon
 * üçlüsü (`?11:10` aday / `?10:9` taban) ve derleme sanatçısı MBID'i.
 * Sütunun kendi çağrısı `src/__tests__/genre-column-entry.test.mjs`'te gerçek
 * yürütmeyle kapsanır; bu betik onun OKUDUĞU DURUMU dist düzeyinde kapsar.
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import {
  BONOBO_MBID,
  artistTags,
  bonoboNeighbours,
  electronicBucketArtists,
  mirrorPages,
  spotifyIds,
} from "./fixtures.mjs";

const KOK = resolve(import.meta.dirname, "../..");
const scratch = resolve(process.argv[2] ?? "_tmp/dna-290-dist");
rmSync(scratch, { recursive: true, force: true });
mkdirSync(scratch, { recursive: true });

const VARIOUS = electronicBucketArtists.map((artist) => artist.name);

/** Bir ağacın dist'ini gerçek ürün komutuyla derler. */
function distYap(dir, etiket) {
  const run = spawnSync("npm", ["run", "build-local"], {
    cwd: dir,
    encoding: "utf8",
    timeout: 600_000,
  });
  const log = join(scratch, `${etiket}-build.log`);
  writeFileSync(log, `${run.stdout ?? ""}${run.stderr ?? ""}`);
  assert.equal(run.status, 0, `${etiket} build failed — see ${log}`);
  return readFileSync(join(dir, "dist/whatsThatGenre-plus.js"), "utf8");
}

/* --- taban: cecb75f (kurulu 2.89) ---------------------------------------- */
const baseDir = join(scratch, "base-cecb75f");
mkdirSync(baseDir, { recursive: true });
const arsiv = execFileSync(
  "git",
  ["archive", "cecb75f", "src", "package.json", "tsconfig.json"],
  { cwd: KOK, maxBuffer: 256 * 1024 * 1024 },
);
const untar = spawnSync("tar", ["-x", "-C", baseDir], { input: arsiv });
assert.equal(untar.status, 0, String(untar.stderr));
symlinkSync(join(KOK, "node_modules"), join(baseDir, "node_modules"), "dir");

const baseDist = distYap(baseDir, "cecb75f");
const adayDist = distYap(KOK, "aday");

/* --- 1. artefakt imzaları ------------------------------------------------ */
assert.ok(
  /\?10:9/.test(baseDist),
  "cecb75f dist'i taban revizyonunu (tr 10 / en 9) taşımalı",
);
assert.ok(
  /\?11:10/.test(adayDist),
  "aday dist'i 2.90 revizyonunu (tr 11 / en 10) taşımalı — canlıdaki zehirli kayıt ancak böyle düşer",
);
for (const dist of [baseDist, adayDist])
  assert.ok(
    dist.includes("89ad4ac3"),
    "her iki paket de derleme sanatçısı kapısını taşır (2.89 imzası)",
  );

/* --- 2. doldurulmuş depoyla davranış: her ağaç KENDİ kaynağından -------- */
const memory = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (k) => memory.get(k) ?? null,
    setItem: (k, v) => memory.set(k, v),
    removeItem: (k) => memory.delete(k),
    clear: () => memory.clear(),
  },
});

const ok = (data) => ({ ok: true, status: 200, json: async () => data });
const gone = () => ({ ok: false, status: 404, json: async () => ({}) });

function fetcher(log = []) {
  return async (url) => {
    log.push(url);
    const u = new URL(url);
    if (u.hostname === "lucasoe.github.io") {
      const slug = /\/api\/([\w-]+)\.json$/.exec(u.pathname)?.[1];
      const page = slug ? mirrorPages[slug] : undefined;
      if (!page) return gone();
      return ok({
        pageProps: {
          genresAdvancedInfo: { description: page.description },
          topArtists: page.topArtists.map((name) => ({ name })),
          relatedGenres: page.relatedGenres.map((genre) => ({ genre })),
        },
      });
    }
    if (u.hostname === "musicbrainz.org") {
      if (u.pathname === "/ws/2/url")
        return ok({
          relations: [
            {
              "target-type": "artist",
              artist: { id: BONOBO_MBID, name: "Bonobo" },
            },
          ],
        });
      if (/^\/ws\/2\/artist\/[0-9a-f-]{36}$/.test(u.pathname)) {
        const tags = artistTags[BONOBO_MBID] ?? [];
        return ok({
          id: BONOBO_MBID,
          name: "Bonobo",
          genres: tags.map((name, at) => ({ name, count: 6 - at })),
          tags: tags.map((name, at) => ({ name, count: 6 - at })),
        });
      }
      if (u.pathname === "/ws/2/artist") {
        const query = u.searchParams.get("query") ?? "";
        if (/^tag:/i.test(query))
          return ok({
            artists: electronicBucketArtists.map((artist, at) => ({
              ...artist,
              score: 100 - at,
              tags: [{ name: "electronic", count: 40 - at }],
            })),
          });
        return ok({ artists: [] });
      }
      return ok({});
    }
    return gone();
  };
}

/** Canlıdaki kayıt: 2.88'in yazdığı rev 10, 30 gün taze. */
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

async function yukle(dir) {
  const { outputFiles } = await build({
    entryPoints: [join(dir, "src/sources/genre-info.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  return import(
    "data:text/javascript;base64," +
      Buffer.from(outputFiles[0].text).toString("base64")
  );
}

/** Sütunun canlı çağrısı (app.tsx `columnsSource().genre` → `fetchGenreInfo`). */
async function satir(urun, lang = "tr") {
  memory.clear();
  urun.resetGenreInfoStateForTests();
  memory.set(
    `wtg:genre:v1:${lang}:electronic:downtempo|trip hop|nu jazz|acid jazz`,
    JSON.stringify(poisoned(lang)),
  );
  memory.set(`wtg:genre:v1:${lang}:electronic`, JSON.stringify(poisoned(lang)));
  const log = [];
  const info = await urun.fetchGenreInfo("Electronic", lang, {
    interactive: true,
    fetcher: fetcher(log),
    seedGenres: ["Electronic"],
    seedArtist: "Bonobo",
    seedArtistId: spotifyIds.Bonobo,
    seedNeighbours: bonoboNeighbours,
    signal: AbortSignal.timeout(20_000),
  });
  return {
    adlar: info.artists.map((artist) => artist.name),
    ilgili: info.related.map((entry) => entry.name),
    cached: info.cached === true,
    teshis: info.diagnostics ?? null,
    istek: log.length,
  };
}

const taban = await yukle(baseDir);
const aday = await yukle(KOK);

const tabanSatir = await satir(taban);
const adaySatir = await satir(aday);
const rapor = {
  taban: "cecb75f",
  aday: "calisma agaci",
  tabanSatir,
  adaySatir,
};
writeFileSync(
  join(scratch, "olcum.json"),
  `${JSON.stringify(rapor, null, 1)}\n`,
);

console.log("TABAN (cecb75f):", JSON.stringify(tabanSatir));
console.log("ADAY          :", JSON.stringify(adaySatir));

// KIRMIZI: taban, canlıdaki kaydı servis eder.
assert.ok(
  tabanSatir.adlar.includes("Various Artists"),
  "cecb75f, rev 10 kaydını olduğu gibi servis etmeliydi (canlıdaki kusur)",
);
assert.equal(tabanSatir.cached, true, "taban önbellekten dönmeliydi");
assert.equal(
  tabanSatir.teshis,
  null,
  "tabanda teşhis boş — Jack'in canlı ölçümünde `decision` yoktu",
);

// YEŞİL: aday, aynı depoyla aileyi gösterir.
for (const ad of VARIOUS)
  assert.ok(
    !adaySatir.adlar.includes(ad),
    `aday satırda ${ad} olmamalı (canlıdaki zehirli kayıt reddedilmeli)`,
  );
assert.notEqual(adaySatir.cached, true, "aday kaydı reddetmeli");
assert.ok(adaySatir.teshis, "aday her cevapta karar yayınlar");
assert.ok(adaySatir.istek > 0, "aday ağa çıkmalı");

console.log(
  "\nPASS — taban kırmızı, aday yeşil. Ayrıntı:",
  join(scratch, "olcum.json"),
);
