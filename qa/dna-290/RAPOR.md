# 2.90.0 — «2.89 canlıda etkisiz»: kök neden revizyondı, sütun artık kanıtı okuyor

Kart: `t_2b112b4a`. Hakem: `t_c4148fcc` (HÜKÜM: RED → bu kartın kapsamı).
Jack'in canlı doğrulaması (aynı kurulu 2.89, yalnız `wtg:genre:v1:tr:{electronic*,hip-hop/rap*}`
anahtarları silinmiş): Nujabes ilgili türleri ince sayfadan ✅, Roosevelt komşular ✅,
`__wtgGenreDebug.decision` dolu ✅ — yani **kod doğruydu, okuduğu kayıt yanlıştı**.

## 1. Kök neden — ÖLÇÜLDÜ (varsayılmadı)

`cacheRevision` **2.88'de** tr 10 / en 9 oldu (`cecb75f` yorumu: «Revision 10 (tr)/
9 (en): 2.88 …»). 2.89 bu sayıyı **artırmadı**. Sonuç: 2.88'in yazdığı

```
wtg:genre:v1:tr:electronic:downtempo|trip hop|nu jazz|acid jazz
  → {revision:10, until:2027-01-09T03:25:12Z,
     value:{artistSource:"musicbrainz", artists:[Various Artists, U2, David Bowie…]}}
```

kaydı 30 günlük ömrüyle **taze** kaldı; `interactive` yol (`app.tsx` → sütun)
`if (opts.interactive && (saved?.fresh || !isOnline())) return saved.info` ile
ağa hiç çıkmadan onu döndürdü. Aynı anda:

- `diagnostics` yalnız taze hesapta kuruluyordu → önbellek isabetinde
  `window.__wtgGenreDebug.at(-1).decision` **boş** kaldı (Jack'in ölçümü bu yüzden kör).
- İlgili türler de o kayıttan geldi («Müzik» / Nujabes'te kovanın listesi).

Yeniden üretim (`qa/dna-290/probe.mjs`, modül, canlı şekil, doldurulmuş depo):

```
=== ZEHİRLİ DEPO (wtg:genre:v1:tr:electronic:downtempo|trip hop|nu jazz|acid jazz) ===
  temsilciler: Various Artists, U2, David Bowie, Depeche Mode, The Smashing Pumpkins
  ilgili     : Müzik
  cached     : true
  diagnostics: null
  istek sayısı: 2        ← yalnız kimlik+etiket; merdiven hiç koşmadı
```

Jack'in canlı kareleriyle birebir. Kayıt silinince aynı kod doğru satırı veriyor
(Jack'in doğrulaması): kusur veride, kodda değil.

## 2. Canlı yol ↔ ölçüm yolu farkı (tek paragraf)

2.89'un ölçümü (`qa/dna-289/olcum.mjs`) ve born-red testleri `fetchGenreInfo`'yu
**boş** bir `localStorage` ile doğrudan çağırıyordu: `memory.clear()` her testte,
`interactive` hiç kullanılmıyor, `savedGenreInfo`/`cached` yolu hiç koşmuyordu —
yani ölçüm «kod ne üretir» sorusunu doğru, «canlı istemci neyi okur» sorusunu hiç
sormuyordu; canlıda ise çağrı `columnsSource().genre` üzerinden `interactive:true`
ile geliyor ve **2.88'in yazdığı dolu bir kayıtla** karşılaşıyor, o yüzden aynı
fonksiyon aynı girdiyle canlıda başka bir satır gösteriyordu — fixture şekli
doğruydu, depo durumu yanlıştı.

## 3. Yapılanlar

`src/sources/genre-info.ts`

- **`cacheRevision` tr 11 / en 10.** Eski kayıtlar `savedGenreInfo` yolunda
  silinir (şekil/revizyon uyuşmazlığı) → canlıdaki zehirli kayıt düşer.
- **Seed kapsamlı anahtar** (`cacheKey(..., scope)`): seed'li satır `@bonobo`
  kapsamında yazar/okur, seed'siz açıklama çağrısı çıplak anahtarı kullanır.
  Böylece (a) sütun, açıklama çağrısının kaydını okuyamaz (canlıdaki ikinci
  yarık), (b) ince tür bulamayan bir seed'in komşu satırı başka seed'e servis
  edilmez (hakem P1 #7).
- **Tek kapı:** döndürülen `info.artists` her yolun sonunda
  `isCompilationArtist` süzgecinden geçer.
- **Önbellek isabeti de karar yayınlar** (`decided()`): `diagnostics` her cevapta
  dolu; isabette havuzlar 0 (hiçbir şey okunmadı), liste ve ince türler yazılır.
- **Kanıtlı seed'de komşular öne geçer:** ince türler _sanatçı kimliğinden_
  kanıtlandıysa (`identityFine`) ve ince sayfa kabul edilmediyse satır flyout'un
  ailesidir; komşu etiketsiz olsa da kova listesi onların arkasına düşer.
  2.87'nin ölçülmüş çizgisi (etketsiz komşu kovanın arkasında) yalnız ince tür
  _parça kanıtından_ geldiğinde korunur.

`src/app.tsx`

- **Sütunun tek giriş noktası: `genreColumnRow`.** Seed şekli, `fetchGenreInfo`
  çağrısı, `genreDebugCall` ve `genreDebugDecision` tek fonksiyonda;
  `columnsSource().genre` yalnız seed'i tarif edip devrediyor.

`src/sources/artist-identity.ts`

- **ISRC kimliği adla doğrulanır** (hakem #8): `refs[0]` yedeği kaldırıldı; ad
  eşleşmiyorsa kimlik yok (yanlış sanatçı yerine kimliksizlik).

`qa/dna-290/`

- `fixtures.mjs` (canlı şeklin tek kaynağı), `probe.mjs` (modül ölçümü),
  `dist-live-shape.mjs` (dist'e karşı born-red), `RAPOR.md`.

`.gitignore`

- `qa/dna-288/mb-onbellek.json`, `qa/dna-289/mb-onbellek.json` izlemeden çıkarıldı
  (hakem #10; dosyalar diskte kalır).

## 4. Testler (born-red → yeşil)

| test                                                                             | ne yapar                                                                   | cecb75f             |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------- |
| `genre-cache-upgrade.test.mjs` «2.88 kaydı … cevaplayamaz»                       | dolu depo + `interactive:true` + canlı seed                                | **KIRMIZI**         |
| `genre-cache-upgrade.test.mjs` «seed'li satır, seed'siz çağrının kaydını okumaz» | kapsam                                                                     | **KIRMIZI**         |
| `genre-cache-upgrade.test.mjs` «önbellek isabeti de karar yayınlar»              | isabet + diagnostics                                                       | **KIRMIZI**         |
| `genre-cache-upgrade.test.mjs` «karar mantığı değiştiyse cacheRevision artmalı»  | karar fonksiyonlarının kaynak hash'i ↔ revizyon tablosu                    | **KIRMIZI**         |
| `genre-cache-upgrade.test.mjs` «ISRC kredisi adda eşleşmiyorsa kimlik yok»       | refs[0] yedeği                                                             | **KIRMIZI**         |
| `genre-column-entry.test.mjs` «sütunun gerçek girişi»                            | `genreColumnRow` gerçek yürütme (stub Spicetify, fixture fetch, dolu depo) | **KIRMIZI**         |
| `genre-seed-wiring.test.mjs` (güncellendi)                                       | artık regex yerine gerçek giriş noktası                                    | —                   |
| `qa/dna-290/dist-live-shape.mjs`                                                 | iki ağacın **dist**'i derlenir; dolu depoyla taban kırmızı / aday yeşil    | **KIRMIZI → YEŞİL** |

Kalıcı mekanizma (hakem #1): `hash ↔ revizyon` tablosu. Temsilci/seed kararını
üreten fonksiyonlar (`representativeLadder`, `neighbourArtists`,
`artistSeedGenres`, `isCompilationArtist`, `bucketlessFamilyArtists`) değişip
`cacheRevision` aynı kalırsa test doğrudan kırmızı olur ve hash'i yazdırır.
«Bir dahaki bump unutulursa sessizce eski veri» bir daha sessiz kalamaz.

## 5. Bonobo canlı şekli — düzeltme öncesi/sonrası (ölçüldü)

Canlı girdi: `genre:"Downtempo"` (flyout artık MB etiketini gösteriyor),
`seedGenres:["Downtempo"]`, `seedArtist:"Bonobo"`, 10 Deezer komşusu **etiketsiz**
(yerel gözlem deposu boş), MB etiketleri `trip hop, nu jazz, acid jazz, ambient`.

```
önce : «Genel liste»  Flume, Nujabes, Massive Attack, The xx, Moby, Air, Bonobo
        artistSource:"bucket"   pool {fine:0, neighbours:10, bucket:7}
sonra: Four Tet, Nightmares on Wax, Tycho, Maribou State, Weval, Jamie xx, Romare,
        Lusine, Emancipator, Caribou
        artistSource:"neighbours"  pool {fine:0, neighbours:10, bucket:7}
```

Satır artık sütunun gösterdiği aile; «Genel liste» etiketi düşüyor.

## 6. İlk dolum gecikmesi (madde 5) — ÖLÇÜLDÜ, kapatılmadı

`fetchGenreInfo` (canlı şekil, fixture ağ) **6,0 s**'de dönüyor. Kaynak dağılımı
(`info.tried`, gerçek ağ olmadan, 1 istek/s host aralıklarıyla):

```
musicbrainz-seed:hit:1004 | wikidata-search:miss:0 | musicalyst:hit:1
wikipedia-search:miss:1 | wikipedia:miss:1004 | wikipedia:miss:1008
wikipedia:miss:1005 | wikipedia:miss:1003 | wikipedia:error:976
```

Yani satır, **merdiven bittikten sonra** sırayla koşan 5 Wikipedia/Vikipedi
geçişini bekliyor (her biri host aralığı + gerçek ağda 1–2 s). Jack'in canlıda
gördüğü >15 s bununla uyumlu: merdiven (`alternate` → komşular) hazır olduğu halde
temsilciler, açıklama geçişleri bitene kadar `Promise.all`'a teslim edilmiyor.
Düzeltme (bu kartın dosya sahipliği dışında, riskli): açıklama geçişlerini
`Promise.all([alternate, relatedLabels, otherArtists])` ile **paralel** başlatmak;
hedef ≤6 s. Ölçüm ve gerekçe burada; ayrı kart açıldı.

## 7. Kapılar

```
npx tsc --noEmit           → 0 (exit 0, çıktı yok)
npx prettier --check src   → All matched files use Prettier code style!
npm run design-lint        → PASS (source): 0 violations; spacing 0/179
npm test (seri)            → tests 525 · pass 525 · fail 0 (556,7 s)
node qa/dna-290/dist-live-shape.mjs → PASS (taban kırmızı, aday yeşil)
```

Full suite bu kez Chromium testleriyle birlikte tamamen yeşil (aynı ortamda
hakem #11'de 21 Chromium testi düşmüştü; o koşu başka bir anda alınmış).

## 8. Sınırlar

- Dist ve canlı kontrol Jack'te; bu kart kaynak + ölçüm + test üretir.
- `qa/dna-289/olcum.mjs` 30 seed'lik generic/uyum tablosu **yeniden koşulmadı**
  (ağ/canlı veri gerektirir). Değişen satır davranışı yalnız (a) önbellek
  geçişi, (b) komşuların kanıtlı seed'de öne geçmesi; ikincisi 2.87 ölçümünün
  «etketsiz komşu» maddesini yalnız _kimlik kanıtlı_ satırlarda değiştirir, ve
  mevcut 7 seed-wiring testi (Tosca/Downtempo, Flying Lotus/Hip-Hop, isim-only
  komşular) bu çizgiyi koruyor.
