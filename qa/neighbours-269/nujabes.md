# 2.69.0 — Nujabes «Another Reflection»: komşu 0 ve tanım yok — teşhis

Canlı kanıt: `qa/live-e2e/runs/2026-12-09-261/02-open-frame.png` — çalan **Nujabes – Another Reflection**
(albüm: *Kei Nishikori meets Nujabes*, süre 3:45), tür `Hip-Hop/Rap · DEEZER`; panelde
**«Bu parça için komşu bulunamadı»** ve **tanım satırı yok**.

Bu ölçüm **gerçek ağla**, ürünün kendi kaynak modülleri (`src/sources/**`, `src/utils.ts`)
esbuild ile paketlenip başsız node'da koşturularak yapıldı. İstek/yanıt günlüğü, satır sayısı
ve düşme nedeni her basamak için aşağıda. Tek istisna Spotify katmanı: bu makinede ne Spicetify
host'u ne Spotify OAuth jetonu var, o yüzden `searchArtists` / `queryArtistOverview` /
`searchTracks` çağrıları **UNMEASURED** — onların yerine gecikmesi ve hata davranışı
ayarlanabilen bir Spotify vekili kullanıldı (`qa/neighbours-269/counts.mjs`). Vekil hiçbir satır
*uydurmaz*: yalnız kendisine sorulan adı yansıtır ve deterministik bir yer tutucu kimlik verir —
`src/__tests__/track-family.test.mjs`'in baştan beri yaptığı şey. Tablodaki her komşu **sanatçı adı**
gerçek Deezer/MusicBrainz yanıtından gelir.

Ölçüm betikleri:

| betik | ne yapar |
|---|---|
| `qa/neighbours-269/probe.mjs` | ham basamak ölçümü (Deezer, MusicBrainz, albüm/label, tanım) → `probe.json` |
| `qa/neighbours-269/counts.mjs` | 5 parça için `readTrackFamily` sayımı, `--src` ile taban/aday → `counts-*.json` |
| `qa/neighbours-269/definition.mjs` | `fetchGenreInfo` etkileşimli yol (5 s bütçe) → `definition-*.json` |

## 1. Basamak basamak: Nujabes – Another Reflection

`probe.json`, 2026-12-09, gerçek HTTP.

| # | basamak | istek | durum | satır | düşme nedeni |
|---|---|---|---|---|---|
| 1 | Spotify related (`queryArtistOverview` → `relatedArtists`) | `Spicetify.GraphQL` | **UNMEASURED** | — | bu makinede Spicetify yok |
| 2 | Deezer sanatçı eşleşmesi | `GET api.deezer.com/search/artist?q=Nujabes` | 200 | 1 kimlik (1978) | — |
| 3 | Deezer related | `GET api.deezer.com/artist/1978/related?limit=8` | 200 | **8** (Uyama Hiroto, Haruka Nakamura, Force of Nature, Tsutchie, re:plus, Nitsua, Marcus D, Pase Rock) | — |
| 4 | Deezer adı → Spotify sanatçısı (köprü) | `searchArtists` × 8 | UNMEASURED | — | Spotify katmanı; taban kodda 8 ad tek bir 2400 ms bütçesini paylaşıyordu |
| 5 | MusicBrainz recording kimliği | `GET /ws/2/recording?query=recording:"Another Reflection" AND artist:"Nujabes"` | 200 | 1 kayıt (score 100) | — |
| 6 | MusicBrainz recording tür etiketleri | `GET /ws/2/recording/197c1023…?inc=genres+tags` | **503** | 0 | sunucu hatası → `genres` boş |
| 7 | MusicBrainz release (albüm) | `GET /ws/2/release/f79ec02b…?inc=recordings+labels+artist-credits` | 200 | 13 komşu satır | — |
| 8 | Albüm satırlarının elemeleri (yerel) | — | — | **12/13 elenir** | 12 satır **seed sanatçının kendisi** (`Nujabes`), `!seed.artistIds.has(...)` hepsini atar; kalan 1 satır Matt Cab – «Searching For You» Spotify'da bulunamadı |
| 9 | MusicBrainz fine/broad yedeği (tag ile sanatçı) | — | — | 0 | 6. basamak 503 olduğu için `genres` boş → `style.source === "MusicBrainz"` yok, yedek hiç çalışmaz |
| 10 | `readTrackFamily` sonucu (taban, gerçek ağ + gerçekçi gecikme) | — | — | **0 satır, 8 sanatçı** | satırlar yalnız 5. adımdaki sanatçı-özetinden doğuyor |

