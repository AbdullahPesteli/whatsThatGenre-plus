# Tür paneli 2.6.1 — yerel aday

**Taban 203/203 → aday 209/209 · 9/9 mutant KIRMIZI · 7/7 başsız senaryo.** v2.6.0 yayın commit’i `a5fcaa9c2ecc4b88c4a0ceb0d033f9187519bec6` taban alındı. Aday, özgün çalışma ağacından ayrı `_tmp/v261` klonunda. Spotify’a kurulum, canlı oturum testi, push, merge ve yayın yapılmadı.

## Düğme sözleşmesi

| Düğme | Hedef | Tıklanınca ne olur | Test |
|---|---|---|---|
| Türün resmî listesi | Birebir tür eşleşmesinin geçerli Spotify liste kimliği | Spotify’da liste açılır; kimlik yoksa bu düğme çizilmez | `official exact match`, `normal`, `no-id` |
| Tür listelerini ara | `/search/<tür>/playlists` | Doğrudan kimlik yoksa liste araması açılır | `no-id`: fareyle rota doğrulandı |
| Spotify küratörü | `The Sound of <tür>` aramasında adı ve Spotify sahibi doğrulanan ilk geçerli sonuç | Listeyi açar; topluluk listelerinin üstünde tek satır, aynı kimlik altta tekrarlanmaz | `curator uses`, `normal`, `english` |
| Öne çıkan sanatçı | Sanatçı kimliği + GraphQL erişimi | Küçük paneli açar/kapatır; en çok 6 geçerli, farklı öneri; sonuç yoksa profil bağlantısı kalır | `artist click`, 8 klavye tetiklemesi |
| Sanatçı profilini aç | Seçilen sanatçının profili | Spotify sanatçı sayfasını açar | 8 klavye tetiklemesi |
| Benzer sanatçı | Önerinin doğrulanmış sanatçı profili | Seçilen önerinin sanatçı sayfasını açar | `artist click`: 6 hedef |
| Radyo | Geçerli sanatçı tohumu + Spotify istek köprüsü | Dönen geçerli listeyi açar; hata halinde kartı kapatmaz, mesaj gösterir ve yeniden denemeye izin verir | `radio uses`, `radio rejection`, `radio-error`, Space |

Topluluk listesi doğrudan boşsa yakın tür etiketiyle yedeklenir. O da boşsa topluluk bölümü kaldırılır ve keşif bağlantıları kalır. Sanatçı kimliği olmayan satırda mevcut sanatçı araması kalır, Radyo çizilmez. Yeni ağ işleri 6 saniyelik hata yakalayan bütçede; fetch ve GraphQL için iptal sinyali de iletilir. Radyo köprüsü iptal sunmadığından zamanı aşan bir yanıt gezinmeyi tetiklemez.

## D1 ve D2

- **700 px:** Kart 652 px yüksekliğinde, fare tekeriyle 427 px kaydı; 5/5 keşif bağlantısı görünür ve tıklanabilir. [Kare](qa/evidence/scroll-700.png)
- **826 px:** Kart 778 px yüksekliğinde, fare tekeriyle 301 px kaydı; 5/5 bağlantı görünür ve tıklanabilir. [Kare](qa/evidence/scroll-826.png)
- **0 takipçi:** Fikstürün `Warm Floors` satırında alt satır tam `Spotify`; sayı veya ayraç yok. Pozitif sayı kontrolü korunuyor. [DOM](qa/evidence/normal.json)

Başsız Chrome, gerçek aday paketi ve yerel sentetik Spotify köprüsü kullanır; canlı Spotify erişimi değildir. Atılan adımlar: normal, boş/yakın tür, hata, gecikme, İngilizce, kimlik yok, radyo hatası; 19 Tab+Enter + 1 Space, ayrıca kimliksiz arama için fare tıklaması. [Benzer sanatçılar](qa/evidence/related.png) · [Radyo hatası](qa/evidence/radio-error.png) · [Kaydırma ölçümü](qa/evidence/scroll.json).

## Kaynaklar, lisans, gizlilik

- [Sort-Play tür → liste aynası](https://raw.githubusercontent.com/hoeci/sort-play/main/assets/genre_playlist_ids.json) (`hoeci/sort-play`, [MIT](https://github.com/hoeci/sort-play/blob/main/LICENSE), © 2026 hoeci). Kamuya açık dizi 6.291 `genre`/`uri` kaydı içeriyordu; `house` ve `downtempo` örnekleri doğrulandı. [EveryNoise](https://everynoise.com/) asıl veri seti için ayrı açık veri lisansı doğrulanmadı; aynanın MIT bildirimi bu ayrı haklar için garanti sayılmaz. Veri pakete alınmadı. Her tür için ayrı istek yerine genel harita, çerez ve referrer olmadan alınır; doğrulanan genel katalog kimlikleri 7 gün yerel önbellekte tutulur.
- `searchPlaylists` mevcut Spotify istemci sözleşmesini kullanır. Spotify küratörü etiketi yalnızca aynı ad ve `spotify` / `thesoundsofspotify` sahipliği doğrulandığında gösterilir. `queryArtistRelated` istek/yanıt yolu [Sort-Play](https://github.com/hoeci/sort-play/blob/main/sort-play.js) ile karşılaştırıldı.
- [Pithaya radyo referansı](https://github.com/Pithaya/spicetify-apps/blob/9a7da4e/libs/shared/src/spclient/get-radio-playlist.ts#L25-L35): lisansı doğrulanmadı; üçüncü taraf kodu taşınmadı, yalnız uç nokta/yanıt sözleşmesi kaynak alındı. Yeni çağrılar hesap adı, e-posta, dinleme geçmişi veya telemetri toplamaz; yalnız tür metni ve seçilen genel katalog kimliği işlenir.

## Tekrar üretme

`npm test` · `npm run typecheck` · `npm run lint` · `npm run build-local` · `node qa/discovery-headless.mjs qa/evidence` · `node qa/discovery-mutants.mjs` · `node qa/discovery-layout-mutants.mjs`. Mutantlar: hatalı tür eşleşmesi, 8 günlük önbellek, yanlış küratör sahibi, yedi öneri, yanlış radyo hedefi, gizlenen radyo hatası, sıfır takipçi, kaydırma kapalı, yükseklik sınırı yok. Üretim paketi SHA-256: `85ec033854cc68f60ed2dac82e7a2843a06e56a26dcd5594289854e605bc3d4c`.
