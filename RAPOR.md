# 2.60.0 — Yayın hazırlığı (yerel aday)

**HÜKÜM: YAYIN ADAYI HAZIR (yalnız yerel) — `git push`, tag ve `gh release` Jack'te.** Ürün kodu değişmedi; sürüm, `README`, `CHANGELOG`, vitrin kareleri ve sosyal kart 2.59 flyout'una göre güncellendi. Kareler ürünün kendi `dist`'inden, 1280 CSS px / `deviceScaleFactor: 2` ile başsız Chromium'da alındı (`qa/showcase-260/`).

- **Sürüm:** `package.json` / `package-lock.json` **2.60.0**; `CHANGELOG.md` 2.60.0 bölümü + bilinen sapma satırı; `README.md` 2.60.0 ve yeni ekran görüntüleri.
- **Dist:** `68ff6fa1aa57eb39a8eca5e9704507eb29fdba1213bd28a8c4787a4ca7ea7339` — **234224 B**. İki ardışık `build-local` bayt-eş (aynı SHA).
- **2.59 ile fark:** yayın tabanı `9e46548f…` (2.59.0) ile `cmp -l` yalnız **2 bayt** fark veriyor (offset 123528–123529): sürüm sabiti `"2.59.0" → "2.60.0"` (`var jr=`). Ürün baytları aynı.
- **Kapılar:** `npm test` **334/334**, `typecheck` 0, `lint` temiz, `design-lint` 0 ihlal (8 gerekçeli izin), `scripts/generic-veri-tara.py` 69 dosya 0 eşleşme.
- **CI beklentisi:** `ci.yml` iki iş — *Typecheck* (typecheck + lint + design-lint) ve *dist/ in sync with source* (build + örnek-veri taraması + `git diff --exit-code -- dist/`). Beklenen **2/2**.
- **Bilinen sapma:** komşu satırları **30 px** (hedef 28); tür listesi satırı 26 px.

## 2.62.0 — veri katmanı: tanım kimliği, «neden bu parça», yükleme durumu, playIntent (yerel aday)

**HÜKÜM: VERİ KATMANI HAZIR (yalnız yerel) — kurulum, `git push`, tag yok.** Taban `43114f7`; rapor F02/F04/N24 + canlı tanım kusuru. Paralel kart 2.61 rafın **çizimini** aynı ağaçta yazıyor: bu kartın `src/shelf.ts` katkısı yalnız `ShelfTrack`/`ShelfModel` tip alanlarıdır, çizim veya ölçü iddiası yoktur.

### 1. Yanlış tür tanımı — kök neden ve düzeltme

**Kök neden (alias + yönlendirme, ölçüldü):** canlı çip adı `Hip-Hop/Rap` bir iTunes kovasıdır. `wbsearchentities&search=Hip-Hop/Rap` tek aday döndürür: **Q2529400 "urban contemporary"**, `match: {type: "alias", text: "hip hop/rap"}`. Öğenin `P31` listesinde **Q188451** (music genre) olduğu için eski kod öğeyi kabul ediyor, `trwiki` sitelink'i **"Urban contemporary"** sayfasına gidiyor ve tanım oradan çiziliyordu: *"Urban contemporary, bir müzik radyo formatıdır…"*. Yani kusur eşanlamlı eşleşmesi (Wikidata alias) + Wikipedia yönlendirmesiydi; iTunes/Deezer kategori adı yalnızca tetikleyiciydi.

**Düzeltme (`src/sources/genre-info.ts`):**

- Öğe kimliği etiketle doğrulanır: `P31 ∋ Q188451` **ve** öğenin kendi etiketi bu türün adıyla aynı olmalı (`labels.en` → `labels.tr`); başka bir türün alias'ı artık öğeyi kabul ettirmiyor. Eşleşme ad **bütünüyle** karşılaştırılır (`R&B/Soul` gibi kovalarda `/` ve `,` parçaları da tür adı sayılır; `R&B` → `Rhythm and blues` kısaltması kaynak verisinden doğrulanmış tek küçük tabloda).
- Öğe yoksa sayfa başlığı kuralı: başlık, tür adının **tam kelime dizisi** olarak içinde geçmeli (her iki yön). `Hip-Hop/Rap → Hip-hop` geçer; `… → Urban contemporary` geçmez. Yönlendirme başka türe gidiyorsa **tanım çizilmez**.
- Tanım yalnız türün kendi sayfasından gelir; `descUrl`/`descSource` her satırda yazılı.
- Önbellek revizyonu **5/4** (eski yanlış tanım 30 gün boyunca servis edilmesin).

