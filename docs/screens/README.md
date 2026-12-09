# Ekran görüntüleri — üretim ve kabul

Bu dört kare ürünün kendi derlemesinden (`dist/whatsThatGenre-plus.js`) alınır; elle çizilmiş tasarım ya da LAB görseli değildir.

| Sabit dosya adı | Karede görünen yüzey |
| --- | --- |
| `01-shelf-collapsed.png` | Üst çubuğun altındaki 32 px raf: dolu tür hapı, `Komşular` hapı, mikro kaynak |
| `02-shelf-open.png` | Raf açık: tür, tek satır tanım, kaynak, üç eylem (Radyo · Komşular · Keşfet) ve üç komşu |
| `03-genre-card.png` | Tür kartı modalı: tanım, sanatçı ızgarası, topluluk listeleri, keşif bağlantıları |
| `04-artist-panel.png` | Tür kartı içindeki sanatçı yan paneli: öne çıkan parçalar, benzer sanatçılar |

## Üretim

```sh
npm run build-local                       # dist kaynaktan üretilir
WTG_QA_SHOWCASE=1 node qa/discovery-headless.mjs docs/screens
node qa/showcase-social.mjs docs/social-preview.png
```

- Görünüm 1280 CSS px, `deviceScaleFactor: 2` (CLI karşılığı `--force-device-scale-factor=2`); PNG'ler bu yüzden 2× pikseldedir.
- Kareler başsız Chromium ile alınır; canlı Spotify penceresine dokunulmaz.
- Veri, depodaki QA fikstüründen gelir (`qa/track-family.mjs`, `qa/discovery-fixture.mjs`); ürün kodu değişmez. Komşu parçalar ve sanatçı adları fikstür etiketleridir, katalogdan canlı çekilmez.
- `social-shelf.png` yalnız `social-preview.png` kartını besleyen ara karedir; galeriye girmez.
- Kareler yayımlandıktan sonra her URL `curl -sI` ile 200 dönmelidir.