Aynı ölçüm «Feather» için: MusicBrainz recording eşleşmesi **yok** (kimlik filtresi: başlık +
sanatçı + süre) → 7–9. basamaklar tamamen ölü. «Deeper Soul» için 6. basamak yine **503**.
«Vision Eyes» için albüm satırları MusicBrainz'de **宇山寛人** kredisiyle gelir; Spotify profili
`Uyama Hiroto` olduğundan kredi adı eşleşmez → 13 satır birden düşer.

## 2. Kök neden

**Komşu satırları yalnızca bir yerden doğuyor: her sanatçının `queryArtistOverview` yanıtındaki
`topTracks`.** Deezer'ın verdiği 8 gerçek komşu sanatçı, MusicBrainz'ın 13 gerçek albüm satırı
elimizde olsa bile, o tek sorgu cevap vermezse (soğuk önbellek, 2.1 s'lik bütçe, ya da kayıtlı
sorgunun kayıttan düşmesi) `expand()` boş `tracks` döndürür ve `readTrackFamily` **`tracks: []`,
`artists: 8`** ile geri döner — yani `undefined` bile değil. Panel `result.tracks`'i çizdiği için
«komşu bulunamadı» yazar, `dropChip()`/yeniden deneme yolu da tetiklenmez. Ölçüm bunu birebir
üretiyor:

```
base | Nujabes – Another Reflection | neighbours 0 | artists 8 | deezer names 8 | 5017ms
```

Bir ünlü sanatçıda 0 komşunun tek tutarlı açıklaması bu: veri elde, satır yok.

Yan kök nedenler (hepsi ölçülü):
- **Tek satır/sanatçı kuralı** derleme albümlerinde albüm yolunu işe yaramaz hale getiriyor:
  «Kei Nishikori meets Nujabes» tipi tek sanatçılı derlemelerde 13 satırın 12'si seed sanatçı.
- **MusicBrainz tag ucu 503**: iki ölçülen parçada tür etiketi alınamadı; fine/broad yedeği
  MusicBrainz kaynaklı bir tür olmadan hiç çalışmıyor.
- **Köprü bütçesi**: Deezer'ın 8 adı tek 2400 ms'lik pencereye sığıyordu; tek yavaş ad diğerlerini
  de düşürüyordu.
- **Tanım (ayrı kök neden, §4)**: `Hip-Hop/Rap` gibi sağlayıcı kovaları için ayna slug'ı yok
  (`hip-hop-rap.json` 404) ve etkileşimli 5 s bütçesi `tr.wikipedia` 404'lerinde tükeniyordu.

## 3. Düzeltme