**30 tür tablosu:** `qa/data-262/tanim-tablosu.md` (30 satır, kaynak URL'li; üretici `qa/data-262/genre-definitions.mjs`, gerçek Wikipedia/Wikidata/Musicalyst yanıtları). Sayım: **tamam 28, yönlendirme 2, yok 0**; 3 satır 429 sonrası yeniden denendi. Taban ölçümü (`qa/data-262/taban-30.json`): aynı 30 türde tanım yalnız **6** tanesinde vardı ve **ikisi yanlış türdendi** (`Hip-Hop/Rap → Urban contemporary`, `Dance → Elektronik dans müziği`/EDM). Adayda yanlış tür tanımı **0**.

**Doğum-kırmızısı kanıtı (`qa/data-262/born-red.mjs`, çıkış 0 = kanıt tuttu):**

```
taban 43114f7 — Hip-Hop/Rap: KIRMIZI (urban contemporary döndü) — title=Urban contemporary
aday (çalışma ağacı) — Hip-Hop/Rap: YEŞİL (tanım yok) — title=null
taban 43114f7 — elle skip: KIRMIZI (shelf-signals yok, test koşamaz)
aday — elle skip: YEŞİL (manual=manual, own=own)
```

Kalıcı testler: `genre-info.test.mjs` — *"Hip-Hop/Rap never borrows another genre's definition through an alias"*, *"…takes hip-hop's own page…"*, *"genre identity is decided by the whole name…"*.

### 2. «Neden bu parça» etiketi (F04/N02)

`src/sources/family-evidence.ts :: familyReasonLabel` satırın **kendi** kanıtını Türkçe/İngilizce kısa etikete çevirir: `Aynı albüm`, `Aynı plak şirketi` (şirket bağı, ses benzerliği değil), `Ortak ince tür · MB` (yalnız MusicBrainz), `Benzer sanatçı · Spotify` / `· Deezer` (yalnız o sağlayıcı), `Geniş tür eşleşmesi`. `seed` satırı ve kaynağı bilinmeyen kombinasyon **etiket almaz** (uydurma yok). `src/app.tsx` komşu satırlarını artık `reason` alanıyla doldurur; `ShelfTrack.reason?: string` tipi eklendi (çizim 2.61'in).

`qa/data-262/reasons.json` — 20 parçalık fikstür, her satırın reason+source'u: `unknown: 2` (1 `seed` satırı + 1 desteklenmeyen `fine/Last.fm` kombinasyonu). Dağılım: `Benzer sanatçı · Spotify` 6, `Benzer sanatçı · Deezer` 3, `Ortak ince tür · MB` 3, `Geniş tür eşleşmesi` 2, `Aynı albüm` 2, `Aynı plak şirketi` 2. Testler: `family-evidence.test.mjs` (etiket kanıtı aşmıyor / kanıt yoksa sessiz).

### 3. Yükleme durumu (N24) ve seed nesli

`src/sources/shelf-signals.ts` (yeni, veri katmanı):

- `shelfStatus({inFlight, offline, stale, failedSources})` → `{loading, partial}`. `loading` yalnız istek uçuştayken; `partial` en az bir kaynak düştüğünde / çevrimdışı / eski kayıttan boyandığında. Model alanları `src/app.tsx` model doldurmada geçirilir (`ShelfModel.loading/partial`, çizim 2.61'in); `partial` sağlık halkasından (`sourceStatus`) beslenir, öneri kalitesi iddiası değildir.
- `nextSeed(uri)` / `isLiveSeed(seed, playing)` — **generation id**: komşu isteği hangi seed nesline aitse onunla etiketlenir; seed değiştikten sonra gelen cevap yeni parçanın listesi diye gösterilmez (`neighborTracks` içinde kontrol).

### 4. playIntent (F02)

`beginPlay(uri)` → `{uri, id, at}`; `resolvePlay(intent, incoming, now, 5000ms)` → `own` yalnız **aynı URI + pencere içi + en yeni işlem**; elle skip, cihaz değişimi veya pencere dışı olay `manual` döner ve intent tüketilir. `src/app.tsx` rafın kendi `play` eyleminde intent kaydeder, track değişiminde çözer ve sonucu `data-play-intent` olarak işaretler (native QA/yarış testi için; kullanıcıya metin iddiası yok).

Dürüst sınır: rafın içindeki 5 sn'lik `stay` penceresi (`shelf.ts`, `startedAt`) bu ağaçta **ölü koddur** — `startedAt` hiçbir yerde atanmıyor (`grep startedAt` yalnız tanım ve okuma). Yani "elle skip'i kendi eylemi sanma" riski hâlihazırda gerçekleşemez; niyet kontrolü tek doğruluk kaynağıdır ve çizim kartı (2.61) `stay` dalını bu kararla değiştirebilir. Bu kart `src/shelf.ts` çizim/akış satırlarına dokunmadı.

Test: `shelf-signals.test.mjs` — 6 test; **elle skip senaryosu** tabanda kırmızı (modül yok), adayda yeşil.

### 5. Kapılar

| Kapı | Sonuç |
|---|---|
| `npm test` | **342/348** — kalan 6: 5'i paralel kart 2.61'in aynı ağaçtaki raf yeniden yazımı (metinler `Radyo`→`Parça radyosu`, `Keşfet`→`Tür kartı`, iskelet satırları ve devre dışı `Komşular` düğmesi; `shelf-state.test.mjs` + `qa/flyout-259.mjs` beklentileri henüz güncellenmedi), 1'i tabanda da kırmızı olan `bar-layout K2` başsız yerleşim kontrolü. Bu kartın dosyalarındaki testlerin tamamı yeşil. |
| `npm run typecheck` | 0 |
| `npm run lint` (prettier) | temiz |
| `npm run build-local` | başarılı (`dist/whatsThatGenre-plus.js`) |
| `python3 scripts/generic-veri-tara.py` | 71 dosya, **0** eşleşme |

Not: `src/__tests__/wtg-now-playing-dom.test.mjs` fikstürü önbellek kaydını sabit revizyonla yazıyordu (`4/3`); revizyon 5/4 olduğu için o **fikstür sabiti** güncellendi — hiçbir iddia değişmedi.

### Dosyalar

`src/sources/genre-info.ts`, `src/sources/family-evidence.ts`, `src/sources/shelf-signals.ts` (yeni), `src/app.tsx` (yalnız model doldurma + playIntent kaydı), `src/shelf.ts` (yalnız `ShelfTrack.reason`, `ShelfModel.loading/partial`), testler (`genre-info`, `family-evidence`, `wtg-now-playing-dom` fikstürü, yeni `shelf-signals`), `qa/data-262/*` (tanim-tablosu.md, tanim-tablosu.json, taban-30.json, reasons.json, üretici script'ler).

---

## Vitrin kareleri (`qa/showcase-260/`, aynı baytlar `docs/screens/` altında)

| Dosya | Piksel (2×) | Bayt | SHA-256 (ilk 16) | İçerik |
|---|---|---|---|---|
| `01-flyout-capsule.png` | 840×360 | 17113 | `a4bcb79e76f150a7` | Kapsül (S1, 228.4×32, sol 16) çubuğun 8 px üstünde |
| `02-flyout-open.png` | 1120×912 | 71475 | `44f6a1876d4e07f8` | S2 360×296: tanım, üç eylem, 4 komşu, `Tümünü aç` |
| `03-flyout-wide.png` | 1520×912 | 88872 | `5d063b9529a06ed0` | S3 560×292: sol TÜRLER (176 px, Dance seçili), 5 komşu |
| `04-genre-card.png` | 2464×1000 | 300698 | `9adc91a2ab7744eb` | Tür kartı modalı, S2'nin `Tümünü aç` bağından |
| `docs/social-preview.png` | 1280×640 | 63162 | `0c9627dd5611f32a` | Yeni S2 karesinden sosyal kart |

Üretim sırasında doğrulanan ölçüler (`qa/showcase-260/showcase.json`): kapsül ≤240 px / sol 16, S2 360, S3 560 ve sol 16, S3 kolonları 176+358, flyout altı kapsül üstünden 8 px yukarıda, panel altı çubuk üstünden 8 px yukarıda, yatay taşma 0. Kare üretimi sırasında fikstürde iki düzeltme yapıldı: yeni `wide` senaryosu (gerçek sanatçı adları + altı tür) ve Wikipedia taklidinin House dışındaki başlıklarda 404 dönmesi (tür kartına yabancı tanım sızmasın).

Eski dosyalar (`01-shelf-collapsed`, `02-shelf-open`, `03-genre-card`, `04-artist-panel`) silindi; `README.md` ve `docs/screens/README.md` yeni adlara bağlandı ve yerel dosya varlığı doğrulandı. Galeri URL'lerinin 200 dönmesi push sonrası Jack'in adımı.

## Commit adayı

Yerel commit hazır — `2.60.0: publish the compact flyout release — version, README, showcase frames` (push edilmedi; `origin/main` 1 commit geride). SHA: `git log -1 --format=%h`.

---

# 2.59.0 — Alt çapa kompakt flyout

**HÜKÜM: YEREL ADAY HAZIR — kurulum yapılmadı, canlı Spotify ölçülmedi.** Raf, oynatma çubuğunun üstünde açılan kompakt bir overlay oldu: tam genişlik bant ve sayfayı aşağı itme kalktı. Ölçüm başsız Chromium'da, ürünün kendi `dist`'i üzerinden yapıldı (`qa/flyout-259/`).

- Taban: `eba65f2` (2.58.0, yayın rafı) · Aday: bu ağaç, `dist` `9e46548f…` (iki derleme bayt-eş).
- Çapa: sol **16 px**, panelin alt kenarı `bar.top − 8` (**−8 ±0** ölçüldü, dört genişlikte de).
- S1 kapsül **≤240** (ölçülen 213.5–235.5), S2 **360±0**, S3 **560±0**, sağ ölü kolon **13 px** (≤24).
- Çubukla kesişim **0 px²** (12 hücre + 15 kalite varyantı × 2 çubuk yüksekliği).

## Ölçülen yerleşim (`qa/flyout-259/rects.json`)

`panel` = çapalı overlay (`.wtg-shelf`), `kapsül` = S1, `flyout` = S2/S3. Tüm değerler px.

| Genişlik | Durum | Flyout | Kapsül | panel.bottom − bar.top | bar ∩ panel (px²) | sağ boşluk | komşu satırı | kolon |
|---|---|---|---|---|---|---|---|---|
| 900 | collapsed | — | 235.5×32 | −8 | 0 | — | — | — |
| 900 | open | 360×296 | 213.5×32 | −8 | 0 | 13 | 4 | 0 |
| 900 | deep | 560×292 | 213.5×32 | −8 | 0 | 13 | 5 | 2 |
| 1100 | collapsed | — | 235.5×32 | −8 | 0 | — | — | — |
| 1100 | open | 360×296 | 213.5×32 | −8 | 0 | 13 | 4 | 0 |
| 1100 | deep | 560×292 | 213.5×32 | −8 | 0 | 13 | 5 | 2 |
| 1280 | collapsed | — | 235.5×32 | −8 | 0 | — | — | — |
| 1280 | open | 360×296 | 213.5×32 | −8 | 0 | 13 | 4 | 0 |
| 1280 | deep | 560×292 | 213.5×32 | −8 | 0 | 13 | 5 | 2 |
| 1440 | collapsed | — | 235.5×32 | −8 | 0 | — | — | — |
| 1440 | open | 360×296 | 213.5×32 | −8 | 0 | 13 | 4 | 0 |
| 1440 | deep | 560×292 | 213.5×32 | −8 | 0 | 13 | 5 | 2 |

S2'nin 296 px'i: 292 tasarım + iki satır tanım (32 px) ve 1 px kenar ×2; tanım tek satıra düşerse panel 280'e iner (tasarım aralığı "~292").

### 800 px daralma + uzun tür adı (`rects-narrow.json`)

| Durum | Flyout | Kapsül | panel.bottom − bar.top | bar ∩ panel | sağ boşluk | kolon |
|---|---|---|---|---|---|---|
| 800 collapsed | — | 235.5×32 | −8 | 0 | — | — |
| 800 open | 360×296 | 213.5×32 | −8 | 0 | 13 | 0 |
| 800 deep | 360×292 | 213.5×32 | −8 | 0 | 13 | **1** |
| long 1280 collapsed | — | 211.9×32 | −8 | 0 | — | — |
| long 1280 open | 360×292 | 189.9×32 | −8 | 0 | 13 | 0 |
| long 1280 deep | 560×292 | 189.9×32 | −8 | 0 | 13 | 2 |

800 px'te S3 iki kolon yerine tek kolona iner, detay kolonu gizlenir (`columns: 1`). Uzun adda ("Progressive Psychedelic Trance") tür hapı 88 px'te üç noktalanır; satır taşıyorsa kaynak mikro düşer, kapsül 211.9 px'te kalır.

## Aralıklar (`gaps.json`)

| Ölçü | Değer | Nerede |
|---|---|---|
| kapsül → flyout | 8 | kök `gap` |
| panel iç boşluğu | 12 | `.wtg-shelf-open` / `.wtg-shelf-deep` padding |
| başlık satırı | 6 | `.wtg-shelf-head` gap |
| düğme arası | 8 | `.wtg-shelf-acts` gap |
| bölüm arası | 10 | `.wtg-shelf-rule` margin |
| satır yüksekliği | 30 | `.wtg-shelf-row` height |

## Doğum-kırmızısı ve mutant (`qa/flyout-259-born-red.mjs`)

| Koşu | Sonuç |
|---|---|
| Taban `eba65f2` dist'i, `S2 genişlik ≤ 380` | **KIRMIZI** — `S2 width 1280 > 380` |
| Aday dist, aynı test | **YEŞİL** — `S2 width 360 ≤ 380` |
| Mutant: `.wtg-shelf-open { width: 100vw }` (kaynak kopyası derlendi) | **KIRMIZI** — `S2 width 1280 > 380` |

Aynı tam genişlik mutantı `layout` hücrelerinde `360±2` ve `panel.bottom == bar.top − 8` iddialarını da düşürür (ölçüm aynı).

## Kapılar

| Kapı | Komut | Sonuç |
|---|---|---|
| Test | `npm test` | **334/334**, 0 fail (taban 332; raf testleri flyout sözleşmesine taşındı, silme yok) |
| Tip | `npm run typecheck` | çıkış 0 |
| Biçim | `npm run lint` | Prettier temiz |
| Tasarım | `npm run design-lint` | 0 ihlal · 8 izinli (6/10 px aralık izinleri gerekçeli) |
| Derleme | `npm run build-local` ×2 | aynı SHA-256 `9e46548f…` |
| Generic veri | `python3 scripts/generic-veri-tara.py` | 69 dosya, 0 eşleşme |
| Flyout sözleşmesi | `WTG_QA_SHELF=1 WTG_QA_FLYOUT=1 WTG_QA_SHELF_CASES=layout node qa/discovery-headless.mjs qa/flyout-259` | 12 hücre + 6 ek hücre geçti |
| Kareler | aynı komut `WTG_QA_FLYOUT_WRITE=1` | 12 + 6 PNG + `rects*.json` + `gaps.json` |

Chromium vakaları: `state` (kayıt/pin/Esc merdiveni/dış tıklama), `keyboard` (Tab sırası + kırmızı 2 px halka), `data` (S2/S3 gerçek veri, boş katalog), `native` (15 varyant × 72/64 px çubuk).

## Sözleşme göçü (silinen test yok)

| Eski test / sözleşme | 2.59 karşılığı | Neden |
|---|---|---|
| `shelf height 32/168/340`, "sits directly under the top bar" | `panel.bottom == bar.top − 8`, kapsül 32, flyout 360/560 | Raf artık akışta değil, overlay |
| "the shell row grew, main/library/side pushed below the shelf" | kabuk parçalarıyla kesişim iddiası kalktı; `native` vakası sayfanın itilmediğini ölçer | Overlay tanım gereği itmez |
| "shelf is `position: static`, in flow" | `position: fixed`, sol 16 px | Aynı |
| S2 üç komşu satırı, 3 sütunlu S3 | S2 **4**, S3 **5** satır; S3 iki kolon (176 + kalan) | Kart ölçüsü |
| `.wtg-shelf-src` ("Kaynak · Discogs") | kapsüldeki sağlayıcı mikro (`DEEZER`) | Kart S2'de kaynak satırı istemiyor; kaynak kapsülde |
| S3 detay kolonu (`.wtg-shelf-det`, `.wtg-shelf-primary`, `.wtg-shelf-big`, kuyruk düğmesi) | Satır tıklaması çalar; kuyruk yalnız kapak menüsünde | Kart S3'te detay kolonu tanımlamıyor |
| "wide strip caps at two genres (+4)" | kapsül **bir** tür hapı taşır (`+5`) | 240 px sınırı |
| `root.parentElement === host` (grid öğesi) | `root.parentElement === body` (overlay) | Aynı |
| pin kapsüldeydi | pin flyout başlığında | Kapsül ≤240 px |
| `paintSourceMark(badge, compact)` | üçüncü mod `"provider"` (sağlayıcı adı) | Kapsülde tam etiket sığmıyor |

## Bilinçli sapmalar (kart metninden)

1. **Satır adı 13/18 değil 13/16.** 13/18 + sanatçı 11/14 = 32 px metin; 4 satır × 32 = 128 px, 292 px panele iki satır tanımla sığmıyor (302 px). 30 px satır + 13/16 bunu 296 px'e oturtuyor; sanatçı ve süre kart değerlerinde (11/14, 11/16).
2. **Tek dış gölge kullanılmadı.** `design-lint` `box-shadow` kuralı gölgeyi tümüyle yasaklıyor (0 ihlal şartı); ayrım `#141414` zemin + 1 px `rgba(255,255,255,.08)` kenarla sağlanıyor.
3. **`+N` sayacı kapsülde çizilmiyor.** 240 px'te yeri yok; gizli türlere erişim S3'ün tür listesidir. Sayaç DOM'da ve `+N` popover'ı çalışır durumda (testleri korundu).
4. **Uzun tür adında kaynak mikro düşer** (kapsül 189.9 px'e iner); sığma kararı `scrollWidth > clientWidth` ile veriliyor ve ilk yerleşimden sonra bir kare içinde yeniden ölçülüyor.
5. **Hap iç boşluğu 6 px** (4 px ızgara dışı): 8 px ile sağlayıcı sözcüğünün son harfi kırpılıyordu ("DEEZE"). İzin `qa/design-lint.mjs` içinde gerekçeli.

## Dosyalar

- Ürün: `src/shelf.ts` (overlay + üç durum), `src/shelf.scss` (kapsül/flyout), `src/app.tsx` (tek tür hapı, sağlayıcı mikro, `scrollWidth` sığma + bir karelik yeniden ölçüm), `src/source-mark.ts` (`"provider"` modu).
- QA: `qa/flyout-259.mjs` (ölçüm + beş vaka), `qa/flyout-259-born-red.mjs` (doğum-kırmızısı + mutant), `qa/design-lint.mjs` (2.59 aralık izinleri), `qa/discovery-headless.mjs` (`WTG_QA_FLYOUT`).
- Test: `src/__tests__/shelf-state.test.mjs`, `src/__tests__/anchor-resize-regression.test.mjs`, `src/__tests__/wtg-now-playing-dom.test.mjs`, `src/__tests__/shelf-harness.mjs`.
- Kanıt: `qa/flyout-259/` (18 PNG + `rects.json` + `rects-narrow.json` + `gaps.json`).
- Sürüm: `package.json` 2.59.0, `CHANGELOG.md`, `README.md`, `dist/whatsThatGenre-plus.js` (`9e46548f…`).

---

# 2.58.0 — Yayın + vitrin tazeleme (raf)

**HÜKÜM: KALDI — yayın kapısı insan onayı bekliyor.** Yerel hazırlık ve tüm kapılar geçti; `main`'e push ve GitHub Release iki ayrı koşuda da Hermes onay kapısına takıldı (`approvals.single_query_mode` ayarlı değil; `git push origin main` ve `gh release create` "single-query mode" gerekçesiyle reddedildi; politika "başka yoldan tekrar denemeyin, kullanıcıya bırakın" diyor). Tag ve `release/v2.58.0` dalı uzakta; sıra `main` fast-forward'ında. Kalan iş **iki komut** (aşağıda).

## Bu koşuda (attempt 2) yeniden doğrulandı

| Kapı | Komut | Sonuç |
|---|---|---|
| Test | `npm test` | **332/332**, 0 fail, 0 skip |
| Tip | `npm run typecheck` | çıkış 0 |
| Biçim | `npm run lint` | Prettier temiz |
| Tasarım | `npm run design-lint` | 0 ihlal · 162 bildirim · 7 izinli |
| Dist kaynaktan | `npx spicetify-creator --out=_tmp/dist-verify2 --minify` | `86d0d829…` = `dist/` = `HEAD:dist` (üçü aynı SHA-256) |
| Kareler | `WTG_QA_SHOWCASE=1 node qa/discovery-headless.mjs qa/showcase-258-rerun` | `01/02/04` **bayt-eş**, `03` yalnız raster gürültüsü (JSON metrikleri aynı: 8 sanatçı, 5 liste, 0 medya) |
| Sosyal kart | `node qa/showcase-social.mjs` | `85d7e1df…` **bayt-eş** |

Uzak teyit (salt okuma): `raw@v2.58.0` = `cdn@v2.58.0` = `86d0d829…` ✅ · `raw@main` = `49d3bf03…` (2.36, eski) ⏳ · `gh api repos/…/releases/tags/v2.58.0` → **404** (Release yok) · kare URL'leri `@v2.58.0` yolunda **200**, `main` yolunda **404**. Son başarılı CI koşusu `f934bc2` (2.36) içindir; `eba65f2` için CI henüz yok (main'e push'tan sonra tetiklenir).

## Durum

| Adım | Durum |
|---|---|
| `package.json` 2.58.0, README sürüm satırı 2.58.0 | ✅ |
| CHANGELOG 2.37–2.58 özeti (2.37–2.54 konsolide, 2.55, 2.56, 2.58) | ✅ |
| `npm test` 332/332, `typecheck`, `lint`, `design-lint` | ✅ |
| `dist/` kaynaktan bayt-eş (`npm run build-local` iki koşu aynı SHA) | ✅ `86d0d829…` |
| Dört vitrin karesi + sosyal kart (başsız, 1280 px, DSF 2) | ✅ |
| Tag `v2.58.0` (annotated, `eba65f2`) | ✅ uzakta |
| `main` fast-forward push | ⛔ onay kapısı |
| GitHub Release + dist asset | ⛔ onay kapısı |
| jsDelivr purge + üç kopya bayt eşitliği | ⏳ push sonrası |

## Tarih göçü (neden merge)

Yerel `main` (49 commit, kök `a1e3f73 base: 2.11.0 branch start`) ile `origin/main` (72 commit, uç `f934bc2`) **ortak atasız** iki geçmişti; düz push reddedilirdi, force-push ise yasak. Çözüm: `git merge -s ours --allow-unrelated-histories origin/main` → `eba65f2`. Ağaç birebir aynı kaldı (`75b7333…` her iki tarafta), yayın geçmişi korundu ve `origin/main` yeni commit'in ebeveyni olduğu için push **fast-forward**. Force yok, eski tag'lere dokunulmadı.

## Kareler

| Dosya | Ne | Piksel |
|---|---|---|
| `docs/screens/01-shelf-collapsed.png` | Kapalı raf satırı: Dance · Komşular · iTunes | 2560×240 |
| `docs/screens/02-shelf-open.png` | Açık raf: tanım, üç eylem, üç komşu | 2560×400 |
| `docs/screens/03-genre-card.png` | Tür kartı modalı (tanım, 8 sanatçı, 5 liste) | 2464×1000 |
| `docs/screens/04-artist-panel.png` | Sanatçı yan paneli (2 parça, 6 benzer) | 2464×1176 |
| `docs/social-preview.png` | 1280×640 sosyal kart, açık raf karesiyle | 1280×640 |

Üretim: `WTG_QA_SHOWCASE=1 node qa/discovery-headless.mjs docs/screens` + `node qa/showcase-social.mjs docs/social-preview.png`. Başsız Chromium, ürünün kendi `dist`'i, `deviceScaleFactor: 2`, veri `qa/track-family.mjs` + `qa/discovery-fixture.mjs` fikstüründen. Eski `01-genre-card`/`02-artist-panel`/`04-bar-chips` kareleri silindi; README galerisi yeni adlara bağlandı, "üç sütunlu S3" iddiası README'den kaldırıldı. Kanıt: `qa/showcase-258/showcase.json` (kare başına ölçüm).

## Kare URL'leri (tag üzerinde 200, main'de push sonrası)

`https://raw.githubusercontent.com/AbdullahPesteli/whatsThatGenre-plus/v2.58.0/docs/screens/{01-shelf-collapsed,02-shelf-open,03-genre-card,04-artist-panel}.png` → **200/200/200/200**; `docs/social-preview.png` → **200**. `main` yolunda aynı dosyalar bugün **404** (push bekliyor).

## Kopyalar

| Kopya | SHA-256 |
|---|---|
| Yerel `dist` | `86d0d829453bb614f92c83fa0d187d5b2ddfc193cb1eec8a92f23c8cf3533194` |
| raw **tag** `v2.58.0` | `86d0d829…` ✅ |
| jsDelivr `gh@v2.58.0` | `86d0d829…` ✅ |
| raw **main** | `49d3bf03…` (2.36.0, eski) ⏳ |
| Release asset | yok ⛔ |

## Kalan iki komut (sahip/onaylı oturum)

```sh
cd /Users/pestly/wtg-s12
git push origin main                                  # fast-forward, force değil
gh release create v2.58.0 dist/whatsThatGenre-plus.js \
  --title "v2.58.0 — Raf, üç seviye tipografi, katman katman Esc" \
  --notes-file _tmp/release-notes-258.md --verify-tag
# jsDelivr purge + üç kopya doğrulaması
curl -s "https://purge.jsdelivr.net/gh/AbdullahPesteli/whatsThatGenre-plus@v2.58.0/dist/whatsThatGenre-plus.js"
curl -s "https://purge.jsdelivr.net/gh/AbdullahPesteli/whatsThatGenre-plus@main/dist/whatsThatGenre-plus.js"
```

Alternatif: `release/v2.58.0` dalı uzakta (`eba65f2`); GitHub'da tek tık "fast-forward merge" ile `main` güncellenebilir, ardından Release.

# 2.58.0 — Esc katman önceliği: modal açıkken raf kapanmıyor

**Yerel aday; kurulum yapılmadı, canlı Spotify ölçülmedi.** `INCELEME-256.md` madde 4'teki çift kapanma kapandı: Esc artık **modal > `+N` popover > raf** sırasına uyuyor. Rafın `keydown` dinleyicisi, `generic-modal` / `.generic-modal` / `[role=dialog]` / `[aria-modal=true]` / `.genre-more-popover` düğümlerinden biri belgede dururken hiçbir şey yapmıyor — `preventDefault`/`stopPropagation` çağırmıyor, kademeyi yazmıyor; olay üstteki katmana kalıyor. Üstte katman yokken davranış 2.55'tekiyle aynı: `deep → open → collapsed`, `wtg:shelf-state` güncelleniyor, odak `⌃` düğmesine dönüyor.

## Kanıt (başsız Chromium + derlenmiş dist, `qa/shelf-258.mjs`)

| Senaryo | Yapılan | Beklenen | Ölçülen |
|---|---|---|---|
| Modal açık | tür çipi → S2 → `Keşfet` (tür kartı açık, odak rafta) → Esc | raf `open`, `wtg:shelf-state=open`, satır görünür | `open` / `open` / satır görünür, kart kapandı |
| `+N` popover açık | 6 tür, S2 açık, `+N` çipi ile liste açık, odak çipe geri (Tab yolu) → Esc | raf `open`, satır görünür | `open` / `open` / satır görünür, popover kapandı |
| Yalnız raf | raf `open`, odak `⌃` → Esc | `collapsed` + kayıt | `collapsed` / `collapsed` |

- `qa/shelf-258/esc.json` — üç senaryo × beklenen/ölçülen.
- `qa/shelf-258/esc-modal-row.png` — modal açıkken Esc sonrası kare: raf paneli ve tür satırı (Electronic · Komşular · ITUNES) görünür, üstte katman yok.
- `npm test` **332/332** (yeni birim testi: `generic-modal`, `role=dialog`, `aria-modal=true` ve `.genre-more-popover` durumlarında Esc rafı kapatmıyor; katman yokken kapatıyor).
- Mutant `qa/shelf-258-mutants.mjs`: `no-layer-check` → KIRMIZI (`modal Esc must not close the shelf`), `popover-not-a-layer` → KIRMIZI (`popover Esc must not close the shelf`).

## 2.56.0 — Raf satırı tipografisi: dolu hap / kenarlı hap / mikro kaynak

**Yerel aday; kurulum yapılmadı, canlı Spotify ölçülmedi.** Raf satırı tek bir üç seviyeli sisteme oturdu: tür **dolu hap**, `Komşular` **kenarlı hap**, kaynak **mikro metin**. Ölçüm 2.55'tekiyle aynı: başsız Chromium + derlenmiş dist + Spotify 1.2.74 kabuk ızgarası fikstürü (`qa/shelf-256.mjs`).

Jack'in canlı kırpıntısı bu makinede yok. Onun yerine **kurulu 2.55 dist'i** (`e171ddd7…`) aynı fikstürde kırpıldı: `qa/shelf-256/before-700x44.png` ↔ `after-700x44.png` → `compare-700x44.png` (700×44, yan yana). Taban kare karttaki dört belirtiyi birebir üretti: `Komşular` kenarlıksız (border 0, radius 4), kaynak `%50` ama Komşular `%60` olduğu için ayrışmıyor, Komşular→kaynak 8 px, şeridin kendi alt kenarı yok (kenar raf kökünde, panelin altında kalıyordu).

## Üç seviye (computed, üç kademede de aynı)

| Öğe | Görünüm | computed |
|---|---|---|
| Tür | dolu hap | `12px/16px 600`, `rgba(255,255,255,.96)`, zemin `rgba(255,255,255,.10)`, radius 999, h 20, px 9 |
| `Komşular` | kenarlı hap | `12px/16px 500`, `rgba(255,255,255,.88)`, zemin şeffaf, kenar 1 px `rgba(255,255,255,.16)`, radius 999, h 20, px 9 |
| Kaynak | mikro metin | `10px/16px 700`, uppercase, `.08em` (0.8 px), `rgba(255,255,255,.50)` |
| `+N` taşma çipi | kenarlı hap (aynı seviye) | `12px/16px 500`, `.88`, kenar `%16`, h 20 |

Aralıklar üç kademede birebir: tür → `·` **8**, `·` → `Komşular` **8**, `Komşular` → kaynak **10**, sol iç boşluk **16** (`gaps.json`). Nokta 3×3 px `%25`. Bütün öğeler ve metinleri 32 px bandın ortasında; merkez farkı ≤1 px (`computed-style.json` → `centers`).

Şerit `#0b0b0b` ve **kendi** alt kenarı 1 px `rgba(255,255,255,.08)`; kenar raf kökünden `.wtg-shelf-bar`'a taşındı. Raf yükseklikleri değişmedi (32/168/340): 32 px satır border-box + 1 px kenar.

**S2 / S3 başlık satırları:** aynı üç tipografik kademe — S2 tanım satırı ve S3 ikincil satırı `12/16 500 %88`, S2 kaynak satırı ve S3 kolon başlıkları `10/16 700 .08em uppercase %50`, S2 başlığı ve S3 bölüm adı `%96` mürekkep (`headers.json`). Panellerde hap yok; kademe tipografi olarak uygulandı (karttan sapma notu).

## Kanıt

- `qa/shelf-256/computed-style.json` (üç kademe), `gaps.json` (8/8/10/16), `pixels.json` — kırpıntıdan okunan pikseller: şerit 11, hap zemini 36, Komşular kenarı 50, nokta 72, alt kenar 30.
- `qa/shelf-256/compare-700x44.png`, `after-open-1280.png`, `after-deep-six-1280.png`, `after-deep-1280.png`, `row-eight.json` (iki çip + `+N` ritmi 8/8/8).

## Kapılar ve mutantlar

- `npm test` **331/331**; `design-lint` **0 ihlal** (162 bildirim, 7 izinli: 9 px hap dolgusu ×2, 11 px nokta marjı, 10 px grup boşluğu); `typecheck`, `lint`, `build-local` geçti.
- 2.55 raf sözleşmesi (`WTG_QA_SHELF=1`, layout/state/keyboard/data/native) tamamı yeşil; 2.56 satır sözleşmesi (`WTG_QA_SHELF_ROW=1`) yeşil.
- `node qa/shelf-256-mutants.mjs`: **7/7 KIRMIZI** — kenarlık yok, kaynak parlak, hap ağır, izleme gevşek, grup boşluğu dar, şerit kenarı yok, üstten hizalı.

Dist SHA-256: `926f0451ddea6aeba69cbfce5d481f602f6fab3444db6dd86da60a6947804559` (yeniden derleme bayt-eş). Kurulum, canlı GUI etkileşimi, push ve merge yok.

---

# 2.55.0 — Üst raf: S1/S2/S3, durum koruma, alt şerit kalktı

**Yerel aday; kurulum yapılmadı, canlı Spotify ölçülmedi.** Türler artık Spotify üst çubuğunun altındaki rafta: 32 px kapalı, 168 px açık, 340 px derin. Raf içeriğin üstüne binmez; kitaplık, ana görünüm ve sağ panel birlikte raf kadar aşağı iner. 2.52 şeridi ve `wtg:row-style` koddan çıktı.

Ölçüm ortamı başsız Chromium + derlenmiş dist + Spotify 1.2.74 kabuk ızgarasının fikstür kopyasıdır (`qa/shelf-255.mjs` içindeki `shellStyle`). Gerçek pencerede kabuk ölçüsü alınmadı: `--panel-gap` 8 px ve üst çubuk 48 px varsayımdır. Kurulumdan sonra gerçek pencere karesi ayrıca okunmalı.

## Karttan sapma: `padding-top` yerine ızgara satırı

Kart "içeriği `padding-top` ile iter" diyor. Spotify kabuğu düz bir ızgara; kitaplık, ana görünüm ve sağ paneli saran tek bir öğe yok. `padding-top` yalnız ana görünüme verilirse raf tam genişlikte olamaz ya da yan panellerin üstüne biner. Bu yüzden raf `global-nav` ızgara hücresine gerçek bir öğe olarak girer ve satırı kendi yüksekliği kadar büyütür. Sonuç kartın istediğiyle aynı (`shelf.bottom == main.top`, kesişim 0, `position: static`), mekanizma farklı.

## Durum tablosu

| Durum | Yükseklik | İçerik | Giriş | Çıkış |
|---|---:|---|---|---|
| `collapsed` (S1) | 32 px | çipler, `+N`, Komşular, kaynak, ⌄, ⌖ | varsayılan; sabitsiz rafta yeni parça | çip ya da ⌄ → `open` |
| `open` (S2) | 168 px | tür adı, tek satır tanım, kaynak, 3 eylem, 3 komşu | çip, ⌄, ⌖ | `Esc`/⌃ → `collapsed`; Komşular → `deep` |
| `deep` (S3) | 340 px | türler · komşular (6) · detay | Komşular çipi, S2'deki Komşular, S2 komşu satırı | `Esc`/⌃ → `open` |

| Senaryo | Sonuç |
|---|---|
| `open` → yenile | `open` |
| `deep` → yenile | `deep` |
| `collapsed` → yenile | `collapsed` |
| ⌖ kapalı rafta | raf açılır, `wtg:shelf-pin=1` |
| ⌖ açık → yenile | `open` |
| ⌖ açık + kayıtlı `collapsed` → yenile | `open` |
| Yeni parça, ⌖ açık | kademe korunur |
| Yeni parça, ⌖ kapalı | `collapsed` (tasarım notu: sabitsiz raf her yeni parçada S1'e döner) |
| `Esc` × 3 (`deep`'ten) | `open` → `collapsed` → `collapsed`; odak her seferinde ⌄/⌃ düğmesinde |
| Komşusu olmayan parça, kayıtlı `deep` | `open` çizilir (120 px, komşu satırı ve Komşular eylemi yok); kayıtlı değer `deep` kalır |
| Önbellek temizliği | `wtg:shelf-state` ve `wtg:shelf-pin` silinmez |

Klavye sırası (her durakta `2px solid rgb(229, 72, 77)`, beyaz outline yok — `qa/shelf-255/keyboard.json`, kareler `focus-*.png`):

- S1: çip → çip → `+N` → Komşular → kaynak → ⌄ → ⌖ (7 durak)
- S2: … → Radyo → Komşular → Keşfet → komşu listesi (11 durak)
- S3: … → tür listesi → komşu listesi → Çal (10 durak)

Her liste tek Tab durağıdır; içinde ok tuşları gezer.

## Yerleşim (`qa/shelf-255/rects.json`, 12 hücre)

| Genişlik | S1 | S2 | S3 | `shelf.bottom == main.top` | Kesişim (çubuk/panel) | Taşma |
|---:|---:|---:|---:|---|---:|---:|
| 900 | 32 | 168 | 340 · 3 sütun | 104 / 240 / 412 | 0 | 0 |
| 1100 | 32 | 168 | 340 · 3 sütun | 104 / 240 / 412 | 0 | 0 |
| 1280 | 32 | 168 | 340 · 3 sütun | 104 / 240 / 412 | 0 | 0 |
| 1440 | 32 | 168 | 340 · 3 sütun | 104 / 240 / 412 | 0 | 0 |

Kitaplık ve sağ panel üstü de aynı değerde. Taşma dört ayrı ölçümdür: rafın dışına çıkan öğe, kendi sütunundan çıkan öğe, elipssiz kesilen metin, üst üste binen kontrol. Hepsi 0; belge yatay taşması 0.

Ek hücreler (`rects-narrow.json`, 10 hücre):

- **800 px:** S3 iki sütun (detay gizli); S2'de Radyo ve Komşular 32 px ikon, adları `title`/`aria` olarak duruyor, Keşfet etiketli kalıyor. Taşma 0.
- **1200 px (tasarım karesinin kestiği genişlik):** üç sütun, elipslenen metin 0, taşma 0.
- **Altı uzun tür adı, 800 ve 1280 px × 3 durum:** taşma 0; S3'te altı uzun ad elipsleniyor (tam ad `title`'da).
- Oynatma çubuğu 72 ve 64 px: raf yerinden oynamıyor, çubukta çip kalmıyor.

Kareler: `qa/shelf-255/{900,1100,1280,1440}-{collapsed,open,deep}.png` (12), `800-*.png` (3), `1200-deep.png`, `long-*.png` (6).

## Sadakat tablosu (`qa/tasarim-266/shelf.html` ↔ ürün)

| Öğe | Tasarımda | Üründe | Sonuç |
|---|---|---|---|
| Raf konumu | üst çubuğun altı, tam genişlik, içeriği iter | aynı | TAM |
| Yükseklikler | 32 / 168 / 340 | 32 / 168 / 340 | TAM |
| S1 satırı | çip · Komşular · kaynak · ⌄ · ⌖ | aynı; sığmayan tür `+N` | TAM |
| S2 başlık | 20/24 700 | 20/24 700 | TAM |
| S2 tanım | tek satır tür tanımı | paketli sözlükteki `oneLiner`; yoksa çevrim içi tanım gelirse çizilir | TAM; tanım yoksa SADELEŞTİ (veri yok) |
| S2 kaynak | `KAYNAK · ITUNES` | `KAYNAK · <gerçek kaynak>` | TAM; kaynak yoksa SADELEŞTİ (veri yok) |
| S2 eylemler | Radyo · Komşular · Keşfet | aynı üçü | TAM; komşu yoksa Komşular SADELEŞTİ (veri yok) |
| S2 komşular | 3 satır: kapak, ad, sanatçı, süre | aynı aile aramasının ilk 3 satırı | TAM; süre yoksa SADELEŞTİ (veri yok) |
| Çalan satır | kırmızı sol kenar | çalan parçanın satırında `#E5484D` kenar | TAM |
| S3 tür listesi | tür + sayı, seçili ✓ | parçanın gerçek çipleri; seçili ✓ ve `%5` zemin | TAM |
| S3 tür sayıları | `128`, `64`, `52` | sanatçının hafızada gözlenen kayıtlarındaki tür sayısı (`title`: "Hafızada gözlenen parça sayısı") | SADELEŞTİ: katalog geneli sayı kaynağı yok; gözlem yoksa sayı çizilmez |
| S3 komşular | 6 satır | aile aramasının ilk 6 satırı | TAM |
| S3 detay | büyük kapak, ad, sanatçı, süre | aynı; eksik alanın satırı çizilmez | TAM |
| S3 detay eylemleri | Çal · Sıraya ekle | Çal; `Sıraya ekle` yalnız kuyruk API'si varsa | TAM; API yoksa SADELEŞTİ |
| Sağ sütun 1200 px'te | karede kesik | kesilmiyor | DÜZELTİLDİ |
| Tipografi | 20/24 700 · 15/20 600 · 13/18 600 · 12/16 %60 · 10/16 700 .08em %50 | computed değerler aynı (`rects.json` → `typography`) | TAM |
| Yüzeyler | `#0b0b0b` · `#141414` · seçili `%5` | `rgb(11,11,11)` · `rgb(20,20,20)` · `rgba(255,255,255,.05)` | TAM |
| Gölge / gradyan | yok | 0 öğe | TAM |
| Tasarımdaki örnek veri | Dance, Daft Punk, 118–128 BPM | aktarılmadı; her metin gerçek kaynaktan | — |

## Davranış değişikliği (sahibin göreceği)

- Tür çipi artık kartı değil rafı açar. Tür kartı S2'deki **Keşfet** ile açılır (bir tık fazla).
- **Komşular** çipi rafı S3'e derinleştirir. Sanatçı ve albümlü tam "Parçanın ailesi" paneli kapak sağ tık menüsünde.

## Kaldırılanlar

`src/strip.ts`, `src/strip.scss`, `src/__tests__/strip-harness.mjs`, `qa/strip-252.mjs`, `qa/row-styles.mjs`, `qa/capsule.mjs`, `qa/capsule-mutants.mjs`, `qa/hitbox.mjs` (toplam 891 satır). `src/` içinde `wtg-strip`, `strip-dock`, `row-style`, `ROW_STYLE` araması 0; bunu `2.52 strip is gone` testi koruyor. `qa/strip-252/` kanıt klasörü ve eski RAPOR bölümleri tarihsel kayıt olarak duruyor.

## Test taşıma tablosu (311 → 331; silinen sözleşme yok)

| 2.52 testi | 2.55 karşılığı |
|---|---|
| a wrapped metadata host cannot become the strip anchor | …cannot become the shelf anchor |
| wrapper reflow leaves the strip offset unchanged | wrapper reflow leaves the shelf where it is |
| legacy host replacement rebinds to the new dock | shell replacement re-attaches the shelf under the new top bar |
| wide metadata and a nearby seek control never determine strip offset | without the shell the shelf is detached, never floated over the page |
| one dock watcher, no strip feedback, clean dispose and remount | one watcher, no shelf feedback, clean dispose and remount |
| dock alone supplies offset for {ambiguous, empty, row-only} metadata (3) | the shell grid alone hosts the shelf for … (3) |
| dock does not observe a {button, span} byline ({direct, wrapped}) (4) | a … byline in the bar cannot move the shelf (…) (4) |
| metadata scope {200, 320, 457} does not affect strip offset (3) | metadata scope … gives the shelf no inline geometry (3) |
| quality layout: … native content cannot enter the strip (15) | quality layout: … cannot enter or move the shelf (15) |
| playback chip row stays visible with native status decoration | genre chip row stays visible with native status decoration |
| panel: obsolete row style is ignored and no appearance toggle is exposed | panel: no appearance toggle is exposed and the shelf level is left alone |

32 ad değişti, 32 karşılık var. 20 yeni test: 6 durum, 6 veri, 1 klavye, 1 yerleşim, 1 "şerit gitti", 3 kalıcılık (kademe başına), 3 Chromium (durum, klavye/odak halkası, veri). Taban ve aday ad listeleri TAP çıktısından karşılaştırıldı.

## Mutantlar (`node qa/shelf-255-mutants.mjs <dizin>` — her biri gerçek derleme)

| Mutant | Değişiklik | Sonuç |
|---|---|---|
| overlay | raf `position: absolute` | KIRMIZI — main is pushed below the shelf (72 ≠ 104) |
| no-write | kademe yazılmıyor | KIRMIZI — open survives reload |
| no-read | kademe okunmuyor | KIRMIZI — open survives reload |
| pin-ignored | sabit raf kapalı dönebiliyor | KIRMIZI — a pinned shelf never restores closed |
| esc-all | `Esc` hepsini kapatıyor | KIRMIZI — Esc ladder |
| white-ring | halka `currentColor` | KIRMIZI — red 2px ring, no white outline |

6/6 kırmızı.

## Kapılar

- `npm test`: **331/331**, atlanan 0. `typecheck`, `lint`, `build-local`, `git diff --check`: geçti.
- `design-lint`: **0 ihlal**, boşluk 0/161, 3 izinli.
- `scripts/generic-veri-tara.py`: **69 dosya / 0 eşleşme**.
- Raf kabulü: `WTG_QA_SHELF=1 WTG_QA_SHELF_WRITE=1 node qa/discovery-headless.mjs qa/shelf-255` → çıkış 0.

### Tarihsel başsız betikler: taban `c3cf335` ↔ aday (28 senaryo)

| Grup | Senaryolar | Taban | Aday |
|---|---|---|---|
| Yeşil kaldı | DENSITY, GENRE_MAP, PANEL_CLICK, PANEL_HISTORY, ARTIST, CHIP_KEYBOARD, PANEL_STATE, POINTER | yeşil | yeşil (POINTER 26 → 28 eylem: çip → raf → Keşfet) |
| Aynı hatayla kırmızı | NONE, CHIP_HIERARCHY, CILA, AUDIT_VISUAL, SEED, THANK_YOU, TIMING, RESILIENCE, ARTIST_STATES, PANEL_CHURN, SOURCE_BADGE, TYPOGRAPHY, SIDEBAR, DISCLOSURE, RELATED, MATADOR, CLAUDE | kırmızı | kırmızı, ilk hata satırı aynı |
| Kırmızı, hata yeri değişti | FAMILY, MICRO, FAMILY_ENTRY | kırmızı (`20 !== 24` çip yüksekliği; odak rengi) | kırmızı, daha erken: betikler Komşular çipinin aile panelini açmasını bekliyor |

Yeşil kalan sekizin dördü (CHIP_KEYBOARD, POINTER, PANEL_STATE, ARTIST) ve PANEL_CLICK, DENSITY yeni çip → raf akışına uyarlandı; fikstür çip tıklamasından sonra `Keşfet`'i kendisi tıklıyor, ürün dist'ine girmiyor. **Son üç betik taşınmadı:** tabanda da kırmızıydılar, ama artık eski hatalarına ulaşmadan duruyorlar; aile panelinin çip girişini ölçen kısımları kapak menüsü girişine taşınmadıkça bu üçü ne eski ne yeni davranışı ölçüyor.

## Açık kalanlar

- **Gerçek pencere ölçülmedi.** Kabuk ızgarası Spotify 1.2.74 CSS'inden kopyalandı; başka sürümde `.Root__top-container` / `global-nav` adları değişirse raf hiç takılmaz (üstüne binmez, ama görünmez). Kurulumda ilk bakılacak şey bu.
- **Tanım sözlüğünde Türkçe karakter eksik.** `src/data/genres.json` içindeki 250 `oneLiner`'ın 187'si ASCII'ye indirgenmiş ("zayif zamanlara dusen"). 2.55 bu metni ilk kez büyük yüzeyde gösteriyor; veri bu kartta değiştirilmedi.
- **S3 tür sayıları tasarımdakiyle aynı anlamda değil** (yukarıdaki tablo).
- FAMILY, MICRO, FAMILY_ENTRY betikleri (yukarıda).

Dist SHA-256: `e171ddd7a7bab7e6144cc87c7bad3a4ee9ad88d64af72f707edf6ba7909f13b7`.

---

# 2.45.0 — Kapsül: tam tür adları, sayaç ve kaynak işareti

**Yerel aday; kurulum yapılmadı.** Kapsül en fazla iki tam tür adı gösterir. Sığmayan etiketler `+N` ile mevcut listeye taşınır; sayaç kapsülün sağ ucunda ve tür düğmeleriyle aynı yüksekliktedir. Genişlik tavanı 760 px ve altında 260 px, üstünde 320 px; kapsül içeriğinden büyük bir alanı zorunlu olarak kaplamaz.

| Senaryo | Genişlik (pencere / satır) | Kapsül | Kaynak modu |
|---|---:|---|---|
| Altı tür | [670 / 99 px](qa/cila-245/capsule-670.png) | `Dub +5` · 61,45 × 28 px | `D` + `A`; görünür tam metin yok |
| Altı tür | [760 / 189 px](qa/cila-245/capsule-760.png) | `Reggae Dub +4` · 120,22 × 28 px | `D` + `A`; görünür tam metin yok |
| Altı tür | [900 / 329 px](qa/cila-245/capsule-900.png) | `Reggae Dub` · `Komşular` · `+4` · 198,77 × 28 px | `ALBÜM · DEEZER` |
| Altı tür | [1280 / 640 px](qa/cila-245/capsule-1280.png) | `Reggae Dub` · `Komşular` · `+4` · 198,77 × 28 px | `ALBÜM · DEEZER` |
| Altı uzun tür | 670 / 99 px | `+6`; kesik etiket yok | `D` + `A` |

- Dört karede satır, kapsül ve belge taşması **0 px**; `+N` hedefi **24 × 24 px**. CDP tıklaması doğru gizli türleri aynı sırada açtı; Escape sayaca odak verdi. Yer kalmadığında Komşular kapak menüsünde erişilebilir; 670 px'te menü gerçek sağ tıkla doğrulandı.
- 899/900 ve 760/761 sınırları da ölçüldü. Sağlayıcı harfi 10 px/700; kutu 14×14 px, 1 px `%18` kenar, 4 px köşe. PNG sağlayıcı glifi/zemin kontrastı her iki dar karede **8,12:1**. Yanındaki ikincil granülerlik harfi reçetedeki 9 px/700, `.06em`, `%45` tonunda; 7:1 ölçümü sağlayıcı glifine aittir. İşaret düğme değil; `aria-label` ve `title` tam kaynağı taşır. Hover `%70`/120 ms; azaltılmış harekette geçiş yok. Kaynak yoksa boş kutu yok.
- `D` Deezer, `i` iTunes, `M` MusicBrainz, `S` Spotify; Discogs Deezer ile karışmamak için `C`. Sağlayıcı kimliği kayıt/yayın ayrımı taşımıyorsa (MusicBrainz) ya da granülerlik sanatçıysa kapsam harfi uydurulmaz. `L` açık liste kaynağıyla fikstürde sınandı; mevcut tür aramasında playlist'ten veri alınmıyor.
- Başsız Chrome + gerçek derlenmiş eklenti + Spicetify fikstürü: `WTG_QA_CAPSULE=1 node qa/discovery-headless.mjs qa/cila-245`; [ham ölçümler](qa/cila-245/measurements.json). Taban `24cca9d` 1280 px'te altı tür gösterdiği için kırmızı; ayrı derlenen iki mutant `node qa/capsule-mutants.mjs <yeni-dizin>` ile **2/2 kırmızı** (1280'de üçüncü tür, 760'ta kaynak metni). Üç stilin ayar, depolama ve hareket kapısı da geçti; tarihsel `WTG_QA_CHIP_HIERARCHY` tabanda ve adayda aynı 12/10 px Komşular farkından kırmızı; test değiştirilmedi.
- `npm test`: **310/310**; typecheck, lint, build-local, git diff --check: geçti. `design-lint`: **0 ihlal / 142 ölçü**, yalnız kapsüldeki ikincil kapsam harfine tam seçiciyle 9 px izni; genel 10 px tabanı korunuyor. `generic-veri-tara.py`: **65 dosya / 0 eşleşme**. Sass legacy uyarısı mevcut. Canlı Spotify ölçülmedi; kurulum, yeniden başlatma, push, merge ve deploy yapılmadı.

Dist SHA-256: `5048ed58fe2e7328c84497f8fc43a3aefb77e36b1f8f705ecfde39e51c1463b4`.

---

# 2.43.0 — Alt çubuğun üç görsel dili

**Yerel aday hazır; kurulum yapılmadı.** Ayarlar → **Alt çubuk dili** (`Now-playing bar style`): Editoryal (varsayılan), Enstrümantal, Kapsül. Üçü aynı tür düğmelerini, Komşular eylemini ve doğrulanmış kaynak metnini kullanıyor. Seçim tür aramasını yenilemeden, düğmeleri yeniden oluşturmadan ve oynatma API’sini çağırmadan uygulanıyor. `wtg:row-style` önbellek temizliğinden de ayrı tutuluyor. QA’da geçerli `globalThis.WTG_ROW_STYLE` saklanan tercihin önüne geçer fakat onu değiştirmez; `WTG_ROW_STYLE` kabuk değişkenini başsız koşucu bu globale taşır.

| Dil | Ne değişiyor | Daralma davranışı | Risk |
|---|---|---|---|
| Editoryal | Alt çizgili tür, hover’da daha belirgin alt çizgi; `KOMŞULAR` .08em; `ALBÜM · DEEZER` künye | Önce kaynak elipslenir ve sonra gizlenir; gerekirse tür elipslenir | Çok dar gerçek satırda görünen tür metni kısalır |
| Enstrümantal | 2 px tür tiki, üç mikro çubuk, tabular rakam, kaynakta 2 px tik + etiket | Aynı düğme kutuları ve kaynak önceliği | Mikro çubuk ses ölçümü değil durum işaretidir; yalnız çalarken hareket eder |
| Kapsül | Tür ve eylem tek 28 px kapsül, 1 px %10 kenar, %4 dolgu, radius 12; kaynak dışta | Kapsül düğmelerle daralır; kaynak kapsüle girmez | Dar durumda tür kısalır; kapsül tek eylem değildir, ayrı düğmeler kalır |

264’ün künye örnekleri ve 265’in üç yönü kaynak alındı. Prototipteki farklı iç boşluklar ve örnek rakamlar aktarılmadı: hedef aynı hitbox ve gerçek içerik. Sayısal tipografi ortak kontrol geometrisini korumak için düğmelerde tabular; Enstrümantal’de satıra da uygulanıyor.

### Hesaplanan stiller (900 px viewport, 329 px satır)

| Dil | Öğe | Boyut / satır / ağırlık | Renk · kontrast | Varyant |
|---|---|---|---|---|
| Editoryal | Tür | 14/18/600 | `#e8e8e8` · 15,76:1 | Alt çizgi |
| Editoryal | Komşular | 10/16/600 | `#e8e8e8` · 15,76:1 | Uppercase, .8 px |
| Editoryal | Kaynak | 10/16/600 | `#bcbcbc` · 10,16:1 | Uppercase, .8 px |
| Enstrümantal | Tür | 14/18/600 | `#e8e8e8` · 15,76:1 | 2 px tik |
| Enstrümantal | Komşular | 10/16/600 | `#e8e8e8` · 15,76:1 | Tabular rakam, 4 px radius |
| Enstrümantal | Kaynak | 10/16/600 | `#bcbcbc` · 10,16:1 | 2 px tik, düz harf |
| Kapsül | Tür | 14/18/600 | `#e8e8e8` · 14,54:1 | Ortak kapsül içinde |
| Kapsül | Komşular | 10/16/600 | `#e8e8e8` · 14,54:1 | Aynı kapsül, ince ayraç |
| Kapsül | Kaynak | 10/16/600 | `#bcbcbc` · 10,16:1 | Kapsül dışında, düz |

### Kanıt

- [12 PNG ve ölçümler](qa/cila-243/): 670/760/900/1280 px viewport’ta 99/189/329/640 px gerçek fikstür satırı. Tüm kareler 800 px yüksek; satır 36 px, satır/sayfa taşması 0, satırda kırmızı piksel 0. Kare üst yazısı DOM’dan okunan `data-style` değerini gösterir. Kaynak 760’ta elipsli, 670’te yok; bu son genişlikte `Electronic` elipsli fakat hedef alanı **26,45×24 px**, Komşular tam ve **66,55×24 px**. 760 ve üstünde hedefler **71,72×24** ve **74,55×24 px**; koordinatlar da her genişlikte üç stilde birebir aynı. Kaynak yoksa DOM’da rozet yok. Ham hesaplanan değerler: [measurements.json](qa/cila-243/measurements.json).
- `WTG_QA_ROW_STYLES=1 node qa/discovery-headless.mjs qa/cila-243`: gerçek dist ile varsayılan, geçersiz tercih, reload, StorageEvent, TR/EN panel etiketi, değiştirme sonrası aynı panel/düğme nesneleri ve aynı oynatma durumu doğrulandı. Chrome CDP sağ tıkla panel açıldı; yerel select popup’ı yerine gerçek ürünün DOM `change` bağı çalıştırıldı. Spicetify/React ev sahibi fikstür; canlı Spotify oturumu ölçülmedi. Enstrümantal animasyon sayısı çalarken 1, duraklatılınca veya azaltılmış harekette 0.
- `WTG_QA_ROW_STYLES=1 WTG_ROW_STYLE=instrument node qa/discovery-headless.mjs qa/cila-243`: kabuk değişkeni → global → ürün satırı yeşil. Taban aynı testte `null ≠ editorial`; izole mutant (her zaman `editorial`) gerçekten derlendi ve `editorial ≠ capsule` iddiasında çıkış 1 verdi.
- `npm test` **309/309** (0 atlanan), `design-lint` **0 ihlal / 141 ölçü**, `typecheck`, `lint`, `build-local`, `git diff --check`: geçti. `generic-veri-tara.py`: **64 dosya / 0 eşleşme**. Sass legacy uyarısı mevcut. Pointer envanteri **26/26** ve çip hover/press hareket kapısı yeşil.
- Ek tarihsel QA: `FAMILY_ENTRY`’nin `missing` zaman aşımı ve `MICRO`’nun `surfaces` başlık kenarı ile `accent` envanteri, `d5e1230` dist’inde de aynı nedenle kırmızı. Bunlar geçer sayılmadı; aday ve taban karşılaştırıldı. Canlı GUI, kurulum, restart, push, merge veya deploy yok.

Dist SHA-256: `d04372f1bdd39fa7fd0aa6762e7d0ca563e8658f74123e91d783156e09b9909d`.

---

# 2.41.0 — Renksiz kaynak rozeti, taşmayan tür satırı

Yerel aday, `1a0e5d7` tabanı. Ölçümler izole başsız Chrome’da derlenmiş eklentiyle ve `All I Need (feat. Beth Hirsch) · Air` fikstürüyle yapıldı; canlı Spotify ölçümü değildir. Kaynak rozeti yalnızca atıftır; kaynak yoksa çizilmez, sonuç bulunamadığında mevcut ayrı hata metni korunur.

| Hesaplanan ölçü | Aday |
| --- | --- |
| Tür | 14/18 px · 600 · %92 beyaz |
| Satır ve aralıklar | 36 px · 10 + 10 px · üç metin aynı hizada |
| Kaynak | 10/16 px · 700 · uppercase · .08em · %55 beyaz · renkli öğe 0 |
| Komşular | Dinlenmede nötr; hover ve klavye odağında `#E5484D` |

| Pencere | Satır genişliği | Rozet | Komşular | Yatay taşma |
| --- | ---: | --- | --- | ---: |
| [760×800](qa/source-row-evidence/760x800-rest.png) | 189 px | 25,36 px / üç nokta | Görünür | 0 px |
| [900×800](qa/source-row-evidence/900x800-rest.png) | 329 px | Tam | Görünür | 0 px |
| [1280×800](qa/source-row-evidence/1280x800-rest.png) | 640 px | Tam | Görünür | 0 px |
| [670×800 stres](qa/source-row-evidence/670x800-hidden.png) | 99 px | Gizli | Görünür | 0 px |

**Piksel sayımı:** Üç ana genişliğin her birinde tam `#E5484D` piksel sayısı dinlenmede 0, hover kenarında 120, klavye odağında 424. [Çalan satır karesinde](qa/source-row-evidence/1280x800-playing.png) 60 piksel, yalnız 2 px şeritte. Beklenmedik aksan ve rozet bölgesinde kırmızı piksel tüm karelerde 0. [Ham stil ve piksel ölçümleri](qa/source-row-evidence/computed.json) · [Çalan satır ölçümü](qa/source-row-evidence/playback.json).

- `npm test`: 308/308. `typecheck`, `lint`, `build-local` geçti; `design-lint`: 0 ihlal, 0/134, iki dar boşluk istisnası (çip dolgusu ve istenen 10 px aralık).
- `WTG_QA_CHIP_HIERARCHY=1 node qa/discovery-headless.mjs qa/source-row-evidence` (ImageMagick `magick` gerekir): geometri, kaynak yokluğu, pigment sayımı ve fare/klavye etkileşimi geçti. `node qa/chip-hierarchy-mutants.mjs`: geri eklenen 5 px kırmızı nokta, rozet kenarlığı ve 15 px Komşular mutantları beklenen iddialarda kırmızı. İzole kontrol derlemesi bayt eş.
- Tarihsel `WTG_QA_MICRO` genel koşusunun 1 px hover hareketi beklentisi hem tabanda hem adayda zaman aşımına uğruyor. Yeni piksel kapısı bu eski hareket varsayımına bağlı değil.
- Dist SHA-256: `a8cc9a877de8b01aa1d123bc5d1607d5e548ff3680f61689461fc8229497eadd`. Kurulum, canlı pencere etkileşimi, push ve merge yapılmadı.

---

# 2.39.0 — Çip satırında tipografik hiyerarşi

Yerel aday, `2fabb6e` tabanına uygulanmıştır. Aşağıdaki beş satır izole başsız Chromium’da, aday dist ile çalışan `Electronic · Komşular · Albüm / Deezer` fikstüründen ölçüldü; canlı Spotify ölçümü değildir.

| Öğe / durum | Kaynak | 900×800 ve 1280×800 — hesaplanan değer | Kare |
| --- | --- | --- | --- |
| Tür adı | `src/styles.scss` → `.main-trackInfo-genres > .genre-tag` | 15/20 px, 600, beyaz `.92` | Her iki dinlenme karesi |
| Komşular — dinlenme | `src/track-family.scss` → `.wtg-family-all` | 12/16 px, 500, beyaz `.88`; 1 px düz beyaz `.18`; 999 px yarıçap, `4px 10px` dolgu, 24 px kutu; kırmızı kenarlı öğe **0** | Her iki dinlenme karesi |
| Komşular — hover / klavye odağı | `src/track-family.scss` → `:hover`, `:focus-visible` | İkisinde de 1 px `rgb(229, 72, 77)`; hover’da kırmızı kenarlı öğe **1**; fare ayrılınca tekrar **0** | Her iki hover karesi |
| Kaynak etiketi | `src/styles.scss` → `.genre-source-badge`; `src/app.tsx` → `renderGenres` | 10/16 px, 700, uppercase, `.08em` (0.8 px), beyaz `.55`; kenarlık 0, dolgu 0, şeffaf arka plan; ayırıcı `.35`; 5×5 px `#E5484D` nokta Albüm/Parça’da var, Sanatçı’da yok | Her iki dinlenme karesi |
| Geometri | `src/styles.scss` → `.main-trackInfo-genres`; `src/track-family.scss` → `.wtg-family-all` | 36 px satır; 8 / 8 px aralık; üç metnin ölçülen baseline’ı aynı (761.5 px) | Her iki dinlenme karesi |

**Kareler ve ham ölçümler** (`qa/chip-evidence/`): [900 dinlenme](qa/chip-evidence/900x800-rest.png), [900 hover](qa/chip-evidence/900x800-hover.png), [1280 dinlenme](qa/chip-evidence/1280x800-rest.png), [1280 hover](qa/chip-evidence/1280x800-hover.png), [computed.json](qa/chip-evidence/computed.json).

**Klavye ve erişilebilirlik:** Rozetin erişilebilir adı `kaynak: Albüm · Deezer`; rozet eylem değil. Komşular yerel `<button>` (doğal `button` rolü). Başsız testte tık ve Enter ile `aria-expanded=false→true`; Escape ve modalın dışarıdan kapanmasıyla `true→false`. Escape odağı çipe döndürür.

**Kapılar:** `npm test` **308/308**; `npm run design-lint` **0 ihlal / 138 boşluk bildirimi**, yalnız görevde istenen `4px 10px` dolgusu için dar istisna; typecheck, lint ve build-local geçti. Sass, mevcut legacy API uyarısı dışında derlemeyi tamamladı. `WTG_QA_CHIP_HIERARCHY=1 node qa/discovery-headless.mjs qa/chip-evidence` geçti; aynı test tabanda tür tipografisinde kırmızı. `node qa/chip-hierarchy-mutants.mjs`: eski 1 px etiket kenarı `[source-label-box]` ile design-lint’i, 15 px Komşular harfi hesaplanan 12 px kontrolünü kırdı; kontrol derlemesi bayt eş. Yoğunluk testi ve Matador kaynağı ayrıca geçti. Ek eski Komşular giriş testinde 5 senaryo geçti; `missing` senaryosu hem tabanda hem adayda aynı zaman aşımını verdi; bu test değiştirilmedi. 2.24 ve 2.22 tarihsel görsel problarının eski rozet rengi/noktası ve Komşular hareket beklentileri bu kartın sözleşmesi değildir.

Dist: `dist/whatsThatGenre-plus.js`, SHA-256 `687a978c83fa5724f80c1d45f2ea3153f55b2e19546f6564bfd998c8259d657c`. Kurulu kopya SHA-256 `49d3bf0335951bdd6cd9d09377cf7dabefb6563395dfeac7ae87c3adcfc293a6` olarak değişmeden kaldı. Kurulum, push ve merge yapılmadı.

---

# 2.36.0 — Yoğunluk turu / E1–E8

**Yerel aday.** Tasarım kaynağı `qa/tasarim-263/2{a,b,c}-*.html`; referans değerler HTML tarayıcıda açılarak `getComputedStyle` ile okundu, aday dist aynı başsız Chrome ile ölçüldü. 900×800’de HTML’nin 760’lık artboard’u, 1280×800’de geniş artboard ölçüldü. Ürün, 1280 ekranında 24 px pencere kenarlarını koruyor; geniş artboard’un sütun düzeni korunuyor. Canlı Spotify kullanılmadı; fikstürün sayıları sentetik, alan yolları sağlayıcı sözleşmesinden.

| Ölçü (px) | HTML | Ürün 900 | Ürün 1280 |
| --- | ---: | ---: | ---: |
| Kart tavanı | 752 | 752 | 752 |
| Sanatçı hücresi | 48 | 48 | 48 |
| **Sanatçı hücresi düzeni**: 32 px avatar, tam metin sütunu, tek satır ellipsis; hücrede Radyo yok | 32 | 32 | 32 |
| Dinleyici fontu | 12 | 12 | 12 |
| Dinleyici satır yüksekliği | 16 | 16 | 16 |
| Tadım satırı | 40 | 40 | 40 |
| Topluluk satırı | 40 | 40 | 40 |
| Bölüm başlığı → ilk satır | 8 | 8 | 8 |
| Panel parça satırı | 40 | 40 | 40 |
| Komşu parça satırı | 48 | 48 | 48 |

**10/10 birebir, iki genişlikte de.** Bölüm arası ayrıca 20 px. 32 px, önceki ürün kararıydı; 2. tur HTML’de artık aynı. Topluluk 2→3, Komşular sanatçı 3→4 sütun; satır yükseklikleri sabit. Küratör varsa başlığın altındaki ilk liste, aynı liste iki kez gösterilmez. Liste sayısı `content.totalCount` varsa `Spotify · 64 parça`; sayı yoksa mevcut sahip/takipçi bilgisi korunur. Aktif tadım 2 px kırmızı şerit, dört çubuk ve sağda tabular süre. Keşfet mevcut bağlantıları açılan bir kutuda gösterir.

| Davranış | Başsız Chrome kanıtı |
| --- | --- |
| Dinleyici ve Radyo | `pointer-density`: 900 ve 1280’de 6/6 görünür, kesilmeden sığan 12/16, %65 beyaz dinleyici satırı. `Narrow Groove` kesilmez; özellikle uzun ad tek satırda ellipsis. Hücre içi Radyo **0**; başlıkta **1**, ilk önerinin radyosuna gider; diğer sanatçıların radyosu kendi panellerinde. Dar panelde uzun dinleyici metni ellipsis ve tam metin ipucuyla. |
| Eksik dinleyici | `pointer-density-partial` (760): 5 görünür satır; verisi eksik hücrede **0 düğüm**, hücre **48 px**. |
| TÜRLERİ | `2 parça`, `1 parça`; birimsiz sayaç **0**. Sayı hafıza gözlemidir, katalog toplamı değildir. |
| İçeriğe bağlı kart | Boş/dolu 900’de **450→750 px**, 1280’de **450→710 px**. 12 px taşma probunda kart **752 px**, gövde 12 px kaydı, alt bant alt kenarı **775→775 px**. |
| 2b dar alt bant | **760 ve 900’de 55 px**, `12px 16px`; çipler ve Keşfet tek satır. Altı çiple stres koşusunda da **55 px**; şerit sırasıyla 397 / 349 px yatay kaydı. |

## Kapılar ve yeniden üretim

- `WTG_QA_DENSITY=1 node qa/discovery-headless.mjs qa/cila-236`: 8 ana kare (çip satırı, tür, sanatçı paneli, Komşular × 900/1280) ve ham `olcum.json`. Komşu açılımı 6→8, yatay gövde taşması 0.
- `node qa/density-mutants.mjs`: iki ayrı derleme, **2/2 KIRMIZI**. Dinleyiciyi CSS ile gizlemek `6 visible listener rows required`; hücreye gerçek Radyo düğümü eklemek `no Radio node inside artist tile` doğrulamasında exit 1.
- `WTG_QA_SEED=1 WTG_QA_POINTER=1 node qa/discovery-headless.mjs <çıktı>`: **SEED 5/5** (`modjo`, `thank`, `mb`, `broad`, `album`, ek bekleme yok) **ve pointer 26/26**; bunlar ayrı sayaçlar ve ayrı kanıt dosyaları. Keşfet önce gerçek pointer tıklamasıyla açılır, `details[open]` doğrulanır, hedef ve güvenilir olay kontrolleri korunur. Aynı düzeltilmiş harness, **e34be60 dist ile kırmızı**: `24-avatar-paneli` merkezinde tadım düğmesi tıklamayı kapatıyor; `11-resmi-liste` artık geçiyor. Önceki incelemenin daha eski `bfee65d` tabanındaki `02-fazla-tur` sonucu ayrı ölçümdür.
- `npm test` **307/307**, atlanan 0; `npm run design-lint` **0 ihlal, 0/138**, mevcut tek izinli boşluk; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` başarılı. `python3 scripts/generic-veri-tara.py`: **63 dosya / 0 eşleşme**. Panel durumu 4/4 (30:00 sınırı), geçmiş 11 ileri / 10 geri, Esc ve odak geri dönüşü.
- Dist SHA-256: `49d3bf0335951bdd6cd9d09377cf7dabefb6563395dfeac7ae87c3adcfc293a6`; kurulu dosya değişmedi (`1149ec7642199ae6ae965e5c9b9ce90030e967296411dc45e62d52d2f5aa6419`). Kurulum, push, merge ve canlı GUI etkileşimi yok.

---

# 2.34.0 — Claude Design sadakat raporu

Yerel aday; taban `bfee65d`. 900×800 ve 1280×800’de, sessiz başsız Chrome ve yalıtılmış Spotify fikstürü. Kurulum, push, merge ve canlı Spotify etkileşimi yok. Fikstür adları/sayıları yalnız QA girdileridir.

| Öğe | Tasarımda | Üründe | TAM/SADELEŞTİ |
| --- | --- | --- | --- |
| Pencere kompozisyonu | Tür kartı 696 px; açık sanatçı ve komşu çizimleri tek başına 760 px | 696 px tür; 760 px birleşik tür + sanatçı ve 760 px Komşular; görünür tek başlık katmanı | SADELEŞTİ: sanatçı, tür kartının kullanılabilir kalması ve mevcut gezinme/state için sağ panel; Komşular ek albüm/sanatçı bölümlerini korur. |
| Bölüm etiketi | 11/16 px, uppercase, 700, .08em; HTML #b0b0b0 | 11/16 px, uppercase, 700, .08em; karttaki %55 beyaz; sayaçlar DOM verisinden | TAM geometri; SADELEŞTİ: HTML ve kartın renk tanımı farklı, karttaki açık değer uygulandı. |
| Tür başlığı | Tür → 24/28 ad → sayaçlar; HTML kaynak özet satırında | 24/28, 13/18 sayaçlar, gerçek çip kaynağı + × üstte | SADELEŞTİ: kaynağın konumu kart metnine göre; kaynak ve toplam bilinmiyorsa gösterilmez; açıklama ve atıf korunur. |
| Sanatçı hücresi | 3 sütun; HTML 40 px avatar, 14/20 ad; hücrede Radyo yok | 3 sütun; 32 px avatar, 13/18 tek satır ad; varsa 12/16 dinleyici; hücre içi Radyo sağdan 64 px ayırır | SADELEŞTİ: 32 px önceki ürün kararıydı, HTML ölçüsü değildi. Hücre içi Radyo nedeniyle ad alanı 86–91 px; `Narrow Groove` kesildi. 2.36.0’da giderildi. |
| Tadım parçaları | Çalan şerit, ekolayzer, kapak, parça/ albüm, süre | 2 px şerit, dört çubuk, 32 px kapak, 13/18 ve 12/16, tabular geçen süre / 0:30 | TAM kart tarifi; SADELEŞTİ: HTML 40 px kapak/üç çubuk; sonuç yoksa bölüm yok. |
| Topluluk | Üç sütun ve kısa meta, 52 px satır | Üç sütun, 52 px satır, 13/18 ve 12/16 | SADELEŞTİ: mevcut kapak/tadım korunur; gerçek parça sayısı yoksa eski sahip/takipçi bilgisi. |
| Alt eylem | Çizgi, ilgili çipler, beyaz Keşfet | Çizgi, %18 kenar, 999 px, 12/16; beyaz Keşfet düğmesi mevcut hedefleri açar | TAM görsel öncelik; SADELEŞTİ: birden fazla gerçek Keşfet hedefi açılır listede. |
| Sanatçı paneli | 40 px avatar, HTML 20 px ad/12 px meta; beş parça, iki sütun benzerler, sağda türler, altta tümü | 40 px, karttaki 15/11 px, beş parça, iki sütun; gözlem varsa sağda türler, gerçek kalan sayı | SADELEŞTİ: albüm yoksa alt satır gizli; sabit +12 ve Tümünü gör 20 yok, profili aç/radyo mevcut hedefleri korur; sayı katalog toplamı değildir. |
| Komşular | Tür çipi, açıklama, kaynak, 52 px satırlar, 6 / 24 | Birincil tür + diğer kanıt çipleri, gerçek alanlarla açıklama, 52 px tabular satırlar, fikstür 6 / 8, aç/kapat | SADELEŞTİ: örnek açıklama ve 24 yok; 8 mevcut sonuç sınırı, yeniden sorgu yapılmaz. |
| Ritim | HTML bölüm 24, tür iç kenar 24 (başlık 32); kart metni iç kenar 20 | Bölüm 24, içte 8/12, kenar 20 | SADELEŞTİ: karttaki 20 px; mevcut 4 px yarım ızgara kapısında yeni muafiyet yok. |

**Veri kaynağı**
- kaynak: sanatçı türleri `wtg:artist-genres:v1` (doğrulanmış ve süresi dolmamış `artistId → trackUri → result.genres`); her farklı kayıt/tür bir kez sayılır. Boşsa blok yok.
- kaynak: Komşular `family.genres[0].name`, `.broad`, `.source`, `family.tracks.length`; örnek ses/tempo açıklaması kullanılmaz. Süre parça alanından, toplam dizi uzunluğundan.
- kaynak: Tür rozetinde tıklanan çipin kanıtı; sanatçı sayısı gelen liste; parça sayısı Spotify `tracksV2.totalCount`; tadım `tracksV2.items` ve oynatma oturumunun 30 sn sözleşmesi; albüm ve kapak `albumOfTrack`; dinleyici `monthlyListeners`; topluluk sayısı `content.totalCount`. Bu yeni sağlayıcı alanları fikstürle sınandı; canlı Spotify'da teyit edilmedi.

## Hesaplanan stil (px)

Her iki genişlik aynı sonucu verdi. HTML ↔ ürün: **8/10 birebir, 9/10 ±1 px**. Tek tolerans dışı ölçü önceki ürün kararı olan 32 px avatar (HTML 40 px). Kaynak renk ve panel başlığındaki diğer farklar sadakat tablosunda.

| Ölçü | HTML | Ürün 900 | Ürün 1280 | HTML farkı |
| --- | ---: | ---: | ---: | ---: |
| Tür kartı genişliği | 696 | 696 | 696 | 0 |
| Bölüm etiketi fontu | 11 | 11 | 11 | 0 |
| Başlık satır yüksekliği | 28 | 28 | 28 | 0 |
| Sanatçı sütun arası | 16 | 16 | 16 | 0 |
| Tür kartı avatarı | 40 | 32 | 32 | −8 (kartta 32) |
| Sanatçı adı fontu | 14 | 13 | 13 | −1 |
| Topluluk satır yüksekliği | 52 | 52 | 52 | 0 |
| Panel avatarı | 40 | 40 | 40 | 0 |
| Benzer sanatçı sütun arası | 8 | 8 | 8 | 0 |
| Komşu satır yüksekliği | 52 | 52 | 52 | 0 |

## Kanıt

- `WTG_QA_CLAUDE=1 node qa/discovery-headless.mjs qa/cila-234`: 8/8 ana kare, 2 topluluk detay karesi ve `olcum.json`. Pencere ve scroller sınırlarında yatay taşma yok; uzun ad kasıtlı tek satır ellipsis, uzun içerik dikey kaydırılır. Aktif tadım, gerçek hafıza alanından türeyen 2/1 tür gözlemi, 6→8 ve Esc sınandı.
- `npm test`: 307/307. `npm run typecheck`, `npm run lint`, `npm run build-local`: geçti. `python3 scripts/generic-veri-tara.py`: 0 eşleşme.
- `npm run design-lint`: 0 ihlal, 0/132 sapma, eski 1 izinli `.genre-source-badge` dikey 1 px boşluğu (sabit çip yüksekliği). `node qa/claude-label-mutant.mjs`: 13 px mutantı doğru nedenle exit 1, temiz aday yeşil.
- Beklemesiz Komşular ilk tıklama 5/5: SEED (`modjo`, `thank`, `mb`, `broad`, `album`). O sürümde iki değişken birlikte verildiğinde yalnız SEED çalıştı; bu sayı pointer envanteri değildir. `node qa/replay-artist-chips.mjs <çıktı>` 27 sanatçı/60 parça: ikinci geçiş farkı 0/27, ortak albüm 0/7.
- `WTG_QA_PANEL_STATE=1` 4/4: aynı ve farklı tür, yeniden çizim ve oynatma, 29:59.999 / 30:00 sınırı. `WTG_QA_PANEL_HISTORY=1`: 900 ve 320 px, 11 ileri / 10 geri ve Esc/odak.

---

# 2.33.0 — Ölçülebilir cila (yerel aday)

**Adayda izin dışı boşluk: 0. A1’in tarihsel 220/64 sayımı doğrulanamadı.** Kartta bildirilen A1 özetinin özgün bildirimi, seçici kapsamı veya ölçüm komutu çalışma ağacında bulunamadı. Aşağıdaki sayılar tahmini değil: `3ef3ae8` ve aday **aynı kaynak tarayıcısı** ile ölçüldü. `qa/spacing-report.json` her iki envanteri ve A1 özetini ayrı tutar. Shorthand bir bildirim, birden fazla yanlış değer içeriyorsa bir sapma olarak sayılır. Kapsam `src` altındaki stil dosyaları ve statik React/DOM stilleridir; QA/önizleme ve Spotify host CSS’i ölçüme dahil değildir. Boyut/konum (`height`, `inset` vb.) boşluk olarak sayılmaz.

| Yüzey | Sapma önce | Sonra | İzinli (aday) |
| --- | ---: | ---: | --- |
| Tür kartı | 8 | 0 | — |
| Sanatçı paneli ve benzerler | 5 | 0 | — |
| Komşular | 4 | 0 | — |
| Çip satırı | 6 | 0 | `.genre-source-badge` `padding: 1px 4px 1px 12px` — yatay boşluk ızgarada, dikey 1 px sabit çip satırında rozeti kompakt tutar. |
| Ayarlar | 2 | 0 | — |
| **Toplam** | **25 / 87 bildirim** | **0 / 84 bildirim** | **1** |

Üç bildirim kaldırıldı: tadımlık gradyan halkası yerine kırmızı 30 sn ilerleme çizgisi; oynatma simgesinin optik hizası boşluk yerine dönüşümle. Kırmızı vurgu ve rozet sözleşmesi korundu; yeşil yalnız kaynak rozetine izinli. Host temasından alınan CSS değişkenleri host’a aittir. Dinleyici sayısı, parça süresi ve iki liste başlığındaki **görünen parça sayısı** eş genişlikli rakam kullanıyor; sayılar katalog toplamı değil, o listede çizilen parça sayısıdır.

- `npm run design-lint -- --baseline 3ef3ae8`: **1**, 45 ihlal (25 boşluk, 8 aksan, 7 gradyan, 4 gölge, 1 yazı boyutu). `npm run design-lint`: **0**, 0 ihlal; CI tanımına da eklendi, uzak CI tetiklenmedi.
- `node qa/design-lint-mutant.mjs`: ayrı kaynak kopyasındaki `padding: 7px 12px` tek `[spacing]` bulgusuyla **1** döndürdü; aday 0.
- `npm test`: **307/307**, 0 atlanan. `npm run typecheck`, `npm run lint`, `npm run build-local`, `python3 scripts/generic-veri-tara.py`: **0**; 62 dosyada 0 eşleşme.
- `qa/cila/`: dört yüzey için önce/sonra **8 PNG**; 1000×900 ve 320×720’de aday **8/8** geometri kontrolü. Ölçülen etiketler kesilmiyor, yatay taşma yok. Tabanın 320 px sanatçı adı kısalırken adayda iki satıra sığıyor. Kart özetlerindeki mevcut tasarımsal üç nokta ve listelerin dikey kaydırması sürüyor. Kareler ağsız, sessiz, başsız tarayıcıda derlenmiş dist ile alındı; canlı Spotify değil. Kaynak rozeti, görsel denetim ve Komşular tam senaryosu da geçti. Tipografi kapısı yeni ölçüleri (8 px başlık aralığı, 56 px çalma listesi satırı) ve gölgesiz 1 px seçili çerçeveyi doğruladı; temiz kontrol yeşil ve 5/5 tipografi mutantı kırmızı.
- Dist: `dist/whatsThatGenre-plus.js` (203.344 bayt), SHA-256 `f8957d24065a10df6e4747961b70a3ed1fdbf2d49f3680cf9f2c151705140ee5`. İki yerel derleme bayt eşit. Kurulum, push ve merge yok.

Tekrar ölçmek için:

```sh
npm run design-lint -- --baseline 3ef3ae8 --report qa/spacing-report.json
mkdir -p .scratch
git show 3ef3ae8:dist/whatsThatGenre-plus.js > .scratch/cila-baseline.js
WTG_QA_CILA=once WTG_QA_DIST=.scratch/cila-baseline.js node qa/discovery-headless.mjs qa/cila
WTG_QA_CILA=sonra node qa/discovery-headless.mjs qa/cila
```

# 2.31.0 — Sanatçı çip hafızası, yerel teslim

**HÜKÜM: GEÇER. `once: %37 → sonra: %0`** — aynı 27 sanatçı / 60 parça fikstürünün ikinci geçişi. İncelenmiş `20d406a` kaynak farkı yeniden yazılmadan doğrudan `62c6304` üzerine taşındı. 2.30’un MusicBrainz kuyruk ayrımı, testleri ve Komşular fikstürü korundu; aday dist ile ilk tıklama regresyonu 5/5 geçti (başsız, sahte sağlayıcılar).

| Aynı ölçüm, ikinci geçiş | 2.30 tabanı | 2.31 adayı |
|---|---:|---:|
| Çip kümesi farklı sanatçı | 10/27 (%37,0) | 0/27 (%0,0) |
| Çip kümesi farklı parça çifti | 15/39 | 0/39 |
| Kaba tür kümesi farklı sanatçı | 10/27 | 0/27 |
| Ortak albümde farklı çift | 0/7 | 0/7 |
| İlk soğuk geçişte farklı sanatçı (bilgi) | 11/27 | 8/27 |

`wtg:artist-genres:v1` otomatik tür kanıtını Spotify sanatçı kimliğiyle ve gözlem başına 7 gün saklar. Başka albümde de çip birleşimi görünür; kardeş parçanın kanıtı parça önbelleğine yazılmaz. Remix/canlı sürüm kendi ince çipini korur; manuel ve yerel etiketler paylaşılmaz. Probda ilk parça **5** istek; aynı sanatçının sonraki parçası **1** kayıt isteği (tabanda **5**); 8 gün sonra **5**. Birim testi tam 7 gün sınırında eski kanıtın çıkarıldığını doğruladı. Bunlar kayıtlı fikstür ve kontrollü ağ problarıdır; canlı Spotify/sağlayıcı sonucu değildir.

```text
$ grep -rn "wtg:artist-genres" src dist | head
src/__tests__/228-artist-chips.test.mjs:81:  assert.ok(storage.getItem("wtg:artist-genres:v1"));
src/__tests__/228-artist-chips.test.mjs:85:    "wtg:artist-genres:v1",
src/__tests__/228-artist-chips.test.mjs:86:    storage.getItem("wtg:artist-genres:v1"),
src/__tests__/wtg-now-playing-dom.test.mjs:442:    "wtg:artist-genres:v1",
src/sources/chip-union.ts:63:export const ARTIST_GENRES_KEY = "wtg:artist-genres:v1";
dist/whatsThatGenre-plus.js:1: …wtg:artist-genres:v1…
$ grep -c "artist-genres" dist/whatsThatGenre-plus.js
1
$ npm test
ℹ tests 304
ℹ pass 304
ℹ fail 0
ℹ skipped 0
$ npm run typecheck
> tsc --noEmit
$ npm run lint
All matched files use Prettier code style!
$ npm run build-local
Build succeeded.
$ python3 scripts/generic-veri-tara.py
src + dist: 61 dosya, 0 eşleşme
$ node qa/artist-chip-mutants.mjs
no-memory: kontrol 0, mutant 1
never-expire: kontrol 0, mutant 1
swallowed-rendition: kontrol 0, mutant 1
```

Minify edilmiş `grep` satırı yukarıda anahtar etrafından kısaltıldı. Her mutant 1 davranış testiyle `AssertionError` verdi: hafıza yokken ortak albüm çifti farkı **2/7** (beklenen 0/7), sonsuz sürede 7. günde `Jazz/Modal Jazz` kaldı, istisna kaldırılınca remixe `Jazz` sızdı. Mutant çalıştırıcısı normal kaynağı aynı baytlarla geri yükledi. Kapıların ve `git diff --check` komutunun çıkışı 0; mevcut Sass legacy API uyarısı derlemeyi engellemedi.

```text
$ shasum -a 256 dist/whatsThatGenre-plus.js "$HOME/.config/spicetify/Extensions/whatsThatGenre-plus.js"
a21c30394ca7d82559f269ae593705740e518332ff0fd4b6503ce688203180dc  dist/whatsThatGenre-plus.js
34d8afcd8e0e6dcc62ad90fcd24e26ca61367a2b1b929121f107669405a229e1  /Users/pestly/.config/spicetify/Extensions/whatsThatGenre-plus.js
```

Yeni dist **204.038 bayt**, sürüm damgası **2.31.0**. İzlenen ağaç temizken commit’ten `npm run build-local` yeniden çalıştırıldı; `git show HEAD:dist/whatsThatGenre-plus.js | cmp - dist/whatsThatGenre-plus.js` çıkış 0, paket bayt bayt aynı. Eski `aebe05e4…` yalnız 2.28 adayına aittir; bu dist 2.30 kuyruk ayrımını da içerir. Kurulu dosya başlangıç ve teslim kontrolünde 2.30 tabanıyla aynı kaldı; eski incelemedeki `562b7dbf…` artık kurulu dosyanın SHA’sı değil. Kurulum, push, merge ve deploy yapılmadı.

**Tekrar üretim:** `node .scratch/t_c6766d9c/analyse.mjs src .scratch/t_e04e77fc/analysis-after.json` ve `node .scratch/t_c6766d9c/probe.mjs src .scratch/t_e04e77fc/probe-after.json`; `*-before.json` dosyaları aynı komutların taşıma öncesi `62c6304` tabanındaki çıktıları. Depoya alınan ölçüm: `node qa/replay-artist-chips.mjs .scratch/t_e04e77fc/corpus-after.json`. Komşular: `WTG_QA_POINTER=1 WTG_QA_SEED=1 node qa/discovery-headless.mjs .scratch/t_e04e77fc/panel`. Yerel ham kanıtlar `.scratch/t_e04e77fc/` altında. Başlangıçta zaten izlenmeyen eski inceleme, görsel ve QA dosyalarına dokunulmadı; izlenen çalışma ağacı temiz.

---

# 2.30.0 — Komşular ilk tıklama, yerel aday

**Aynı beş fikstür ilk tıklamada 5/5.** `993a38c` tabanında ilk tıklama **2/5 geçti, 3/5 başarısız**; 3,5 sn beklemeli kontrol **5/5**. Kartta 3/5 dolu denmişti; bağımsız incelemenin F1 bölümü ve bu koşunun üç hatası, 3/5’in başarısız vaka sayısı olduğunu gösteriyor. Adaya veya normal test akışına bekleme eklenmedi.

| Senaryo | Önce | Sonra | Kanıt |
|---|---|---|---|
| `modjo` / `broad` | Tarihsel tabanda 2/2 geçti | 2/2 ilk tıklamada; ince/geniş stil kaynakları doğru | Modjo’da 2.27’den beri panel anonim Discogs kullanmıyor; `French House · MusicBrainz` zorunlu. Tarihsel tabanda `French House · Discogs` ayrı ve kesin beklenti. |
| `thank` | Panel açılmadı, panel katalog kayıt isteği fetch’e ulaşmadı | `Mammoth` ve `Label Recording · Plak şirketi` | Doğrudan taban (`ee5d6cd`): tıklama 36 ms; çubuk kayıt 15 ms, canary 1016 ms, çubuk sürümü 2019 ms. Tıklama + 1900 ms süresi dolmadan panel kaydına sıra gelmedi. Aday: tıklama 36 ms, panel kayıt 38 ms, etiket 1045 ms, sürüm 2039 ms, label 3042 ms. Çubuk ve canary de tamamlandı. |
| `mb` / `album` | Sırasıyla yalnız `Pop · iTunes` ve hatalı `Stil` yedeği | `French House · MusicBrainz` ve `Around the World · Albüm` | Tarihsel taban/aday başsız CDP çıktıları. |
| Sıra ve öneri kalitesi | Doğrudan tabanda 3,5 sn beklemeyle 5/5; beklemesiz 0/5 | Beklemesiz 5/5 | Aynı beş vakada çipler, sıralı öneriler, kaynaklar, GraphQL çağrıları ve MB panel alt-adımları beklemeli doğrudan tabanla birebir eşit. Spotify related → Deezer related → albüm/label → oylu ince → oylu geniş koduna dokunulmadı. |
| İptal / tek-uçuş | Sorun ortak rezervasyon defteri; bazı panel istekleri kendi süreleri dolduğu için ağdan önce kesiliyor | Aynı URL’ye iki bağlamdan bağımsız istek; bir çağıranın iptali diğerini kesmiyor | Sahte saatle aynı anda iki fetch (kırmızı tabanda yalnız bir fetch); ayrı iptal testleri. Panel katalog kaydı çubuğun `inflight` tablosuna zaten girmiyor; katalog kendi kayıt sonucunu etiket ve sürüm dalları arasında paylaşmaya devam ediyor. |
| `Retry-After` ve süre sınırları | 429/503 kısa: bir tekrar; uzun: tekrar yok | Aynı; kısa tekrar panel sırasını işgal etmiyor. FAST/LADDER/TOTAL **2500/6000/8000 ms** | 1 sn için 429 ve 503, 2 ve 60 sn için tekrarsızlık; başsız zamanlama 4/4. Ortak kuyruk ve gevşetilmiş Retry-After sınırı mutantları 2/2 kırmızı. |

`MusicBrainz` çubuk/refine/canary için değişmez; panelin kayıt, sürüm, label ve stil istekleri `MusicBrainz:panel` rezervasyonlarını kullanır. Her kuyruk kendi içinde 1000 ms / 60 dk⁻¹ ile sınırlı; bu artık **birleşik sağlayıcı limiti değildir**. İki bağlam çakıştığında gerçek sağlayıcıya giden istekler birbirine 1 sn’den yakın olabilir. Canlı Spotify ve canlı MusicBrainz kota davranışı ölçülmedi. Sağlayıcı uygunluğu, kaynak atfı ve mevcut yeniden deneme politikası değişmedi.

**Kapılar:** `npm test` 298/298, 0 atlanan; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check`: çıkış 0. `python3 scripts/generic-veri-tara.py`: 60 dosyada 0 eşleşme. Sass’ın mevcut legacy API uyarısı sürüyor. Önceki yerel commit’in içe aktardığı ama izlemeye almadığı `chip-union.ts` ve iki regresyon dosyası değiştirilmeden teslim ağacına dahil edildi.

**Dist:** `dist/whatsThatGenre-plus.js`, 202032 bayt; iki yerel derleme aynı SHA-256: `34d8afcd8e0e6dcc62ad90fcd24e26ca61367a2b1b929121f107669405a229e1`. Bu yerel adaydır; paket/yayın sürüm dizesi değiştirilmedi. Kurulum, push ve merge yok.

**Tekrar üretim:** `WTG_QA_POINTER=1 WTG_QA_SEED=1 node qa/discovery-headless.mjs .scratch/230/after`; tarihsel taban için `git show 993a38c:dist/whatsThatGenre-plus.js > .scratch/230/base.js` ve aynı komuta `WTG_QA_DIST=.scratch/230/base.js WTG_QA_SEED_LEGACY_DISCOGS=1` ekle. `WTG_QA_SEED_SETTLE=1` yalnız 3,5 sn kontrolü içindir. Başsız ve sessiz tarayıcı, sahte sağlayıcılar ve CDP tıklaması kullanıldı. JSON ve koşu günlükleri `.scratch/230/` altında.

# v2.26.0 — Yayın raporu

**HÜKÜM: GEÇER (16/16).** v2.26.0, GitHub’da en güncel kararlı sürüm olarak yayımlandı. Spotify’a kurulum yapılmadı.

- [GitHub sürümü](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/tag/v2.26.0) · [indirilebilir JavaScript](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/download/v2.26.0/whatsThatGenre-plus.js) (201.889 bayt).
- `main` ve `v2.26.0`: `cae1a46aa36845d249686ab81973b65cf2339a56`. Önceki yayımlanmış `main` (`0e77666bba14836a88c1fb86ed814a4354291ab3`) üstüne tek fast-forward commit; force-push yok. Ayrık yerel geçmiş değiştirilmedi. İncelenen aday `993a38c91cf59cbb5ed62181898b3c3d6e79716c`; aday dist SHA-256 `7107eeb38fe1c340b4d7f1f382a944482240856348ce048bff5fc4e8efd8f184`. Yayın dist’iyle farkı yalnız iki sürüm dizesi (`2.20.0`, `2.22.0` → `2.26.0`).
- Temiz aday ve yayın kopyalarında ayrı `npm ci`, `npm test` (**287/287**, 0 atlanan), `npm run typecheck`, `npm run lint`, `npm run build-local`, `python3 scripts/generic-veri-tara.py` (**57 dosya, 0 eşleşme**) geçti. [GitHub CI](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/runs/47027588302): tam yayın commit’inde **2/2** (`Typecheck`, `dist/ in sync with source`).

| Doğrudan indirilen kopya | SHA-256 |
| --- | --- |
| [GitHub Release varlığı](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/download/v2.26.0/whatsThatGenre-plus.js) | `f38780399b47fdbb8ece62c7573d84aa15a9ffbb8317c944746eb442e0a732b1` |
| [GitHub Raw `main`](https://raw.githubusercontent.com/AbdullahPesteli/whatsThatGenre-plus/main/dist/whatsThatGenre-plus.js) | `f38780399b47fdbb8ece62c7573d84aa15a9ffbb8317c944746eb442e0a732b1` |
| [jsDelivr `@main`](https://cdn.jsdelivr.net/gh/AbdullahPesteli/whatsThatGenre-plus@main/dist/whatsThatGenre-plus.js) | `f38780399b47fdbb8ece62c7573d84aa15a9ffbb8317c944746eb442e0a732b1` |

İlk okumada CDN eski `a3abbb1c…` paketini döndürdü. Dosya bazlı purge `rITr33IYey5FTdPO` tamamlandı; üç uç tekrar indirildi, yayın dosyasıyla üçü de `cmp` ile bayt eşit.

- Komşular paneli aynı 120 parçalık fikstürde 56/120 → 119/120 dolu. Canlı Spotify oynatılabilirliği ve eksik MusicBrainz yanıtları ölçülmüş sayılmadı.
- `WTG_QA_SEED=1`: bağımsız incelemede anında tıklama 3/5, 3,5 sn bekleme ile 5/5. Rapor satırı düzeltildi; ürün takibi `t_722375f0`.
- `npm audit --omit=dev`: 0 bulgu. Değişmeyen geliştirme/derleme bağımlılıklarıyla tam denetim 6 bulgu (5 orta, 1 kritik); bu sürümde bağımlılık yükseltmesi yapılmadı.

---

# v2.25.0 — Yayın raporu

**HÜKÜM: GEÇER (9/9).** v2.25.0, GitHub’da en güncel kararlı sürüm olarak yayımlandı. Jack’in kapanış kararıyla depoya özel sosyal önizleme yüklemek isteğe bağlıdır; yayın kapısı değildir.

- [GitHub sürümü](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/tag/v2.25.0) · [indirilebilir JavaScript](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/download/v2.25.0/whatsThatGenre-plus.js), 197.280 bayt.
- `main` ve `v2.25.0`: `0e77666bba14836a88c1fb86ed814a4354291ab3`. GitHub ana dalı `e8125f0846af5bd15f138d7b224b829e85b01f44` üzerine tek fast-forward yayın commit’i; force-push yok. İncelenen `0cc294fdf8924a59540ec63c03df0496489e8689` adayıyla `src` birebir aynı. Yayın dist’i adaydan yalnız `2.22.0` → `2.25.0` sürüm dizesinde farklı.
- Bağımsız yeniden inceleme: `INCELEME-225.md`, 9/9; kaynak rozeti 9,25:1. Canlı Komşular çipi arızası bağımsız başsız koşuda yeniden üretilmedi; normal veri akışında çip doğrulandı, Jack kurulu adayın çalıştığını bildirdi.
- Yerel aday ve yayına alınan sürüm: iki ayrı `npm ci`, `npm test` (**271/271**, 0 atlanan), `npm run typecheck`, `npm run lint`, `npm run build-local`; `generic-veri-tara`: **56 dosyada 0 eşleşme**. [GitHub CI](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/runs/47008431206): tam yayın commit’inde **2/2** (`Typecheck`, `dist/ in sync with source`).

| Doğrudan indirilen kopya | SHA-256 |
| --- | --- |
| [Yayın eki](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/download/v2.25.0/whatsThatGenre-plus.js) | `a3abbb1c2e4a23d03b46093caea5db94a358980d8565bf94fff34091e099ba43` |
| [Raw main](https://raw.githubusercontent.com/AbdullahPesteli/whatsThatGenre-plus/main/dist/whatsThatGenre-plus.js) | `a3abbb1c2e4a23d03b46093caea5db94a358980d8565bf94fff34091e099ba43` |
| [jsDelivr @main](https://cdn.jsdelivr.net/gh/AbdullahPesteli/whatsThatGenre-plus@main/dist/whatsThatGenre-plus.js) | `a3abbb1c2e4a23d03b46093caea5db94a358980d8565bf94fff34091e099ba43` |

Üç kopya yerel dist ile `cmp` ile bayt bayt eşleşti. jsDelivr ilk okumada v2.13.0’ı verdi; purge `finished` döndü ve ardından üç standart URL okuması da yeni SHA’yı verdi.

| Yayımlanan kare | Boyut |
| --- | ---: |
| `01-genre-card.png` | 238.808 bayt |
| `02-artist-panel.png` | 389.454 bayt |
| `04-bar-chips.png` | 26.780 bayt |

Jack’in 3 Aralık 2026 tarihli gerçek Spotify kareleri kırpıldı; panel karesi ayrıca küçültüldü. Üç README bağlantısının GitHub’dan indirilen PNG’leri yayın kopyasıyla bayt-eş. Jack’in güncel üç kare kapısı uygulandı; `03-neighbours.png` yok ve ana README’de bağlantısı bulunmuyor.

GitHub açıklaması, yedi topic (`discogs`, `genre`, `genres`, `music-discovery`, `spicetify`, `spicetify-extensions`, `spotify`) ve [website](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest) canlı doğrulandı. [Sosyal kart PNG’si](https://github.com/AbdullahPesteli/whatsThatGenre-plus/blob/main/docs/social-preview.png) depoda ve [ekran görüntüleri README’sinde](https://github.com/AbdullahPesteli/whatsThatGenre-plus/blob/main/docs/screens/README.md) bağlantılı. Özel Open Graph önizlemesi ayarlanmadı: izole tarayıcı [Settings](https://github.com/AbdullahPesteli/whatsThatGenre-plus/settings) için `Page not found` döndü; dışarıdan görülen `og:image` GitHub’ın otomatik görseli. Jack’in kararıyla Settings → Social preview yüklemesi isteğe bağlı bir depo sahibi adımıdır.

Yayın işçisi Spotify’a dokunmadı. Jack, yayınla aynı SHA’ya sahip dosyanın kullanıcının Spotify’ında kurulu ve çalışır olduğunu doğruladı.

---

# 2.24.2 — Benzer sanatçı tıklaması ve Komşular tanısı

**Yerel aday hazır.** Kurulu 2.22.0 dist’inde kapanma başsız Chrome’da gerçek pointer ile yeniden üretildi; adayda aynı panel açık kalıyor, başlık seçilen sanatçıya dönüyor ve veri beklerken üç iskelet satırı çıkıyor. Veri hatasında aynı panelde «Sanatçı bilgisi yüklenemedi · Yeniden dene» görünür. Yeniden deneme başarılı yanıtı aynı panele çizer.

### Kök neden

Taban `89d3d0d` dist’i; SHA-256 `5e1ddf9264264aed729dac5d413e3bc26ef3d731f2909177a53753a7178d17f1`. 1000×900 Chrome, sağ kolon, `isTrusted=true`. İlk fikstür yalnız popup’ın × dinleyicisini içerdiği için hata görünmedi. Yeni koşu [Spicetify v2.46.7 overlay dinleyicisinin](https://github.com/spicetify/cli/blob/v2.46.7/src/jsHelper/spicetifyWrapper/popup.js) `contains(event.target)` kararını aynı DOM sınırında çalıştırır; canlı Spotify oturumu değildir.

| Çağrı | Ölçüm | Sonuç |
| --- | --- | --- |
| Satır → `select()` → iskelet | Sabit ve klonlanan kartta `click=1`, `select=1`, hedef sanatçı isteği başladı | Olağan kapanmada erken çıkış yok; senkron çizim tıklanan satırı DOM’dan çıkardı. |
| Tık → host overlay | İki koşuda da overlay’e ulaştı, `inside=false`, `hide=1` | **Kapanmayı başlatan olay kabarması.** Host artık bağlı olmayan eski hedefi dış tık saydı. |
| 500 ms bağlılık kontrolü → `dismiss(popup-detached)` | Taban `1`, aday satır tıklamalarında `0`. Ayrı sökme testinde ilk ölçüm açık, iki kalıcı kopuk ölçümde `1`. | Sayaç kabuğun kapanmasını sonradan kaydediyor; timer ilk sebep değil. |
| Tık sırasında geçici kabuk kopması → `select()` | Taban `click=1`, `select=0`, `hide=0`; eski başlık kaldı. Aday `click=1`, `select=1`, `dismiss=0`, yeni başlık. | Erken çıkış ayrı bir **tepkisizlik** yolu, normal kapanmanın nedeni değil. |

Satır tıklaması özgün olay yolu üzerinden tanınır; `preventDefault` ve `stopPropagation`, iskelet çiziminden önce çalışır. Tık sırasında geçici DOM kopması seçimi engellemez. Kullanıcı kapatmaları (×/Esc/backdrop) ve gerçek kabuk kopması ayrıdır; başka bir kart açıldığında eski kart emekliye ayrılır.

### İki girişin ölçümü

| Tıklama | handler_çağrıldı | panel_açıldı |
| --- | --- | --- |
| Benzer sanatçı, taban; churn’süz ve klonlu | 1 / 1 | Hayır; var olan panel kapandı. |
| Benzer sanatçı, aday; churn’süz ve klonlu | 1 / 1 | Evet; aynı panel açık, yeni başlık, `dismiss=0`. |
| Komşular, başsız normal katalog; taban → aday | Taban: 9 GraphQL çağrısıyla doğrulandı → aday: `calls=1`, `opened` | Evet → evet. |
| Komşular, aday; veri boş / popup API kullanılamıyor / host kabuğu bağlamıyor | Her biri `calls=1`; sırasıyla `empty`, `disabled`, `error` | Hayır; gerekçe sayaçta, bildirim görünür. |
| Komşular, operatörün canlı ölçümü (kurulu taban) | Ölçülmedi; canlı sayaç yok | Hayır, 0/3. |

`localStorage.setItem('wtg:debug','1')` ile tanı açılır; çip kurulduğunda `window.__wtgPanelDebug.family` `calls=0`, `last=idle` ile başlar. Tıklama işleyiciye ulaşırsa sayaç artar; akış `loading`, `opened`, `empty`, `disabled`, `busy`, `stale` veya `error` ile ayırt edilir. Canlı Komşular vakasının hangi dala düştüğü doğrulanmadı; başsız verili başarı canlı doğrulama yerine geçmez. Veri yokken önceki sözleşme korunur: boş sonuç paneli açılmaz ve kullanıcıya bildirim gösterilir.

### Kabul ve teslim

- `WTG_QA_PANEL_CLICK=1 node qa/discovery-headless.mjs <çıktı>`: kurulu taban **kırmızı**, aday **9/9 yeşil**. [Önce](qa/evidence-2242/01-once.png) → [sonra](qa/evidence-2242/02-sonra.png) → [hata/yeniden dene](qa/evidence-2242/03-hata.png). [Taban ölçümü](qa/evidence-2242/baseline.json), [aday ölçümü](qa/evidence-2242/panel-click.json).
- `node qa/panel-click-mutants.mjs`: kabarma engeli kaldırıldı, erken çıkış geri geldi ve tek ölçümle kapatma mutantları **3/3 kırmızı**. Eski churn kapısı **4/4 mutant kırmızı**; kontrol derlemeleri adayla bayt-eş.
- `npm test` **271/271**, atlanan 0; `typecheck`, `lint`, `build-local`, `git diff --check` başarılı; `generic-veri-tara` **56 dosyada 0 eşleşme**. Başsız panel, klonlama, geçmiş, durum, sidebar, tipografi, aile ve aile girişi kapıları geçti.
- `dist/whatsThatGenre-plus.js`: **197.280 bayt**, SHA-256 `db8d703867d239667f76c91064e45c7404fb8f2c9458b83c3a0e05254474d692` (paket damgası 2.22.0 olarak bırakıldı). Kurulum, canlı GUI etkileşimi, push ve merge yok.

---

# 2.24.1 — Kaynak rozeti ve metin alt sınırı

**Yerel aday hazır.** Kaynak rozeti artık **10 px**, tam opak, `#1ed760`, `font-weight: 600` ve `letter-spacing: .02em`. Kod ve README, dekoratif olmayan metin için 10 px alt sınırını ve 10–11 px için en az 7:1 kontrastı kaydediyor. Kaynak taramasında 8 px metin kalmadı; 9 px avatar baş harfi stili de kaldırılarak ortak 11 px stiline dönüldü. Oynatma simgeleri ve boşluk ölçüleri değişmedi.

| Senaryo | Boyut | Renk | Zemin | Oran | Kapı |
| --- | ---: | --- | --- | ---: | --- |
| Taban | 8 px | `#1db954` · %80 opak | `#181818` | **4,81:1** | KIRMIZI · boyut + kontrast |
| Aday | 10 px | `#1ed760` · %100 opak | `#181818` | **9,25:1** | YEŞİL |
| Mutant: eski boyut | 8 px | `#1ed760` · %100 opak | `#181818` | **9,25:1** | KIRMIZI · boyut |
| Mutant: eski opaklık | 10 px | `#1ed760` · %80 opak | `#181818` | **6,30:1** | KIRMIZI · kontrast |
| Mutant: eski renk | 10 px | `#1db954` · %100 opak | `#181818` | **6,87:1** | KIRMIZI · kontrast |

Başsız Chrome, Spotify’ın varsayılan oynatıcı renkleriyle oluşturulan yerel fikstürde gerçek dist’i çalıştırdı. Aynı test görünür tür satırı metinlerinin hesaplanan CSS değerlerini okur, ön planı alfa ve opaklıkla zemine bileştirir, WCAG bağıl parlaklığı üzerinden oranı hesaplar ve ≥7:1 ile ≥10 px eşiklerini doğrular. Adayın 9,25:1 değeri sabit beklenen sayı değil, ölçüm sonucudur. Taban aynı testte 1, aday 0 ile çıktı. Mutantların her biri ayrı kaynak kopyasında derlendi ve hedeflenen nedenle 1 ile çıktı; değişiklik yapılmayan kontrol kopyası adayla bayt-eş.

![Başsız Chrome’da 10 px MANUAL kaynak rozeti, 3× piksel yoğunluğunda yakın plan](qa/evidence-2241/source-badge.png)

- `WTG_QA_POINTER=1 WTG_QA_SOURCE_BADGE=1 node qa/discovery-headless.mjs .scratch/badge` ve `node qa/source-badge-mutants.mjs`: aday yeşil, **3/3 mutant kırmızı**.
- `npm test`: **271/271**, atlanan 0. `generic-veri-tara`: **56 dosyada 0 eşleşme**. `typecheck`, `lint`, `build-local`, `git diff --check`, başsız tipografi **T1–T6 (20 rol)** ve aile girişi **6/6** geçti.
- `dist/whatsThatGenre-plus.js`: **196.470 bayt**, SHA-256 `a4177149af647b2d063114f14a4e9d742d12dcb2919ebe1caa6bf57dd073cc0c`; yeniden derleme bayt-eş. Kurulum, canlı Spotify etkileşimi, push ve merge yapılmadı.

---

# 2.21.1 — Tür araması: 2,5 / 6 / 8 saniye

**Yerel aday hazır.** Türün henüz bilinmediği ilk karede «Tür aranıyor…» görünür. İlk isabet gerçek kaynak rozetiyle yazılır; arka plan isabeti aynı satıra sessizce gelir. Ağ kapalı olsa veya tüm kaynaklar erken boş dönse de son-çare satırı 8. saniyeden önce çıkmaz. Geçerli önbellek, yerel sözlük ve manuel seçim ekranda kalır; hareketi azaltma tercihinde metin nabızsızdır.

| Aşama | Tavan | Ölçülen (medyan / p90, ms) | Kullanıcı ne görür |
| --- | --- | --- | --- |
| Hızlı — önbellek, sözlük, iTunes şarkı, Deezer şarkı | 2.500 ms | 676 / 707 → **669 / 710** (iTunes fikstürü) | Downtempo · iTunes; sonuç yoksa «Tür aranıyor…» |
| Arka plan — Deezer albüm, MusicBrainz, Discogs, eski albüm/sanatçı basamakları | İlk başlangıçtan 6.000 ms | 3.339 / 3.382 → **2.857 / 2.860** (Deezer albüm fikstürü) | Jazz · Albüm · Deezer; kutu veya tıklama yok |
| Tam sonuçsuzluk | Hata **8.000 ms'den önce yok** | 6.021 / 6.022 → **8.017 / 8.019** (asılı yanıtlar); erken boş yanıtta **8.018 / 8.020** | Nabızlı «Tür aranıyor…», ardından «Tür bulunamadı · Tekrar dene» |

- Yukarıdaki süreler gerçek başsız Chrome'da (`--headless=new --mute-audio`) dış ağ kesikken görünür ilk kareye kadar ölçüldü; senaryo başına 5 tekrar. Son ağ iptali asılı yanıtlarda fikstür başlangıcından 6.009–6.016 sn: ağ tavanı isteğin başlangıcından 6 sn, ölçümde sayfa hazırlığı ve zamanlayıcı farkı da var. Aday **20/20**. Tabanın B/C senaryoları **10/10 kırmızı**: B'de sessiz güncelleme öncesi nabız yok; C'de hata yaklaşık 6. saniyede. Bu taban fikstüründe statik arama metni zaten görünüyordu.
- `node qa/genre-timing-mutants.mjs`: merdivensiz, erken hata, arama durumsuz ve ayrık sabit **4/4 kırmızı**. Kontrol derlemesi dist ile bayt-eş; yalnız merkezî son sınırı 3 sn'ye alıp gerçek satırı ölçen kontrol yeşil, tüketiciye 8 sn sabitleyen mutant kırmızı.
- `npm test` **271/271**, atlanan 0. `typecheck`, `lint`, `build-local`, `git diff --check` yeşil; `generic-veri-tara` **55 dosya / 0 eşleşme**. Başsız dayanıklılık 14/14, aile girişi, aile/radyo, Modjo, Thank You, Matador/CORS ve tipografi yeşil. Yeniden derleme bayt-eş; mevcut Sass legacy uyarısı değişmedi.
- Kapsam listeleri değişmedi: 60 ve 20 parça aynen koşuldu. 60'lık tek geçişte 59 → 58 isabet: **Storm** adayda iTunes sanatçı isteğinin zaman aşımına uğradı; eşli tekrarda ikisi de aynı `Alternative · Sanatçı` sonucunu verdi (2.286 → 2.780 ms). **Rhubarb** iki tarafta da bulundu; tek geçişte aday MusicBrainz, taban sanatçı kaynağından döndü. 20'lik listede **17 → 17**, kaynak ve türler eşit. Canlı Node HTTPS medyanı 60 için 107,5 → 98 ms, 20 için 129,5 → 131,5 ms. Aşağıda 2.20.0 tarihsel değerleri korunup yalnız yeni ölçüm süresi eklendi; `†` ilk geçişteki zaman aşımıdır. Ham süre, 8 sn hata boyama süresi değildir.
- Dist: 191.996 bayt, SHA-256 `c5fda15ddce64046ff53c5357d44c5a09259dc9c5d1355d7017c53870ecfce30`. Kurulum, canlı Spotify etkileşimi, push ve merge yok.

---

# 2.17.0 kartı — Parçanın ailesi girişleri (2.20.0 tabanı)

**Yerel aday hazır.** Çift halka kaldırıldı. 24 px `Tümü` / `All` çipi, türlerin sonunda kaynak rozetinden önce yer alıyor. Tık ve Enter mevcut aile panelini rota değiştirmeden açıyor. Kapak menüsü sağ tık veya Shift+F10 ile açılıyor; Tab öğeleri dolaşıyor, Esc kapağa odak döndürüyor, dış tık ve parça değişimi menüyü kapatıyor.

| Kabul | Ağsız başsız Chromium sonucu |
| --- | --- |
| A/B — birincil giriş | Tabanda çip yok ve eski ikon var; adayda bir `Tümü` çipi, eski ikon sayısı 0. Gerçek işaretçi ve Enter aile panelini açtı; rota değişimi 0. İngilizce etiket `All`. |
| C — üç hedef | Menüden aile paneli; parça seed isteğinden `spotify:radio:track:<id>` ile `Player.playUri`; çalan sanatçının paneli ve doğrulanmış profil URI’si. |
| D — klavye | Kapak Tab ile odaklanıyor. Shift+F10 aynı menüyü açıyor; Tab birinci → ikinci → üçüncü öğe; Esc kapatıyor. |
| E — geçersiz seçenekler | Tür kanıtı yoksa aile çipi ve menü öğesi yok; sanatçı/parça kimliği yoksa ilgili öğe yok. Tür var ama sağlayıcılar hiç öneri döndürmezse boş panel açılmaz: bildirim gösterilir ve çip kaldırılır. |

- Doğan kırmızı: `WTG_QA_FAMILY_ENTRY=1 WTG_QA_POINTER=1 WTG_QA_DIST=<taban-dist> node qa/discovery-headless.mjs <çıktı>` → taban 5/5 kırmızı, adayda aynı denetimler 5/5 yeşil. `node qa/track-family-entry-mutants.mjs` → 4/4 hedefte kırmızı: çip açmıyor, eski ikon geri geliyor, radyo hedefsiz, Esc kapatmıyor.
- Regresyon: `npm test` **271/271**, atlanan 0. Başsız modlar: dayanıklılık **14/14**, aile/radyo **7/7**, tipografi, panel durumu **4/4**, panel churn, seed **5/5**, Thank You ve Matador yeşil. `node qa/track-family-mutants.mjs` → 5/5 kontrol yeşil, 9/9 mevcut mutant hedefte kırmızı; kontrol derlemeleri aday dist ile bayt-eş.
- `typecheck`, `lint`, `build-local` ve `git diff --check` başarılı; `python3 scripts/generic-veri-tara.py`: **55 dosya / 0 eşleşme**. Dist: 191171 bayt, SHA-256 `d05db6f620b88dd32b6741b29e355e1ae43d98e90c024e7c4933e67b12e352e0`.
- Üç kare `.scratch/217/verified/`: `01-tumu.png`, `02-kapak-menusu.png`, `03-menuden-aile.png` (After Hours test fikstürü; gerçek katalog veya canlı oynatma kanıtı değildir).
- 2.17.0 kartı, daha yeni 2.20.0 tabanının üzerine uygulandı; paket, kilit ve manifest geriye çekilmedi. Kurulum, canlı Spotify etkileşimi, push ve merge yapılmadı.

---

# 2.19.0 — Parça merkezli aile paneli

**Yerel aday:** Ağsız Modjo senaryosunda Taylor Swift **1 → 0**, French House komşuları **0 → 4** (Daft Punk, Stardust, Cassius, Alan Braxe). Beş öneri var; liste sekize tamamlanmıyor. Alt çubuk ve tür kartının tür merkezli keşfi değişmedi.

| Çip | Kaynak | Granülerlik | Öneri kaynağı |
| --- | --- | --- | --- |
| French House (Modjo) | Discogs | İnce stil, ilk çip | `Stil · Discogs`: stil terimiyle Spotify adayları. Discogs yanıtı yoksa fikstürde `Stil · MusicBrainz`. |
| House (Modjo) | MusicBrainz | French House yanında daha geniş, soluk | Açıklama; Modjo testinde öneri araması başlatmaz. |
| Pop (Modjo) | iTunes | Geniş, soluk | Yakın sonuçlar yoksa `Geniş · iTunes`; normal Modjo senaryosunda Pop araması yok. |
| Dance (Thank You) | iTunes | Geniş | Çip korunur; öneri `Sanatçı · Spotify` ve `Plak şirketi · MusicBrainz`. |
| Türden bağımsız | Spotify, MusicBrainz | Çalan kayıt/ilk sanatçı; eşleşen resmî albüm ve doğrulanmış plak şirketi | `Sanatçı · Spotify` → `Albüm · MusicBrainz` → `Plak şirketi · MusicBrainz` → ince stil; geniş tür ancak bunların tümü boşsa. |

**Birleştirme:** Aynı tür yazımının tek çipi kalır; eşit granülerlikte Discogs → MusicBrainz → Last.fm → Spotify → iTunes sırası uygulanır. Last.fm sıralamada tanımlı; bu sürüm ayrı bir Last.fm ağ isteği yapmaz. Daha geniş, farklı etiket silinmez; soluk çip olur. Oynatılabilir sonuçlar Spotify parça/album URI’si ve sanatçı ID’siyle birleşir; ada göre birleşmez. Aynı kimliğe dair en yakın bağ (sanatçı, albüm, şirket, ince stil, geniş) kazanır. Benzer parçalar en çok 8 ve sanatçı başına en çok 1; çalan parça hariç. Kaynak sanatçılar benzer sanatçı ve albüm bölümlerinden hariç.

## Modjo — önce / sonra

| Taban 2.18.0 | Aday 2.19.0 |
| --- | --- |
| ![Modjo: yalnız Pop ve Taylor Swift](qa/evidence-219/modjo-once.png) | ![Modjo: French House önde ve dört komşu](qa/evidence-219/modjo-sonra.png) |

[Thank You](qa/evidence-219/thank-you.png) · [320 px Modjo](qa/evidence-219/modjo-320px.png). Başsız Chrome, ses kapalı, gerçek CDP tıklaması ve dış ağ engelli. Karelerdeki parça/Spotify önerileri ve Discogs stil yanıtı `qa/cases/modjo.json` ve ilgili QA fikstüründen; canlı öneri sayımı değildir. Salt-okur canlı sorgularda iTunes `Pop`, MusicBrainz’in [kayıt künyesi](https://musicbrainz.org/recording/388b09af-f87d-4e35-91d0-b41f03f364ad/tags) `French House` döndürdü. Discogs API kimlik doğrulama istedi; canlı `French House · Discogs` gösterimi ve Spotify komşu listesi ölçülmedi. [Discogs albüm sayfası](https://www.discogs.com/master/101110-Modjo-Modjo) parçanın albümde olduğunu gösterir; sayfa, fikstürdeki Discogs stil alanını doğrulamaz.

**Kanıt:** `WTG_QA_SEED=1 WTG_QA_POINTER=1 node qa/discovery-headless.mjs <çıktı>`: eski dist ile Modjo ve Thank You hedefleri kırmızı; aday beş senaryoda yeşil (normal Modjo, Thank You, MusicBrainz yedeği, geniş son çare, albüm). 320 px’de panel taşması ve kesilen kaynak rozeti 0. `node qa/family-seed-mutants.mjs`: **4/4 kırmızı**; `node qa/track-family-mutants.mjs`: **9/9 kırmızı**, kontrol derlemeleri dist ile bayt-eş.

**Regresyon:** `npm test` **265/265**, atlanan 0; 8 sıralama örneği ve 2 kimlik birleştirme testi dahil. Başsız QA: dayanıklılık 14/14, aile/radyo 7/7, panel durumu 4/4, panel churn, tipografi ve 2.18 Thank You yeşil. `typecheck`, `lint`, `build-local`, `git diff --check` başarılı; `generic-veri-tara` 53 dosyada **0 eşleşme**. Mevcut Sass legacy API uyarısı sürüyor.

**Dist:** `dist/whatsThatGenre-plus.js`, 184.064 bayt, SHA-256 `65f3301b4018b9a6876bfc2d7cd4278b0b9e507be00425418e1274eeb37398bd`. Kurulum, canlı Spotify oturumu, push ve merge yok.

---

# 2.18.0 — Tür arama kapsamı

**Yerel aday:** doğan-kırmızı «Tür bulunamadı» → **Dance · iTunes**. Canlı ağda sabit 60 parçanın 44 → **58** tanesinde bir kaynak doğrulanmış sonuç döndürdü (%73,3 → **%96,7**, ölçülmüş alt sınır).

## Arama ve kanıt

- İlk sonuç kazanır: iTunes parça → MusicBrainz recording → Discogs release → iTunes albüm araması ve koleksiyon kimliğiyle lookup → sanatçı (iTunes; gerekirse MusicBrainz). Ayarlarda yeni sabit sıra gösterilir; eski tercih verisi silinmez.
- Sıralı ve yinelenmeyen sorgular: tam başlık + ilk kredi; tam başlık + ilk iki kredi; temiz başlık + ilk kredi; temiz başlık. Arama metni eşleşme ölçütü değildir: özgün parça adı, birincil kredi, varyant kimliği ve varsa süre korunur. `W&W` gibi tek harfli birleşik adlar bölünmez.
- Varyant başına en fazla 1,5 s, toplam 6 s. Sonsuza dek bekleyen sağlayıcılar sonraki basamakları tüketmesin diye üst bütçeler: iTunes 2,5 s; MusicBrainz 1,5 s; Discogs 0,5 s; Albüm 0,7 s; Sanatçı 1,5 s; tümüne ortak 6 s tavan. Hızlı cevaplardan kalan süre boşa beklenmez. İsabetten sonra sonraki basamak başlamaz; süre ve parça değişimi sinyalleri ağ işini iptal eder.
- Sanatçı: ilk kredi 2, kalanlar 1 ağırlık; kaynak içindeki sırayla ağırlık azalır. En fazla 8 ayrı kredi, 3 benzersiz tür. Albüm/sanatçı sonucu parça düzeyinde katalog kanıtı değildir; rozet ayrıdır. Sanatçı tahmini bilinen parça/albüm sonucunun üzerine yazılmaz; diğer geçerli isabetler 2.14 parça önbelleğine girer.

| Varyant | Sağlayıcı | İsabet | Süre |
| --- | --- | --- | --- |
| Thank You (Not So Bad) Dimitri Vegas & Like Mike | 2.16.1, ağsız başsız test | Tür bulunamadı | 5025 ms (ekrana kadar) |
| Thank You (Not So Bad) Dimitri Vegas | 2.18.0, ağsız başsız test | Dance · iTunes | 32 ms (ekrana kadar) |
| Thank You (Not So Bad) Dimitri Vegas | iTunes, 60 parça canlı koşusu | Dance | 63 ms |

## Sabit liste — canlı ve eşli ölçüm

`node qa/genre-coverage .scratch/218-base/src` (taban `422d599`, güncel aday; anahtarsız GET, Node, kullanıcı önbelleği yok). Sıra çift/tek satırda dönüşümlü. Tür sonucu dönmediyse erişim hatası, kaynak soğuma süresi veya zaman aşımı `UNMEASURED`; bu satırlar `MISS` kabul edilmedi. Başarı yalnız dönen etiket sayımıdır, bağımsız tür taksonomisi doğruluğu değildir. Kaynaklar bazen 4xx/503 döndürdüğü için sıfır canlı MusicBrainz/Discogs isabeti bu kataloglarda hiç veri bulunmadığını göstermez. Süreler tek koşunun toplam duvar saati; Spotify içi canlı gecikme değildir. Süresi bilinmeyen parçada süre eşleşmesi yapılmadı.

| Basamak | Taban | Aday |
| --- | ---: | ---: |
| iTunes | 42 | 42 |
| MusicBrainz | 2 | 2 |
| Discogs | 0 | 0 |
| Albüm | 0 | 6 |
| Sanatçı | 0 | 8 |
| MISS | 0 | 0 |
| UNMEASURED | 16 | 2 |
| **Doğrulanan kapsam / 60** | **44/60 (%73,3)** | **58/60 (%96,7)** |

| # | Grup | Parça — sanatçı | Taban (ms) | Aday (ms) |
| ---: | --- | --- | --- | --- |
| 1 | TR pop | Şımarık — Tarkan | iTunes: Turkish Pop (325) | iTunes: Turkish Pop (25) |
| 2 | TR pop | Kuzu Kuzu — Tarkan | iTunes: Turkish Pop (54) | iTunes: Turkish Pop (35) |
| 3 | TR pop | Gülümse — Sezen Aksu | iTunes: Pop (82) | iTunes: Pop (94) |
| 4 | TR pop | Hadi Bakalım — Sezen Aksu | UNMEASURED (2502) | Albüm: Pop (1689) |
| 5 | TR pop | Yaparım Bilirsin — Kenan Doğulu | iTunes: Pop (15) | iTunes: Pop (27) |
| 6 | TR pop | Araba — Mustafa Sandal | iTunes: Pop (173) | iTunes: Pop (46) |
| 7 | TR pop | Aşkın Olayım — Simge | iTunes: Pop (49) | iTunes: Pop (57) |
| 8 | TR pop | Bir Sebebi Var — İzel | UNMEASURED (2502) | Albüm: Pop (1728) |
| 9 | TR pop | Yalnız Kuş — Yalın | UNMEASURED (2502) | Albüm: Turkish Pop (1645) |
| 10 | EDM | Thank You (Not So Bad) — Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | UNMEASURED (2501) | iTunes: Dance (63) |
| 11 | EDM | Levels — Avicii | iTunes: Dance (105) | iTunes: Dance (20) |
| 12 | EDM | One More Time — Daft Punk | iTunes: Dance (169) | iTunes: Dance (48) |
| 13 | EDM | Strobe — deadmau5 | iTunes: Electronic (17) | iTunes: Electronic (15) |
| 14 | EDM | Animals — Martin Garrix | iTunes: Dance (16) | iTunes: Dance (20) |
| 15 | EDM | Adagio for Strings — Tiësto | iTunes: Dance (51) | iTunes: Dance (97) |
| 16 | EDM | Satisfaction — Benny Benassi | iTunes: Dance (94) | iTunes: Dance (19) |
| 17 | EDM | Insomnia — Faithless | iTunes: Dance (12) | iTunes: Dance (14) |
| 18 | EDM | A Moment Apart — ODESZA | iTunes: Electronic (41) | iTunes: Electronic (30) |
| 19 | Rock | Bohemian Rhapsody — Queen | iTunes: Rock (17) | iTunes: Rock (82) |
| 20 | Rock | Creep — Radiohead | UNMEASURED (2501) | Sanatçı: Alternative (1709) |
| 21 | Rock | Smells Like Teen Spirit — Nirvana | iTunes: Rock (21) | iTunes: Rock (23) |
| 22 | Rock | Black Dog — Led Zeppelin | iTunes: Rock (65) | iTunes: Rock (50) |
| 23 | Rock | Dream On — Aerosmith | iTunes: Hard Rock (89) | iTunes: Hard Rock (12) |
| 24 | Rock | Paint It Black — The Rolling Stones | iTunes: Rock (150) | iTunes: Rock (127) |
| 25 | Rock | Everlong — Foo Fighters | iTunes: Rock (18) | iTunes: Rock (16) |
| 26 | Rock | Du Hast — Rammstein | iTunes: Metal (56) | iTunes: Metal (356) |
| 27 | Klasik | Clair de lune — Claude Debussy | UNMEASURED (3825) | Sanatçı: Classical (1712) |
| 28 | Klasik | The Four Seasons: Spring — Antonio Vivaldi | UNMEASURED (2501) | Sanatçı: Classical (2326) |
| 29 | Klasik | The Blue Danube — Johann Strauss II | iTunes: Classical (152) | iTunes: Classical (21) |
| 30 | Klasik | Für Elise — Ludwig van Beethoven | iTunes: Instrumental (14) | iTunes: Instrumental (21) |
| 31 | Klasik | Gymnopédie No. 1 — Erik Satie | iTunes: Alternative (41) | iTunes: Alternative (66) |
| 32 | Klasik | Pavane, Op. 50 — Gabriel Fauré | UNMEASURED (2502) | UNMEASURED (2153) |
| 33 | Klasik | Boléro — Maurice Ravel | iTunes: Classical (82) | Sanatçı: Classical (2116) |
| 34 | Klasik | Spiegel im Spiegel — Arvo Pärt | UNMEASURED (2501) | UNMEASURED (2161) |
| 35 | Hip-hop | Lose Yourself — Eminem | iTunes: Soundtrack (15) | iTunes: Soundtrack (16) |
| 36 | Hip-hop | Juicy — The Notorious B.I.G. | iTunes: Hip-Hop/Rap (18) | iTunes: Hip-Hop/Rap (67) |
| 37 | Hip-hop | N.Y. State of Mind — Nas | iTunes: Hip-Hop/Rap (46) | iTunes: Hip-Hop/Rap (46) |
| 38 | Hip-hop | HUMBLE. — Kendrick Lamar | iTunes: Hip-Hop/Rap (47) | iTunes: Hip-Hop/Rap (29) |
| 39 | Hip-hop | Ms. Jackson — Outkast | UNMEASURED (2501) | MusicBrainz: hip hop / dirty south / electronic (1326) |
| 40 | Hip-hop | C.R.E.A.M. — Wu-Tang Clan | UNMEASURED (2502) | Albüm: Pop (1686) |
| 41 | Hip-hop | Alright — Kendrick Lamar | iTunes: Hip-Hop/Rap (24) | iTunes: Hip-Hop/Rap (17) |
| 42 | Hip-hop | California Love — 2Pac, Dr. Dre, Roger Troutman | UNMEASURED (2501) | Sanatçı: Hip-Hop/Rap / Gangsta Rap (3322) |
| 43 | Indie | Reptilia — The Strokes | iTunes: Alternative (15) | iTunes: Alternative (31) |
| 44 | Indie | Fluorescent Adolescent — Arctic Monkeys | iTunes: Alternative (74) | iTunes: Alternative (53) |
| 45 | Indie | 1901 — Phoenix | iTunes: Pop (88) | iTunes: Pop (25) |
| 46 | Indie | Skinny Love — Bon Iver | iTunes: Alternative (11) | iTunes: Alternative (40) |
| 47 | Indie | Myth — Beach House | iTunes: Alternative (25) | iTunes: Alternative (18) |
| 48 | Indie | Heartbeats — The Knife | iTunes: Electronic (17) | iTunes: Electronic (15) |
| 49 | Indie | My Girls — Animal Collective | iTunes: Alternative (70) | iTunes: Alternative (86) |
| 50 | Indie | The Less I Know the Better — Tame Impala | MusicBrainz: psychedelic rock / neo-psychedelia / rock (1107) | Sanatçı: Alternative (2142) |
| 51 | Niche | An Ending (Ascent) — Brian Eno | iTunes: Ambient (36) | iTunes: Ambient (17) |
| 52 | Niche | Rhubarb — Aphex Twin | MusicBrainz: ambient / experimental / electronic (1154) | Sanatçı: Electronic (2203) |
| 53 | Niche | Dopesmoker — Sleep | iTunes: Metal (46) | iTunes: Metal (79) |
| 54 | Niche | Storm — Godspeed You! Black Emperor | UNMEASURED (3001) | MusicBrainz: post-rock / experimental / instrumental (2238) |
| 55 | Niche | Shut Up and Dance — DJ Rashad | UNMEASURED (2509) | Sanatçı: Electronic (2229) |
| 56 | Niche | Xtal — Aphex Twin | iTunes: Electronic (18) | iTunes: Electronic (18) |
| 57 | Niche | Djed — Tortoise | iTunes: Alternative (11) | iTunes: Alternative (12) |
| 58 | Niche | The Great Silence — The Caretaker | UNMEASURED (2502) | Albüm: Electronic (2107) |
| 59 | Niche | A I A : Alien Observer — Grouper | UNMEASURED (2501) | Albüm: Alternative (1851) |
| 60 | Niche | Feral Love — Chelsea Wolfe | iTunes: Alternative (12) | iTunes: Alternative (58) |

## Kapılar

- `npm test`: 253/253; 12 sıralı varyant örneği, albüm kimliği, sanatçı ağırlığı, yanlış eşleşme ve sonucu önbelleğe yazma.
- `node qa/genre-ladder-mutants.mjs`: kontrol yeşil, 4/4 mutant davranış assert’inde kırmızı (parantez, albüm, sanatçı, sıra).
- `WTG_QA_RESILIENCE=1 node qa/discovery-headless.mjs`: 14/14. Taban eski yarış ve 5 s sınırı ile 14/14; aday ilk isabetten sonra yeni istek açmama ve 6 s tavanı ile 14/14. Ortak çevrimdışı, önbellek, yeniden dene, yeniden bağlanma, tür kartı ve harita beklentileri korundu. Başsız Chrome `--headless=new --mute-audio`.
- `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış 0. `python3 scripts/generic-veri-tara.py`: 50 dosya, 0 eşleşme. Sass derleyicisinin mevcut eski API uyarısı sürüyor.
- Dist SHA-256: `3f2fa4a24c8de6b38abac3ca95d1370825e1615c82600c7342dd0c8d312411fd`. Kurulum, push, merge veya deploy yok.

---

# v2.13.0 — Yayın raporu

**HÜKÜM: GEÇER** — bağımsız inceleme 38/38. v2.13.0, GitHub’da en güncel kararlı sürüm olarak yayımlandı.

- Yayın: https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/tag/v2.13.0
- `main` ve `v2.13.0`: `e8125f0846af5bd15f138d7b224b829e85b01f44`. Yayın commit’i GitHub `main` üzerine tek commit olarak fast-forward ile gönderildi; kaynak aday `0743adb571012fbe2634a4dc18f0dd170bcdf28e`.
- Yerel taban ve yayın adayı: `npm ci`, `npm test` (**230/230**, atlanan 0), `npm run typecheck`, `npm run lint`, `npm run build-local` başarılı. `generic-veri-tara`: 43 dosyada **0 eşleşme**. Paket, kilit ve manifest zaten `2.13.0` damgalıydı; yeniden derleme SHA’yı değiştirmedi.
- [GitHub CI](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/runs/46884986953): aynı yayın commit’inde **2/2** başarılı (`Typecheck`, `dist/ in sync with source`).

| Uç nokta (2026-12-02 12:50:33 UTC) | SHA-256 |
| --- | --- |
| [Yayın dosyası](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/download/v2.13.0/whatsThatGenre-plus.js) | `e1873444d7122ece787230e291f0cfd80dbb032c19e71eaecf56ca8c8c905018` |
| [Raw main](https://raw.githubusercontent.com/AbdullahPesteli/whatsThatGenre-plus/main/dist/whatsThatGenre-plus.js) | `e1873444d7122ece787230e291f0cfd80dbb032c19e71eaecf56ca8c8c905018` |
| [jsDelivr @main](https://cdn.jsdelivr.net/gh/AbdullahPesteli/whatsThatGenre-plus@main/dist/whatsThatGenre-plus.js) | `e1873444d7122ece787230e291f0cfd80dbb032c19e71eaecf56ca8c8c905018` |

jsDelivr ilk okumada eski dosyayı verdi. Önbellek temizliğinden sonra üç uç yeniden indirildi; hepsi incelenen 151.843 baytlık dosyayla `cmp` üzerinden birebir eşleşti. Spotify’a kurulum yapılmadı, uygulama yeniden başlatılmadı ve force-push kullanılmadı. Yayın sonrası doğrulama bu yerel rapora eklendi; bunun için ikinci bir commit atılmadı.

---

# 2.15.0 — Parçanın ailesi

**Yerel aday hazır.** Jack’in güncel kabulüne göre radyo çağrısını başsız testte doğrulamak yeterli; canlı Spotify’da gerçek çalma kurulum sonrasında tek tıkla kontrol edilecek. Aşağıdaki örnekler başsız test fikstüründen; gerçek katalog verisi veya Sam Gellaitry için öneri iddiası değildir.

| Bölüm | Kaynak | Örnek | Kapsam |
| --- | --- | --- | --- |
| Aile başlığı ve türler | Mevcut parça türleri + oynatıcının sunduğu sanatçı/parça türleri + `searchGenres` doğrulanmış eşlemesi | House / Leftfield / Future Bass / Deep House / Synth-Pop | Tekrarsız; 4 çip + açılır sayaç. Tür verisi hiç yoksa ikon çizilmez. |
| Benzer parçalar | Tür başına `searchArtists`, sıralı adayların `queryArtistOverview.discography.topTracks` verisi | Track 12.1 · 3:05 | En çok 8; sırada tür eşleşmesi sayısı önde, kaynak sanatçılar hariç. Tıklama `playUri`; rota aynı. |
| Benzer sanatçılar | Tür başına en çok 8 `searchArtists` sonucu | Artist 12, 3 tür aramasında yer alıyor | 6 görünür + kalanlar açılabilir; sanatçı detayı aynı panelde. |
| Albümler | `queryArtistOverview.discography.albums.items[].releases.items[]` | Album 12 | Bir sanatçıdan en çok 2, toplam en çok 4; albüm rotasını açar. |
| Radyo | Spotify masaüstünün «Radyoya git» eylemiyle aynı `inspiredby-mix/v2/seed_to_playlist/{uri}`; dönen Spotify bağlamı `playUri`'ye gider | Fikstür: `spotify:radio:track:0000000000000000000001` | Yerel öneri listesi veya kuyruk üretmez. Spotify hizmeti radyo URI'si veya Spotify playlist URI'si döndürürse o değer değiştirilmeden kullanılır. |

- **Radyo kanıtı:** `src/sources/discovery-extras.ts:187–208` Spotify’ın parça radyosu hizmetinden gelen bağlamı doğrular; `src/app.tsx:1304–1309` bağlamı değiştirmeden `playUri`’ye geçirir. `src/__tests__/track-radio.test.mjs` doğru parça isteğini, tam radyo URI’sini, hizmetin döndürdüğü playlist bağlamını ve hatalı yanıtı sınar. Gerçek fare tıklamasında yakalanan `playUri` argümanı `spotify:radio:track:0000000000000000000001`; ham kayıt `qa/track-family-radio.json`. Canlı Spotify’da URI biçimi ve gerçek çalma ölçülmedi; kurulum sonrası tek tık doğrulaması Jack’te. Kullanıcının çalan müziğine dokunulmadı.
- **Boş/yavaş kaynak:** Etiketi olan parça için sonuç yoksa panel hiç açılmaz, ikon devre dışı kalır. Kaynak arızası yalnız etkilenen bölümü gizler. Panelden önce ikonun yanında yükleme göstergesi görünür; böylece boş modal açılmaz. Başsız dolu fikstürde ilk gösterge **14,8 ms**, sonuçlar **452,1 ms**; aşama bütçeleri toplamı 7,75 s. Canlı ağ süresi ölçülmedi.
- **Kapılar:** `WTG_QA_POINTER=1 WTG_QA_FAMILY=1 node qa/discovery-headless.mjs` → 4/4 senaryo (dolu, sonuçsuz, kısmi kaynak hatası, türsüz); 2.14.0 doğan kırmızı: ikon 0 ≠ 1. `node qa/track-family-mutants.mjs` → dört mutantın dördü beklenen nedenle kırmızı; kontrol derlemesi dist ile bayt-eş. `npm test` 233/233, tipografi T1–T6 ve standart panel state koşusu 4/4. Ek proxy’li panel state koşusunda ilk aday denemesinde B/C zaman aşımına uğradı; tekrar aday 4/4, 2.14 tabanı A1 zaman aşımıyla 3/4. Typecheck/lint/build-local çıkış 0; `generic-veri-tara` 47 dosyada 0. Derlemede mevcut Dart Sass API uyarısı var.
- **Dist SHA-256:** `1ccc8ed99faaf6a3481fe55e3436c579971f0558282e3d3e4e7dfb8f0db6671a`. Kareler: `01-aile-ikonu`, `02-aile-paneli`, `02b-uc-bolum`, `03-aile-bos`. Kurulum, push ve merge yok.

---

# 2.13.0 — Tür başına tek panel kaydı

**Yerel aday doğrulandı.** Aynı türe dönüldüğünde 30 dakika dolmamışsa son sanatçı, ← geçmişi ve kaydırma konumu geri gelir. Kaydı olmayan tür kapalı başlar. Kapatmak kaydı silmez. Popup yeniden çizimi çalmayı yeniden başlatmaz ve eski kart görünür kalmaz.

| Durum | Kim tutuyor | Ne zaman sıfırlanır |
| --- | --- | --- |
| Sanatçı, son 10 geri adımı, kaydırma ve son değişim zamanı | Modül düzeyinde `panelState`; doğrulanmış Spotify tür kimliği, yoksa `term:` önekli normalleştirilmiş tür kimliği. Sonradan kimlik doğrulanırsa geçici kayıt taşınır. | Son seçim/gezinme/kaydırma değişiminin üstünden ≥30 dk geçince, sonraki açılışta; sayfa yenilenince de bellek silinir. Sırf geri yükleme süreyi uzatmaz. |
| Panel görünürlüğü | Yalnız canlı kartın denetleyicisi; DOM görünürlüğü bunun çıktısı | ×, Esc, panel arka perdesi veya kart kapanışı; tür kaydı korunur. |
| Kart sahipliği ve yeniden bağlama | `genreRequestId` + tek canlı kart; işaretli kopya ya da aynı popup içindeki boş içerik yuvası yeniden bağlama hedefidir. | Yeni kart açılınca veya popup kapanınca; eski kart etkisizleştirilir ve kaldırılır. Geçici ayrılma iki ardışık 500 ms örnek boyunca tolere edilir. |
| Çalan satır | Spotify `Player.data` (parça + sanatçı bağlamı + duraklama durumu) | Oynatıcı durumu değişince; panel kapanışı oynatma durumunu değiştirmez. |

`localStorage.setItem('wtg:debug','1')` sonrası `window.__wtgPanel` bir kopya sunar: `{open, genreId, artistId, history}`. Sanatçı üstverisi ve bekleyen istekler çizim verisidir; DOM’dan sanatçı/geçmiş okunmaz. Kaydırma girdisi yalnız scroll olayında kayda işlenir, tekrar çizimde kayıt uygulanır.

| Başsız Chrome, gerçek CDP girişi | 2.12.2 tabanı | 2.13.0 adayı |
| --- | --- | --- |
| A1 · Kartı kapat, aynı türü aç | Panel yok | Sanatçı + ← + aynı kaydırma |
| A2 · Farklı tür, host eski kartı geri takıyor | 2 kart | 1 kart, panel kapalı |
| B/C · Parçaya tıkla, popup içeriğini baştan çiz, eski klonu tak | Panel yok | 1 kart / 1 panel / 1 görünür panel; aynı sanatçı, kaydırma ve çalan satır; 1 oynatma çağrısı |
| TTL · 29:59.999 ve 30:00.000 | İlk sınırda geri yükleme yok | İlk sınırda açık, ikinci sınırda kapalı |

Kareler: [Aynı tür](qa/evidence-2130/01-ayni-tur.png) · [Farklı tür](qa/evidence-2130/02-farkli-tur.png) · [Yeniden çizim ve çalan satır](qa/evidence-2130/03-yeniden-cizim.png) · [Ölçüm](qa/evidence-2130/panel-state.json).

- `WTG_QA_PANEL_STATE=1 node qa/discovery-headless.mjs qa/evidence-2130`: 4/4. Aynı testler 2.12.2 dist’inde 4/4 beklenen kırmızı.
- `node qa/panel-state-mutants.mjs`: 4/4 kırmızı (DOM’u otorite sayma, eski kartı bırakma, TTL’yi kaldırma, istek kimliğini anahtar yapma). Geçmiş ve churn mutantları da 8/8 kırmızı; üç temiz kontrol derlemesi adayla bayt bayt aynı.
- `npm test`: 230/230, atlanan 0. `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış 0 (mevcut Sass legacy API uyarısı). `python3 scripts/generic-veri-tara.py`: 43 dosya, 0 eşleşme.
- Başsız regresyon: 2.12.1 yükleme/yeniden deneme ve kaynak kontrastı 8,02:1; 2.12.2 churn, iptal ve odak; tipografi 696/760 px kartta 0 px taşma ve 36 px satırlar; 26/26 fare/tekerlek eylemi, 19/19 klavye, 7/7 keşif; tür haritası 42/125 eşleşme, çağrı 125→0. Geçmiş ve klavye testleri yeni kapanış sözleşmesine uyarlandı: geçmişin korunması ve ← için ilave Tab durağı da doğrulanıyor.

Aday dist SHA-256: `e1873444d7122ece787230e291f0cfd80dbb032c19e71eaecf56ca8c8c905018`. Ölçüm sessiz başsız Chrome ve sentetik Spotify fikstürüyle yapıldı; canlı Spotify’a dokunulmadı. Kurulum, push ve merge yok.

---

# 2.12.2 — Benzer sanatçı tıklaması popup yeniden çiziminde kaybolmuyor

**Kök neden fikstürde doğrulandı.** 2.12.1 (`6d01671`) `src/app.tsx:1043–1044` asıl karta bağlı `current()` kullanıyordu; `1716` seçimi daha başta yutabiliyor, `1739–1750` gövde gözlemcisi aynı koşulla paneli kapatıyordu. Ayrıca `1478`'deki satır dinleyicisi DOM klonuna taşınmıyordu. Canlı Spotify'da gözlem yapılmadı; React davranışı başsız Chrome fikstüründe `replaceWith(cloneNode(true))` ile canlandırıldı.

| Gerçek CDP tıklaması | 2.12.1 tabanı (çıkış 1) | 2.12.2 adayı (çıkış 0) |
| --- | --- | --- |
| Eski kart ayrıldı, yeni kart takıldı; aynı satıra `isTrusted=true` | Asıl panel gizlendi. Klonda `Midnight Circuit` kaldı; yalnız `101` isteği | Asıl panel açık kaldı. `The Mothers Of Invention` + ←; `101 → 801` |

### Düzeltme ve davranış kanıtı

- `src/app.tsx:1664–1708`: Aynı mantıksal popup kimliğindeki yeni karta (veya yeniden kurulan kart içeriğine) asıl düğümler taşınıyor. Sadece popup kabuğunu izleyen gözlemci düğümleri geri takıyor, **kapatmıyor**. Açık panelde 500 ms örnekleyici ardışık iki yoklukta kapatıyor; tek yokluk ve yeniden takma kapatmıyor. Tadımlık için ayrı eski gövde gözlemcisi paneli kapatmıyor.
- `1735–1745`, `1813–1847`: `data-artist-id` ile panel üzerinde tek dinleyici; satırı klonladıktan sonra da fare çalışıyor. Aynı sanatçıya iki gerçek tıklama, tek yeni istek ve tek geçmiş adımı. Panel canlılığı `open` + `hidden`; eski yanıtlar ayrıca istek iptaliyle eleniyor.
- `1847–1902`: Yeni başlık ve üç iskelet hemen geliyor. Veri isteği reddedilince panelde «Sanatçı bilgisi yüklenemedi · Yeniden dene» görünür; ikinci tıklama aynı sanatçıyı tekrar ister (`101 → 801 → 801`), yeni geçmiş adımı oluşturmaz.
- Gerçek Esc ve × paneli kapatır; Esc sonrasında odak canlı ızgara düğmesine döner. Dar görünümde panelin kendi arka perdesi kapatır; geniş görünümde panel dışındaki popup başlığına tıklamak kapatmaz.
- `1575`: `localStorage.setItem('wtg:debug','1')` ile panel kurulumunda `window.__wtgPanelDebug` sayaçları açılır: `click`, `select`, nedene göre `dismiss`, `refetch`, `render`. Varsayılan kapalı, temiz sayfada global yok.

### Tekrar ve mutantlar

```sh
WTG_QA_PANEL_CHURN=1 node qa/discovery-headless.mjs <çıktı-dizini>
# Taban için ayrıca WTG_QA_CHURN_ONLY=1 WTG_QA_DIST=<2.12.1-dist>
node qa/artist-churn-mutants.mjs
```

Aynı kaynakların temiz kontrol derlemesi aday dist ile bayt bayt aynı. Dört ayrı kaynak mutantı derlendi ve beklenen davranış iddiasında çıkış **1** verdi: eski kart kimliği ve eski gövde gözlemcisi → yeniden çizim sonrası başlık değişmedi; satır başına dinleyici → klon satır çalışmadı; sessiz kapanma → görünür hata/yeniden deneme yok.

Kareler: [Yeniden çizimden sonra, tıklamadan önce](qa/evidence-2122/01-churn-oncesi-tik.png) · [Tıklamadan sonra, ← ile](qa/evidence-2122/02-churn-sonrasi-tik.png) · [Hata ve yeniden deneme](qa/evidence-2122/03-panel-hatasi.png) · [Ham ölçüm](qa/evidence-2122/artist-churn.json).

### Regresyon

- `npm test`: **230/230**, atlanan yok. `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış **0** (mevcut Sass legacy API uyarısı). `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- 2.12.1 tekrar koşusu: üç iskelet ve `aria-busy`; **8.013,9 ms** sonra hata; reddedilen istek, GraphQL hatası ve geçerli boş sonuç ayrımı; yeniden denemede sanatçı **1→2**, liste **2→2**; kaynak kontrastı **8,02:1**.
- Başsız regresyon: genel keşif **7/7** ve tadımlık, **26/26** fare/tekerlek eylemi, geçmiş **11 ileri / 10 geri**, sanatçı paneli, yan panel, benzer liste genişletme ve uygunluk senaryoları geçti. Tipografi: 696/760 px kartta taşma **0 px**, iki satır türü de **36 px**. Tür eşlemesi: **42/125** eşleşme, **125→0** arama.

Aday dist SHA-256: `e3ab69e9b590726f8d3869e241f67facca35a3884d3345650ec4a7e971280fe8`. Yalnız yerel aday; canlı Spotify'a dokunulmadı, kurulum, push ve merge yok.

---

# 2.12.1 — Sanatçı ızgarası ve kaynak kontrastı

**Yerel aday hazır.** Sanatçı bölümü üç iskeletle açılıyor; hata, zaman aşımı veya boş sonuçta yerinde kalıyor. **Yeniden dene** yalnız sanatçı aramasını tekrar başlatıyor. Kurulum, push ve merge yapılmadı.

## CDP kabulü

Başsız/sessiz Chrome (`--headless=new --mute-audio`), localhost Spotify fikstürü ve gerçek CDP fare olayları kullanıldı. Canlı Spotify penceresine dokunulmadı.

| Senaryo | Gözlenen sonuç |
| --- | --- |
| Açılış | Başlık görünür; `aria-busy="true"`; üç adet 40×40 px daire ve 12 px çubuk. Normal harekette hafif opaklık nabzı, azaltılmış harekette statik. |
| Yanıt yok | 8.016,4 ms sonra «Sanatçılar yüklenemedi» + «Yeniden dene». Bölüm yerinde, 5 topluluk listesi görünür. |
| Arama reddi / GraphQL hata yanıtı | İkisinde de aynı hata satırı ve düğme; boş sonuç olarak gösterilmiyor. |
| Geçerli boş yanıt | «Bu türde sanatçı bulunamadı» + «Yeniden dene». |
| Gerçek düğme tıklaması | Dört durumda da sanatçı istek sayısı **1→2**, liste arama sayısı **2→2**; üç iskelet → sekiz sanatçı. Zaman aşımına uğrayan ilk isteğin geç yanıtı yeni yüklemeyi değiştirmedi. |
| Liste araması reddi | Sekiz sanatçı görünür; liste yok, sanatçı yüklemesi etkilenmedi. Ayrı yavaş senaryoda listenin 6 sn bütçesi korunuyor. |

## Kontrast (WCAG)

Hesap: Chrome `getComputedStyle` rengi gerçek zeminle alfa bileştirildi; bağıl parlaklıklardan kontrast hesaplandı.

| Metin | Boyut | Hesaplanan ön renk | Zemin | Oran |
| --- | ---: | --- | --- | ---: |
| Kaynak (taban) | 11 px | `rgba(255, 255, 255, 0.55)` | `rgb(24, 24, 24)` | 6,08:1 |
| Kaynak (aday) | 11 px | `rgba(255, 255, 255, 0.65)` | `rgb(24, 24, 24)` | **8,02:1** |
| Hata/boş metni | 13 px | `rgba(255, 255, 255, 0.85)` | `rgb(31, 31, 31)` | 12,18:1 |
| Yeniden dene | 12 px | `rgba(255, 255, 255, 0.75)` | `rgb(31, 31, 31)` | 9,75:1 |

Mevcut 20 rolün tipografi kapısı artık tüm ölçülen rollerde 7:1 eşiğini denetliyor; en düşük ölçüm panel bölüm etiketinde **7,59:1**.

## Taban, mutant ve regresyon

Taban commit `18e2d07d1299fc6d0cee7a7fdb572a1912d488a2`, dist SHA-256 `3ece67a99b78f75fc677400d2cd39fc9366e1421a730fd4237778c47bbe1d5fc`. Aynı CDP testi tabanda üç kez beklenen iddiada çıkış **1** verdi: başlık bu fikstürde mevcuttu ama iskelet **0/3**, redden sonra bölüm yok, kaynak **6,08:1**. Aday çıkış **0**.

| İzole mutant | Hedef iddia | Çıkış |
| --- | --- | ---: |
| İskelet kaldırıldı | Üç görünür 40/40/12 hücre | 1 |
| Hata sonrası bölüm silindi | Sanatçı başlığı ve bölümü yerinde | 1 |
| Düğme istek başlatmıyor | Gerçek tıklamadan sonra yeni istek | 1 |
| Kaynak %55 | Kontrast en az 7:1 | 1 |

- `npm test` **230/230**; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check`: **0**. Derlemede mevcut Sass legacy API uyarısı var. `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- Başsız regresyon: genel keşif **7/7**, uygunluk **4/4**, fare/tekerlek **26/26**, panel geçmişi **11 ileri / 10 geri** (900/320 px), tipografi **20 rol**, 696/760 px kartta **0 px** yatay taşma. Dört önceki tipografi mutantı da beklenen iddiada kırmızı.
- Aday dist SHA-256: `23621de4ce5b8b6fc7ae94b82047cf9f101ede000c26814edff0053e979466ec`. İzole kontrol derlemesi bayt bayt aynı.
- Tekrar: `WTG_QA_ARTIST_STATES=1 node qa/discovery-headless.mjs <çıktı-dizini>`; mutantlar: `node qa/artist-states-mutants.mjs`.
- Kareler: [İskelet](qa/evidence-2121/01-iskelet.png) · [Hata ve Yeniden dene](qa/evidence-2121/02-hata-yeniden-dene.png) · [Dolu ızgara](qa/evidence-2121/03-dolu.png). [Ham ölçüm](qa/evidence-2121/artist-states.json).

---

# 2.11.1 — Sanatçı panelinde geri dönüş

**Yerel aday hazır.** Benzer sanatçı aynı panelde açılır; profil yalnız ayrı **Profili aç** eylemiyle açılır. ←, Alt+Sol ve Backspace önceki sanatçıya döner. Son 10 geri adımı panel kapanana kadar saklanır.

![Solda A→B: geri düğmesi odakta. Sağda B→A: Midnight Circuit başlığı odakta, geri düğmesi yok.](qa/evidence-2111/once-sonra.png)

*Kare: 900×800 başsız Chrome’da gerçek fare/klavye ile çizilen panel, iki durum yan yana. Soldaki uzun ad 2.11.0’ın tek satır/üç nokta davranışını korur; tam ad başlığın ipucunda ve panelin erişilebilir etiketinde bulunur.*

## Davranış

| Senaryo | Doğrulanan sonuç |
| --- | --- |
| A → benzer B | Aynı panel DOM öğesi, başlık B, ← görünür, profil rotası yok. |
| ← ile B → A | Son adım tüketilince ← gizli; A başlığı odakta, kaydırma 0. |
| 11 ileri tıklama | Başlangıçla birlikte 12 ayrı sanatçı; tam 10 geri dönüş. En eski A düşer, kalanlar ters sırada. |
| Aynı sanatçıya tekrar tıklama | Gerçek ızgara tıklamasında aynı Spotify kimliği tekrar geçmişe girmez. |
| × → yeniden aç | Eski adımlar gelmez; kapatma odağı açan ızgara düğmesine döndürür. |
| Tab / Alt+Sol / Backspace / Esc | Başlıktan ilk Tab ←; iki geri kısayolu birer adım; Esc kapatır ve odağı açan düğmeye döndürür. |
| Satırın sağ ucu | Chevron yerine sağ bölmesi işaretli panel simgesi; `aria-label` ve `title` aynı: `<sanatçı> panelini aç`. Açıklama İngilizcede de sınandı. |
| 320 px çekmece | A→B→A; başlık ve kapatma düğmesi çakışmaz. |

## Taban ve mutantlar

2.11.0 kaynak devri `5fac43a0d1b52b0334e525494a6c28d71870d23c`; taban dist SHA-256 `84b9406ef3f159cfd6dae45b9f1771e6778eea1c2d9af3b8c914a32b1481ee81`. Aynı yeni başsız test tabanda A→B’ye ulaştı ve «Geçmişli gezinmede geri düğmesi var» kontrolünde **çıkış 1** verdi. Aday **çıkış 0**.

`node qa/artist-history-mutants.mjs`: temiz kopya bayt bayt aynı ve yeşil. Her hata ayrı kaynak kopyasında derlendi; derleme başarılı, davranış testi belirtilen iddiada kırmızı.

| Mutant | Hedef kontrol | Çıkış |
| --- | --- | ---: |
| ← hep gizli | Geçmişli gezinmede geri düğmesi var | 1 |
| Sınırsız yığın | Geçmiş en çok 10 geri adımı tutar | 1 |
| Ardışık aynı sanatçı | Aynı sanatçı art arda geçmişe eklenmez | 1 |
| Kapanışta geçmiş korunur | × ile kapanıp açılınca geçmiş boş | 1 |

## Regresyon ve teslim

- `npm test`: **230/230**. İlgili İngilizce erişilebilir etiket beklentisi yeni sözleşmeye uyarlandı; ayrıca `title` eşitliği kontrol edildi. Satır metni, sıra, panel kimliği, odak ve rota kontrolleri korundu.
- `npm run typecheck`, `npm run lint`, `npm run build-local`: **0**. Mevcut Sass legacy API uyarısı sürüyor. `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- 2.11.0 tipografi ve seçili ızgara testleri yeşil; 696 ve 760 px kartlarda yatay taşma **0 px**, parça ve benzer satırları **36 px**. Tipografi mutantları 4/4, yan panel 5/5, fare 3/3, tür eşleme 3/3 beklenen yerde kırmızı.
- Başsız regresyon: 26/26 fare/tekerlek; 7/7 genel senaryo ve tadımlık; sanatçı paneli, yan panel, benzerleri genişletme, dört relevance senaryosu ve 125 türde eşleme (42 eşleşme; 125 soğuk → 0 sıcak çağrı) geçti.
- Eski `WTG_QA_RELATED=1` yerleşim kontrolü **hem 2.11.0 tabanında hem adayda** aynı iddiada kırmızı: iki sütun döneminden `4px 12px` gap bekliyor, tek sütunlu panel `4px` veriyor. Dört eski mutant aracı da iki uçta aynı yerde duruyor: `artist-panel-mutants` (`multi-panel` deseni), `related-disclosure-mutants` (`no-scroll-into-view` deseni), `discovery-layout-mutants` (kaydırma deseni), `discovery-mutants` (`related-name` filtresi hedef testi seçmiyor). Bu kapılar geçer sayılmadı ve değiştirilmedi.
- Aday dist SHA-256: `3ece67a99b78f75fc677400d2cd39fc9366e1421a730fd4237778c47bbe1d5fc`. İzole kopyadan yeniden derleme bayt bayt aynı.
- Ölçüm ortamı: localhost sentetik Spotify fikstürü ve `--headless=new --mute-audio` Chrome; canlı Spotify ölçümü, kurulum, push, merge yok.

Yeniden koşu: `WTG_QA_PANEL_HISTORY=1 node qa/discovery-headless.mjs <çıktı-dizini>` (taban kırmızısı için `WTG_QA_DIST=<2.11.0 dist>` ekleyin).

---

# 2.14.0 — Tür bilgisi kesintide kaybolmaz

**Yerel aday:** 14/14 başsız kabul, 4/4 mutant beklenen davranışta kırmızı. Canlı Spotify, kurulum, push, merge ve dağıtım yapılmadı.

| Durum | Kaynak | Kullanıcı ne görür |
| --- | --- | --- |
| A · Kayıt var, servisler yanıt vermiyor | `wtg:genre-cache:v1`, yoksa önceki pozitif önbellek | Tür anında görünür ve kalır; güncelleme etiketi veya hata yok. |
| B · Kayıt yok, bağlantı yok, eşleme var | Oynatıcıdan gelen tür veya yerel parça eşlemesi + gömülü sözlük | Tür ve açıklama aynı satırda; örnek «Deeper Soul · Flamingo Pier» → Disco. |
| C · Kayıt ve eşleme yok, ağ kapalı/sonuçsuz | Yerel kontrol ve varsa iki aşamalı arama | «Tür aranıyor…»; 8. saniyede «Tür bulunamadı · Tekrar dene», kırmızı çerçeve yok. |
| D · Kullanıcı yeniden dener | Yeni iki aşamalı arama | İlk eşleşen tür gerçek kaynak rozetiyle görünür. |
| E · Kayıt 31 günlük | Bayat kayıt → canlı eşleşme | İlk kare House, sessizce Downtempo olur ve yeni değer yazılır. |
| Kart açıklaması, çevrimdışı/servis yok | Kayıt + 250/250 Türkçe tek satır | Açıklama hemen kalır; yoksa türün yerel kısa açıklaması. |
| Spotify tür sayfası eşlemesi hata veriyor | Doğrulanmış map kaydı veya ağ | Eski doğrulanmış bağlantı kalır; hiç yoksa yalnız tür sayfası düğmesi yoktur, hata kutusu yok. |

2.21.1 ile güncel parça sözleşmesi: hızlı arama ≤2,5 sn, arka plan merdiveni başlangıçtan ≤6 sn, kesin sonuç yoksa hata 8 sn sonra. O ana kadar «Tür aranıyor…» görünür. İlk isabet sonraki basamakları açmaz; mevcut kaynak hız sınırları korunur ve ilk iTunes denemesi başarısızsa bütçe içinde 800 ms arayla tekrar denenebilir. Kartta açıklama için toplam 5 sn ve kaynak denemesi başına 3 sn; kaynaklar açıklama, ilgili türler ve sanatçı gibi farklı alanları beslediğinden kısa zenginleştirme penceresinde birleştirilir. Spotify map'inde sıcak kayıtta yeniden istek atılmaz, süresi dolmuş pozitif kayıt sessizce doğrulanır. Çevrimiçi olunca açık kart ve çalan parça kendiliğinden kontrol edilir. Eski kayıt yaşı nedeniyle silinmez; parça kaydı 2.000 girişle sınırlıdır.

Sözlük: depodaki `src/data/genres.json` temel alındı (ayrı `hapbilgi/oneliners.txt` bu klonda yok); 60 kaynak-etiketi gerçek açıklamayla değiştirildi. Bir tür sözlüğü, metadata veya güvenilir bir eşleme yokken bilinmeyen bir parçanın türünü tahmin etmez. Deeper Soul eşlemesi [Soundway'in kendi albüm kaydındaki](https://soundwayrecords.com/release/219892-flamingo-pier-flamingo-pier) disco sınıflandırmasını kullanır.

## Sayaçlar

`localStorage.setItem('wtg:diag', '1')` etkinleştirir; `JSON.parse(localStorage.getItem('wtg:diag:v1') ?? '{}')` okur. Birimler `{ok, fail, lastErr}`; geçerli ama eşleşmesiz yanıt `ok`, kazanan nedeniyle yapılan iptal sayaç dışı. `lastErr` son hata kodudur; sonraki başarı onu silmez. Parça adı, URL ve ham hata mesajı yazılmaz. Aşağıdakiler canlı kurulum verisi değil, başsız fikstür ölçümüdür.

| Senaryo | Discogs | MusicBrainz | Apple Music | Kart / Spotify |
| --- | --- | --- | --- | --- |
| Çevrimdışı, sözlükte var/yok | — | — | — | —; parça çağrısı 0 |
| Cache dolu, DNS hatası | 0/2/network | 0/2/network | 0/2/network | — |
| Gerçek tıklama ile kurtarma | 0/1/network | 0/1/network | 1/0/— | — |
| İlk başarılı kaynak, diğerleri asılı | iptal | iptal | 1/0/— | — |
| Tüm kaynaklar asılı | 0/2/timeout | 0/2/timeout | 0/2/timeout | 6 iptal; sonrasında yeni parça isteği yok |
| Kart kaynakları hata, Spotify 2. denemede başarılı | — | — | — | Wikipedia, Wikidata, Musicalyst ve MusicBrainz (card) her biri 0/2/network; Spotify 1/1/network |
| Spotify iki denemede de hata | — | — | — | Spotify 0/2/network; kayıt yoksa düğme yok |

## Tekrar üretim

- `WTG_QA_RESILIENCE=1 node qa/discovery-headless.mjs <çıktı>` — 14/14 aday. Orijinal alt çubuk matrisi 2.13.0 dist'inde 9/9 kırmızı; kartın beş ek senaryosu kart değişikliğinden önce 5/5 kırmızı. `node qa/genre-resilience-mutants.mjs` — kontrol derlemesi dist ile birebir, dört mutant hedef testte kırmızı.
- `npm test` **230/230** (atlanan 0); `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` başarılı. Sass derleyicisinin mevcut legacy API uyarısı sürüyor. `python3 scripts/generic-veri-tara.py` **44 dosyada 0 eşleşme**. Pop rock artık açıklamalı pozitif örnek; sözlük dışı negatif kontrol korundu.
- Başsız kart/panel: 26 fare/tekerlek eylemi; panel durumu ve kaydırma/TTL 4/4; yeniden çizim, seçim ve panelden yeniden deneme geçti. Spotify eşleme: 125 sentetik tür, 42 doğrulanmış rota, 125 soğuk → 0 sıcak istek.
- `dist/whatsThatGenre-plus.js` — SHA-256 `43bb8b009aca53475154c5f597d7e90e6ee7b00e1ba828e6b6d734133b1bc9be`, 158.837 bayt.

---

# 2.16.1 — Parçanın ailesinde sanatçı başına en fazla bir parça

**F1 düzeltildi.** Bu bölüm, 2.15.0 raporundaki «kaynak sanatçılar hariç» parça kuralının yerine geçer. Taban `7aa38af`.

| Bölüm | Kural | Taban → aday kanıtı |
| --- | --- | --- |
| Benzer parçalar | Sanatçı kimliği başına en fazla bir uygun parça. En çok 8 satır; eksik satırlar tekrarla doldurulmaz. | **F1-a:** 2 sanatçı × 5 üst parça → **8 → 2 satır**, tekrar **6 → 0**. Aday: `Track 12.1`, `Track 13.1`. |
| Benzer parçalar / kaynak sanatçı | Kaynak sanatçıya kota veya öncelik ayrılmaz; ortak skora göre yarışır. Çalan parça ve yinelenen parça URI’leri gösterilmez. | **F1-b:** arama sırası `12, 9, 13`; kaynak sanatçının uygun parçası **0 → 1**. Çalan `9.1` atlandı; panel sırası `12.1, 9.2, 13.1`. |
| Benzer sanatçılar | Kaynak sanatçı kendisine benzer öneri sayılmaz. | **F1-c:** `Artist 9` **0 → 0**; `Artist 12`, `Artist 13` kalır. |
| Albümler | Kaynak sanatçının kendi diskografisi önerilmez. | **F1-c:** `Album 9` **0 → 0**; `Album 12`, `Album 13` kalır. |
| Benzer parçalar / geniş korpus | 8 uygun sanatçı bulunursa 8 farklı sanatçıdan 8 parça. | **F1-d:** **8 → 8 satır**, **8 → 8 farklı sanatçı**. |

Tür eşleşmesi sayısı ve en iyi arama sırası skoru belirler; kaynak kimliği bu hesabı değiştirmez. Parça ve albüm adaylarının ilk sekizi ayrı alınır ve ortak sanatçı ayrıntıları bir kez istenir; kaynağın parça adaylığı albüm havuzunu daraltmaz.

**Kanıt:** Başsız Chrome `--headless=new --mute-audio`, gerçek CDP fare tıklaması, sentetik Spotify köprüsü. [İki satırlık aile paneli](.scratch/family-2161/family/04-aile-dar-iki-parca.png). Taban logları `base-narrow.log` ve `base-seed.log`: iki hedef iddia da düzeltmeden önce beklenen nedenle kırmızı. Üç kaynak testi de taban kaynağıyla sınandı: F1-a ve F1-b kırmızı, F1-c yeşil; adayda 3/3 yeşil.

**Mutantlar:** `node qa/track-family-mutants.mjs` — sayaçsız (8 satır), kaynak sanatçı yeniden dışlanmış (0 kaynak parçası), 8’e tekrar doldurma, sanatçı filtresi yok, albüm filtresi yok: **5/5 hedef iddiada kırmızı**. Önceki dört aile mutantı da kırmızı; dört kontrol yeşil ve kontrol derlemeleri aday dist ile bayt-eş.

**Regresyon:** `npm test` **236/236**, 0 atlama; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` başarılı. `python3 scripts/generic-veri-tara.py`: **48 dosya / 0 eşleşme**. Aile QA **7/7**, dayanıklılık QA **14/14**, panel durumu **4/4**, tipografi ve churn yeşil. Önceki bağımsız düzenekle 2.14/2.15 **22/22**; radyo fikstüründe hizmetin döndürdüğü `spotify:radio:track:<id>` bağlamı aynen `playUri`’ye gitti.

Yeniden üretim: `WTG_QA_POINTER=1 WTG_QA_FAMILY=1 node qa/discovery-headless.mjs .scratch/family-2161/family`. Tek senaryo için `WTG_FAMILY_CASE=narrow|seed|seedfilters|full` seçeneklerinden biri; taban için `WTG_QA_DIST=.scratch/family-2161/backup/whatsThatGenre-plus.js`. Ölçüm ve loglar `.scratch/family-2161/` altında.

**Dist:** `dist/whatsThatGenre-plus.js` — 171.302 bayt; SHA-256 `079f207026277e25dd31dc66a5fa2a187b932b89db7c94940f29fd684f6a07a6`. Yerel teslim; kurulum, canlı Spotify testi, push ve merge yapılmadı.

---

# 2.20.0 — Deezer tür sağlayıcısı


**Matador · ARY: «Tür bulunamadı» → Pop · Albüm · Deezer.** Taban: `dbb9823` (2.19.0).

iTunes şarkı → Deezer şarkı/albüm → MusicBrainz → Discogs → albüm/sanatçı. Deezer, eşleşmede normalleştirilmiş başlık ve birinci sanatçıyı doğrular; albüm ve süre bilgisi varsa kayıt seçiminde kullanılır. Sanatçı son çare basamağı birinci sanatçının tekil profilindeki ilk üç albümden en fazla iki farklı tür alır. Bu tahmin önceden bulunan parça/albüm sonucunu ezmez.

Deezer ağ çağrıları sabit API adreslerine Cosmos üzerinden gider; Cosmos yoksa fetch, ulaşım hatasında normal son-çare görünümü. [Spicetify belgesi](https://spicetify.app/docs/development/api-wrapper/methods/cosmos-async) harici adresler için risk uyarısı yapıyor; [güncel sarmalayıcı](https://raw.githubusercontent.com/spicetify/cli/main/src/jsHelper/spicetifyWrapper/platform.js) harici adresleri kendi CORS vekiline yönlendiriyor ve Spotify Authorization başlığını harici isteklerde eklemiyor. Yerel Spotify/Spicetify sürümünün canlı oturum yolu denenmedi.

Canlı, kimliksiz HTTP kanıtı: [Deezer arama](https://api.deezer.com/search?q=Matador%20ARY) doğru ARY kaydını gösterdi; [971361821](https://api.deezer.com/album/971361821) `genres.data` içinde `132 / Pop` döndürdü. Doğrudan API yanıtında `Access-Control-Allow-Origin` yoktu. [Spicetify vekili](https://cors-proxy.spicetify.app/https://api.deezer.com/album/971361821) aynı türü `132 / Поп музика` olarak döndürdü, Spotify origin için OPTIONS `204` verdi. Bölgeye göre değişen bu tek etiket sabit Deezer tür kimliğiyle Pop olarak gösterilir.

Ağsız başsız kanıt: [taban](qa/evidence-220/matador-baseline.png), [aday](qa/evidence-220/matador-candidate.png), [CORS](qa/evidence-220/matador-cors.png). Aynı aday testi tabanda Pop beklentisinde kırmızı; adayda iki Cosmos çağrısıyla geçer. Cosmos olmayan CORS durumunda hata kutusu ve yakalanmamış hata 0; «Tür bulunamadı · Tekrar dene» görünür. Bunlar gerçek Spotify oturumu değil, derlenmiş eklentinin başsız Chrome içinde ağsız testleridir.

Kapılar: `npm test` **271/271**, atlanan 0; `typecheck`, `lint`, `build-local` ve `git diff --check` başarılı. `generic-veri-tara`: 54 dosyada 0 eşleşme. Başsız 2.14 dayanıklılık 14/14; 2.18 Thank You → Dance · iTunes; 2.19 Modjo/Thank You çekirdek senaryoları yeşil. `node qa/deezer-mutants.mjs` dört kabul mutantını, 2.14 ve 2.18 mutant düzenekleri dörder regresyon mutantını hedef iddiada kırmızıya çevirdi. Sass’ın mevcut legacy API derleme uyarısı sürüyor.

Dist SHA-256: `915ccbb991bd620b15394b00459c3af570fdae289747a0a31e2293a9b130c86d`. Kurulum, uygulama yeniden başlatma, push/merge yok.

## Canlı kapsam — önce / sonra


Aynı 60 parça ve 20 zorluk örneği, önbelleksiz ve kimliksiz HTTPS GET ile gerçek merdivenden geçirildi. Yeni 20’nin ilk üçü karttaki örnekler, diğer 17’si bu çalışma için önceden seçilmiş benzer zorluk örnekleridir; bunların tamamının önceden kullanıcıda eksik olduğu iddia edilmez. Özellikle Thank You ve Modjo tabanda iTunes ile bulundu. Süre duvar saati, canlı Node HTTP üzerinden; Cosmos ve Spotify renderer gecikmesi dahil değil. Kapsam koşusu son Pop yerelleştirmesi değişikliğinden önce yüklendi; bu değişiklik arama ve eşleşmeyi değiştirmiyor, doğrudan Deezer çıktısındaki Pop etiketi zaten kanonik. Ayrı vekil kanıtı yukarıda.

`ENGELLİ` karşılığı: tür dönmedi ve isteklerin birinde ağ/HTTP hatası, bekleme veya süre sınırı kaydı var; kesin katalog yokluğu değil. Bütün satırlarda gerçek çağrı ve süre var. Ham kayıtlar: [60](qa/evidence-220/coverage-60.jsonl), [20](qa/evidence-220/coverage-20.jsonl).

### Eski 60

| Ölçüt | Taban | Aday |
| --- | ---: | ---: |
| Bulunan | 58/60 (%96,7) | 59/60 (%98,3) |
| Sağlayıcı engeli/zaman aşımıyla sonuçsuz | 2 | 1 |
| Doğrulanmış sonuçsuz | 0 | 0 |
| Albüm | 7 | 4 |
| Albüm · Deezer | 0 | 9 |
| Sanatçı | 9 | 4 |
| iTunes | 42 | 42 |
| Medyan süre (ms) | 70 | 52.5 |

| # | Parça · sanatçı | Taban kaynak / sonuç | Taban ms | Aday kaynak / sonuç | Aday ms | Aday tür | 2.21.1 ms |
| ---: | --- | --- | ---: | --- | ---: | --- | ---: |
| 1 | Şımarık · Tarkan | iTunes | 176 | iTunes | 15 | Turkish Pop | 116 |
| 2 | Kuzu Kuzu · Tarkan | iTunes | 12 | iTunes | 12 | Turkish Pop | 97 |
| 3 | Gülümse · Sezen Aksu | iTunes | 48 | iTunes | 65 | Pop | 166 |
| 4 | Hadi Bakalım · Sezen Aksu | Albüm | 1702 | Albüm · Deezer | 905 | Pop | 896 |
| 5 | Yaparım Bilirsin · Kenan Doğulu | iTunes | 30 | iTunes | 136 | Pop | 34 |
| 6 | Araba · Mustafa Sandal | iTunes | 170 | iTunes | 23 | Pop | 44 |
| 7 | Aşkın Olayım · Simge | iTunes | 26 | iTunes | 24 | Pop | 72 |
| 8 | Bir Sebebi Var · İzel | Albüm | 1950 | Albüm | 2602 | Pop | 2742 |
| 9 | Yalnız Kuş · Yalın | Albüm | 1648 | Albüm | 2534 | Turkish Pop | 2285 |
| 10 | Thank You (Not So Bad) · Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | iTunes | 15 | iTunes | 24 | Dance | 16 |
| 11 | Levels · Avicii | iTunes | 12 | iTunes | 17 | Dance | 13 |
| 12 | One More Time · Daft Punk | iTunes | 50 | iTunes | 14 | Dance | 15 |
| 13 | Strobe · deadmau5 | iTunes | 71 | iTunes | 168 | Electronic | 77 |
| 14 | Animals · Martin Garrix | iTunes | 20 | iTunes | 27 | Dance | 46 |
| 15 | Adagio for Strings · Tiësto | iTunes | 51 | iTunes | 46 | Dance | 86 |
| 16 | Satisfaction · Benny Benassi | iTunes | 69 | iTunes | 48 | Dance | 29 |
| 17 | Insomnia · Faithless | iTunes | 99 | iTunes | 16 | Dance | 91 |
| 18 | A Moment Apart · ODESZA | iTunes | 51 | iTunes | 17 | Electronic | 11 |
| 19 | Bohemian Rhapsody · Queen | iTunes | 172 | iTunes | 23 | Rock | 15 |
| 20 | Creep · Radiohead | Sanatçı | 2108 | Albüm · Deezer | 889 | Alternatif | 1012 |
| 21 | Smells Like Teen Spirit · Nirvana | iTunes | 42 | iTunes | 70 | Rock | 24 |
| 22 | Black Dog · Led Zeppelin | iTunes | 13 | iTunes | 81 | Rock | 70 |
| 23 | Dream On · Aerosmith | iTunes | 75 | iTunes | 12 | Hard Rock | 131 |
| 24 | Paint It Black · The Rolling Stones | iTunes | 36 | iTunes | 21 | Rock | 30 |
| 25 | Everlong · Foo Fighters | iTunes | 27 | iTunes | 12 | Rock | 205 |
| 26 | Du Hast · Rammstein | iTunes | 111 | iTunes | 102 | Metal | 129 |
| 27 | Clair de lune · Claude Debussy | Sanatçı | 2241 | Albüm · Deezer | 747 | Pop | 806 |
| 28 | The Four Seasons: Spring · Antonio Vivaldi | Sanatçı | 1694 | Sanatçı | 2781 | Classical | 2285 |
| 29 | The Blue Danube · Johann Strauss II | iTunes | 50 | iTunes | 16 | Classical | 107 |
| 30 | Für Elise · Ludwig van Beethoven | iTunes | 57 | iTunes | 14 | Instrumental | 89 |
| 31 | Gymnopédie No. 1 · Erik Satie | iTunes | 129 | iTunes | 23 | Alternative | 249 |
| 32 | Pavane, Op. 50 · Gabriel Fauré | ENGELLİ | 2123 | ENGELLİ | 3368 | — | 3303 |
| 33 | Boléro · Maurice Ravel | Sanatçı | 1607 | Albüm · Deezer | 871 | Klasik | 939 |
| 34 | Spiegel im Spiegel · Arvo Pärt | ENGELLİ | 2125 | Albüm · Deezer | 633 | Klasik | 806 |
| 35 | Lose Yourself · Eminem | iTunes | 31 | iTunes | 83 | Soundtrack | 45 |
| 36 | Juicy · The Notorious B.I.G. | iTunes | 106 | iTunes | 16 | Hip-Hop/Rap | 16 |
| 37 | N.Y. State of Mind · Nas | iTunes | 20 | iTunes | 32 | Hip-Hop/Rap | 14 |
| 38 | HUMBLE. · Kendrick Lamar | iTunes | 53 | iTunes | 166 | Hip-Hop/Rap | 87 |
| 39 | Ms. Jackson · Outkast | Albüm | 1664 | Albüm · Deezer | 756 | Rap/Hip Hop | 737 |
| 40 | C.R.E.A.M. · Wu-Tang Clan | Albüm | 1712 | Albüm · Deezer | 748 | Rap/Hip Hop, Pop, East Coast | 986 |
| 41 | Alright · Kendrick Lamar | iTunes | 15 | iTunes | 23 | Hip-Hop/Rap | 12 |
| 42 | California Love · 2Pac, Dr. Dre, Roger Troutman | Sanatçı | 3219 | Albüm · Deezer | 710 | Rap/Hip Hop | 1265 |
| 43 | Reptilia · The Strokes | iTunes | 139 | iTunes | 13 | Alternative | 101 |
| 44 | Fluorescent Adolescent · Arctic Monkeys | iTunes | 13 | iTunes | 14 | Alternative | 99 |
| 45 | 1901 · Phoenix | iTunes | 12 | iTunes | 37 | Pop | 16 |
| 46 | Skinny Love · Bon Iver | iTunes | 11 | iTunes | 53 | Alternative | 89 |
| 47 | Myth · Beach House | iTunes | 93 | iTunes | 118 | Alternative | 52 |
| 48 | Heartbeats · The Knife | iTunes | 14 | iTunes | 12 | Electronic | 67 |
| 49 | My Girls · Animal Collective | iTunes | 152 | iTunes | 22 | Alternative | 112 |
| 50 | The Less I Know the Better · Tame Impala | Sanatçı | 1691 | Albüm · Deezer | 731 | Alternatif | 901 |
| 51 | An Ending (Ascent) · Brian Eno | iTunes | 11 | iTunes | 52 | Ambient | 41 |
| 52 | Rhubarb · Aphex Twin | Sanatçı | 1603 | Sanatçı | 2365 | Electronic | 2015 |
| 53 | Dopesmoker · Sleep | iTunes | 37 | iTunes | 61 | Metal | 151 |
| 54 | Storm · Godspeed You! Black Emperor | Sanatçı | 1684 | Sanatçı | 2191 | Alternative | 4478† |
| 55 | Shut Up and Dance · DJ Rashad | Sanatçı | 1711 | Sanatçı | 2263 | Electronic | 2212 |
| 56 | Xtal · Aphex Twin | iTunes | 13 | iTunes | 62 | Electronic | 109 |
| 57 | Djed · Tortoise | iTunes | 11 | iTunes | 17 | Alternative | 16 |
| 58 | The Great Silence · The Caretaker | Albüm | 1632 | Albüm | 2566 | Electronic | 2488 |
| 59 | A I A : Alien Observer · Grouper | Albüm | 1650 | Albüm | 2413 | Alternative | 2172 |
| 60 | Feral Love · Chelsea Wolfe | iTunes | 22 | iTunes | 12 | Alternative | 12 |

### Yeni 20

| Ölçüt | Taban | Aday |
| --- | ---: | ---: |
| Bulunan | 15/20 (%75,0) | 17/20 (%85,0) |
| Sağlayıcı engeli/zaman aşımıyla sonuçsuz | 5 | 3 |
| Doğrulanmış sonuçsuz | 0 | 0 |
| Albüm | 2 | 2 |
| Albüm · Deezer | 0 | 2 |
| Sanatçı | 1 | 1 |
| iTunes | 12 | 12 |
| Medyan süre (ms) | 591 | 415 |

| # | Parça · sanatçı | Taban kaynak / sonuç | Taban ms | Aday kaynak / sonuç | Aday ms | Aday tür | 2.21.1 ms |
| ---: | --- | --- | ---: | --- | ---: | --- | ---: |
| 1 | Matador · ARY | ENGELLİ | 4929 | Albüm · Deezer | 624 | Pop | 758 |
| 2 | Thank You (Not So Bad) · Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | iTunes | 67 | iTunes | 23 | Dance | 33 |
| 3 | Music Takes You Back · Modjo | iTunes | 283 | iTunes | 84 | Pop | 28 |
| 4 | I.Q. · ARY | ENGELLİ | 2596 | ENGELLİ | 5713 | — | 3533 |
| 5 | Childhood Dreams · ARY | iTunes | 704 | iTunes | 13 | Pop | 37 |
| 6 | Higher · ARY | ENGELLİ | 2042 | Albüm · Deezer | 1983 | Pop | 971 |
| 7 | Hunger · ARY | ENGELLİ | 4362 | ENGELLİ | 3236 | — | 3015 |
| 8 | As the Years Go By · ARY | ENGELLİ | 3036 | ENGELLİ | 5272 | — | 3014 |
| 9 | My Awe Sustains · ARY | iTunes | 231 | iTunes | 31 | Pop | 63 |
| 10 | Angel · ARY | Albüm | 1672 | Albüm | 5053 | Pop | 2612 |
| 11 | On Vos · Delroy Edwards | Albüm | 3638 | Albüm | 2141 | Electronic | 2044 |
| 12 | Love Cry · Four Tet | iTunes | 42 | iTunes | 404 | Electronic | 95 |
| 13 | 9 Samurai · Kode9 & The Spaceape | iTunes | 651 | iTunes | 78 | Electronic | 97 |
| 14 | Anti War Dub · Digital Mystikz | Sanatçı | 1631 | Sanatçı | 4379 | Electronic | 2342 |
| 15 | Archangel · Burial | iTunes | 316 | iTunes | 16 | Electronic | 70 |
| 16 | In the Morning · Junior Boys | iTunes | 14 | iTunes | 599 | Alternative | 92 |
| 17 | Embody · SebastiAn | iTunes | 381 | iTunes | 45 | Electronic | 12 |
| 18 | Aulos · Vladimir Cauchemar | iTunes | 13 | iTunes | 426 | Electronic | 168 |
| 19 | Feeling For You · Cassius | iTunes | 531 | iTunes | 22 | Electronic | 24 |
| 20 | Gym Tonic · Bob Sinclar | iTunes | 39 | iTunes | 401 | Dance | 166 |

---

# A1–A5 düzeltme turu — yerel aday

**Hüküm: Jack’in güncel kabulüne göre yerel kapı geçti.** P0 5/5; P1 4/5 (%80); P2 3/3. Denetim tabanı `0cc294f` (`Keep artist panel open when selecting a related artist`); ikinci koşu tabanı `4b73dd6`. Kurulum, push, merge, deploy veya canlı Spotify etkileşimi yapılmadı. A2’nin tarihsel 23/120 ölçümü ile yeni 56/120 → 119/120 karşılaştırması farklı koşulardır; yalnız yeni çift aynı fikstürü kullanır.

| Bulgu | Öncelik | Durum | Kanıt kaynağı | Kırmızı → yeşil kanıt / takip işi |
|---|---|---|---|---|
| **Komşu motoru** — tür adı sanatçı aramasıydı | P0 | KAPALI | fikstür | Sıra: Spotify → Deezer → albüm/label → oylu ince stil → oylu geniş tür. `Spotify related precedes Deezer and never searches for a genre as an artist` ve `Deezer related uses an exact seed ID and bridges only unambiguous Spotify names` (`aaa14e2`, kırmızı→yeşil). `recorded Spotify related artist identity and artwork reach the panel ahead of Deezer`: [yayımlanmış kayıt](https://spotify.checkleaked.cc/endpoints/artists/artist-related) içinden id/ad/görsel; test yalnız `data.artist` zarfını `artistUnion` olarak uyarlıyor. Canlı Spotify: **UNMEASURED**, kurulum sonrası Jack doğrular. |
| **İnce tür önceliği** — alt çubuk ilk kaba isabette durabiliyor | P0 | KAPALI | fikstür | `a confirmed narrow recording upgrades an already displayed broad Deezer result`: ilk kaba boyamadan sonra doğrulanmış MusicBrainz kaydı `Modal Jazz` ile yükseltiliyor; 2,2 sn sınırı ve parça iptali var. `cbce4a3`. |
| **Sağlayıcı çeşitliliği** — A2'de %84 tek sağlayıcı | P0 | KAPALI | MusicBrainz canlı → fikstür | `real A2 replay reduces Deezer-only chips`: aynı 120 giriş çipiyle 0cc294f kırmızı → aday yeşil. Ana Deezer albüm kaynağı 101/120 → 91/120 parça ve 129/151 (%85,4) → 116/155 (%74,8) çip; MusicBrainz 0 → 15 parça / 24 çip, ayrıca iki bağımsız doğrulama. `independent providers corroborate the same chip without inventing agreement` (`055f467`). A2’nin %84’ü parça oranıdır. Bu, donmuş A2 çiplerine gerçek MusicBrainz kayıtlarıyla iyileştirme tekrarıdır, yeni canlı merdiven dağılımı değildir. 91 parçada en az bir zaman aşımı/servis hatası/kayıt eksikliği vardı; bu yanıtlar için sonuç **UNMEASURED**, mevcut çip korunur. |
| **Yazım normalizasyonu** — 28 yazım | P0 | KAPALI | fikstür | `localized Deezer album genres resolve to canonical labels before caching` ve `saved automatic chips use the same vocabulary as new provider chips`: 7 → 6 ve `[Dans, Dance, turkish, House]` → `[Dance, House]`; otomatik kaynakların ve eski önbelleğin ortak sözlüğü, elle girilen türler değişmez. `0e867a9`. |
| **Panel doluluğu** — 97/120 tohum sanatçıya düşüyordu | P0 | KAPALI | Deezer canlı → fikstür · PROXY (Deezer) | `120-track panel contains at least one non-seed row in >=80% of cases`: aynı fikstür ve modelde **56/120 → 119/120 (%99,2)**, 96/120 eşiği kırmızı→yeşil; 119 vakada tohum dışı parça satırı da var. `an ambiguous Deezer artist name resolves through the exact seed recording`: ad araması tek kimlik vermiyorsa parça, sanatçı, albüm ve süreyi birlikte doğrula; birden çok kimlikte sonuç yok. Boş kalan tek vaka: el10 / Praise You. Gerçek Deezer yanıtları, ürünün panel satırı modelinde yeniden oynatıldı; Spotify URI ve oynatılabilirlik: **UNMEASURED**. |
| Tür çipine klavye erişimi | P1 | KAPALI | fikstür | `WTG_QA_CHIP_KEYBOARD`: Tab odak alamıyor → gerçek Tab ardından Enter ve Space ayrı ayrı House kartını açıyor. Pointer 26/26. `7f87bc4`. |
| Aynı sanatçının parçalarında anlamsal çip tutarsızlığı | P1 | KAPANMADI | kod taraması · UNMEASURED | Yazım düzeltmesi anlamsal farkı kapatmaz. Takip kartı: ortak sanatçı kanıtı ve parça/album istisnaları; 27 çok parçalı sanatçıyla ölç. |
| iTunes 401/403 hızlı merdivende boş tekrar | P1 | KAPALI | fikstür | `an iTunes 403 sends the track to Deezer without retrying refused song requests`: 5 iTunes isteği → 1; iki uçta da Deezer isabeti korunuyor. `7f87bc4`. |
| 850 ms sınırı doğrulanmış Deezer albümünü kesiyor | P1 | KAPALI | fikstür | `a verified Deezer album arriving at 900 ms retains its genre`: `undefined` → Deezer albümü/Pop, aşama 1000 ms. `7f87bc4`. |
| MusicBrainz kayıt aşamasında 503 ve uzun Retry-After | P1 | KAPALI | fikstür | `slow verified MusicBrainz recordings survive beyond the old stage deadline` (`055f467`): 1650 ms artık kesilmiyor. `MusicBrainz recording retries one 503 with a short Retry-After`: başka varyanta atlama → aynı isteği bir kere yineleme. `MusicBrainz does not retry a recording before a long Retry-After`: 3 istek → 1. Mevcut FAST 2500 / LADDER 6000 / TOTAL 8000 sözleşmesi korunuyor. A3’ün daha uzun 7500/8500 bütçe önerisi ayrı bir gecikme/başarı karşılaştırması gerektirir; **UNMEASURED**, uygulanmadı. |
| Rozet ve çalan satırda yeşil sızıntısı | P2 | KAPALI | fikstür | `audit-visual: accent`: yeşil → beyaz metin/kırmızı nokta ve ekolayzer; `once-bar/sonra-bar`, `once-panel/sonra-panel`. Rozet 10 px/17,76:1; boyut/opaklık/renk mutantları 3/3 kırmızı. `7f87bc4`. |
| Zayıf bölüm çizgisi ve fazla yüzey basamakları | P2 | KAPALI | fikstür | `audit-visual: surfaces`: bölüm `#1f1f1f` → `#1e1e1e`, çizgi .08 → .12, panel `#202020` → `#1c1c1c`; `once-kart/sonra-kart`, panel çiftleri. Toplam yüzey basamağı hedefi yeniden sayılmadı. `7f87bc4`. |
| Dikey dolgu, liste aralığı ve sayısal hizalama | P2 | KAPALI | fikstür | `audit-visual: rhythm`: 7/9 → 8/8 px, liste takipçisi ve dinleyici sayısı artık tabular. Kart/panel kareleri; mevcut tipografi 11/16 kapısı yeşil. A1'in ayrı 10/14 etiket reçetesi bu turda uygulanmadı. `7f87bc4`. |
| Musicalyst slug isabeti, tarayıcı sağlık kanaryası, anonim Discogs maliyeti | P3 | KAPANMADI | kod taraması · UNMEASURED | Takip kartı: statik slug listesini yeniden ölç, kanaryayı ürün bağlamına sabitle, anonim Discogs keşif trafiğini durdururken mevcut kaynak sözleşmelerini yeniden doğrula. Deezer proxy ve gövde kota eşlemesi tabanda zaten doğru. |
| Panel kapalıyken kart Esc | P3 | KAPANMADI | kod taraması · UNMEASURED | A4'te kusur olarak sayılmadı; gerçek GenericModal host davranışı fikstürde yok. Takip kartı: izole host doğrulaması. |

Kalan takipler: sanatçı düzeyinde anlamsal çip tutarlılığı (P1), önerilen bütçe artışının ayrı değerlendirmesi, sağlayıcı bakım işleri ve panel kapalıyken host Esc (P3). Bunlar kapanmış veya canlı doğrulanmış sayılmadı.

## Kapı ve tekrar üretim

- `npm test`: **287/287**, 0 atlanan, çıkış 0; `npm run typecheck`, `npm run lint`, `npm run build-local`, `python3 scripts/generic-veri-tara.py`: çıkış 0 (57 dosya, 0 eşleşme). `git diff --check`: 0. Eski davranış güvenlik, kontrast ve panel iddiaları silinmedi; değişen ürün sözleşmeleri için fikstürler güncellendi: renk, gerçek ilişki kaynağı ve albüm komşusunun başka bir sanatçı olması.
- Başsız Chrome/CDP: `WTG_QA_CHIP_KEYBOARD=1`, `WTG_QA_POINTER=1` (26 eylem), `WTG_QA_FAMILY=1` (7), `WTG_QA_FAMILY_ENTRY=1` (6), `WTG_QA_MICRO=1` (3), `WTG_QA_TYPOGRAPHY=1` ve `WTG_QA_SOURCE_BADGE=1`. Bunlar gerçek Spotify hesabı değil; gerçek tuş ve pointer olayları ürün derlemesinde fikstürle yürütüldü.
- `WTG_QA_SEED=1`: bağımsız incelemede `993a38c` üzerinde anında tıklamayla **3/5 geçti**; 3,5 sn beklemeli kontrol **5/5**. Beklemeli sonuç normal akışın geçtiği anlamına gelmez; MusicBrainz kuyruğu çakışması ayrı ürün takibidir.
- Görsel kırmızı→yeşil: `git show 0cc294f:dist/whatsThatGenre-plus.js > .scratch/fix-base.js`; `WTG_QA_DIST=.scratch/fix-base.js WTG_QA_AUDIT_VISUAL=1 WTG_VISUAL_LABEL=once node qa/discovery-headless.mjs qa/fix` → 1/üç iddia kırmızı. `WTG_QA_AUDIT_VISUAL=1 WTG_VISUAL_LABEL=sonra node qa/discovery-headless.mjs qa/fix` → 0/üç iddia yeşil. Altı kare `qa/fix/` altında.

### Yeni çevrimdışı karşılaştırmaları tekrarla

- `mkdir -p .scratch/fix-replay-base .scratch/fix-original`; `git archive 4b73dd6 src | tar -x -C .scratch/fix-replay-base`; `git archive 0cc294f src | tar -x -C .scratch/fix-original`.
- Panel: `node qa/replay-deezer-family.mjs qa/fix/deezer-panel-responses.json .scratch/panel.json <src> gate` — `.scratch/fix-replay-base/src` kırmızı, `src` yeşil. Gerçek sonuçlar `qa/fix/deezer-panel-before.json` ve `qa/fix/deezer-panel-after.json`.
- Çipler: `node qa/measure-chip-sources.mjs qa/fix/deezer-panel-responses.json .scratch/chips.json <src> qa/fix/chip-sources-recorded.json gate` — `.scratch/fix-original/src` kırmızı, `src` yeşil. Sağlayıcı kayıtları ürünün okuduğu alanlara daraltıldı; tam kayıtla özet ve tüm sonuçlar aynı SHA-256 verdi.

## 2.27.0 — kalan maddeler, yerel aday

| Madde | Ölçüm | Karar | Test |
|---|---|---|---|
| Sanatçı çipleri | A2’nin donmuş kayıtlarından 27 sanatçı × 2–3 parça (60 parça, 39 çift). Herhangi bir farkı olan sanatçı: 11/27 (%40,7) → soğuk 11/27 → yeniden ziyarette 10/27 (%37,0). Tüm çiftler 16/39 → 17/39 → 15/39. Ortak albüm kanıtlı 7 çift 2/7 → 2/7 → 0/7. | Aynı sanatçı ve albüm kimliğine sahip, oturumda görülen parçaların güvenilir otomatik çipleri birleşir. Kaynak her çipte ayrı gösterilir; arama/önbellek/komşu kanıtı değişmez. Genel ≤%10 hedefi **tutmadı**; yalnız ortak albüm dilimi tuttu. İlk ziyarette henüz bilinmeyen kardeş kanıtı yoktur. | `node qa/replay-chip-union.mjs .scratch/227/chips.json`; `227-chip-union.test.mjs` (birleşim ve yenileme kırmızı→yeşil; kimlik ve istisnalar korunur). Katalog kökeni Deezer vekili ve MusicBrainz kaydıdır, gerçek Spotify oturumu değildir. |
| Bütçe | Eşleştirilmiş canlı HTTP, aynı 60 parça: 2500/6000/8000 → 2500/7500/8500, kapsam 59/60 → 60/60 (+1,67 puan), p95 2543 → 2367 ms (−176 ms). Tek yeni isabet Yalın — Zalim, Apple albümünden 4022 ms’de. | **Mevcut bütçe kalsın**: kapsam +3 puanı geçmedi. Tek isabet zaten 6000 ms altındaydı; farkı bütçeye atfetmiyoruz (iTunes ve MusicBrainz yanıtları koşular arasında değişti). | `node qa/compare-genre-budgets.mjs .scratch/227/budgets.json`: her ikinci A2 satırı, sıralı ve dönüşümlü A/B, soğuk oturum, ilk başarılı sonuç veya kullanıcıya gösterilen son kaçırma süresi; p95 en yakın üst sıra. Native Spotify gecikmesi değil. |
| Musicalyst | 35 tür, 100 → 47 benzersiz slug; 404 sayısı 86 → 32, hiçbir eski isabet kaybolmadı; tür isabeti 15/35 → 16/35, ilk deneme 14 → 16. | Ölçülen takma adları öne al (`House Music` → `house`, `R&B` → `rb`); mekanik varyantları en fazla ikiye indir. Kalan 404’ler bilinmeyen türlerdeki sınırlandırılmış denemeler, kesin bir küresel engel listesi değil. | `node qa/measure-musicalyst.mjs .scratch/227/slugs-final.json`; `227-maintenance.test.mjs` takma ad regresyonu. |
| Tarayıcı sağlık kanaryası | Başsız Chrome, gerçek Spotify albüm embed sayfası: doğru albüm kimliği, widget ve 12 satır, ilk satır Airbag. MusicBrainz sabit kayıt ucu da HTTP 200 verdi. | Fikstür yerine ürünün yararlandığı Spotify katalog bağlamında kanarya; embed sunucu DOM sözleşmesini ölçer, masaüstü çalışma zamanı veya oynatmayı ölçmez. Günlük kaynak kontrolü ürünün kullandığı MusicBrainz kayıt araması ve ayrıştırıcısına taşındı. | `node qa/browser-health-canary.mjs .scratch/227/browser.json`; kaynak testi günlük tek istek, beklenen kayıt kimliği ve bozuk şema ayrımını sınar. |
| Anonim Discogs keşif | Bütçe koşusunda iki anonim arama 401; [Discogs API sözleşmesi](https://www.discogs.com/developers/#page:authentication) kimlik doğrulama gerektiriyor. | Aile/komşu keşfinden ve günlük kanaryadan anonim Discogs araması kaldırıldı. Ayrı parça kaynak zinciri ve kullanıcının açtığı Discogs web bağlantısı değiştirilmedi. | `227-maintenance.test.mjs`: MusicBrainz boşken dahi aile yolunda Discogs isteği yok. `WTG_QA_FAMILY=1`: adayda geçti; mevcut kaynak zinciri sırası, kota, yedekler ve rozet testleri korundu. |
| Panel kapalıyken Esc | **UNMEASURED (host doğrulaması gerekli)**: önceki ön kontrolde izole VM kapalıydı ve SSH zaman aşımına uğradı (`exit 255`). | A4 bulgusu kusur olarak yeniden sınıflandırılmadı. Jack’in kabul kararına göre kartı bloklamaz. Takip: **izole host doğrulaması, VM açıldığında**. | Gerçek Spicetify testi koşulmadı; önceki `vm_get` ve SSH yalnız erişim ön kontrolüdür. Embed ve fikstür host davranışının kanıtı değildir. VM/SSH yeniden denenmedi; ana makinede canlı arayüze dokunulmadı. |

**Çip istisnaları.** Farklı albüm kimlikleri, derleme/yeniden basım ayrımı ve eksik ya da farklı sanatçı kimliği, kanıtsız tür aktarımını önlemek için ayrıdır. Açıkça belirtilmiş canlı kayıt ve DJ/continuous mix, parantezli veya tireli remix, akustik ve demo sürümleri özgün çiplerini korur. Elle girilen ve yerel sözlükten gelen etiketler ile düşük güvenli sonuçlar paylaşılmaz. Ölçümde sıcak durumda kalan 15 farklı çiftin tamamı farklı albümdedir: Barış Manço, Cem Karaca, Tarkan, Ajda Pekkan, MFÖ, Şebnem Ferah, Yalın, Daft Punk, Kendrick Lamar ve Muse. Aynı albümde kapanan çiftler Daft Punk (`Discovery`) ve Nirvana (`Nevermind (Remastered)`). Yakın zamanda edinilen çipler ilk geçişte henüz her parçaya ulaşmadığı için soğuk çift metriği bir çift kötüleşti; bu sonuç gizlenmedi.

Ham ölçümler `.scratch/227/` altında. Yayımlama, commit, kurulum veya gerçek oynatma yok.

---

## 2.61.0 — flyout deneyim kusurları: boş gövde, kütüphaneyi örtme, eksik düğme, Keşfet/Radyo adları (yerel aday)

**HÜKÜM: FLYOUT DENEYİMİ KAPANDI (yalnız yerel) — kurulum, `git push`, tag yok.** Taban `43114f7` (2.60.0). Sekiz kusurun sekizi de ölçülerek kapandı; 4 senaryo × 2 kenar çubuğu genişliği (280/72 px) başsız Chromium'da ürünün kendi `dist`'i üzerinden kare + rect ile kanıtlandı. Panel artık **ana görünümün sol iç kenarı + 16**'ya çapalı, **içeriği kadar** yüksek ve kapsülün **6 px** üstünde duruyor.

- **Taban:** `43114f7` (v2.60.0). **Dist:** `a4e3d7833af56379fa81372b454083ed3afca0697421317adc7ac7fb17ade35f` — **240162 B** (iki ardışık `build-local` bayt-eş).
- **Kapılar (bu ağaçta):** `npm test` **355/355** (2.62/2.63/2.64 kartlarının testleri dahil), `typecheck` 0, `lint` temiz, `design-lint` **0 ihlal** (9 gerekçeli izin), `build-local` başarılı. Yeni 2.61 testleri: `src/__tests__/flyout-261.test.mjs` (6 test) + `qa/flyout-261.mjs` (8 hücre) + `qa/flyout-261-born-red.mjs` (taban + 2 mutant).
- **Kanıt dizini:** `qa/flyout-261/` — `a-komsu-var-{280,72}.png`, `b-yukleniyor-{280,72}.png`, `c-komsu-yok-{280,72}.png`, `d-s3-baska-tur-{280,72}.png` + `rects.json` (8 hücre, tüm ölçümler).
- **Fikstür:** gerçek bir Spicetify kabuğu (`.Root__top-container` ızgarası): kütüphane sütunu **280 px** (daraltılmış **72 px**), ana görünüm, **72 px** oynatma çubuğu. Kenar çubuğu genişliği `ResizeObserver` ile izleniyor; iki durumda da panel kütüphaneye girmiyor.

### Kusur → önce → sonra → kare

| # | Kusur | Önce (taban 2.60, aynı sonda) | Sonra (aday 2.61) | Kare |
|---|---|---|---|---|
| 1 | **Boş gövde** (`Radyo`/`Keşfet` altında ~120 px boşluk, sonra `Tümünü aç →`) | (c) komşu yokken panel `min-height: 292px` ile **296 px** duruyor, son içerik ile alt satır arasında **126 px** boşluk; (b) yüklenirken 0 satır, iskelet yok, aynı 126 px boşluk | (c) **210 px**: tek satır «Bu parça için komşu bulunamadı · Yeniden dene» (gerçek retry); (b) **276 px**: 3 satır iskelet, her satır **30 px** sabit; (a) **306 px**: 4 gerçek satır. Boş dikey alan **0 px** (≤16) | `c-komsu-yok-*.png`, `b-yukleniyor-*.png`, `a-komsu-var-*.png` |
| 2 | **`Komşular` düğmesi kaybolmuş** (3 eşit düğme sözleşmesi → karede 2) | Komşu verisi yokken düğüm hiç çizilmiyordu (2 düğme); canlı kare `qa/arastirma-1209/canli-260-nujabes.png` | Her üç durumda **3 eşit düğme** (106/106/106 px): `Parça radyosu` · `Komşular` · `Tür kartı`. Veri yokken slot **`aria-disabled` + açıklamalı** (`Komşular: Bu parça için komşu bulunamadı` / `Komşular yükleniyor…`); yarım ızgara yok | `a/b/c-*.png` |
| 3 | **Kütüphane kenar çubuğunu örtme** (flyout x=15, kapsül bir avatarın üstünde) | `panel.left = 16` (pencere kenarı); ana görünüm 296'da başlıyor → panel kütüphane sütununa **91 392 px²** giriyor; kapsül de öyle | Panel `main.left + 16`: **312** (280 px sütun) / **104** (72 px sütun); kütüphane kesişimi **0 px²** iki durumda da. Çapa `ResizeObserver` (çubuk + ana görünüm + kütüphane) ile izlenip her boyamada yazılıyor | `*-{280,72}.png` (sol kenar farkı karede görünür) |
| 4 | **Liste satırlarını yarım kesme + kapsülün panelden kopuk durması** | Kapsül ↔ panel **8 px**; panel arkasında hafif scrim beklentisi; panel kenarı `rgba(255,255,255,.08)` | Kapsül ↔ panel **6±0 px** (ölçüldü: 6), panel kenarı **1 px `rgba(255,255,255,.14)`**, gövde **opak `#141414`**, scrim **yok** (ölçüldü: 0 tam-ekran katman), panel dışına tıklama kapatıyor (2.59'dan korunuyor). Panelin içeriği kendi kadar olduğu için alttaki liste artık daha az satır örtüyor | tüm kareler (`capsuleGap=6`) |
| 5 | **Tanım satırı** (yanlış tür verisi 2.62'nin) | 2 satır clamp vardı ama tanım yoksa satır çizilmemesi garanti değildi | Tanım **2 satır ellipsis** (`-webkit-line-clamp: 2`) + **`title` ile tam metin**; `note`/`describe` yoksa satır **hiç** çizilmiyor (2.61 testi kilitledi). Veri kimliği düzeltmesi 2.62'de | `a-*.png` (açıklama 2 satır) |
| 6 | **Kontroller minik ve etiketsiz** (`⌖` ve `⌃` 12 px) | `.wtg-shelf-ib` **18×20**, tooltip `Bir kademe kapat` | Panel başlığındaki iki kontrol **24×24** isabet alanı, tooltip/`aria-label` **`Açık tut` / `Kapat`**, kırmızı 2 px odak halkası (2 px `:focus-visible`). Kapsül caret'i 240 px bütçesini bozmasın diye 18 px slot + **24×24 görünmez isabet pedi** (`::after`) | `a-*.png` (sağ üst), `rects.json` `controls` |
| 7 | **«Keşfet» çakışması** (rapor F05) | Flyout düğmesi `Keşfet →` (modal içindeki ile aynı ad, başka hedef) | Flyout'taki ad **`Tür kartı →`**; modal içindeki `Keşfet` **değişmedi** | `a/b/c-*.png` |
| 8 | **Radyo seed belirsizliği** (rapor F01) | Düğme adı `Radyo`; S3'te tür seçilince seed görünmüyordu | S2'de **`Parça radyosu`** (seed = çalan parça, `Player.playUri` track radyo bağlamı). S3'te radyo **yok** (tür radyosu güvenilir değil → gizli). Seçilen tür ≠ çalan parçanın türü ise başlığın altında **`Keşfedilen tür · şimdi çalan: <ad>`** satırı (ölçüldü: `d` senaryosu) | `d-s3-baska-tur-*.png` |

### rects.json — kabul ölçümleri (8/8 hücre)

| Senaryo | Panel | `panel.left` (main+16) | Kütüphane ∩ | Kapsül↔panel | Boş dikey alan | Satır / iskelet | Düğme |
|---|---|---|---|---|---|---|---|
| (a) komşu var | 360×306 | 312 / 104 | 0 | 6 | 0 | 4 gerçek satır (30 px) | 3 × 106 px |
| (b) yükleniyor | 360×276 | 312 / 104 | 0 | 6 | 0 | 3 iskelet satır (30/30/30) | 3 (orta `aria-disabled`) |
| (c) komşu yok | 360×210 | 312 / 104 | 0 | 6 | 0 | 0 satır + 1 satır retry | 3 (orta `aria-disabled`) |
| (d) S3 başka tür | 560×273 | 312 / 104 | 0 | 6 | 0 | 5 komşu satırı | S3'te aksiyon satırı yok (radyo yok) |

Kontrol isabet alanı: flyout içindeki **her** kontrol ≥24×24 (`24x24` pin/caret, `106x30` aksiyonlar, `334x30` satırlar, `79x24` «Tümünü aç»/«Yeniden dene»).

### Born-red (taban kırmızı → aday yeşil → mutantlar kırmızı)

`node qa/flyout-261-born-red.mjs` — aynı sonda, üç ayrı `dist` üzerinde:

```
base 2.60 (43114f7): KIRMIZI — a/280: the panel covers the library column (91392 px²)
base 2.60 (43114f7): KIRMIZI — c/280: empty body 126 px > 16
candidate: YEŞİL — Flyout 2.61: 8 cells (4 scenarios × 2 sidebars), empty ≤ 0 px
mutant min-height 292: KIRMIZI — c/280: empty body 82 px > 16
mutant window-left: KIRMIZI — a/280: the panel covers the library column (93568 px²)
```

### Değişen dosyalar

- `src/shelf.ts` — `shelfLeft()` (ana görünüm + 16), `SHELF_GAP = 6`, `SKELETON_ROWS = 3`, `canExpand()`/`canDeep()` ayrımı, iskelet gövdesi, «komşu bulunamadı · Yeniden dene» (gerçek retry: `neighbors(true)`), üç slotlu aksiyon satırı (`aria-disabled` + açıklama), `seedLine()`, `Kapat`/`Açık tut`/`Parça radyosu`/`Tür kartı` adları, `ResizeObserver` çubuğu+ana görünüm+kütüphane.
- `src/shelf.scss` — panel `min-height`/sabit `height` kaldırıldı (içerik kadar), `1 px` net kenar, 6 px oturma, 24×24 başlık kontrolleri, iskelet/`none`/`retry`/`seed` yüzeyleri, kapsül caret isabet pedi.
- `src/app.tsx` — yalnız raf bağlantısı: `neighbors(again)` (retry `empty`/`cached` temizler). (2.62'nin `ShelfTrack.reason` alanı korundu.)
- `qa/design-lint.mjs` — `.wtg-shelf { gap: 6px }` için gerekçeli izin (kartın 6 px şartı).
- `qa/discovery-headless.mjs` — `WTG_QA_FLYOUT_261` koşucusu.
- `qa/track-family.mjs` — `slow` senaryosu (yükleniyor gövdesi ölçülebilsin diye katalog 9 s gecikir).
- `qa/flyout-259.mjs` — **taban çizgisi güncellendi**: çapa `main.left+16`, kapsül boşluğu 6, yükseklik "içerik kadar" (200–420) + boş gövde ≤16 kapısı, `settled()` iskelet satırlarını saymıyor, kaydırılan liste satırları "kontrol çakışması" sayılmıyor (klip içinde, boyanmıyor), düğme adları yeni sözleşme.
- `src/__tests__/shelf-state.test.mjs`, `anchor-resize-regression.test.mjs`, `shelf-harness.mjs` — yeni sözleşme (3 slot, `aria-disabled`, boş satır, `flush()` sonrası `deep()`, `ResizeObserver` stub'ı ile çubuk/ana görünüm/kütüphane izleme iddiası).
- **Yeni:** `src/__tests__/flyout-261.test.mjs`, `qa/flyout-261.mjs`, `qa/flyout-261-born-red.mjs`, `qa/flyout-261/`.

### Dürüst notlar

1. **Gölge yok.** Kart «panel kenarı net (1 px + gölge)» diyor; `design-lint` `box-shadow`'u mutlak olarak yasaklıyor (kural «shadow: box-shadow must be none»). Bu yüzden kenar **1 px `rgba(255,255,255,.14)` + opak `#141414`** ile netleştirildi, **scrim eklenmedi**; ölçüm `box-shadow: none` ve tam-ekran katman sayısı 0 olduğunu doğruluyor.
2. **Kapsül caret'i.** 24×24 kutu kapsülü 240 px sınırının dışına itip sağlayıcı mikro satırını düşürüyordu; bu yüzden caret kapsülde **18 px slot** koruyup **24×24 görünmez isabet pedi** ile genişliyor (görsel ve satır düzeni 2.59 ile aynı, isabet alanı şartı sağlanıyor).
3. **`lint` için tek satırlık biçim düzeltmesi:** HEAD'deki 2.62 commit'i `src/sources/genre-info.ts`'i prettier'a uymayan biçimde bırakmıştı (`npm run lint` kırmızı). Kapıyı yeşile almak için o dosyada **yalnız biçimlendirme** yapıldı (satır sarma); anlam değişmedi.
4. **Sürüm artırılmadı.** `package.json` 2.60.0'da bırakıldı; sürüm/README/CHANGELOG yayın kartının işi (2.60'ta olduğu gibi). Dist bu ağaçtan üretildi.
5. **Eşzamanlı kartlar.** 2.61–2.67 aynı ağaçta koşuyor (2.62/2.63/2.64 bu arada commit etti). Bu kartın ölçümleri, 2.62 commit'i sonrası ağaçta yeniden üretildi (355/355 yeşil, 8/8 hücre); kareler ve `rects.json` o ağaçtan.
