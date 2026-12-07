# 2.49.0 — çip satırı görünürlük regresyonu

| Sürüm | Çip satırı (96 px fikstür) | Sonuç |
|---|---|---|
| 2.47.0 (`4ccd38b4…`) | 40 px, `flex`, 12/12 görünür | Görünürlük yeşil; geometri bu kıyasın kabulüne dahil değil |
| 2.48.0 (`f34b20a6…`) | 24 px, `flex`, 0/12 görünür | Kırmızı: `visibility:hidden`, opacity 1, clip yok |
| 2.49.0 (`60be8646…`) | 24 px, `flex`, 12/12 görünür | Yeşil: 0 çakışma, 0 prob sapması, 28 px alt boşluk |

**Fikstürde ölçülen kök neden:** durum işareti ayrı bir çocuk olarak gelince 2.48 metadata sütunu hazırlığını reddediyor; aşağıda kalan host sınırı `dockHidden` hesabını tetikliyor ve JS tüm satıra `visibility:hidden` yazıyor.

Aday, akış dışı durum işaretinin sütun hazırlığını engellemesini önler, yer yetmezse sanatçıya ayrılan alanı bırakır ve alt çubukta satırı gizleme yolunu kaldırır. Kısa 56/52 px senaryolarında sanatçı gizli; çip sırasıyla 24/22 px, alt boşluk 8/6 px. Standart ve durum işaretli fikstürler 18/18 geçti. `npm test`: 311/311; typecheck, lint, build-local ve design-lint geçti (0 ihlal).

Yeni test aynı haliyle 2.48 dist’ine karşı `row not visible` ile çıkış 1 veriyor: `WTG_QA_DIST=/mutlak/yol/248.js node --test src/__tests__/chip-visibility.test.mjs`. Aynı test adayda geçiyor. `visibility.json` üç sürümün satır ölçümlerini, `hitmap.json` ve `probe.json` adayın durum işaretli fikstürünü içerir.

**Kabul açık:** Gerçek Spotify DOM’u ve aday pencere kırpıntısı doğrulanmadı: host GUI yasak, izole VM kapalı ve kurulum yapılmadı. Sentetik durum işareti gerçek pencerenin DOM kaydı değildir. 4 genişlik × 3 görsel stil × 2 desteklenen dilin (TR/EN) kareleri teslimde; `auto` üçüncü dil değil, otomatik TR/EN seçimidir. Üçüncü dil eklenmedi.

Dist SHA-256: `60be8646bd25b67a832a6e362509a79c33cdd2288e87613f91fbada252f41bdc`.
