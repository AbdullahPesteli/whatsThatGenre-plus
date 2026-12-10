# 2.84.0 — TÜR sütunu: kova yerine en özgül ince tür (uygulama raporu)

Kart: `t_672b7c21` · Profil: renderer-engineer · Tarih: 2026-12-10
Kaynak ölçüm: `qa/dna-282/RAPOR.md` (Kök neden §1.1, 30 seed tablosu §2, varyantlar §4, Kart A/B §5)

## 1. Ne değişti

| Dosya | Değişiklik |
|---|---|
| `src/sources/family-evidence.ts` | Temsilci merdiveni: `isBroadGenre` (tek genişlik ölçüsü), `fineGenreCandidates` (seed'in şemsiye olmayan ince türleri), `rankFamilyArtists` (kanıt sıralaması, popülerlik yok, seed ilk sırada olmaz), `isUmbrellaGenre` |
| `src/sources/genre-info.ts` | `artists` dalı: kova genişse seed'in ince tür sayfası sorulur (ayna isteği `/seed başına ≤2`), sayfa kovanın komşusu olmalı (kendi `relatedGenres`'i kovayı ya da kovanın komşusunu adlandırmalı), aday havuzu ince sayfa + kova, sıra kanıta göre. `Options.seedGenres/seedArtist` (opsiyonel) + `hostSeed()` (çalan parçanın türleri). `artistSource` alanı hangi listenin kullanıldığını söyler. Cache revizyonu tr 8 / en 7. |
| `src/data/genre-breadth.json` | Ölçülmüş kova genişliği (QA/DNA-282'nin 30 seed generic oranı, 5 kova) |
| `src/__tests__/genre-representatives.test.mjs` | 11 test; ayna yanıtları gerçek (2026-12-10 kopyaları) |

**Born-red:** aynı test dosyası tabanda (`git archive 2dbb2df src`) **1/9 yeşil, 8 kırmızı**; yeni kodda **11/11**. (Tabanda `artistSource` yok ve kova listesi dönüyor.)

## 2. Kural eşlemesi

| Kural | Nasıl | Kanıt |
|---|---|---|
| 1 · Slug seçimi (a→b→c) | (a) seed'in şemsiye olmayan ince türleri, sırayla; (b) sayfa kovanın komşusu değilse atlanır (komşuluk = aynanın kendi `relatedGenres`'i); (c) kova listesi korunur | `genre-representatives` «dub» testi: Dub sayfası (Eek-A-Mouse) reddedilir, ikinci okuma Jazz Rap'a gider |
| 2 · Sıralama | aday havuzu = ince sayfa + kova; kanıtlı (ince türü taşıyan) önce, kanıtsız sonda; `monthlyListeners` hiç kullanılmaz (ayna zaten vermiyor); seed sanatçı ilk sıraya konmaz | `rankFamilyArtists` birim testi + Nujabes testi (`names[0] !== "Nujabes"`) |
| 3 · Regresyon yasak | Genişlik **tek fonksiyon** (`isBroadGenre`, eşik `BROAD_FROM = 0.5`); Nu-Disco/Indie Pop listeleri birebir aynı kalır | Nu-Disco testi: liste tabanla **aynı**, ek ayna isteği **0** |
| 4 · Ağ | Ek ayna isteği ≤2 (`mirrorFinePages` sayacı), mevcut `runSource` kuyruğu/250 ms kapı; ayna susarsa kova listesi + `artistSource: "bucket"` | «iki ek okuma» ve «sessiz ayna» testleri |

