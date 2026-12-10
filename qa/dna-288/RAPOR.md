# DNA/288 — 2.88.0 «canlıda hâlâ Drake»: seed'in ince türü sanatçı kimliğinden

Kart: `t_4089d089`. Taban `f404fb9` (2.87.0), aday 2.88.0.

## 1. Kusur, ölçülmüş hâliyle

Jack'in canlı ölçümü (kurulu 2.87 dist, gerçek CDP tıklaması, Nujabes –
Another Reflection): TÜR sütunu **Drake, Kanye West, Kendrick Lamar, Tyler The
Creator, Metro Boomin** gösteriyordu. Kayıt `wtg:genre:v1:tr:hip-hop/rap`,
`artistSource: "bucket"`, `__wtgNeighborDebug.evidenceCount = 1`.

Sebep tek cümlede: **canlı istemcide parça sonucu yalnız kovayı verir.** Deezer
parça cevabı `["Hip-Hop/Rap"]` der, ince tür (`jazz rap`, `instrumental hip
hop`) hiç gelmez. `fineGenreCandidates(kova, seed.genres)` kovayı ve şemsiyeyi
eler → boş → sütun kova listesini çizer. 2.84/2.87 testleri `seedGenres` içine
elle ince tür yazdığı için **canlıda hiç üretilmeyen bir şekli** fixture'lıyordu.

## 2. İnce tür canlıda nereden gelir — ölçüm

