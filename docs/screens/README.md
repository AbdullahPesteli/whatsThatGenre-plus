# Ekran görüntüleri — üretim ve kabul

Dosya adları sabittir. İki tür kare var:

1. **Canlı kareler** — Spotify'ın içinde, kurulu eklentinin gerçek katmanlaması ve gerçek verisiyle alınan, kişisel kitaplığı kırpılmış görüntüler. Ürün bugün neye benziyorsa onu gösterir.
2. **Derleme kareleri** — ürünün kendi `dist/whatsThatGenre-plus.js` derlemesinden başsız Chromium ile alınan kareler; elle çizilmiş tasarım ya da LAB görseli değildir. Yeniden üretilebilir, hangi sürümden alındığı aşağıda yazar.

| Sabit dosya adı | Sürüm | Karede görünen yüzey |
| --- | --- | --- |
| `flyout-columns.png` | canlı, 2.82 kurulumu | Flyout'un sağında açılan parça ve sanatçı sütunları, sütunların üstünde öneri zinciri |
| `genre-column.png` | canlı, 2.88 kurulumu | Tür sütunu: tanım, «Temsilci sanatçılar», «İlgili türler», üstte «Another Reflection › Hip-Hop/Rap» kırıntısı |
| `01-flyout-capsule.png` | 2.60 derlemesi | Oynatma çubuğunun üstündeki kapsül: dolu tür hapı, `Komşular` hapı, sağlayıcı mikrosu ve `⌃` |
| `02-flyout-open.png` | 2.60 derlemesi | S2 flyout (360 px): başlık, iki satır tanım, üç eylem (Radyo · Komşular · Keşfet), dört komşu satırı, `Tümünü aç →` |
| `03-flyout-wide.png` | 2.60 derlemesi | S3 flyout (560 px): solda TÜRLER listesi (Dance seçili), sağda tanım ve beş komşu satırı |
| `04-genre-card.png` | 2.60 derlemesi | Tür kartı modalı, S2'nin `Tümünü aç` bağından: tanım, sanatçı ızgarası, topluluk listeleri, keşif bağlantıları |

## Ürüne uymayan kareler (2.60 derlemesi)

`01`–`04` 2.60.0'ın ürünüdür ve bugünkü ürünle şu üç yerde ayrışıyor. Silinmediler — karar Jack'in:

- **Eylem şeridi:** 2.60'ta üç düğme (`Radyo` · `Komşular` · `Keşfet`) vardı; bugün flyout başlığında tek `…` menüsü, sütunlarda tek birincil düğme var.
- **`Tümünü aç →`:** 2.60'ta flyout'un alt satırındaydı; bugün yerini `Tür kartı →` ve sütunlar aldı, tür kartı modalı bu bağdan değil sütundan açılıyor.
- **Sütunlar ve başlıklar:** 2.60'ta sütun yoktu; bugün flyout'un sağında parça/sanatçı/tür sütunları ve öneri zinciri var, sanatçı sütununun başlığı da «Geçmişinde» değil «Popüler».

README'deki galeri bu yüzden yeni canlı karelere bağlandı; dört derleme karesi «Derleme kareleri (2.60.0)» başlığı altında duruyor.

`flyout-columns.png` 283 koşusundan (2.82 kurulumu) geldiği için sanatçı sütununun başlığı hâlâ «Geçmişinde»; 2.86'da «Popüler» oldu. Panelin geri kalanı bugünkü ürünle aynı (öneri zinciri, parça ve sanatçı sütunu, tek `…` menüsü). Yenisi çekilene kadar kare bu hâliyle kullanılıyor.

## Canlı karelerin kırpımı

Kaynaklar `qa/live-e2e/runs/` altındaki tam ekran kareler; kırpım `sips` ile yapıldı, sol kütüphane sütunu (kişisel çalma listesi adları ve kapakları) ile Spotify'ın sağ yarısı kadraj dışında bırakıldı.

```sh
sips --cropOffset 1140 165 -c 810 1590 qa/live-e2e/runs/2026-12-10-283/3-sanatci.png -o docs/screens/flyout-columns.png
sips --cropOffset 950 160 -c 1000 1080 qa/live-e2e/runs/2026-12-10-288/nujabes.png -o docs/screens/genre-column.png
```

2026-12-10 koşuları: 283'ün üçüncü adımı (parça + sanatçı sütunu, zincir) ve 288 (Nujabes → `Another Reflection › Hip-Hop/Rap` tür sütunu).

## Derleme karelerinin üretimi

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