Ayrıca bulunan gerçek hata: kayıt önbelleği yalnız tür adıyla anahtarlanıyordu; **aynı kovayı soran iki seed birbirinin temsilcilerini okuyordu** (Jay-Z'nin hardcore listesi Doja Cat satırına düşüyordu). Anahtar artık tür + seed kanıtı (`cacheKey(name, lang, fineGenres)`), testi `two seeds on the same bucket never share their representatives`.

## 3. Gerçek veri — 30 seed (`qa/dna-284/olcum.json`)

Ölçüm ürünün kendisini çağırır: `src/sources/genre-info.ts` esbuild ile paketlenir, generic/uyum tanımı `qa/dna-282/lib/olcum-paylas.mjs` ile birebir aynıdır (Deezer nb_fan ≥ 500.000 ∨ ListenBrainz ilk 1000). Taban sayıları `qa/dna-282/olcum.json`'dan.

| grup | seed | taban generic | yeni generic | taban uyum | yeni uyum |
|---|---|---|---|---|---|
| downtempo | 6 | 30,0% | 30,0% | 0,900 | 0,900 |
| jazz-hop | 6 | 30,0% | 30,0% | 0,883 | 0,883 |
| house | 5 | 30,0% | 30,0% | 0,820 | 0,820 |
| indie | 5 | 10,0% | 10,0% | 0,760 | 0,760 |
| nu-disco | 6 | 1,7% | 1,7% | 0,417 | 0,417 |
| **hip-hop** | **2** | **100,0%** | **70,0%** | **0,672** | **0,900** |
| **TOPLAM** | 30 | **25,7%** | **23,7%** | **0,748** | **0,763** |

Satır bazında: Jay-Z 100%→50% (uyum 0,44→0,80), Doja Cat 100%→90% (uyum 0,90→1,00). 28 seed `artistSource: "bucket"` — yani **kova listesi olduğu gibi korundu**, hiçbiri ölçülmedi değil (`olcumDisi: []`).

### KABUL sayılarına karşı dürüst durum

| KABUL | Sonuç |
|---|---|
| Nujabes → Drake/Kanye/Kendrick/Tyler/Metro **0**, slug `hip-hop` değil | ✅ test (fixture ayna yanıtları) |
| Nu-Disco → taban listesiyle aynı | ✅ test |
| Jay-Z → akraba kabul, «generic ama akraba» ayrı assert | ✅ test |
| hip-hop grubunda generic ≤ taban − 10 puan | ✅ 100% → 70% |
| nu-disco ve indie'de generic ≤ taban | ✅ (değişmedi) |
| **jazz-hop + downtempo'da generic ≤ taban − 10 puan** | ❌ **değişmedi** (30% → 30%) |
| **uyum ortalaması ≥ 0,90** | ❌ 0,763 |
| npm test / typecheck / lint | aşağıda |

## 4. Neden iki grup ve 0,90 eşiği bu kartta tutulamadı

RAPOR §4'teki kazancı üreten varyant (`filtre`, uyum 0,92) aday havuzuna **seed komşularını (Deezer related)** katıyordu; 30 seed'de komşu kanalı generic %7,3 ve jazz-hop seed'lerinde 0/10 generic. TÜR sütunu bugün o kanalı **çağırmıyor**: sütun `fetchGenreInfo(tür)` ile açılıyor ve çağıran `app.tsx`'teki `columnsSource().genre` yalnız tür adını geçiyor.

Bu kartta denenen ölçüm: yalnız ayna sayfalarıyla (ince sayfa + kova) downtempo grubu **kötüleşti** — 30% → 40% generic, uyum 0,90 → 0,87 (ölçüm: `qa/dna-284` ilk koşu, `BROAD_FROM = 0.2`). Bu yüzden yayınlanan eşik `0.5`: yalnız **tamamen generic** kova (100%) yeniden soruluyor; %30 generic'lik "geniş ama doğru" kovalar (downtempo, house) taban listesini koruyor. Yani regresyon yasağı (kural 3) sayısal KABUL'ün önüne geçti.

Kalan iş **tek bir tüketici değişikliği**: TÜR sütununun `genre(name)` çağrısına seed'i geçirmek (bugün `hostSeed()` çalan parçadan okuyor — Spotify artist genres'i ince tür vermezse ladder boş kalır) **ve** aynı sütuna Deezer komşularını katmak. İkisi de `src/app.tsx` + `src/flyout-columns.*` içinde ve o dosyalar 2.83 (`t_5eb84d30`) koşusunun sahipliğinde; kart bu yüzden onlara dokunmadı. Bu bağlanınca 0,90 uyum ve jazz-hop/downtempo −10 puan hedefleri ölçülebilir hâle gelir.

## 5. Kapılar

- `npx tsc --noEmit` — temiz
- `npx prettier --check` (değişen dosyalar) — temiz
- `npm test` seri (`--test-concurrency=1`) — **487/487 pass, 0 fail** (`qa/dna-284/tam-suite.log`)
- `npm run design-lint` — PASS, 0 ihlal

### Sözleşme değişikliği tablosu (mevcut testlerde beklenen değer değişti)

| test:satır | eski iddia | yeni iddia | dayanak |
|---|---|---|---|
| `genre-definition-quality`: «the cache revision changes…» | `revision === 7` / `en === 6` | `api.cacheRevision("tr"\|"en")` **ve** `> 7` / `> 6` | 2.84 cache revizyonu 8/7'ye çıktı (kova temsilcileri eski kayıtlarda kalmasın). Sabit sayı yerine kaynak okunuyor — 2.79'un dersi |
| `genre-info`: «a Turkish entry that fell back to English…», «an English fallback…», «a found Turkish definition is written…» | `stored.revision === 7`, fixture `revision: 7` | `api.cacheRevision("tr")` | aynı sebep |

Mutant kanıtı: revizyon geri 7'ye alınırsa «pre-2.84 kayıt yeniden yazılır» iddiası kırmızı (`> 7`), yani gevşetme yok — iddia daha güçlü.

