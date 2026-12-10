# 2.77.0 — 2.74 canlı kusurları: kapanış raporu

Kart: `t_fb077b31` · taban: 2.73 ucundan (`73c5a25`) · kapsam: `src/shelf.ts`,
`src/flyout-columns.ts`, `src/flyout-columns.scss`, `src/shelf.scss`, ilgili testler.
2.74'ün kurulu hali = `15d2929`.

## Kök nedenler ve kararlar

### 1. Komşu satırına tıklamak çalıyor, sütunu siliyor
`trackRow` satırının gövdesi `playNeighbor(uri)` çağırıyordu. Çalma → `songchange`
→ `setModel(new seed)` → `cols.reset()`: tıklamanın açtığı parça sütunu aynı anda
yok oluyordu.
- Satır gövdesi artık **yalnız** `cols.openTrack(track)` çağırıyor (`neighborBody` ve
  `deepPanel`).
- Çalma iki yerde: satırın solundaki **▶** (kapak üzerine hover/odakla gelen,
  `aria-hidden` dekoratif; klavye yolu sütunun `Çal`'ı) ve sütundaki `Çal`.
- `setModel`: seed değişiminin **shelf'in kendi** isteği olup olmadığı artık
  `reset`'ten **önce** hesaplanıyor (`resolvePlay(playIntent, next.track)`); kendi
  çalınan parçada zincir korunuyor, sıfırlama yalnız dışarıdan gelen değişimde.
  Sütunun `Çal`'ı da niyeti yazsın diye `createColumns` kaynağı `play`'i sarıyor
  (`beginPlay(uri)`).

### 2. Tür adı modal açıyordu
Modalın tek açılış yolu `clickGenreTag` / `ShelfGenre.explore`. İki tür-adı yolu
buna gidiyordu: **«Tümünü aç →»** (flyout footer'ı) doğrudan `selected.explore`
çağırıyordu. Ölçüm: 2.74 tabanında footer tıklaması `GenericModal` açıyor,
sütun sayısı 0.
- Footer artık **tür sütununu** büyütüyor (`cols.openGenre`), S3 liste çipinin
  yaptığı işin aynısı.
- S3 çip tıklaması `stopPropagation` ediyor: tür adı tıklaması yukarıdaki hiçbir
  katmana kart isteği olarak geçmiyor.
- Kart tek bir bilinçli adımda: sütunun **`Tür kartı →`** eylemi (S2'deki
  `Tür kartı` eylemi de duruyor).

### 3. Zincirde ayraç tekrarı
Ayraç düğümü tekilleştirildi ve dekoratif ilan edildi: `›` tek düğüm, `aria-hidden`,
`role` taşımıyor; halka metinleri kendi adlarını taşıyor. Karede görsel tek `›`;
`innerText` artık ardışık ayraç üretmiyor.

### 4. 300 px sütunda ad kesilmesi
- Sütun başlığı (`wtg-cols-title` ve parça sütunu başlığı) **2 satır**, sonra
  ellipsis (`-webkit-line-clamp: 2`, `white-space: normal`).
- Satır adı (`wtg-col-name`) 2 satıra sarılıyor, satır `min-height: 28px`
  (yükseklik otomatik).
- Sanatçı sütunundaki «En çok dinlenen» satırlarından **sanatçı adı kaldırıldı**
  (sütun zaten o sanatçının) — ad artık tam genişliği kullanıyor.

### 5. Dört eylem tek hizada değil
`.wtg-col-acts` 2×2 ızgara (`grid-template-columns: repeat(2, minmax(0,1fr))`, 4 px).
`Çal` dolu birincil (`#E5484D` zemin, beyaz metin); `Sıraya ekle`, `Parça radyosu`,
`Buradan devam et` nötr kenarlı. «Buradan devam et» aksan kenarı kaldırıldı.

### 6. Esc modalı kapatmıyordu
`ABOVE` listesi canlı Spicetify'ın modal kabuğunu tanımıyordu: canlıda katman
`<div class="GenericModal">` / `.GenericModal__overlay` — ne `generic-modal` ne
`[role=dialog]`. Eşleşmeyen katmanda shelf `Escape`'i `preventDefault` +
`stopPropagation` ediyor, host'un kendi kapatıcısına hiç ulaşmıyordu.
- Listeye `.GenericModal`, `.GenericModal__overlay`, `.spicetify-popup`,
  `.spicetify-popup-container` eklendi; ayrıca `[class*="GenericModal"]` yedeği var.
- Katman üstteyken shelf hiç dokunmuyor; Esc host'a gidiyor, kart kapanıyor,
  sütunlar ve seviye yerinde kalıyor.

## Kanıt

- `qa/columns-277-born-red.mjs`: **2.74 tabanı (15d2929 kaynağından derlenmiş) KIRMIZI**,
  aday **YEŞİL**, iki mutant **KIRMIZI** (satır yine çalıyor; «Tümünü aç» yine kart
  açıyor). Log: `_tmp/bornred-277d.log`, `_tmp/columns-277-born-red/*.log`.
- `qa/columns-277.mjs`: 1280 ve 1440 px'te 6 kusur; `qa/columns-277/{before,after}/`
  kareleri + `rects.json`.
- Birim: `src/__tests__/shelf-state.test.mjs` — «2.77: a play the shelf asked for
  keeps the chain; a foreign change resets it».

### Not: 2.74'ün commit'li dist'i bayat
`git show 15d2929:dist/whatsThatGenre-plus.js` içinde `wtg-col-btn` **yok** — yani o
commit'in dist'i sütunlardan önce derlenmiş. Born-red tabanı bu yüzden `15d2929`
kaynağından yeniden derlenir. Canlıya çıkacak dist mutlaka kaynaktan üretilmeli.

## Kapılar
(typecheck / lint / design-lint / build-local / npm test sonuçları aşağıda.)

- `npx tsc --noEmit`: temiz
- `npm run lint` (prettier --check src): temiz
- `npm run design-lint`: 0 ihlal (spacing 0/188, 9 izinli)
- `npm run build-local`: başarılı
- `npm test`: 417/417 geçti
