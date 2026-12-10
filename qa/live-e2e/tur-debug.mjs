/**
 * 2.88 — CANLI SEED ŞEKLİ OKUYUCUSU (`window.__wtgGenreDebug`).
 *
 * Neden: 2.87'nin ölçümü doğruydu ama canlıda Nujabes'te TÜR sütunu Drake'i
 * gösteriyordu; çünkü canlı istemcide `columnsSource().genre` çağrısına giden
 * `seedGenres` yalnız kovaydı («Hip-Hop/Rap»). Bu kaydedici, canlı istemcinin
 * o çağrıyı GERÇEKTEN hangi argümanlarla yaptığını okur: son 5 çağrı, PII yok
 * (tür adları + sanatçı adları; kimlik, uri, geçmiş yok).
 *
 * Kullanım (Jack, canlı):
 *
 *   1. Ürünü aç, Nujabes – Another Reflection çalsın.
 *   2. Tür çipine bas (TÜR sütunu açılsın). Her açılış bir kayıt bırakır.
 *   3. DevTools konsolunda:
 *
 *        copy(JSON.stringify(window.__wtgGenreDebug, null, 1))
 *
 *      ya da panoya gerek yoksa doğrudan:
 *
 *        node qa/live-e2e/tur-debug.mjs --stdin < kayit.json
 *
 *   4. Kayıt `qa/live-e2e/runs/<tarih>/tur-debug.json` olarak saklanır.
 *
 * Beklenen (2.88, Nujabes):
 *   - `seedGenres` canlıda YALNIZ `["Hip-Hop/Rap"]` (Deezer parça sonucu ince
 *     tür taşımaz) — ince tür artık ürünün içinde, sanatçı kimliğinden gelir.
 *   - `seedArtist` = "Nujabes".
 *   - `seedNeighbours`: flyout'un Deezer related listesi (en fazla 10 ad).
 *
 * Bu betik ölçüm yapmaz, ürün dosyasına dokunmaz; yalnız kaydı doğrular ve
 * özetler (kaç çağrı, kaç seed türü, ince tür var mı, komşu sayısı).
 */
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const arg = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

let raw = "";
if (args.includes("--stdin")) {
  raw = fs.readFileSync(0, "utf8");
} else {
  const dosya = arg("--file");
  if (!dosya) {
    console.error(
      "kullanım: node qa/live-e2e/tur-debug.mjs --stdin < kayit.json\n" +
        "         node qa/live-e2e/tur-debug.mjs --file <kayit.json> [--out <dir>]",
    );
    process.exit(64);
  }
  raw = fs.readFileSync(dosya, "utf8");
}

let kayit;
try {
  kayit = JSON.parse(raw);
} catch (error) {
  console.error(`kayıt JSON değil: ${error.message}`);
  process.exit(2);
}
if (!Array.isArray(kayit)) kayit = [kayit];

const satirlar = kayit.map((entry, at) => {
  const seedGenres = Array.isArray(entry?.seedGenres) ? entry.seedGenres : [];
  const neighbours = Array.isArray(entry?.seedNeighbours)
    ? entry.seedNeighbours
    : [];
  return {
    at: at + 1,
    genre: String(entry?.genre ?? ""),
    seedArtist: entry?.seedArtist ? String(entry.seedArtist) : null,
    seedGenres,
    inceTurVar: seedGenres.length > 1,
    komsuSayisi: neighbours.length,
    // PII kontrolü: kayıtta kimlik/uri taşıyan alan olmamalı.
    temiz:
      !/spotify:[a-z]+:|https?:\/\/|"isrc"|"uri"/i.test(JSON.stringify(entry)),
  };
});

console.log("çağrı | tür | sanatçı | seed türleri | ince tür | komşu | temiz");
for (const row of satirlar)
  console.log(
    `${row.at} | ${row.genre} | ${row.seedArtist ?? "—"} | ` +
      `${row.seedGenres.join(", ") || "—"} | ${row.inceTurVar ? "var" : "yok"} | ` +
      `${row.komsuSayisi} | ${row.temiz ? "evet" : "HAYIR"}`,
  );

const out = arg("--out");
if (out) {
  fs.mkdirSync(out, { recursive: true });
  const hedef = path.join(out, "tur-debug.json");
  fs.writeFileSync(hedef, `${JSON.stringify(kayit, null, 1)}\n`);
  console.log(`\nyazıldı: ${hedef}`);
}

const kirli = satirlar.filter((row) => !row.temiz);
if (kirli.length) {
  console.error("\nDİKKAT: kayıt kimlik/uri taşıyor — canlı kancaya sızmış.");
  process.exit(1);
}
