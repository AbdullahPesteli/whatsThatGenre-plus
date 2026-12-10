# 2.87.0 — TÜR sütunu: seed + Deezer komşuları (uygulama raporu)

Kart: `t_6bd72095` · Profil: renderer-engineer · Tarih: 2026-12-10
Çekirdek: 2.84 `03aa320` (+ 2.86 `72bb158`) · Kaynak ölçüm: `qa/dna-282/RAPOR.md` §4, `qa/dna-284/RAPOR.md` §4

## 0. Özet — iki sayı

| Ölçü | Taban (dna-282) | 2.84 (yayınlanan) | **2.87** |
|---|---|---|---|
| generic, 30 seed | %25,7 | %23,7 | **%15,7** |
| uyum (sanatciUyumu) | 0,748 | 0,763 | **0,797** |
| jazz-hop generic | %30 | %30 | **%11,7** |
| downtempo generic | %30 | %30 | **%8,3** |
| hip-hop generic | %100 | %70 | **%70** |
| nu-disco / indie generic | %1,7 / %10 | aynı | **aynı** |

**Uyum ≥ 0,90 KABUL'ü tutmadı: 0,797.** Gerekçe ve tavan hesabı §4'te; 2.84'ün 0,763'ünün üstüne çıktı, ama 0,90 bu 30 seed'de ve bu ölçüyle ulaşılabilir değil.

## 1. Ne değişti

| Dosya | Değişiklik |
|---|---|
| `src/app.tsx` (`columnsSource`) | `genre(name)` artık sütunu seed'iyle açıyor: `seedGenres` (parça sonucu + ekranın çipleri), `seedArtist` (çalan parçanın sanatçısı), `seedNeighbours` (flyout'un **zaten çektiği** Deezer related sanatçıları + yerel gözlem deposundaki etiketleri). Tek satırlık ağ isteği yok: liste `cached` aile yanıtından, etiketler `artistGenreObservations`'tan (yerel mağaza). |
| `src/sources/genre-info.ts` | `Options.seedNeighbours` + `neighbourArtists()` havuzu; `artistSource: "neighbours"`; kova ölçümüne göre iki eşik (`BROAD_FROM` merdiven girişi, `FINE_FROM` ince sayfanın kovayı değiştirme hakkı); cache revizyonu tr 9 / en 8. |
| `src/sources/family-evidence.ts` | `BROAD_FROM` 0,5 → **0,2** (ölçümle), yeni `FINE_FROM` 0,5, `FINE_REPEAT_FROM` 0,7, `measuredBreadth()`, `neighbourEvidence()`, `SeedNeighbour` tipi. |
| `src/__tests__/genre-seed-wiring.test.mjs` | **Yeni**, 9 test: çağrı yerinin kaynağı (app.tsx), komşu kanıt katmanları, Nujabes fixture'ı, kova-tekrar kapısı, "isim kanıt değildir", önbellek anahtarı. |
| `src/__tests__/genre-representatives.test.mjs` | Genişlik iddiası 0,2 eşiğine göre güncellendi (Downtempo/House artık geniş; Nu-Disco/Indie **değil** — regresyon yasağı aynı ölçüyle duruyor). |
| `qa/dna-287/**` | `olcum.mjs` (ürünü çağıran 30 seed ölçümü, iki geçiş), `sim.mjs` (ağsız tasarım simülasyonu), `kiyas.mjs`, `olcum.json`, `olcum-etiketli.json`, `olcum-isim.json`, log'lar. |

## 2. Kural eşlemesi (kartın dört maddesi)

| Madde | Nasıl | Kanıt |
|---|---|---|
| 1 · sütun seed'iyle açılır | `seedGenres` = `evidence` (parça sonucu + çipler), `seedArtist` = `seed.artist?.name`, `seedNeighbours` = aile yanıtının `related` satırları | `genre-seed-wiring` «the genre call carries the seed» + «the neighbours come from the family answer already in hand — no new request» (kaynak metni; ağ çağrısı yasak) |
| 2 · komşular aday havuzuna girer, kanıta göre sıralanır | `neighbourEvidence()`: etiket kesişimi **0**, okunamayan **1**, okunup kesişmeyen **2**; kova **2**; sıra `rankFamilyArtists` (popülerlik yok, seed ilk sırada olmaz) | «a neighbour's tier is its own labels…»; «a broad-but-plausible bucket hands the row to the neighbours»; «a fine page that only repeats the bucket is not evidence» |
| 3 · önbellek anahtarı tür + seed | `cacheKey(name, lang, fineGenres)` değişmedi; komşu listesi anahtara girmez | «the neighbour list does not enter the cache key» (ikinci çağrı 0 ayna isteği) |
| 4 · `BROAD_FROM` ölçümle | 0,2 seçildi; gerekçe §5 | `qa/dna-287/olcum.json`, `sim.json` |

