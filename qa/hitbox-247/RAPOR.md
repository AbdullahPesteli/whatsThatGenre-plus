# 2.47.0 — oynatma çubuğunda güvenli çip alanı

Başsız Chrome/CDP’de ürün derlemesiyle 12/12 hücre geçti: 59 görünür kutuda dört sınır ihlali yok. En küçük alt boşluk **10 px**. Ölçümler 96 CSS px yüksekliğindeki oynatma çubuğu fikstürüne aittir; kurulu Spotify penceresinin yüksekliği ölçülmedi. Kurulum, push veya deploy yapılmadı.

| Genişlik (px) | Bar (px) | Satır (px) | Çip kutusu sayısı (editoryal / enstrümantal / kapsül) | En az alt boşluk (px) |
| ---: | ---: | ---: | --- | ---: |
| 670 | 96 | 40 | 3 / 3 / 3 | 10 |
| 760 | 96 | 40 | 4 / 4 / 4 | 10 |
| 900 | 96 | 40 | 6 / 6 / 5 | 10 |
| 1280 | 96 | 40 | 8 / 8 / 5 | 10 |

Satırın gerçek kutusuna 4/8 px üst/alt dolgu dahil edildi. 24 px yüksekliğindeki çiplerde dışa taşan hitbox görülmedi (merkez ve dört dış kenar örneği). Etkileşimsiz kaynak rozeti de geometriye dahil. `rects.json` koordinatları ve hesaplanan 2 px odak halkasını içerir. 12 normal PNG ve ayrı odak karesi bu dizindedir. Odak karesi yalnız boya kanıtıdır: CDP ile mevcut düğümde `:focus-visible` sabitlendi.

Aynı fikstürde taban derlemesi 21 alt sınır ihlali verdi. Dolgu sıfır mutantı çıkış 1 verdi; 670 px editoryal hücrede boşluk 2 px’e düştü. Altı tür kapsül testi (+N tıklama/Escape, yeniden boyutlandırma, 7 kaynak durumu) geçti. `npm test` 310/310; `design-lint` 0/142; typecheck, lint ve build-local çıkış 0; genel veri taraması 65 dosyada 0 eşleşme.

```sh
WTG_QA_HITBOX=1 node qa/discovery-headless.mjs qa/hitbox-247
WTG_QA_HITBOX=1 WTG_QA_ZERO_PADDING=1 node qa/discovery-headless.mjs _tmp/hitbox-247-mutant
WTG_QA_CAPSULE=1 node qa/discovery-headless.mjs _tmp/hitbox-capsule
```

Yerel dist SHA-256: `4ccd38b47e556df60cfdda9e60d16a56c0ad43704482469bc075707539274619`.
