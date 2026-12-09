# What's That Genre? Plus

Spotify'da dinlediğin parçanın tür ailesini, komşu sanatçılarını ve çalınabilir önerilerini gösterir.

[![CI](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/AbdullahPesteli/whatsThatGenre-plus)](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest)

[Kurulum](#kurulum) · [Ekran görüntüleri](#ekran-görüntüleri) · [Sürüm notları](./CHANGELOG.md) · [English](#english)

Sürüm **2.59.0** — raf, oynatma çubuğunun üstünde açılan kompakt flyout: kapsül (≤240 px), 360 px açık panel, 560 px geniş panel. Ayrıntılar [CHANGELOG](./CHANGELOG.md).

## Ne yapar?

- Üst çubuğun altındaki 32 px rafta parçanın türlerini gösterir; sığmayan türleri `+N` çipiyle açarsın.
- Tür çipi rafı açar: tür, tek satırlık tanım, kaynak ve üç eylem (Radyo · Komşular · Keşfet) ile en yakın üç komşu yol. `Komşular` rafı bir kademe derinleştirir. Raf içeriğin üstüne binmez, onu aşağı iter; `Esc` katman katman kapatır (önce açık modal, sonra raf), `⌖` açık tutar.
- Raftaki `Keşfet` tür kartını açar: tür tanımı, sanatçı ızgarası, topluluk listeleri ve keşif bağlantıları, veri bulunduğunda burada görünür.
- Sanatçı yan panelinde öne çıkan parçaları ve benzer sanatçıları bulursun; `←` ile önceki sanatçıya dönersin.
- **Parçanın komşuları:** En yakın parçalar rafın `Komşular` kademesinde; benzer sanatçı ve albümlerle tam panel kapak menüsündeki `Parçanın ailesi` seçeneğinde; aynı sağ tık menüsünde `Radyo başlat` da var.
- Tür araması önce kayıtlı sonucu gösterir; gerektiğinde iTunes, Deezer, MusicBrainz ve Discogs'a başvurur. Yerel sözlük, eşleşen parçalar için yedektir.
- Arayüz Türkçe ve İngilizce: Spotify Türkçeyse otomatik olarak Türkçe açılır, diğer dillerde İngilizce kullanır. Ayarlardan dili seçebilirsin.

## Kurulum

1. Spotify masaüstü uygulamasına [Spicetify'ı kur](https://spicetify.app/docs/getting-started).
2. Spotify'da [Marketplace](https://github.com/spicetify/marketplace) → **Extensions** bölümünde **What's That Genre? Plus** için arama yap ve görünüyorsa **Install**'a bas. Listede yoksa aşağıdaki manuel yolu kullan.

### Manuel kurulum

Bu README **2.59.0** özelliklerini anlatır. İndirmeden önce [son yayımlanan sürümü](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest) kontrol et; oradaki sürüm daha eskiyse bazı özellikler henüz yoktur.

Yayından `whatsThatGenre-plus.js` dosyasını indir. Bu sürüme ait dosya depoda [`dist/whatsThatGenre-plus.js`](./dist/whatsThatGenre-plus.js) yolundadır. `spicetify config-dir` ile açılan dizinin `Extensions/` klasörüne kopyala. Varsayılan yol macOS/Linux'ta `~/.config/spicetify/Extensions/`, Windows'ta `%APPDATA%\spicetify\Extensions\`.

```sh
spicetify config extensions whatsThatGenre-plus.js
spicetify apply
```

## Ekran görüntüleri

Kareler ürünün kendi `dist/whatsThatGenre-plus.js` derlemesinden, 1280 px genişlikte ve 2× ölçekte başsız Chromium ile alındı; vitrindeki dört kare hâlâ 2.58.0 (`fadcd1b`) rafını gösterir. 2.59 flyout kareleri `qa/flyout-259/` altındadır (4 genişlik × 3 durum + 800 px daralma).

| Raf kapalı: tür · Komşular · kaynak | Raf açık: tanım, üç eylem, üç komşu |
| --- | --- |
| ![Üst çubuğun altındaki 32 px raf: tür çipi, Komşular ve kaynak](./docs/screens/01-shelf-collapsed.png) | ![Raf açık: tür tanımı, Radyo/Komşular/Keşfet ve üç komşu](./docs/screens/02-shelf-open.png) |

| Tür kartı modalı | Sanatçı yan paneli |
| --- | --- |
| ![Tür kartı: tanım, sanatçı ızgarası ve topluluk listeleri](./docs/screens/03-genre-card.png) | ![Sanatçı paneli: öne çıkan parçalar ve benzer sanatçılar](./docs/screens/04-artist-panel.png) |

## Sınırlar

Katalogda tür bilgisi olmayan ya da güvenilir eşleşme bulunamayan parçalar türsüz kalabilir. Önceden seçilmiş iki [ölçüm kümesinde](./RAPOR.md#canlı-kapsam--önce--sonra) sırasıyla **59/60** ve **17/20** parçada tür sonucu döndü. Bu sayılar tüm Spotify kataloğunu ya da her etiketin doğruluğunu temsil etmez.

Metin en az **10 px** olmalı; **10–11 px** metin için kontrast en az **7:1** olmalı. Dekoratif olmayan hiçbir metin 10 px altında olamaz.

## Katkı

[Hata bildirirken](https://github.com/AbdullahPesteli/whatsThatGenre-plus/issues) eklenti, Spotify ve Spicetify sürümlerini ve sorunu gördüğün parçanın bağlantısını ekle.

## English

What's That Genre? Plus is a Spicetify extension for Spotify desktop. A compact capsule sits just above the playback bar: the genre pill, a `Neighbours` pill, the provider micro and a caret. The caret (or a genre chip) opens a 360 px flyout upward — title, a two-line definition, three actions (Radio, Neighbours, Explore), four real neighbour rows and `Open all →`; `Neighbours` grows the same flyout right to 560 px with the genre list beside the definition and five neighbour rows. The flyout is an overlay: it never pushes or covers the playback bar, an outside click or `Esc` closes it, and `Esc` still closes layers one at a time (modal first, then the flyout). Below 900 px the wide flyout folds to one column. Browse top tracks and related artists in the artist panel, or open the full family panel from the cover menu. The cover menu can also start track radio. The interface supports Turkish and English.

For installation, search the [Marketplace](https://github.com/spicetify/marketplace), or put `whatsThatGenre-plus.js` in Spicetify's `Extensions/` directory and follow the [manual steps](#manuel-kurulum). This README covers 2.59.0; check the [latest published release](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest) before downloading. Genre lookup can come up empty; the measured results (59/60 and 17/20) are for two selected samples, not the full catalogue.

## Credits

Forked from [LucasOe/spicetify-genres](https://github.com/LucasOe/spicetify-genres), whose original code is MIT-licensed and was inspired by Tetrax-10 and soapu. Genre/style data comes from [Discogs](https://www.discogs.com) with [Apple Music](https://music.apple.com) fallback. Built with [Spicetify Creator](https://github.com/spicetify/spicetify-creator).

Genre descriptions: Wikipedia (CC BY-SA 4.0), Wikidata (CC0), MusicBrainz (CC0), Musicalyst/EveryNoise data.

## License

MIT — see [LICENSE](./LICENSE).
