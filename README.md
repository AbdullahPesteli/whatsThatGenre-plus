# What's That Genre? Plus

Spotify'da dinlediğin parçanın tür ailesini, komşu sanatçılarını ve çalınabilir önerilerini gösterir.

[![CI](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/AbdullahPesteli/whatsThatGenre-plus/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/AbdullahPesteli/whatsThatGenre-plus)](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest)

[Kurulum](#kurulum) · [Ekran görüntüleri](#ekran-görüntüleri) · [Sürüm notları](./CHANGELOG.md) · [English](#english)

Sürüm **2.90.0** — komşu satırına tıklayınca flyout sağa doğru parça, sanatçı ve tür sütunlarıyla açılıyor; üstteki öneri zinciri bir tık geri götürüyor. Ayrıntılar [CHANGELOG](./CHANGELOG.md).

## Ne yapar?

- Oynatma çubuğunun üstünde kompakt bir flyout durur: çalan parçanın tür hapı, komşu sayısı ve kaynak mikrosunu taşır; sığmayan türler `+N` çipindedir.
- Flyout'ta çalan parçanın **Yakınlar** satırları vardır; her satır neden önerildiğini söyler (`Aynı albüm`, `Ortak ince tür`, `Benzer sanatçı`).
- Bir komşu satırına tıklayınca sağına **Parça**, sonra **Sanatçı** ve **Tür** sütunları açılır; üstteki öneri zinciri (`Kerala › Cirrus › Bonobo`) bir tık geri götürür, dar pencerede en soldaki sütun katlanır ama zincir kaybolmaz.
- Her sütunda tek birincil düğme vardır — parçada `Çal`, türde `Tür kartı →`; kalan eylemler tek `…` menüsünde.
- Panelden çıkmak kolay: dışına tıklama kapatır, `Esc` her basışta tek katman indirir (önce açık modal, sonra sütun, sonra flyout), `Açık tut` paneli sabitler.
- **Tür** sütunu türün tanımını, o türün temsilci sanatçılarını ve ilgili türleri gösterir. Temsilciler çalan parçanın ailesinden seçilir: Nujabes çalarken MF DOOM, The Alchemist, J Dilla ve Flying Lotus; Bonobo çalarken Nightmares on Wax, Maribou State, Zero 7 ve Four Tet. `Various Artists` gibi derleme sanatçıları temsilci olarak listelenmez.
- Türkçe arayüzde tür tanımları Türkçe gelir; yalnız İngilizcesi bulunabildiğinde yanına `EN` etiketi konur.
- Sanatçı sütununda sanatçının **Popüler** parçaları, türleri ve benzer sanatçıları bulunur; Türkçe arayüzde `+N` çipinin ekran okuyucu etiketi de Türkçedir («3 gizli tür»).
- Tür araması önce kayıtlı sonucu gösterir; gerektiğinde iTunes, Deezer, MusicBrainz ve Discogs'a başvurur. Yerel sözlük, eşleşen parçalar için yedektir.
- Arayüz Türkçe ve İngilizce: Spotify Türkçeyse otomatik olarak Türkçe açılır, diğer dillerde İngilizce kullanır. Ayarlardan dili seçebilirsin.

## Kurulum

1. Spotify masaüstü uygulamasına [Spicetify'ı kur](https://spicetify.app/docs/getting-started).
2. Spotify'da [Marketplace](https://github.com/spicetify/marketplace) → **Extensions** bölümünde **What's That Genre? Plus** için arama yap ve görünüyorsa **Install**'a bas. Listede yoksa aşağıdaki manuel yolu kullan.

### Manuel kurulum

Bu README **2.90.0** özelliklerini anlatır. İndirmeden önce [son yayımlanan sürümü](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest) kontrol et; oradaki sürüm daha eskiyse bazı özellikler henüz yoktur.

Yayından `whatsThatGenre-plus.js` dosyasını indir. Bu sürüme ait dosya depoda [`dist/whatsThatGenre-plus.js`](./dist/whatsThatGenre-plus.js) yolundadır. `spicetify config-dir` ile açılan dizinin `Extensions/` klasörüne kopyala. Varsayılan yol macOS/Linux'ta `~/.config/spicetify/Extensions/`, Windows'ta `%APPDATA%\spicetify\Extensions\`.

```sh
spicetify config extensions whatsThatGenre-plus.js
spicetify apply
```

## Ekran görüntüleri

### Canlı uygulamadan

Spotify'ın içinde, kurulu eklentinin gerçek verisiyle alınan kareler (kişisel kitaplık ve çalma listeleri kırpıldı). İkisi de 2.90 kurulumundan: soldaki kare Bonobo «Electronic» zincirini (Yakınlar + Parça + Sanatçı sütunları), sağdaki kare Nujabes'in tür sütununu (tanım, temsilci sanatçılar, ilgili türler) gösteriyor.

| Flyout + parça + sanatçı sütunu, üstte öneri zinciri | Tür sütunu: tanım, temsilci sanatçılar, ilgili türler |
| --- | --- |
| ![Flyout'un sağında açılan parça ve sanatçı sütunları, üstte öneri zinciri](./docs/screens/flyout-columns.png) | ![Tür sütunu: tanım, temsilci sanatçılar ve ilgili türler](./docs/screens/genre-column.png) |

### Derleme kareleri (2.60.0)

Aşağıdaki dört kare 2.60.0 derlemesinden; flyout'un bugünkü hâli için yukarıdaki iki kareye bak. Kareler ürünün kendi `dist/whatsThatGenre-plus.js` derlemesinden, 1280 px genişlikte ve 2× ölçekte başsız Chromium ile alındı; üçü 2.60.0'ın altta duran kompakt flyout'unu, biri flyout'un `Tümünü aç` bağından açılan tür kartını gösterir.

| Kapsül, oynatma çubuğunun üstünde | S2 flyout: tanım, üç eylem, dört komşu |
| --- | --- |
| ![Kapsül: tür hapı, Komşular hapı ve kaynak mikrosu](./docs/screens/01-flyout-capsule.png) | ![S2 flyout: tanım, Radyo/Komşular/Keşfet ve dört komşu](./docs/screens/02-flyout-open.png) |

| S3 flyout: solda TÜRLER, sağda komşular | Tür kartı modalı |
| --- | --- |
| ![S3 flyout: TÜRLER listesi ve beş komşu satırı](./docs/screens/03-flyout-wide.png) | ![Tür kartı: tanım, sanatçı ızgarası ve topluluk listeleri](./docs/screens/04-genre-card.png) |

## Sınırlar

Katalogda tür bilgisi olmayan ya da güvenilir eşleşme bulunamayan parçalar türsüz kalabilir. Önceden seçilmiş iki [ölçüm kümesinde](./RAPOR.md#canlı-kapsam--önce--sonra) sırasıyla **59/60** ve **17/20** parçada tür sonucu döndü. Bu sayılar tüm Spotify kataloğunu ya da her etiketin doğruluğunu temsil etmez.

Metin en az **10 px** olmalı; **10–11 px** metin için kontrast en az **7:1** olmalı. Dekoratif olmayan hiçbir metin 10 px altında olamaz.

## Katkı

[Hata bildirirken](https://github.com/AbdullahPesteli/whatsThatGenre-plus/issues) eklenti, Spotify ve Spicetify sürümlerini ve sorunu gördüğün parçanın bağlantısını ekle.

## English

What's That Genre? Plus is a Spicetify extension for Spotify desktop. A compact flyout sits just above the playback bar with the playing track's genre pill, neighbour count and provider micro; overflow genres fold into a `+N` chip. The flyout lists the track's `Nearby` rows, each saying why it was suggested (same album, shared sub-genre, similar artist). Clicking a row opens a track column to the right, then artist and genre columns; the suggestion chain above (`Kerala › Cirrus › Bonobo`) steps one ring back per click, and a narrow window folds the leftmost column while the chain stays intact. Each column has a single primary action — `Play` on a track, `Genre card →` on a genre — and everything else lives in one `…` menu. An outside click dismisses the panel, `Esc` drops one layer per press (modal, then column, then flyout) and `Keep open` pins it. The genre column shows the definition, representative artists drawn from the playing track's family (Nujabes: MF DOOM, The Alchemist, J Dilla, Flying Lotus; Bonobo: Nightmares on Wax, Maribou State, Zero 7, Four Tet) and related genres; compilation artists such as Various Artists are never listed. In Turkish the definitions come in Turkish, tagged `EN` only when Turkish cannot be found. The interface supports Turkish and English.

For installation, search the [Marketplace](https://github.com/spicetify/marketplace), or put `whatsThatGenre-plus.js` in Spicetify's `Extensions/` directory and follow the [manual steps](#manuel-kurulum). This README covers 2.90.0; check the [latest published release](https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/latest) before downloading. Genre lookup can come up empty; the measured results (59/60 and 17/20) are for two selected samples, not the full catalogue.

## Credits

Forked from [LucasOe/spicetify-genres](https://github.com/LucasOe/spicetify-genres), whose original code is MIT-licensed and was inspired by Tetrax-10 and soapu. Genre/style data comes from [Discogs](https://www.discogs.com) with [Apple Music](https://music.apple.com) fallback. Built with [Spicetify Creator](https://github.com/spicetify/spicetify-creator).

Genre descriptions: Wikipedia (CC BY-SA 4.0), Wikidata (CC0), MusicBrainz (CC0), Musicalyst/EveryNoise data.

## License

MIT — see [LICENSE](./LICENSE).
