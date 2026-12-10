# 2.82.0 — etkileşim sözleşmesi (dışarı tıkla → kapan, blur'da kal, tek Esc yığını, kompakt→geniş)

Ölçüm: kurulu `d9db4d8` + gerçek Chromium (`--headless=new`, dist + fikstür), Jack'in canlı
CDP ölçümü: flyout `state=open`, `pinned=false`, ana görünümde başlığa gerçek pointer/mouse/click
→ 900 ms sonra **hâlâ `open`**. Yani sabitlenmemiş panel dışarı tıklamada kapanmıyordu.

## Kök neden

1. Dışarı tıklama dinleyicisi `document` üzerinde **bubble** fazındaydı: Spotify kendi
   düğümünde `stopPropagation()` çağırdığında olay bize hiç ulaşmıyordu.
2. `layerAbove()` yalnız *sınıf adına* bakıyordu; kabukta duran bir `GenericModal` sınıfı
   (görünmez/ayrık olsa bile) dış tıklamayı ve Esc'i süresiz susturuyordu.
3. Dış tıklama `pinned = false` yazıyordu: «Açık tut» bir tıklamayla düşüyordu.
4. Esc üç ayrı yerde dinleniyordu (shelf kökü, kart, +N popover, kapak menüsü). Shelf'in
   kökü yalnız odak shelf'in içindeyken görüyordu: odak ana görünümdeyken Esc hiçbir şey
   kapatmıyordu.
5. Yüzey bütçesi yoktu: `<760` ve `760–1059` için tek kural yoktu, dar pencerede flyout
   gizlenmiyordu; kolon 300 px'te kalıyordu.

## Ne değişti

