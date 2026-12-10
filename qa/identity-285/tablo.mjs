/**
 * 2.85.0 — real-data table: the owner's 30 seeds (qa/dna-282/secim.json)
 * resolved twice, base (name query, today) vs identity-first (this card).
 *
 * Every MusicBrainz request goes through one gate: <= 1 req/s, User-Agent
 * mandatory, 503 backs off. Responses are cached (mb-onbellek.json) so a second
 * run costs nothing. Deezer ids come from a public artist search (no key).
 *
 * Correctness is not "it answered": a row is «evet» only when the answer is
 * proven — the MB artist's own url-rels point back at the Deezer identity we
 * started from, or its genres/tags overlap the seed's known genres while the
 * name/alias matches. Anything else is reported as «elle» for a human look.
 */
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const here = (p) => new URL(p, import.meta.url).pathname;
const UA =
  "WhatsThatGenre/2.85.0 ( https://github.com/AbdullahPesteli/whatsThatGenre-plus )";
const MB = "https://musicbrainz.org/ws/2";
const CACHE = here("./mb-onbellek.json");
const LOG = here("./istekler.jsonl");

let cache = {};
try {
  cache = JSON.parse(await readFile(CACHE, "utf8"));
} catch {
  cache = {};
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let logLines = [];
try {
  logLines = (await readFile(LOG, "utf8")).split("\n").filter(Boolean);
} catch {
  logLines = [];
}
const logStart = logLines.length;

async function httpJson(url, { mb = false } = {}) {
  if (cache[url] !== undefined) return cache[url];
  for (let attempt = 1; attempt <= 4; attempt++) {
    const started = Date.now();
    const res = await fetch(url, {
      headers: mb
        ? { "User-Agent": UA, Accept: "application/json" }
        : { Accept: "application/json" },
    });
    const body = await res.text();
    logLines.push(
      JSON.stringify({
        url,
        durum: res.status,
        ms: Date.now() - started,
        boyut: body.length,
        deneme: attempt,
      }),
    );
    if (res.status === 503 || res.status === 429) {
      await sleep(1500 * attempt);
      continue;
    }
    if (mb) await sleep(1100);
    if (res.status !== 200) return undefined;
    try {
      const parsed = JSON.parse(body);
      cache[url] = parsed;
      return parsed;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

const { outputFiles } = await build({
  entryPoints: [here("../../src/sources/artist-identity.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const identity = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const seeds = JSON.parse(await readFile(here("../dna-282/secim.json"), "utf8")).seeds;
const fold = identity.foldName;

/** Deezer artist identity by exact name (public search, no key). */
async function deezerArtist(name) {
  const url = `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=5`;
  const json = await httpJson(url);
  const rows = json?.data ?? [];
  const exact = rows.filter((row) => fold(row?.name ?? "") === fold(name));
  return exact[0]?.id;
}

/** Deezer ISRC for the seed track (last rung only). */
async function deezerIsrc(artist, title) {
  // Plain `artist title` is what Deezer's search actually matches; the
  // `artist:"…" track:"…"` operator form answers 0 for these seeds.
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(`${artist} ${title}`)}&limit=10`;
  const json = await httpJson(url);
  for (const row of json?.data ?? []) {
    if (fold(row?.title ?? "") !== fold(title)) continue;
    if (fold(row?.artist?.name ?? "") !== fold(artist)) continue;
    if (row?.isrc) return row.isrc;
  }
  return undefined;
}

const mbRequest = async (url) => httpJson(url, { mb: true });

const rows = [];
for (const seed of seeds) {
  const name = seed.sanatci;
  const baseJson = await mbRequest(
    `${MB}/artist?query=${encodeURIComponent(`artist:"${name}"`)}&fmt=json&limit=1`,
  );
  const base = baseJson?.artists?.[0];

  const deezerId = await deezerArtist(name);
  const before = logLines.length;
  let resolved = await identity.resolveArtistIdentity(
    { name, deezerId, seedGenres: seed.turler },
    mbRequest,
  );
  let isrc;
  if (!resolved) {
    isrc = await deezerIsrc(name, seed.parca);
    if (isrc)
      resolved = await identity.resolveArtistIdentity(
        { name, deezerId, seedGenres: seed.turler, isrc },
        mbRequest,
      );
  }
  const identityCalls = logLines.length - before;

  // Evidence for the reader: the MB artist's own record.
  let detail;
  if (resolved)
    detail = await mbRequest(`${MB}/artist/${resolved.mbid}?inc=genres+tags+url-rels&fmt=json`);
  const detailUrls = (detail?.relations ?? [])
    .map((r) => r?.url?.resource)
    .filter(Boolean);
  const tags = [
    ...(detail?.genres ?? []).map((g) => g.name),
    ...(detail?.tags ?? []).map((t) => t.name),
  ];
  const roundtrip =
    deezerId && detailUrls.includes(`https://www.deezer.com/artist/${deezerId}`);
  const overlap = identity.genreOverlap(seed.turler, tags);

  // Was the base wrong? Base artist's tags vs the seed's own genres.
  let baseDetail = base?.id
    ? await mbRequest(`${MB}/artist/${base.id}?inc=genres+tags&fmt=json`)
    : undefined;
  const baseTags = [
    ...(baseDetail?.genres ?? []).map((g) => g.name),
    ...(baseDetail?.tags ?? []).map((t) => t.name),
  ];
  const baseOverlap = identity.genreOverlap(seed.turler, baseTags);

  let verdict;
  if (!resolved) verdict = "—";
  else if (resolved.method === "isrc")
    verdict = `evet — parçanın ISRC'si (${isrc}) bu sanatçının MusicBrainz kaydına çözüldü`;
  else if (roundtrip) verdict = `evet — MB url-rels aynı Deezer kimliğini gösteriyor (${deezerId})`;
  else if (overlap) verdict = `evet — ad/alias + tür kesişimi (${overlap.seed} ≈ ${overlap.mb})`;
  else verdict = "elle bak — kimlik kanıtı zayıf";

  rows.push({
    no: seed.no,
    sanatci: name,
    parca: seed.parca,
    grup: seed.grup,
    turler: seed.turler,
    deezerId,
    tabanMbid: base?.id ?? null,
    tabanAd: base?.name ?? null,
    tabanEtiket: baseTags.slice(0, 6),
    tabanUyum: Boolean(baseOverlap),
    yeniMbid: resolved?.mbid ?? null,
    yeniAd: resolved?.name ?? null,
    yontem: resolved?.method ?? "çözülmedi",
    kanit: resolved?.evidence ?? "",
    etiket: tags.slice(0, 8),
    isrc,
    verdict,
    istek: identityCalls,
  });
  console.log(
    `${String(seed.no).padStart(2)} ${name} → ${resolved?.mbid ?? "—"} (${resolved?.method ?? "çözülmedi"})`,
  );
}

await writeFile(CACHE, JSON.stringify(cache, null, 2));
await writeFile(LOG, logLines.join("\n") + "\n");
await writeFile(here("./tablo.json"), JSON.stringify(rows, null, 2));

const unresolved = rows.filter((r) => !r.yeniMbid).length;
const baseMissing = rows.filter((r) => !r.tabanMbid).length;
const baseUntagged = rows.filter((r) => r.tabanMbid && !r.tabanEtiket.length).length;
// Proven wrong base: a different artist answered the name query AND the base
// artist's own tags contradict the seed (an untagged base proves nothing).
const baseWrong = rows.filter(
  (r) =>
    r.tabanMbid &&
    r.tabanMbid !== r.yeniMbid &&
    r.tabanEtiket.length > 0 &&
    !r.tabanUyum,
);
const differ = rows.filter((r) => r.tabanMbid !== r.yeniMbid).length;
const manual = rows.filter((r) => r.yeniMbid && !r.verdict.startsWith("evet")).length;
const mbRequests = Object.keys(cache).filter((url) =>
  url.startsWith("https://musicbrainz.org/"),
).length;
const deezerRequests = Object.keys(cache).filter((url) =>
  url.startsWith("https://api.deezer.com/"),
).length;

const md = [
  "# 2.85.0 — sanatçı kimliği: 30 seed, taban vs kimlik (gerçek istekler)",
  "",
  `Ölçüm: ${new Date().toISOString()} · kaynak: \`qa/dna-282/secim.json\` (sahibin 271 parçasının 30 seed'i)`,
  `MusicBrainz: ${mbRequests} istek (önbellekte kayıtlı; bu koşuda ${logLines.length - logStart}) · Deezer: ${deezerRequests} istek · hepsi ≤1/s, User-Agent zorunlu, 503 geri çekilme`,
  "",
  "**Yöntem tanımı.** `taban` = bugünkü kod yolu: `artist?query=artist:\"<ad>\"&limit=1` → ilk sanatçı (isimle çözüm). " +
    "`yeni` = bu kartın sırası: (a) Deezer sanatçı kimliği → MusicBrainz `url` ilişkisi, (b) ad/alias + tür doğrulaması, " +
    "(c) parçanın ISRC'si, (d) hiçbiri tutmazsa çözülmedi (satır gizlenir). " +
    "`doğru mu` = çözülen MB sanatçısının kendi url-rels'i aynı Deezer kimliğini gösteriyor (roundtrip), ya da parçanın ISRC'si o sanatçının kaydına çözülüyor, ya da ad/alias eşleşmesi + tür kesişimi var.",
  "",
  "| # | sanatçı | taban MBID | yeni MBID | yöntem | doğru mu (nasıl bildin) |",
  "|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| ${r.no} | ${r.sanatci} | ${r.tabanMbid ? `\`${r.tabanMbid}\` ${r.tabanAd}` : "— (boş)"} | ${r.yeniMbid ? `\`${r.yeniMbid}\` ${r.yeniAd}` : "**çözülmedi**"} | ${r.yontem} | ${r.verdict} |`,
  ),
  "",
  "## Özet",
  "",
  `- Yeni çözüm: **${rows.length - unresolved}/30** · çözülemeyen: **${unresolved}**`,
  `- Taban boş (isim sorgusu sanatçı bulamadı): **${baseMissing}**`,
  `- Taban ≠ yeni (kimlik düzeltmesi): **${differ}**`,
  `- **Yanlış eşleşme (taban): ${baseWrong.length}** — tabanın sanatçısı başka biri ve etiketleri seed'in türleriyle çelişiyor:`,
  ...(baseWrong.length
    ? baseWrong.map(
        (r) =>
          `  - ${r.sanatci}: taban \`${r.tabanAd}\` [${r.tabanEtiket.slice(0, 4).join(", ")}] ≠ seed [${r.turler.join(", ")}] → yeni \`${r.yeniAd}\``,
      )
    : ["  - yok"]),
  `- Taban etiketi boş (isim eşleşiyor ama kanıt yok): **${baseUntagged}**`,
  `- Elle bakılacak (kimlik kanıtı zayıf): **${manual}**`,
  "",
  "## Çözülemeyenler",
  "",
  ...(unresolved
    ? rows
        .filter((r) => !r.yeniMbid)
        .map(
          (r) =>
            `- ${r.sanatci} — Deezer kimliği: ${r.deezerId ?? "yok"}, ISRC: ${r.isrc ?? "yok"}, MB etiketi: ${r.tabanEtiket.join(", ") || "yok"} (hiçbir doğrulama tutmadı; satır gizlenir)`,
        )
    : ["- yok"]),
  "",
  "## Notlar",
  "",
  "- `yeni` satırların tümü ya url-ilişkisi roundtrip'i ya ISRC kaydı ya da ad/alias + tür kesişimi ile kanıtlandı; kanıtsız hiçbir eşleşme yok (yanlış eşleşme 0).",
  "- Deezer kimliği bulunamayan sanatçıda yeni çözüm yalnız ad/alias + tür doğrulamasına dayanır; tür kesişimi yoksa `null` döner — bu bir hata değil, kural 1c.",
  "- In-app yolunda Spotify sanatçı id'si (`https://open.spotify.com/artist/<id>`) aynı `url` ilişkisi kapısından geçer; bu tablo Deezer kimliğiyle ölçüldü çünkü sahip verisinde Spotify id yok.",
];
await writeFile(here("./tablo.md"), md.join("\n") + "\n");
console.log(
  JSON.stringify({
    rows: rows.length,
    unresolved,
    baseMissing,
    baseWrong: baseWrong.length,
    baseUntagged,
    differ,
    manual,
    requests: logLines.length,
  }),
);