| yol | canlıda var mı | istek | sonuç |
| --- | --- | --- | --- |
| parça sonucu (Deezer) | var | 0 | yalnız kova — ince tür YOK |
| çipler | var | 0 | aynı kovanın tekrarı |
| **(a) sanatçı MBID → MB `genres`+`tags`** | var (Spotify sanatçı id'si çalınan parçanın kendisinden) | **2** (URL ilişkisi → MBID, sonra sanatçı detayı) | `instrumental hip hop`, `jazz rap`, `boom bap`… |
| (b) Spotify `queryArtistOverview` | var | 1 (GraphQL) | yalnız ürün katmanında; `genre-info` ağ katmanı değil |
| (c) komşuların MB etiketleri | var | 0 (flyout zaten tutuyor) | karar/doğrulama için kullanıldı |

Seçim: **(a) + (c)**. Ürün `src/sources/genre-info.ts` içinde, kova geniş ve
parçadan ince tür gelmemişse sanatçı kimliğini çözer (Spotify URL ilişkisi;
yoksa **tek ve tam** ad eşleşmesi — Roosevelt Sykes ve Jungle Brothers
reddedilir), sanatçının `genres`+`tags` listesini okur, kova/şemsiye/pop-rock
etiketlerini ayıklar ve en fazla 4 ince tür üretir. İki okuma da önbellekte:
`wtg:mbid:*` (30 gün) ve `wtg:mbtags:*` (30 gün). Seed başına canlı maliyet
**≤2 istek**, ikinci açılışta **0**.

Kanıt (gerçek, yerel): `qa/dna-282/onbellek.json → mb:nujabes` (MusicBrainz'in
kendi etiket listesi) ve `qa/dna-282/ayna-ince.json` (aynı seed için ölçülen
sayfa `instrumental-hip-hop`, generic 0, sanatçı uyumu 1.00).

Sıra iki kurala bağlandı:

- **Aile süzgeci** (`orderSeedTags`): sanatçının etiketleri oy sayısına göre
  gelir; Jay-Z'de ilk sıra «pop rap» (Drake, Post Malone sayfası). Komşuların
  taşıdığı etiket öne alınır — aile, seed'in kendi ailesidir.
- **İki okuma = en çok oy alan + en özgül ad** (`mirrorFinePages`): yalnız ilk
  iki isim okunduğunda iki okuma da en geniş etiketlere gidiyordu. Şimdi ikinci
  okuma listenin *sonundaki* (en az oylu = en özgül) ada gider; eşitlikte sayfa
  komşuların adlarını içerdiği ölçüde öne alınır.

## 3. Test sözleşmesi düzeltmesi

| test:satır | eski seed şekli (2.84/2.87) | canlı seed şekli (2.88) |
| --- | --- | --- |
| `genre-representatives.test.mjs` «eski seed şekli (2.84/2.87 fixture — canlıda üretilmez)» | `Hip Hop, Jazz Rap, Downtempo, Trip Hop, Instrumental Hip Hop` | — (canlıda üretilmez; iddia korunur) |
| `…` «canlı şekilli seed (yalnız kova)» | — | `["Hip-Hop/Rap"]` + `seedArtist` + MB kimliği |
| `…` «canlı şekil: sanatçı etiketi önbellekten okunur» | — | aynı; ikinci açılışta 0 MB isteği |
| `…` «aynı adlı yabancı sanatçı kimlik sayılmaz» | — | `["Hip-Hop/Rap"]` + «Jungle» (Jungle Brothers reddedilir) |
| `…` «canlı şekil + aile» | — | `["Hip-Hop/Rap"]` + Jay-Z + komşu etiketleri |
| `genre-seed-wiring.test.mjs` «the TÜR column's genre call…» | `seedGenres: evidence.map…` | `seedArtistId` + `genreDebugCall` + `sourceNote` |

Born-red (taban `f404fb9`, `git archive f404fb9 src` + `WTG_SRC=…`):

```
✖ canlı şekilli seed (yalnız kova): … AssertionError: Drake must not be a representative
✖ canlı şekil: sanatçı etiketi önbellekten okunur … AssertionError: ilk açılış mb=0
✖ sanatçının etiketleri seed'in ailesiyle süzülür …
✖ canlı şekil + aile: ince sayfa komşuların doğruladığı sayfadır …
```

Adayda aynı dört test yeşil; canlı şekilli Nujabes satırında ilk beş
`A Tribe Called Quest / Nujabes / The Pharcyde / De La Soul / Digable Planets`
(instrumental hip hop sayfası ölçümde: MF DOOM, The Alchemist, Nujabes, J Dilla,
Flying Lotus) — Drake/Kanye/Kendrick/Tyler/Metro **0**.

## 4. Gerçek veri ölçümü — `olcum.json`

`qa/dna-288/olcum.mjs`: 30 seed, **canlı şekil** (`seedGenres = [kova]`),
komşular flyout'un Deezer related listesi (2.87 ile aynı geçiş), generic/uyum
tanımı `qa/dna-282/lib/olcum-paylas.mjs` ile aynı. Ürün `src/sources/genre-info.ts`
doğrudan çağrılır; `olcum.json` yazılır (`qa/dna-288/mb-onbellek.json` = 2.85
koşusunun kayıtlı MusicBrainz yanıtlarından tohumlanan, küçültülmüş gerçek
yanıt kümesi).

| kabul | taban | 2.87 | 2.88 | hedef | sonuç |
| --- | --- | --- | --- | --- | --- |
| jazz-hop generic | 0.300 | 0.117 | **0.117** | ≤ taban − 10 (0.200) | GEÇTİ |
| downtempo generic | 0.300 | 0.083 | **0.067** | ≤ taban − 10 (0.200) | GEÇTİ |
| hip-hop generic | 1.000 | 0.700 | **0.700** | ≤ 2.87 | GEÇTİ |
| nu-disco generic | 0.017 | 0.017 | **0.017** | ≤ taban | GEÇTİ |
| indie generic | 0.100 | 0.100 | **0.100** | ≤ taban | GEÇTİ |

Toplam: generic 0.257 → **0.157**, sanatçı uyumu 0.748 → **0.780**. 22/30 seed
sanatçı kimliğinden ince tür üretti; 13 seed kova listesinde kaldı (hepsi
«genel liste» etiketiyle, dürüst etiket).

## 5. Canlı şekli kaydetme

`window.__wtgGenreDebug` (app.tsx): son 5 `columnsSource().genre` çağrısının
`seedGenres`, `seedArtist`, `seedNeighbours` değerleri — kimlik/uri yok.
Jack canlıda `copy(JSON.stringify(window.__wtgGenreDebug, null, 1))` der,
`node qa/live-e2e/tur-debug.mjs --stdin` ile doğrular.

## 6. Temizlik

`qa/identity-285/mb-onbellek.json` (5.8 MB / 175 bin satır) ve
`probe*-sonuc.json` ham dökümleri `git rm` ile çıkarıldı, `.gitignore`'a
eklendi; `tablo.md`, `README.md`, `fixtures/` duruyor (testler yalnız onları
okur, `npm test` yeşil).
