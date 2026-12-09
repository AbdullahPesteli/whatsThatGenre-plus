# Ekran görüntüleri — üretim ve kabul

Bu dört kare ürünün kendi derlemesinden (`dist/whatsThatGenre-plus.js`) alınır; elle çizilmiş tasarım ya da LAB görseli değildir. Kareler 2.60.0'ın alt çapa kompakt flyout'unu gösterir.

| Sabit dosya adı | Karede görünen yüzey |
| --- | --- |
| `01-flyout-capsule.png` | Oynatma çubuğunun üstündeki kapsül: dolu tür hapı, `Komşular` hapı, sağlayıcı mikrosu ve `⌃` |
| `02-flyout-open.png` | S2 flyout (360 px): başlık, iki satır tanım, üç eylem (Radyo · Komşular · Keşfet), dört komşu satırı, `Tümünü aç →` |
| `03-flyout-wide.png` | S3 flyout (560 px): solda TÜRLER listesi (Dance seçili), sağda tanım ve beş komşu satırı |
| `04-genre-card.png` | Tür kartı modalı, S2'nin `Tümünü aç` bağından: tanım, sanatçı ızgarası, topluluk listeleri, keşif bağlantıları |

## Üretim

```sh
npm run build-local                       # dist kaynaktan üretilir
WTG_QA_SHOWCASE=1 node qa/discovery-headless.mjs qa/showcase-260
cp qa/showcase-260/0*-*.png docs/screens/
node qa/showcase-social.mjs docs/social-preview.png
```

- Görünüm 1280 CSS px, `deviceScaleFactor: 2` (CLI karşılığı `--force-device-scale-factor=2`); PNG'ler bu yüzden 2× pikseldedir.
- Kareler başsız Chromium ile alınır; canlı Spotify penceresine dokunulmaz.
- Veri, depodaki QA fikstüründen gelir (`qa/track-family.mjs`, `qa/discovery-fixture.mjs`); ürün kodu değişmez. Komşu parçalar ve sanatçı adları fikstür etiketleridir, katalogdan canlı çekilmez.
- Ölçüler kare üretilirken doğrulanır (`qa/showcase-260/showcase.json`): kapsül ≤240 px ve sol çapa 16 px, S2 360 px, S3 560 px, S3 sol kolonu 176 px, panelin alt kenarı çubuğun üstünden 8 px yukarıda.
- `social-flyout.png` yalnız `docs/social-preview.png` kartını besleyen ara karedir; galeriye girmez.
- Kareler yayımlandıktan sonra her URL `curl -sI` ile 200 dönmelidir.