| Dosya | Değişiklik |
| --- | --- |
| `src/layer-stack.ts` (YENİ) | **Tek Esc yığını.** Katmanlar `pushLayer(id, close, element?)` ile girer; tek bir `document` capture `keydown` dinleyicisi yığının en üstünü kapatır. `hostLayerOpen()` yalnız *fiilen çizilmiş* host katmanını sayar (rect/hidden/aria-hidden/inert/display) ve bizim katmanımızın düğümünü (ya da onu içeren host kabuğunu) host saymaz. |
| `src/shelf.ts` | Esc kök dinleyicisi kaldırıldı → `pushLayer("shelf")` + sütunlar için `pushLayer("columns")`. Dış tıklama: `document` **capture** `pointerdown`+`pointerup`; karar **pointerdown**'da verilir (kendi menümüz/host menüsü basışı sahipleniyorsa hiç kaydedilmez), **pointerup** aynı noktada (<6 px) ise kapsüle iner. `pinned` korunur, sağ/orta tuş yok sayılır. Zincir **silinmez** (geri açılışta gelir). `position()` artık ölçümü stil yazımından önce yapıyor; yüzey bütçesi = pencere genişliği, taşma koruması = kalan oda. |
| `src/flyout-columns.ts` | `NARROW_WIDTH=760`, `WIDE_WIDTH=1060`, `NARROW_COLUMN_WIDTH=280`. `foldLimit()` = `min(surfaceCap, fit)`: `<760` → 0 (yalnız en yeni sütun, geri halkası), `760–1059` → 1, `≥1060` → 2. `onChange(count)` eklendi (shelf'in flyout'unu gizlemesi + katman kaydı için). `setWidths({…, width})`. |
| `src/app.tsx` | +N popover ve kart (artist/genre paneli) Esc'i yığına taşındı; popover kapanışı tek `close()` yolunda (tıklama, viewport değişimi, Esc), `openGenreMore` belge kimliğiyle saklanıyor. |
| `src/cover-menu.ts` | Kapak menüsü Esc'i yığına devretti (kendi Escape dalı silindi, oklar kaldı). |
| `src/flyout-columns.scss` | `[data-narrow="true"] .wtg-col { width: 280px }` (yalnız yeni sınıf; 2.81'in yükseklik kurallarına dokunulmadı). |
| `src/__tests__/shelf-harness.mjs` | Sahte `document` artık `addEventListener/removeEventListener/dispatchEvent` taşıyor (capture sırası korunur) ve `press()` belgeye de ulaşıyor. Eklemeli; mevcut davranış değişmedi. |
| `src/__tests__/interaction-contract.test.mjs` (YENİ) | 13 test: sözleşmenin altı kuralı + «Escape tek yerde» kaynak taraması. |
| `qa/interaction-282.mjs` (YENİ) | Gerçek Chromium: gerçek fare basışı/sürüklemesi, gerçek Esc, 700/900/1280/1600 geometrisi, kareler. |

## Ölçüm — kabul

`WTG_QA_INTERACTION_282=1 node qa/discovery-headless.mjs qa/interaction-282` → **9/9 aşama geçti**
(önce: `npm run build-local` ile dist).

| Kural | Ölçüm | Sonuç |
| --- | --- | --- |
| (1) dış tık → kapsül | gerçek `mousePressed/mouseReleased`, ana görünüm noktası | `open` → `collapsed`, panel boş, kapsül 213×32 duruyor |
| (1) pinli | `Açık tut` + dış tık | `pinned=true`, `open`, zincir 3 halka |
| (1) sürükleme | aynı basış + 160 px hareket | `open` (sürükleme kapatmaz); sağ tuş da kapatmaz |
| (1) Spotify menüsü | `.main-contextMenu-menu` kendini pointerdown'da kapatıyor | menü gitti, flyout `open` |
| (2) blur | `window blur` + `visibilitychange` | state/zincir/crumb aynı |
| (3) Esc | 4 basış | 3→2→1 halka → `collapsed`; host `GenericModal` varken hiçbiri kapanmadı |
| (4) genişlik | 700/900/1280/1600 | **1/2/3/3** yüzey, `overflow=0`, `rootRight ≤ viewport`; 700'de kolon **280 px**, flyout gizli, geri halkası var |
| (4) resize | 1280 → 700 → 1280 | crumb dizisi birebir aynı, yalnız görünen sütun 2→1→2 |
| (5) ilk boya | tıklama içinde `performance.now()` | **3.90 ms** senkron boya, 4 satır önbellekten; ilk `requestAnimationFrame`'de panel/satır sayısı zaten son hâli |
| (6) geri dönüş | dış tık → aç | crumb dizisi birebir aynı; yeni parça → zincir boş |

Kareler: `qa/interaction-282/1a-disari-tik-sonrasi.png`, `2-pinli-disari-tik.png`,
`3-surukleme.png`, `4-host-menusu.png`, `7-genislik-700.png`, `7-genislik-1280.png`,
`7-genislik-1600.png`, `8-resize-700.png` + `probe.json` (ham rect'ler).

## Born-red (taban `6c74f35` = main ucu)

`git archive HEAD src | tar -x -C .scratch/base-282` + `WTG_SRC=…/src node --test src/__tests__/interaction-contract.test.mjs`

| | taban (2.81) | aday (2.82) |
| --- | --- | --- |
| node testleri | **5/13 yeşil, 8 KIRMIZI** | **13/13 yeşil** |

Kırmızı olanlar: (1) pinli dış tıkta kapanıyor, (1) sürükleme kapatıyor, (1) host menüsü açıkken
flyout da kapanıyor, (3) odak ana görünümdeyken Esc sütunu kapatmıyor, (3) host modalı varken
shelf Esc'i yutuyor, **(4) 700/900'de üç yüzey çiziliyor** (beklenen 1/2), (4) resize'da bütün
sütunlar görünür kalıyor, (Escape tek kayıt değil). Ham çıktı: `qa/interaction-282/once-node.txt`.

## Kendi testlerim + mevcut dosyalar

- `src/__tests__/interaction-contract.test.mjs`: 13/13.
- `src/__tests__/shelf-state.test.mjs`: 29/29 (Esc, pin, reload, Chromium vakaları dahil).
- `src/__tests__/flyout-columns.test.mjs`, `columns-278.test.mjs`, `flyout-height.test.mjs`: 22/22
  — `foldLimit` artık `width` verilmediğinde eski davranışı koruyor.
- `npx tsc --noEmit` temiz, `npx prettier --check src` temiz, `node qa/design-lint.mjs` PASS
  (0 ihlal, 0/188 boşluk).
- `src/__tests__/port-acceptance.test.mjs` içinde **tek satır** güncellendi: eski test
  `app.tsx` içinde `event.key === "Escape"` *metnini* arıyordu; 2.82 o dalı (istenen şekilde)
  `layer-stack`'e taşıdığı için kontrol artık «popover yığına katılıyor + Escape'ı yığın
  dinliyor» şeklinde. Davranış aynı, iddia zayıflatılmadı.
- Bilinen taban kırmızısı: `src/__tests__/wtg-now-playing-dom.test.mjs` **12 kırmızı — tabanda da
  12 kırmızı** (aynı liste; `git worktree HEAD` ile karşılaştırıldı). 2.82 bu dosyada yeni kırmızı
  üretmedi (aday ilk turda 13'e çıkmıştı: `+N` popover'ının belge kimliği düzeltildi → 12).

## Notlar / sınırlar

- Kapak menüsü, +N popover ve kart katmanları da aynı yığında; Esc sırası tek yerden yürüyor.
  Bunların gerçek Chromium'da uçtan uca provası 2.79'un kart altyapısına bağlı olduğu için
  node tarafında kaynak taramasıyla (`Escape` yalnız `layer-stack.ts`'te) kilitlendi.
- `blur` için hiçbir dinleyici yok — sözleşme «kapatma» dediği için eklenmedi; test bunu
  (dinleyici olsa da olmasa da) kilitliyor.
