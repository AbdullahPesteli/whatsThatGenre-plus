# qa/live-e2e — canlı E2E hattı: AX dökümü + kare → PASS/FAIL

Kart `2.65.0 (C3)`. Kaynak: `qa/arastirma-1209/TRIYAJ.md` §3 C3 + §4.
Ürün dosyası **yok**: bu dizin yalnız ölçer, karar verir ve kanıtı yazar.

## Neden

Raporun en büyük kanıt açığı "canlı Spotify E2E yok". Bu hat, canlı uygulamadan alınan
AX ağacı metnini + pencere karesini alır ve ürünün sözleşmesini satır satır PASS/FAIL
eder; aynı assertion setini başsız Chromium'da gerçek dist üzerinde de koşar.

## Dosyalar

| Dosya | İş |
|---|---|
| `core.mjs` | AX ayrıştırıcı + kontroller + `result.md` üretimi (tek doğruluk kaynağı) |
| `check.mjs` | CLI: `<run-dir>` (veya `--ax/--frame/--out`) → `result.md` + `result.json` |
| `headless.mjs` | Aynı assertion setini başsız Chromium'da dist üzerinde koşar → `result.md` |
| `selftest.mjs` | Hat kendini sınar: fikstür PASS, bozulmuş fikstür FAIL (born-red) |
| `YAKALA.md` | Jack'in adım adım yakalama talimatı (kapalı / açık / derin / tür kartı) |
| `fixtures/ax-258-open.txt` | 2.58 canlı AX dökümü (Jack'ten, birebir imza satırları) |
| `fixtures/frame.png` | Aynı senaryonun karesi (1280×800) |

## Komutlar

```bash
# 1) Fikstürle değerlendirici (born-green)
node qa/live-e2e/check.mjs --ax qa/live-e2e/fixtures/ax-258-open.txt \
  --frame qa/live-e2e/fixtures/frame.png --out <dizin>

# 2) Hat kendini sınar: 8 vaka (PASS + 7 bozulmuş girdi)
node qa/live-e2e/selftest.mjs

# 3) Canlı yakalama (Jack) → değerlendirme
node qa/live-e2e/check.mjs qa/live-e2e/runs/<run>/02-open

# 4) Başsız: aynı kontroller, gerçek dist, görünür pencere yok
node qa/live-e2e/headless.mjs --out <dizin>
node qa/live-e2e/headless.mjs --dist <sabitlenmiş-dist.js> --out <dizin>   # sürüm sabitlenmiş koşu
```

Çıkış kodları (check + headless): `0` PASS, `1` FAIL, `2` UNVERIFIED, `64` kullanım hatası.

## Kontroller (satır satır `result.md`)

| # | Kontrol | Kaynak |
|---|---|---|
| frame | `frame.png` var, PNG, ≥640×480, sha256 | dosya |
| ax | döküm/DOM okunabildi (yoksa UNVERIFIED — sahte PASS yok) | ax / DOM |
| scenario | senaryo (`collapsed`/`open`/`deep`) belirlendi | raf düğmesi ya da `expect.json` |
| (a) | `Rafı aç` / `Bir kademe kapat` düğmesi ve durumu | AX/DOM |
| (b) | tür düğmesi, yardım metninde `Source:` / `Kaynak:` | AX/DOM |
| (c) | açıkken üç eylem: `Radyo|Parça radyosu|Tür radyosu`, `Komşular`, `Keşfet|Tür kartı` — eksikse hangisi yazılır | AX/DOM |
| (d) | komşu satırı sayısı; `expect.json`'da `neighbors` varsa eşitlik assert edilir | AX/DOM |
| (e) | bilinen çelişki taraması (`Urban contemporary` ↔ `Hip-Hop`) | AX/DOM |
| genres | yalnız DOM: derin panelde tür listesi ≥2 | DOM |

Genel sonuç: bir FAIL varsa FAIL, yoksa bir UNVERIFIED varsa UNVERIFIED, yoksa PASS.

## Kabul kanıtı (bu koşumda ölçüldü)

- `selftest.mjs` → **8/8** vaka beklendiği gibi: fikstür PASS; `Komşular` satırı silinmiş,
  raf düğmesi silinmiş, tür düğmesi silinmiş, `neighbors:5` beklentisi, kare yok,
  AX yok (UNVERIFIED), `Urban contemporary` çelişkisi → hepsi beklenen kırmızıyı verdi.
- `headless.mjs --dist <43114f7:dist/whatsThatGenre-plus.js>` → open **PASS**, deep **PASS**
  (açık panelde 4 satır, derin panelde 5 satır + 6 tür; üç eylem de bulundu).
- Çalışma ağacındaki `dist/whatsThatGenre-plus.js` o an 2.61/2.62 kartları tarafından
  yeniden derleniyordu; o dist'le komşular hiç yüklenmiyor ("Komşular yükleniyor…"),
  hat bunu FAIL olarak yazdı. Bu yüzden referans koşu `--dist` ile `43114f7` blob'una sabitlendi
  (`git show 43114f7:dist/whatsThatGenre-plus.js > /tmp/dist-2600.js`).
- `npm test` bu dizinden etkilenmez: test koşucusu `src/__tests__/*.test.mjs` glob'u kullanır,
  burada ürün kaynağı yok.

## Sınırlar (dürüstçe)

- AX dökümü düz metindir; hiyerarşi yok. Komşu satırları ya `list`/`group` düğümü + `satır`
  rolleri üzerinden ya da doğrudan `satır`/`liste öğesi` rolleri sayılarak bulunur. Döküm
  satır rollerini hiç içermiyorsa sayı `0` raporlanır — bu tek başına FAIL değildir, beklenti
  `expect.json` ile sabitlenir.
- `headless.mjs` fikstür modunu (`pointer-family-chips-six`, tür `Reggae`) kullanır: komşular
  sentetik katalogdan gelir, gerçek Spotify'dan değil. Canlı doğruluk `check.mjs` + Jack'in
  yakalamasıyla kurulur; başsız koşu sözleşmenin (düğmeler/satırlar/çelişki) regresyon kapısıdır.
- `headless.mjs` CDP istemcisini `qa/discovery-headless.mjs` ile aynı desenle kurar ve onun
  fikstür modüllerini (`qa/discovery-fixture.mjs`, `qa/shelf-255.mjs`, `qa/track-family.mjs`)
  salt-okunur yeniden kullanır. O dosyalar bu kartın sahipliğinde değildir: değiştirilmez.
- Başsız tarayıcı harici ağa çıkmaz (`--proxy-server=http://127.0.0.1:1`), ses kapalı,
  görünür pencere yok.
