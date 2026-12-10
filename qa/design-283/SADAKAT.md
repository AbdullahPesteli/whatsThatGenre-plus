# 2.83 — sadakat: tasarım-282 prototipi ↔ ürün

Kaynak: `qa/tasarim-282/SPEC.md`, `prototip.src.html`, kareler
`kare-sonra-s{1,2,3}-{900x700,1280x800,1600x900}.png`.
Ölçüm: **ürünün kendi başsız karesi** (dist + shell fixture), `qa/design-283.mjs`
(`WTG_QA_DESIGN_283=1 node qa/discovery-headless.mjs qa/design-283`).
Kareler: `900-s2/s3`, `1280-s2/s3`, `1600-s2/s3` (ürün); prototip kareleri
`qa/tasarim-282/kare-sonra-*`. `probe.json` ham ölçüleri taşır.

## Pencere kompozisyonu (ilk satır)

| öğe | prototipte | üründe | karar |
|---|---|---|---|
| Pencere | 1600×900 kare; sol 280 rail, alt 90 player; flyout sol 16, alt çapa = bar.top − 8; sütunlar flyout'un sağında 8 boşlukla, üst kenar hizalı | Aynı çapa: flyout `main.left + 16`, `bar.top − 8`; kapsül 32; panel arası 8; sütunlar flyout'un sağında 8 boşlukla; **zincir sütunların ÜSTÜNDE tek satır** (Jack 1) | TAM + SAPMA(Jack 1: zincir) |

## Öğe tablosu