## 3. Gerçek veri — 30 seed (`qa/dna-287/olcum.json`)

Ölçüm ürünü çağırır (`esbuild` + `fetchGenreInfo`), generic/uyum tanımı `qa/dna-282/lib/olcum-paylas.mjs` ile birebir aynı (Deezer nb_fan ≥ 500.000 ∨ ListenBrainz ilk 1000). İki geçiş koşuldu:

- **`etiketli`** (`olcum.json` / `olcum-etiketli.json`): komşu + kendi MusicBrainz etiketleri. Ürün de komşunun etiketini yerel gözlem deposundan geçebildiği yerde aynısını yapar.
- **`isim`** (`olcum-isim.json`): yalnız ad — ürünün komşu hakkında hiçbir etiket bulamadığı hâl.

### 3.1 `etiketli` geçiş

| grup | seed | taban generic | yeni generic | taban uyum | yeni uyum |
|---|---|---|---|---|---|
| downtempo | 6 | %30,0 | **%8,3** | 0,900 | **0,983** |
| jazz-hop | 6 | %30,0 | **%11,7** | 0,883 | **0,967** |
| house | 5 | %30,0 | %30,0 | 0,820 | 0,820 |
| indie | 5 | %10,0 | %10,0 | 0,760 | 0,760 |
| nu-disco | 6 | %1,7 | %1,7 | 0,417 | 0,417 |
| hip-hop | 2 | %100,0 | **%70,0** | 0,672 | **0,900** |
| **TOPLAM** | 30 | **%25,7** | **%15,7** | **0,748** | **0,797** |

Sütun kullanımı: 16 seed `neighbours`, 2 seed `fine` (Jay-Z, Doja Cat), 12 seed `bucket` (nu-disco/indie + komşusu etiketsiz kalanlar). `olcumDisi: []` — hiçbir satır ölçümsüz kalmadı.

### 3.2 `isim` geçiş — 2.84 ile birebir

%23,7 generic / 0,763 uyum: **2.84'ün yayınlanan sayılarıyla aynı** (2.84 RAPOR §3). Yani komşu hakkında tek bir etiket bile yoksa satır bugünkü hâlinde kalır — ne kazanç ne regresyon. Bu bilinçli: kanıtsız bir komşu, kovanın kendi listesinden slot almaz (§5).

Bir satır örneği (kartın istediği biçimde): `t_6594 (jazz-hop, Downtempo kovası)` → taban %30 generic / 0,90 uyum → **%20 / 1,00**; `jay z` → %100 → **%50**, uyum 0,44 → **0,80**; `doja cat` → %100 → %90, uyum 0,90 → 1,00.

## 4. KABUL tablosu — dürüst

| KABUL | Sonuç | Kanıt |
|---|---|---|
| Born-red (a) `columnsSource().genre` seed'siz → KIRMIZI | ✅ 72bb158'de 5/9 KIRMIZI, yamayla 9/9 yeşil (aynı test dosyası, `WTG_SRC` izole ağaç) | aşağıdaki komut |
| Born-red (b) jazz-hop fixture: ilk 5'te ≥3 akraba, generic ≤1 | ✅ yeşil — ama **72bb158'de de yeşildi**: 2.84'ün ince sayfası (jazz-rap) bu fixture'ı zaten karşılıyor. 2.87'nin yeni kırmızıları çağrı yeri + komşu havuzu. | `genre-seed-wiring` «Nujabes» |
| uyum ortalaması ≥ 0,90 | ❌ **0,797** | §4.1 |
| jazz-hop + downtempo generic ≤ taban − 10 | ✅ %30 → %11,7 / %8,3 | `olcum.json` |
| hip-hop ≤ 2.84 (70) | ✅ %70 | `olcum.json` |
| nu-disco / indie ≤ taban | ✅ değişmedi (%1,7 / %10) | `olcum.json` |
| TÜR sütunu açılışında yeni Deezer isteği 0 | ✅ komşular aile yanıtından, etiketler yerel mağazadan; testte çağrı gövdesinde `deezer`/`fetch` yasak | `genre-seed-wiring` 2. test |
| `npm test` tam suite + tsc + design-lint | ✅ §6 | log'lar |

### 4.1 Uyum neden 0,90'a çıkmadı — tavan hesabı

KABUL aynı anda hem «uyum ≥ 0,90» hem «nu-disco/indie generic ≤ taban» istiyor. Bu 30 seed'de ikisi birlikte **aritmetik olarak** imkânsız:

- nu-disco'nun 6 seed'i 0,417'de, indie'nin 5 seed'i 0,760'ta kalıyor (kova listeleri korunuyor; onları değiştirmek 2.84'ün ölçtüğü regresyonu geri getiriyor: nu-disco generic %1,7 → %33).
- Diğer 19 seed'in **hepsi** 1,00 olsaydı bile: `(0,417×6 + 0,760×5 + 1,00×19) / 30 = 0,843`. Yani 0,90 bu tabloda ulaşılamaz.
- Ölçü ayrıca etiketsiz sanatçıyı «uyumsuz» sayıyor (`sanatciUyumu` yalnız `mbTags` dolu satırları böler, boş dizi `[]` «ölçüldü, uyuşmadı» olur). 2.87'nin seçtiği akraba komşuların bir kısmı MusicBrainz'de etiketsiz; bu yüzden *daha iyi* bir liste bile manşet ölçüde gerileyebiliyor. Aynı satırlar `kiyas.mjs`'de iki tarafı da katlayan karşılaştırmayla: taban 0,64 → yeni 0,71 (house 0,68 → 0,70, jazz-hop 0,667 → 0,80).

Kısaca: 0,90 hedefi, generic regresyon yasağıyla aynı tabloda tutulamıyor. Karta göre tutmayan satır burada yazıldı.

## 5. `BROAD_FROM = 0,2` ve iki eşik — ölçüm gerekçesi

`qa/dna-287/sim.mjs` (ağsız, DNA-282 önbelleğinden 30 seed) ve ardından ürünün kendisiyle ölçüldü:

1. **0,5 (2.84)**: Downtempo/House (ölçülen %30) merdivene hiç girmez → 2.84'ün açık kalan iki sayısı kapanmaz.
2. **0,2**: Downtempo/House girer; Indie (%10) ve Nu-Disco (%0) girmez → regresyon yasağı aynı ölçüyle korunur. Ölçülen: downtempo %8,3, jazz-hop %11,7, nu-disco/indie değişmedi.
3. **`FINE_FROM = 0,5`** (ince sayfanın kovayı değiştirme hakkı): 0,2–0,5 arasındaki kovalarda ince sayfa **ölçülen** biçimde daha kötüydü (Disclosure `garage-house` 0,80 → 0,60; Cantoma `balearic` 0,90 → 0,375). Bu yüzden o satırlar ince sayfa yerine komşuları alır; 2.84'ün «tamamen generic kova ince sayfayla değişir» kuralı aynen durur (hip-hop %100 → %70, iki seed `fine`).
4. **`FINE_REPEAT_FROM = 0,7`**: kovayı tekrarlayan ince sayfa kanıt değildir (trip-hop sayfası downtempo kovasının 4/10 adını tekrarlar → 0,60).
5. **Etiketsiz komşuya slot yok**: House seed'lerinde komşuların çoğu MusicBrainz'de etiketsiz çıktı; onları satıra koymak uyumu 0,82 → **0,58**'e düşürdü (ölçüldü). Bu yüzden bir komşu ancak **kendi etiketi seed'in ince türleriyle kesişiyorsa** kovanın önüne geçer; gerisi kovanın arkasında bekler («kanıtsız komşu sona»). Bunun bedeli: uygulama yerel mağazasında komşu etiketi yoksa satır bugünkü gibi kalır (`isim` geçişi = 2.84).

## 6. Kapılar

- `npx tsc --noEmit` — 0
- `npx prettier --check` (değişen dosyalar) — temiz
- `npm test` (seri) — **501/501 pass, 0 fail** (`qa/dna-287/tam-suite.log`, EXIT=0)
- `npm run design-lint` — PASS, 0 ihlal

### Born-red komutu (yeniden üretilebilir)

```
git archive 72bb158 src | tar -x -C "$BASE"
WTG_SRC="$BASE" node --test src/__tests__/genre-seed-wiring.test.mjs   # 5 kırmızı / 4 yeşil
node --test src/__tests__/genre-seed-wiring.test.mjs                    # 9 yeşil
```

## 7. Sözleşme değişikliği tablosu

| test:satır | eski iddia | yeni iddia | dayanak |
|---|---|---|---|
| `genre-representatives`: «a bucket is wide only when…» | `isBroadGenre("Downtempo") === false`, `("House") === false` | `true` (Nu-Disco/Indie `false` kalır) | 2.87 genişlik çizgisi 0,2'ye indi (§5); regresyon yasağı aynı ölçüyle korunuyor, iddia zayıflatılmadı |
| `genre-info` / `genre-definition-quality` cache revizyonu | `> 7` / `> 6` | değişmedi (revizyon 9/8, iddia `>` olduğu için geçer) | 2.87 kayıtları eskilerden ayrışsın |
