# 2.70.0 — canlıda Nujabes hâlâ 0 komşu: başsız/canlı yol farkı

TABAN: `834f198` (2.69). Canlı kanıt (Jack, 1280×1144): çalan **Nujabes – Another Reflection**,
flyout tanımı doğru (**Hip-Hop, EN**), fakat **«Bu parça için komşu bulunamadı · Yeniden dene»**,
`Komşular` disabled. Başsızda (2.69 raporu) aynı parça 0 → 6.

Ölçüm hattı: `qa/neighbours-270/live-shapes.mjs` — gerçek Deezer/MusicBrainz yanıtı kayıtlı
fikstürden (`qa/fixtures/deezer-nujabes-recorded.json`), Spotify katmanı canlıda gözlenen
gecikme/hata profiliyle değiştirilebilir bir vekil. Vekil satır uydurmaz; yalnız kendisine sorulan
sanatçı adını yansıtır (`src/__tests__/neighbours-269.test.mjs` ile aynı sözleşme).

Tabanda `live-shapes.mjs` çıktısı (gerçek koşu):

| senaryo | komşu | sanatçı | süre | çağrılar |
|---|---|---|---|---|
| S1 topTracks boş, Deezer related 8 | **6** | 8 | 1224 ms | overview 9 / artists 8 / tracks 6 |
| S4 özet 2.5 s | 6 | 8 | 4805 ms | overview 9 / artists 8 / tracks 6 |
| **S8 arama 2.5 s (2. kademe bütçesi 1.6 s)** | **0** | 8 | 2203 ms | overview 9 / artists 8 / tracks 6 |
| S9 özet 2.6 s + arama 0.9 s | 6 | 8 | 4803 ms | overview 9 / artists 8 / tracks 6 |
| **S10 özet 2.6 s + arama 2.2 s** | **0** | 8 | 5804 ms | overview 9 / artists 8 / tracks 6 |
| S11 özet 2.6 s + topTracks boş + arama 0.9 s | 6 | 8 | 4804 ms | overview 9 / artists 8 / tracks 6 |

Yani şekil/parça sözleşmesi doğru; **canlı gecikme profili** (özet ≈2.5–2.6 s, arama ≈2.2–2.6 s)
bütçelerin (özet 2100 ms, 2. kademe 1600 ms) üstünde kalınca satır sayısı 0'a düşüyor.

## Hipotez tablosu

| # | hipotez | karar | kanıt (dosya:satır) | test |
|---|---|---|---|---|
| H1 | **Negatif önbellek** — önceki sürümün kaydettiği «0 komşu» sonucu (`wtg:family:*`, TTL'li) hâlâ okunuyor | **YANLIŞ** (canlıdaki 0'ın nedeni değil) — sınıf yine de kapatıldı | Aile sonucu hiçbir yere yazılmıyordu: `src/app.tsx:762` (`let cached: TrackFamily`, yalnız bellek), `src/app.tsx:833,873`; `src/**` içinde `wtg:family*` anahtarı yok (`src/settings/store.ts:8` yalnız `wtg:family-label`). Kalıcı önbellek yok ⇒ eski sürümün «0» kararı okunamaz. | `neighbours-270.test.mjs` — «an older version's empty verdict is ignored…» (2.70'te eklendi; tabanda bu test yeşil, çünkü tabanda önbellek hiç yok — kırmızılık diğer üç testte) |
| H2 | **Spicetify dalı** — `topTracks: []` gelince 2. kademe hiç tetiklenmiyor | **YANLIŞ** | Tetikleyici zaten «satır 0», hata değil: `src/sources/track-family.ts:222` `if (!style.tracks.length && candidates.length && api)`. Tabanda S1 (topTracks boş, özet cevaplı) 6 komşu üretiyor. | `live-shapes.mjs` S1; `neighbours-269.test.mjs` |
| H3 | **`searchTracks` canlıda başka şekil döndürüyor** (başsız taklit kapsamıyor) | **YANLIŞ** (kanıt: şekil aynı sözleşmeyle okunuyor; 0'ı bütçe üretiyor) | Ayrıştırma: `src/sources/family-catalog.ts:220-234` (`searchV2.tracksV2.items[].item.data`, kredi Spotify artist id'siyle). Canlı şekil farkı olsaydı S8/S10'da olduğu gibi «çağrı yapıldı (tracks 6) ama satır 0» değil, yanlış kimlik/0 aday görürdük; S6/S7/S9 aynı ayrıştırmayla satır üretiyor. Canlı uç bu makinede ölçülemiyor (Spicetify host yok, GUI etkileşimi yasak) — bu yüzden 2.70 ayrıştırıcıyı hem `item.data` hem düz `data` sarmalını kabul edecek şekilde genişletti (savunma amaçlı, kanıt değil). | `neighbours-270.test.mjs` (düz `data` sarmalı da satır üretir) |
| H4 | **Zaman bütçesi** — canlı gecikme bütçeyi aşıyor; geç gelen sonuç paneli güncellemiyor | **DOĞRU** | Özet aşaması 2100 ms (`src/sources/track-family.ts:56`), 2. kademe 1600 ms (`:226`), köprü ad başına 1500 ms (`:82`). Canlı profil (özet 2.5–2.6 s, arama 2.2–2.6 s) bu tavanların üstünde ⇒ `familyStage` bütçe sinyaliyle `work` düşüyor, `readTrackFamily` `tracks: []`, `artists: 8` ile dönüyor; satır yok ⇒ `dropChip()` + «komşu bulunamadı». Geç gelen yanıt yok: bütçe dolunca istek zaten iptal ediliyor, panel yeniden sorulmuyor. Reproduksiyon: S8 → 0, S10 → 0 (yukarıdaki tablo). | `neighbours-270.test.mjs` — canlı gecikmeli Spicetify vekili (özet 2400 ms, arama 2300 ms, `topTracks: []`, Deezer related 8) ⇒ komşu ≥3; taban 0 (KIRMIZI) |