| öğe | prototipte | üründe | TAM / SADELEŞTİ / SAPMA |
|---|---|---|---|
| Kapsül | tür adı + ince ok, 32 yükseklik, radius 16 | tür adı (14/20 600) + ince ok, 32, radius 16; DEEZER mikro ve Komşular hapı çizilmez | TAM |
| Flyout başlığı | 20/24 600, −0.01em | 20/24 600, −0.01em | TAM |
| Neden satırı | «Deezer etiketi · geçmişinde N parça» 12/16 .62 | aynı; N yalnız `artistGenreObservations` sayımından (tek kural), yoksa satır «Deezer etiketi» / «Sanatçı türü» ile biter | TAM (Jack 3) |
| Sağ üst ikonlar | yok | `…` (Daha fazla) + `Açık tut` pini (24 px) | SAPMA(Jack 2: hiçbir eylem ölmez; pin 2.82 sözleşmesi) |
| Düğme şeridi | yok | yok; Parça radyosu / Komşular flyout `…` menüsünde (etiketli) | TAM + SAPMA(Jack 2: menü) |
| Komşu satırı | 52, kapak 40, ad 14/20, alt satır «sanatçı · ortak tür» 12/16 | 52, kapak 40, ad 14/20, alt satır «sanatçı · neden (kısa)»: «Benzer sanatçı · Spotify» → «Benzer sanatçı», kaynak adı yok | SADELEŞTİ(Jack 4: ortak tür verisi yok, 2.73 reason etiketi kullanılır) |
| Seçili satır | .10 + sol 2 px #E5484D | aynı (sütun açan satır seçili) | TAM |
| Süre sütunu | yok | yok | TAM |
| «Tümünü aç →» | yok | yok (5 komşu) | TAM |
| Alt çapa DEEZER | yok | yok (kaynak neden satırında) | TAM |
| Breadcrumb | yok | **öneri zinciri**: sütunların üstünde tek satır 12/16 .62, tek `›`, son halka .92; dar pencerede geri halkası 28 + son 2 halka | SAPMA(Jack 1: zincir kalır) |
| Parça sütunu | 280, etiket «Parça», kapak 56, başlık 14/20, sanatçı bağlantısı, **Çal**, «Ortak» türler | 280, etiket «Parça», kapak 56, başlık 14/20 600, sanatçı bağlantısı, tek **Çal** (32, #E5484D) + tek `…` (Sıraya ekle / Parça radyosu / Buradan devam et); «Ortak» başlığı yalnız satırda gerçek tür listesi varsa | TAM + SAPMA(Jack 2: `…`) / SADELEŞTİ(Ortak verisi yok) |
| Sanatçı sütunu | 280, etiket «Sanatçı», ad 20/24, «Geçmişinde» (4), «Türler» (çip) | aynı; çip türü flyout'a çevirir + tür sütununu açar; benzer sanatçı/«Profile git» yok | TAM |
| Harf avatarı | yok | yok; görsel yoksa nötr kare (#242424) | TAM (Jack 6) |
| Sütun başlığı | 11/16 tek kelime | 11/16 tek kelime, büyük harf yok | TAM |
| Font | prototip SF yığını | `var(--font-family)` → Spotify'ın kendi sistem fontu | SAPMA(Jack 7) |
| Renk token'ları | panel #1C1C1E, panel-2 #242426 | #1C1C1C / #242424 | SADELEŞTİ(design-lint nötr renkleri eşit kanallı ister; 2/255 fark görünmez) |
| Dar pencere | <1200: sütun flyout'un yerine, 340 | 2.82 eşikleri korunur: <760 tek yüzey, 760–1059 flyout + 1 sütun, ≥1060 + 2 sütun | SAPMA(kart: 2.82 responsive kuralları KORU) |
| Geçiş | 160 ms translateX(−12) + opacity | flyout açılışı aynı (2.82), sütun 160 ms translateX(−8) | TAM |

## Göz izi (ürün karesi, aynı model)

Model: durak = öğenin sol kenarı + dikey orta; dx < −24 veya dy < −24 = geri
sıçrama (`qa/tasarim-282/goz-izi.mjs` ile aynı).

| kare | durak | geri sıçrama | ölçüt |
|---|---|---|---|
| S2 · 900 | 13 | **0** | ≤1 |
| S2 · 1280 | 13 | **0** | ≤1 |
| S2 · 1600 | 13 | **0** | ≤1 |
| S3 · 900 | 11 | **0** | ≤3 |
| S3 · 1280 | 11 | **1** (`row-sub → c2-label`, sütun geçişi) | ≤3 |
| S3 · 1600 | 11 | **1** | ≤3 |

Taban (prototip kartı): S2 6 / S3 14 geri sıçrama → ölçüt tabanda KIRMIZI.
S3'ün kalan 1 sıçraması kolon geçişidir (GOZ-IZI.md'de kabul edilmiş bedel).

## Eylem testi (gerçek tıklama, `qa/design-283/probe.json`)

| eylem | çağrılan | kanıt |
|---|---|---|
| Komşu satırı | parça sütunu açılır | `cols: "track"` |
| Çal | `Spicetify.Player.playUri(row.uri)` | `familyPlays.at(-1) = spotify:track:…91` |
| Sıraya ekle | host kuyruğu | menüde: `columnMenu` |
| Parça radyosu | radyo bağlamı | `familyRadioRequests` +1 |
| Buradan devam et | `reference` sütunu | `cols: "track,reference"` |
| Sanatçı | sanatçı sütunu | `cols: …,"artist"` |
| Tür çipi | tür sütunu (+flyout başlığı) | `cols: "artist,genre"` |
| Zincir halkası | o katmana dönüş | `ring: [… , "Air"]` |
| Geri halkası (dar) | bir sütun kapanır | `wtg-cols-back` |
| Flyout `…` | Parça radyosu / Komşular | `flyoutMenu`, `neighbors: "track"` |
| Tür kartı | tür kartı modalı | `card: "Reggae"` |

## Yüzey çifti piksel örnekleri

1×1 boyanmış piksel (CDP `Page.captureScreenshot clip`), ayrıca hesaplanmış
arka plan renkleri: flyout `rgb(28, 28, 28)`, sütun `rgb(28, 28, 28)`, ana
görünüm `rgb(18, 18, 18)` → üçü de birbirinden farklı (piksel baytları da).

## Test sözleşmesi değişiklikleri

| test:yer | eski iddia | yeni iddia | dayanak |
|---|---|---|---|
| shelf-layout.test.mjs · "2.68 actions" | `.wtg-shelf-btn` `flex:none`, gap 6, acts space-between | "2.83 row" 52 px, 40 px kapak, 14/20 + 12/16 | SPEC §4, §3 |
| shelf-layout.test.mjs · "2.68 label" | düğme etiketi nowrap/ellipsis yok | kaldırıldı: düğme şeridi yok; yerine «2.83 one primary» (foot flex-end, kart 12/16) | SPEC §1, §6 |
| shelf-layout.test.mjs · "2.68 fallback" | `container-type: inline-size` @container <320 | kaldırıldı: etiket sığdırma sorgusu gereksiz | SPEC §6 (şerit yok) |
| shelf-layout.test.mjs · "2.68 disabled" | `.wtg-shelf-btn[aria-disabled]` .45 | `.wtg-shelf-mi[aria-disabled]` .4 (menü öğesi) | Jack 2 |
| shelf-state.test.mjs "shelf flyout: collapsed…" | `wtg-shelf-deep` yok | satır silindi (sınıf yok) | SPEC §6 |
| shelf-state.test.mjs "shelf data: S2…" | `wtg-shelf-desc`, `wtg-shelf-btn` ×2, `Tümünü aç` | `why` + `wtg-shelf-mi` + `wtg-shelf-card` | SPEC §6, Jack 2/3 |
| shelf-state.test.mjs "…three actions, four rows" | 4 satır, 3 düğme, not satırı | 5 satır, `…` menüsü (2 öğe), why satırı | SPEC §6 ("5 komşu"), Jack 2 |
| shelf-state.test.mjs "late description" | `wtg-shelf-desc` tanım çizer | kaldırıldı → "why line names the source, count only when counted" | SPEC §6 + Jack 3 |
| shelf-state.test.mjs "S3 lists five…counts and duration" | tür listesi, süre, `wtg-shelf-col-h` | tür listesi yok, süre yok, satır tek satır kuralı | SPEC §6, Jack 1 |
| shelf-state.test.mjs "no neighbors still opens S3 — genre list" | `wtg-shelf-g` ×2 | tür listesi yok; menü "Komşular" devre dışı | SPEC §6 |
| shelf-state.test.mjs "S3's heading names the track" | başlık "Bu parçaya yakın · …", seed satırı | başlık = tür adı; seed satırı yok | SPEC §6, Jack 3/4 |
| shelf-state.test.mjs "radio keeps 2.61's name" | `.wtg-shelf-btn` etiketleri | `wtg-shelf-mi` etiketleri | Jack 2 |
| shelf-state.test.mjs "without a track name S3…" | başlık "Bu parçaya yakın" | başlık tür; zincir ilk halkası yok | SPEC §6 |
| shelf-state.test.mjs "keyboard: each list is one Tab stop" | `wtg-shelf-g` listesi | `wtg-shelf-nbrs` satırları (roving tabindex) | SPEC §6 |
| shelf-state.test.mjs "2.67 F02 skeleton" | 4 satır | 5 satır | SPEC §6 |
| shelf-reason.test.mjs "row draws its own evidence" | tam etiket «Benzer sanatçı · Spotify» | «Benzer sanatçı» + `wtg-shelf-dot` | Jack 4 |
| shelf-reason.test.mjs "EN tag" (3 test) | tanım satırı + «EN» | tek test: tanım/EN flyout'ta YOK, why satırı var | SPEC §6 |
| flyout-261.test.mjs "2.61 seed" | `wtg-shelf-seed` metni | seed yok; başlık tür | SPEC §6 |
| flyout-261.test.mjs "2.61 stylesheet" | gap 6, 17/22, `.wtg-shelf-desc` 2 satır, kenar .14 | gap 8, 20/24 + 12/16, kenar .08 | SPEC §3, §5 |
| flyout-261.test.mjs "loading: neighbor slot" | `wtg-shelf-btn[aria-disabled]` | `wtg-shelf-mi[aria-disabled]` | Jack 2 |
| flyout-261.test.mjs anchor | `SHELF_GAP === 6` | `=== 8` | SPEC §4 |
| flyout-columns.test.mjs widths | 360 / 300 / 560 | 340 / 280 / 340 | SPEC §2 |
| flyout-columns.test.mjs track column | 64 kapak, süre, 4 düğme | 56 kapak, süre yok, tek Çal + `…`; menü öğeleri iş yapar | SPEC §6, Jack 2 |
| flyout-columns.test.mjs artist column | 5 parça + 4 benzer sanatçı | 4 Geçmişinde + Türler çipi; benzer yok; çip döngüyü kapatır | SPEC §6 |
| flyout-columns.test.mjs reference | `.wtg-col-btn` "Buradan devam et" | `wtg-col-mi` aynı etiket | Jack 2 |
| columns-278.test.mjs cover/avatar | harf yedeği («T») | harf yok; görselsiz nötr kare | Jack 6 |
| interaction-contract.test.mjs "resize" | zincir değişmez | dar pencerede son 2 halka | Jack 1 |
| interaction-contract.test.mjs "skeleton row" | 30 px | 52 px | SPEC §4 |
| wtg-now-playing-dom.test.mjs "Turkish note…" | shelf'te aynı tanım satırı | flyout'ta tanım yok; why satırı kaynağı söyler | SPEC §6 |
| qa/flyout-259.mjs layout | 362/562, 17/22, 30 px satır, 4 satır, tür listesi, `.05` seçili | 342 her düzeyde, 20/24, 52 px, 5 satır, tür listesi yok, 11/16 etiket, 8 px oturma | SPEC §2–§6 |
| qa/flyout-259.mjs state/keyboard/data | düğme şeridi, tür listesi, Tümünü aç | `…` menüsü, «Tür kartı →», 5 satır, neden satırı | SPEC §6, Jack 2 |
| qa/interaction-282.mjs "resize" | zincir değişmez | dar pencerede son 2 halka | Jack 1 |

Mutant kanıtı: `qa/design-283/mutantler.sh` (M1 30 px satır, M2 17/22 + büyük
harf, M4 tam neden etiketi, M5 dört düğme ızgarası) ve
`qa/design-283/mutant-m3.sh` (süre kolonu) — her biri 2.83 testinde KIRMIZI,
geri alındığında yeşil.
