# 2.52.0 — Çubuk üstü şerit

**Yerel aday; kurulum yok.** Aşağıdaki ölçümler Spotify değil, 800 px yüksekliğinde başsız Chromium fikstürüdür. Gerçek pencere kırpıntısı alınmadı.

| Genişlik | Bar (px) | Strip (üst–alt, px) | Bar / metin kesişimi (px²) |
|---:|---:|---:|---:|
| 670 | 72 | 706–728 (22) | 0 / 0 |
| 670 | 64 | 714–736 (22) | 0 / 0 |
| 760 | 72 | 706–728 (22) | 0 / 0 |
| 760 | 64 | 714–736 (22) | 0 / 0 |
| 900 | 72 | 706–728 (22) | 0 / 0 |
| 900 | 64 | 714–736 (22) | 0 / 0 |
| 1280 | 72 | 706–728 (22) | 0 / 0 |
| 1280 | 64 | 714–736 (22) | 0 / 0 |

- `WTG_QA_HITBOX=1 WTG_QA_STRIP=1 node qa/discovery-headless.mjs qa/strip-252`: 8/8 kare; 4 px ızgarada 9.020 nokta, 0 sapma ve 0 çakışma. Yuvarlatılmış düğme köşeleri hit-test hesabına dahil.
- 2.51.0 born-red: Jack’in belirlediği `345da72` dist’i ile aynı harness exit 1: `22 px strip missing`.
- Mutantlar (`WTG_QA_STRIP_MUTANT=inside` / `source`): ikisi de exit 1; sırasıyla çubuğun içinde ve kaynak şerit dışında.
- Typecheck, lint, build-local geçti; design-lint 0 ihlal, 22 px bant için dar istisna; generic-veri 68 dosyada 0 eşleşme. Odaklı DOM/ayar testleri 33/33.
- **Tam test kapısı yeşil:** `npm test` exit 0; 311/311 geçti. 15 kalite varyantı Chromium’da, dock gözlemci yaşam döngüsü ayrı testlerde çalıştı. Kurulum yapılmadı; **UNMEASURED (canlı)**.
- Dist SHA-256: `bc60a2e0d252c57a513506b460dbc8be2222903c6574ba440a21ec3a33f6a02e`.
## Test sözleşmesi geçişi

| Test dosyası:satır | Eski iddia | Yeni iddia | Gerekçe |
|---|---|---|---|
| `src/__tests__/anchor-resize-regression.test.mjs:473:5` | native span byline (doğrudan/sarmalayıcı varyantı) ölçülür | Sanatçı yapısı ve yeniden akışı dock ofsetini değiştirmez; yalnız dock izlenir. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:473:5` | native span byline (doğrudan/sarmalayıcı varyantı) ölçülür | Sanatçı yapısı ve yeniden akışı dock ofsetini değiştirmez; yalnız dock izlenir. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:473:5` | native button byline (doğrudan/sarmalayıcı varyantı) ölçülür | Sanatçı yapısı ve yeniden akışı dock ofsetini değiştirmez; yalnız dock izlenir. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:473:5` | native button byline (doğrudan/sarmalayıcı varyantı) ölçülür | Sanatçı yapısı ve yeniden akışı dock ofsetini değiştirmez; yalnız dock izlenir. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:511:3` | non-link fallback stays conservative for empty content | Eksik veya belirsiz sanatçı içeriğinde bile dock ofseti sabit. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:511:3` | non-link fallback stays conservative for ambiguous content | Eksik veya belirsiz sanatçı içeriğinde bile dock ofseti sabit. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:511:3` | non-link fallback stays conservative for row-only content | Eksik veya belirsiz sanatçı içeriğinde bile dock ofseti sabit. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:539:3` | scope host @200: mount — row clears cover, zero intersections | Şerit metadata kabının dışında; dock yüksekliği tek yerleşim girdisi. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:556:3` | scope host @200: internal reflow +18px re-measures without window.resize | Boyut değişiminde yalnız dock yüksekliği günceller. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:539:3` | scope host @320: mount — row clears cover, zero intersections | Şerit metadata kabının dışında; dock yüksekliği tek yerleşim girdisi. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:556:3` | scope host @320: internal reflow +18px re-measures without window.resize | Boyut değişiminde yalnız dock yüksekliği günceller. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:539:3` | scope host @457: mount — row clears cover, zero intersections | Şerit metadata kabının dışında; dock yüksekliği tek yerleşim girdisi. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:556:3` | scope host @457: internal reflow +18px re-measures without window.resize | Boyut değişiminde yalnız dock yüksekliği günceller. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:582:1` | wrapper host: mount — host-box anchor preserved | Sarmalayıcıdan bağımsız dock ofseti. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:600:1` | wrapper host: internal reflow +18px re-measures without window.resize | Sarmalayıcı yeniden akışında dock değişmedikçe ofset sabit. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:620:1` | legacy trackInfo: baseline placement unchanged | Eski metadata yapısı dock ofsetini değiştirmez. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:638:1` | wide host + bar close below: no fake bar collision from the full-width host | İlerleme çubuğu değil, oynatma dock’u ölçülür. | Byline → bağımsız şerit |
| `src/__tests__/anchor-resize-regression.test.mjs:654:1` | observer lifecycle: single watcher, no feedback loop, dispose + remount clean | Tek dock gözlemi; değişim ve temiz kapatma/yeniden bağlama. | Byline → bağımsız şerit |
| `src/__tests__/bar-layout.test.mjs:55:1` | bar-layout K2: css - badge gets only spare width; both labels ellipsize | Tam tür adı ve genişliğe göre metin/kare kaynak. | Byline → bağımsız şerit |
| `src/__tests__/chip-visibility.test.mjs:9:1` | playback chip row stays visible with native status decoration | Native durum kontrolü ile şerit görünür ve çakışmasız. | Byline → bağımsız şerit |
| `src/__tests__/layout.test.mjs:61:1` | layout: visibility hidden appears only in the last-resort branch | Bilinmeyen türde şerit yok; bilinen tür dock geometrisinden bağımsız görünür. | Byline → bağımsız şerit |
| `src/__tests__/quality-layout.test.mjs:1:1` | Kalite metni/kontrolleri sanatçı satırı altında yer ayırır veya yok sayılır (15 vaka) | Kalite metin ve kontrol varyantları dock bandını işgal etmez. | Byline → bağımsız şerit || `src/__tests__/host-panel.test.mjs:184` | Görünüm seçenekleri kaydedilir | Eski değer görünümü etkilemez; seçim yok | Tek şerit, anahtar kaldırıldı |
| `src/__tests__/wtg-now-playing-dom.test.mjs:324` | Geniş satırda altı tür, sayaç yok | Geniş şeritte de iki tür, +4 | İki tam tür üst sınırı; popover davranışı korunur |