## Kök neden (2.70)

`readTrackFamily` satırları **yalnız** iki yerden üretiyor: (a) sanatçı özeti (`topTracks`),
(b) özet satır vermezse sanatçı başına `searchTracks`. İkisi de canlı gecikmenin altında bir
bütçeyle (`2100` / `1600` ms) koşuyordu; canlıda ikisi de tavanı aşıyor ⇒ 8 sanatçı elde olduğu
hâlde 0 satır. Başsızda aynı kod 6 veriyor, çünkü vekil 300–900 ms yanıtlıyor. **Canlıdaki 0'ı
üreten şey şekil farkı değil, bütçe tavanının canlı gecikmenin altında kalması.**

Düzeltme (2.70):
1. Bütçeler canlı profili kapsayacak şekilde: özet `4200 ms` (`SEED_OVERVIEW_BUDGET_MS`),
   köprü `3000 ms` (ad başına, `BRIDGE_NAME_BUDGET_MS`), 2. kademe `3600 ms`
   (`SPARE_TRACK_BUDGET_MS`). Raf zaten promise bitene kadar «yükleniyor» durumunda bekliyor
   (`src/shelf.ts:330-338`, dokunulmadı) ⇒ geç gelen satırlar paneli çizer; 2.69'daki gibi
   erken «yok» kararı yazılmaz.
2. Aile sonucu **sürümlü** kalıcı önbellekte: `wtg:family:v3:<tür-kanıtı-parmakizi>:<trackUri>`
   (`src/settings/store.ts` `FAMILY_CACHE_VERSION/familyCacheKey`, `src/sources/family-cache.ts`).
   Düşük sürümlü kayıt hiç okunmaz (anahtar sürümü + kayıt içi `v`), **boş sonuç önbelleğe
   yazılmaz** (negatif önbellek yok), **tür kanıtı değişince anahtar değişir**, `Yeniden dene`
   önbelleği atlar (`{ force: true }`, `src/app.tsx:870`).
3. Ayrıştırıcı canlı aramanın düz `data` sarmalını da kabul eder (`searchRow`,
   `src/sources/family-catalog.ts:17-27`) — H3 savunması, kanıt değil.

## Düzeltme sonrası ölçüm (`node qa/neighbours-270/live-shapes.mjs`)

| senaryo | taban (2.69) | 2.70 |
|---|---|---|
| S1 topTracks boş, Deezer related 8 | 6 | 6 |
| S3 searchTracks hata | 0 | 0 (satır kaynağı yok — dürüst) |
| S4 özet 2.5 s | 6 | **8** (özet artık bütçeye sığıyor) |
| S6/S7 mutlu yol | 8 / 8 | 8 / 8 |
| **S8 arama 2.5 s** | **0** | **6** |
| S9 özet 2.6 s + arama 0.9 s | 6 | **8** |
| **S10 özet 2.6 s + arama 2.2 s** | **0** | **8** |
| S11 özet 2.6 s + topTracks boş + arama 0.9 s | 6 | 6 |

## Testler (`src/__tests__/neighbours-270.test.mjs`, Spicetify vekilli)

| test | taban 834f198 | 2.70 |
|---|---|---|
| canlı gecikme (özet 2400 / arama 2300 ms, `topTracks: []`, Deezer related 8) ⇒ komşu ≥3 | **KIRMIZI** (`got 0`) | yeşil (≥3) |
| gerçek yanıt önbelleğe yazılır, ikinci açılış ağsız sunulur | **KIRMIZI** | yeşil |
| eski sürümün boş kararı yok sayılır, katalog yeniden sorulur | yeşil (tabanda önbellek yok) | yeşil |
| `Yeniden dene` önbelleği atlar, taze yanıt gelir | **KIRMIZI** | yeşil |
| tür listesi değişince taze soru | yeşil (tabanda önbellek yok) | yeşil |
| düz `data` sarmalı da satır üretir | **KIRMIZI** (`got 0`) | yeşil |

Kırmızı/yeşil ölçümü aynı dosyayla, taban ağacı `git archive 834f198 src` ile çıkarılıp
`WTG_SRC=<taban>/src node --test src/__tests__/neighbours-270.test.mjs` koşularak alındı.

Kapılar: `npm test` 376/376 yeşil · `npx tsc --noEmit` 0 · `npx prettier --check src` temiz ·
`python3 scripts/generic-veri-tara.py` → src+dist 76 dosya, **0 eşleşme**. Tek eşleşme
(`src/__tests__/flyout-261.test.mjs:51`, «three placeholder rows») yalnız bir assert mesajıydı;
mesaj «three skeleton rows» oldu — assert ölçtüğü şey (`SKELETON_ROWS`) aynı, test zayıflamadı.