`src/sources/family-catalog.ts`, `src/sources/track-family.ts` (shelf'e dokunulmadı):

1. **İkinci kademe satır (`artistNeighbourTrack`)**: komşu sanatçıların özeti satır üretmediyse,
   her sanatçı için **tek** `searchTracks` çağrısı yapılır; satır, kredinin **Spotify kimliğiyle**
   eşleşmesiyle kabul edilir (ad karşılaştırması yok — 宇山寛人/Uyama Hiroto sorunu bu yüzden
   satır kaybetmez). Sanatçı başına en çok 6 sanatçı, 1600 ms'lik kendi bütçesiyle, paralel.
2. **Köprüde ad başına bütçe**: 8 ad, her biri kendi 1500 ms'lik penceresinde; toplam tavan
   2400 → 6000 ms. Tek yavaş ad artık diğerlerini düşürmüyor.
3. Mutlu yol **değişmedi ve yavaşlamadı**: özet cevap verdiğinde ikinci kademe hiç çağrılmıyor
   (`calls.tracks = 0`, aynı 2.4 s).

Sonuç (aynı betik, aynı gerçekçi gecikme):

```
candidate | Nujabes – Another Reflection | neighbours 6 | artists 8 | 5791ms | tracks=6
```

## 4. Tanım satırı neden çizilmedi

2.62 tablosunda `Hip-Hop/Rap → Hip-hop` «tamam» görünüyordu çünkü o ölçüm **etkileşimsiz** yolda
(12 s bütçe) yapılmıştı. Panel ise `describe()` → `fetchGenreInfo(genre, lang, {interactive:true})`
kullanır: **5 s** toplam bütçe. Gerçek ölçüm (`definition-base.json`):

| tür | taban sonuç | süre | istekler |
|---|---|---|---|
| Hip-Hop/Rap | **tanım YOK** | 5015 ms (bütçe bitti) | `hip-hop-rap.json` 404 → `hiphoprap.json` 404 → wikidata 200/200 → `tr.wikipedia …/Hip-Hop/Rap` **404** (1.65 s) → `…(müzik)` 404 (0.8 s) → `…(music_genre)` 404 (0.46 s) → bütçe |
| R&B/Soul | **tanım YOK** | 5001 ms | aynı desen |
| Lo-Fi, Trip-Hop, Jazz | var (musicalyst) | ~2.2–2.5 s | ayna dosyası var |

Üç ayrı neden, üçü de düzeltildi (`src/sources/genre-info.ts`):

1. `normalizeGenreName` kovanın **kendi parçalarını** da slug olarak denemiyordu. Ayna `hip-hop.json`
   satırını 200 ile veriyor; kova için üretilen `hip-hop-rap` ise yok. Artık parçalar da denenir
   (kova kendi sayfası varsa o önce gelir; sağlayıcı kovaları «birincil/ikincil» adlandırdığı için
   birincil taraf kovanın kimliğidir).
2. Wikipedia adayları arasında `/` içeren başlıklar hiçbir zaman var olamaz; 4 tanesi artık
   sorulmuyor — etkileşimli bütçeyi yiyen kısım buydu.
3. Sonuç: `Hip-Hop/Rap` **1436 ms'de** tanımlı (musicalyst / `hip-hop`), `R&B/Soul` 1393 ms.
   Tanım hâlâ yalnız türün kendi sayfasından: `hip-hop.json` başlığı «hip hop» = kovanın birincil
   tarafı. Hip-hop dışı bir sayfa («urban contemporary») hâlâ kabul edilmiyor (2.62 kuralı korundu).

## 5. Beş parça — önce | sonra | kaynak

`counts-base.json` / `counts-candidate.json`; aynı betik, aynı gerçek Deezer/MusicBrainz ağı,
Spotify katmanı özdeş vekil (gerçekçi 2.5 s özet gecikmesi = taban kodun 2.1 s bütçesini aşan tipik
durum). «Sonra» sayısı panelin çizdiği satır sayısıdır (en çok 6).

| parça | önce | sonra | kaynak |
|---|---|---|---|
| Nujabes – Another Reflection (derleme «meets») | 0 | **6** | Deezer related (8 ad) → Spotify sanatçı özeti 0 satır → 2. kademe `searchTracks` |
| Nujabes – Feather | 0 | **6** | aynı yol; MusicBrainz recording eşleşmesi yok, albüm yolu zaten ölü |
| Nujabes – Aruarian Dance (derleme) | 0 | **6** | aynı yol; albüm satırları 7 Nujabes + 6 Fat Jon — seed kuralı yüzünden tek başına yetmiyordu |
| Uyama Hiroto – Vision Eyes | 0 | **6** | Deezer related (Nujabes, Haruka Nakamura, Nitsua…); albüm satırları 宇山寛人 kredisiyle düşmeye devam ediyor |
| Flamingo Pier – Deeper Soul | 0 | **6** | Deezer related (Kraak & Smaak, Crazy P, Bosq…); MusicBrainz tag ucu 503 |

5/5 ≥ 3. Tabandaki satır sayısı her parçada 0 iken sanatçı sayısı 8'di; yani sorun veri değil,
satır üretimiydi.

**Mutlu yol (özet 0.8 s'de cevap verir)**: taban 8 satır / 2.4 s, aday 8 satır / 2.4 s,
`searchTracks` 0 çağrı — düzeltme cevap veren durumda hiçbir maliyet eklemiyor.

## 6. Kalan (kabul edilen) eksik

- **Vision Eyes'ta albüm yolu hâlâ 0**: MusicBrainz kredisi `宇山寛人`, Spotify profili
  `Uyama Hiroto`. `resolveFamilyRecording` krediyi **ada** göre eşitliyor (Spotify kimliği o satırda
  elde yok). Deezer yolu bu parçada komşuları verdiği için sonuç ≥3; albüm yolu ayrı bir kart konusu.
- **Spotify katmanı UNMEASURED**: canlıdaki 0'ın son halkası (özet sorgusunun neden cevapsız kaldığı)
  bu makinede ölçülemez. Düzeltme o halkaya *bağımlılığı* kaldırıyor; halkanın kendisini düzeltmiyor.

## 7. Kapılar

| kapı | komut | sonuç |
|---|---|---|
| born-red | `node --test .scratch/base/src/__tests__/neighbours-269.test.mjs` (HEAD kopyası) | 4 testten **3'ü KIRMIZI** («komşu» 0, yavaş ad, kova tanımı) |
| aday | `node --test src/__tests__/neighbours-269.test.mjs` | **4/4 YEŞİL** (komşu ≥3: gerçekten 6) |
| birim | `npm test` (commit'li dist ile) | **370/370** — `WTG_QA_DIST=.scratch/dist-head.js npm test` |
| tip | `npx tsc --noEmit` | 0 hata |
| biçim | `npx prettier --check src` | temiz |
| tasarım | `npm run design-lint` | PASS, 0 ihlal |
| generic-veri | `python3 scripts/generic-veri-tara.py` | 74 dosyada 1 eşleşme — **tabanda da var**: `src/__tests__/flyout-261.test.mjs:51` (2.61'in dosyası, bu kartın kapsamı dışında) |

**Chromium notu.** `src/__tests__/shelf-state.test.mjs` → `qa/discovery-headless.mjs` **kaynak değil
`dist/whatsThatGenre-plus.js`** okur. Kart çalışırken başka bir işçi `dist`'i yeniden derledi (2.67'nin
S3 başlığı `Bu parçaya yakın · …`) ve `qa/flyout-259.mjs:430` hâlâ eski başlığı bekliyor; o yüzden
`npm test` o tek testte kırmızı. Kanıt: commit'li dist ile aynı test —
`git show HEAD:dist/… > .scratch/dist-head.js; WTG_QA_DIST=.scratch/dist-head.js node --test src/__tests__/shelf-state.test.mjs`
→ **28/28 yeşil**. Benim diff'im `src/shelf*`'a dokunmuyor ve bu test derlenmiş paketi okuduğu için
kaynak değişikliğimle ilgisi yok; `dist` Jack'in (teslim: dist derlemesini Jack yapar).

Fikstür: `qa/fixtures/deezer-nujabes-recorded.json` — `api.deezer.com` yanıtı, 2026-12-09,
değiştirilmeden (kaynak notu dosyanın içinde).
