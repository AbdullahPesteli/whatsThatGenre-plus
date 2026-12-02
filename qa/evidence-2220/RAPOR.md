# 2.22.0 — Komşular ve mikro-karakter

**Yerel aday hazır.** Kareler, ağ istekleri engellenmiş başsız Chrome’da gerçek `dist` dosyası ve temsili Spotify verisiyle alındı. Canlı Spotify’a kurulum ya da oynatma yapılmadı.

| Öğe | Değer | Nerede |
| --- | --- | --- |
| Alt çubuk çipi | **Komşular** / **Neighbours** (varsayılan). `title` ve `aria-label`: «Bu parçaya yakın sanatçı, parça ve albümler». | `src/app.tsx`, `src/settings/store.ts` |
| Etiket anahtarı | `wtg:family-label`: `komşular` → Komşular, `yakini` → Yakını, `tumturler` → Tüm türler. Geçersiz değer varsayılana döner; önbellek temizliği tercihi silmez. | Yerel depolama, `src/settings/store.ts` |
| Panel başlığı | «After Hours çevresi»; bölüm başlıkları ve kapak menüsündeki eylemler değişmedi. | `src/app.tsx` |
| Sinyal kırmızısı | `#E5484D` tanımı bir kez. Kullanımları: çalan satırın solunda 2 px, Komşular hover kenarında ve klavye odak halkasında. Aksan metne uygulanmaz. | `src/micro-character.scss` |
| Doku | %2,5 opaklıkta, 128×128 px dikişsiz monokrom `feTurbulence`. `aria-hidden`, `pointer-events:none`; kart ve panel dışında katman yok. | `src/app.tsx`, `src/micro-character.scss` |
| Başlık çizgisi | 1 px; normalde beyaz .08, kaydırılmışken .12. | `src/artist-panel.scss` |
| Hover ve basılı durum | Hover −1 px / 140 ms `ease-out`; kenar beyaz .22 (Komşular’da kırmızı). Basılı durumda `scale(.985)` / 90 ms. Hover’da gölge/ışıma yok. | `src/micro-character.scss` |
| Hareket azaltma / tipografi | Hareketi azaltmada geçiş 0 ms, kaldırma/ölçek kapalı, doku statik. Mevcut T1–T6 boyut, ritim ve ≥7:1 metin kontrastı kontrolleri geçti. | `src/micro-character.scss`, `src/styles.scss`, `qa/typography.mjs` |

## Kareler

| Normal | Hover |
| --- | --- |
| ![Komşular normal](01-normal.png) | ![Komşular hover](02-hover.png) |

![Panel başlığı ve 2 px kırmızı çalan satır şeridi](03-calan-satir.png)

![Dokunun 2× kırpımı, opaklık yükseltilmedi](04-grain-yakin.png)

## Doğrulama

- `npm test`: **271/271**, atlanan yok. `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış 0. İkinci yerel derleme bayt bayt aynı.
- `python3 scripts/generic-veri-tara.py`: kaynak + dist, **56 dosyada 0 eşleşme**. Eski tek sözcüklü çip etiketi kaynak, QA kodu ve dist’te 0.
- `WTG_QA_POINTER=1` ile başsız Chrome: `WTG_QA_MICRO=1` 3/3; `WTG_QA_FAMILY_ENTRY=1` 6/6 (üç ayar, geçersiz değer, TR/EN, klavye, kapak menüsü dahil); `WTG_QA_FAMILY=1` 7/7 (parça değişimi, radyo yönlendirmesi, boş/kısmi sonuç dahil); `WTG_QA_SIDEBAR=all` ve `WTG_QA_TYPOGRAPHY=1` geçti. Bu kipler `node qa/discovery-headless.mjs <çıktı-dizini>` ile koşulur.
- `node qa/micro-character-mutants.mjs`: eski etiket, fazladan aksan, host gövdesinde doku, hover gölgesi — **4/4 beklenen nedenle KIRMIZI**. Mevcut kapak/çip mutantları da 4/4 KIRMIZI (`node qa/track-family-entry-mutants.mjs`).
- Dist: 196.496 bayt; SHA-256 `5e1ddf9264264aed729dac5d413e3bc26ef3d731f2909177a53753a7178d17f1`. Kurulum, push veya merge yok.
