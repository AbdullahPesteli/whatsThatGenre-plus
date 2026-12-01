# 2.7.1 adayı — «+34 daha» açma/kapatma

**Sonuç:** Gerçek v2.7.0 paketinde tıklama ulaşıyor ve 6 → 40 bağlantı ekleniyor. Dar kartta, tıklama düğmeye odak vermediğinde yeni sonuçlar otomatik kaydırılmıyor. Aday ilk yeni sanatçıyı görünür alana getiriyor; aynı düğme `Daha az` oluyor. Kurulum ve canlı Spotify doğrulaması yapılmadı.

## A/B ölçümü

Aynı sentetik 40 sanatçı, 1000 × 505 px başsız Chromium, gerçek taban `0d129ff` paketi ve aday paket. CDP `mousePressed`/`mouseReleased`; `click.isTrusted=true`, hedef `wtg-info-related-more`. İlk yeni hücrenin kutusu kart gövdesi, popup ve ekranla (adayda ayrıca iç ızgarayla) kesiştirildi. Açmadan önce test yalnız tıklama hedefini kartın alt sınırına hizalar; tıklama sonrası kaydırma ürüne aittir. Kırpılma varyantında yalnız `mousedown` varsayılan odağı engellenir; `click` ve ürün işleyicisi değişmez.

| Ölçüm | Önce: v2.7.0 | Sonra: aday |
|---|---|---|
| Sanatçı düğümleri | 6 → 40 | 6 → 40 → 6 |
| Tıklama düğmeye odak vermiyor: kart `scrollTop` | 18 → 18 px | 25 → 30 px |
| İlk yeni hücre: 175 × 40 px; görünür kesişim | 175 × 27,77 px | 175 × 39,77 px (alt piksel yuvarlaması) |
| Kart gövdesi `overflow-y` | `auto` | `auto` |
| Uzun listenin kendi yüksekliği / içeriği | Sınır yok | 320 / 876 px; fare tekerleğiyle iç kaydırma 0 → 556 px, kart 215 px'te kaldı |
| Açma eylemi | Düğme siliniyor | Aynı düğme sol altta `Daha az`; `Profilini aç` sağda |

**B elendi. A'nın ölçülen biçimi, kartın kaydırılabilir sınırında kırpılma:** `overflow:hidden` değil. 505 px'te Chromium'un doğal pointer odağı ilk hücreyi zaten görünür kıldı (39,77 px); 700 px'te odaksız ilk hücre de görünüyordu. Bu nedenle sahibi için “hiçbir satır görünmüyor” gözlemi canlı ortamda doğrulanmış sayılmaz. Kırpılma varyantında taban testi ilk hücreyi tam gösteremediği için **KIRMIZI** (çıkış 1); aday aynı testte **YEŞİL** (çıkış 0).

## Kareler ve ölçümler

| Durum | Kare | Ham ölçüm |
|---|---|---|
| Taban, tıklamadan önce | [Kare](qa/evidence-271/baseline-before.png) | [JSON](qa/evidence-271/baseline-before.json) |
| Taban, tıklama sonrası kırpılma | [Kare](qa/evidence-271/baseline-opened.png) | [JSON](qa/evidence-271/baseline-opened.json) |
| Aday, tıklama sonrası ilk yeni sanatçı görünür | [Kare](qa/evidence-271/non-focusing-opened.png) | [JSON](qa/evidence-271/non-focusing-opened.json) |
| Aday, 40 sanatçıyla iç liste sona kaydırıldı | [Kare](qa/evidence-271/opened-scrolled.png) | [JSON](qa/evidence-271/opened-scrolled.json) |
| Aday, `Daha az` sonrası ilk altı | [Kare](qa/evidence-271/closed.png) | [JSON](qa/evidence-271/closed.json) |
| Aday, Tab düğmede / Enter ilk yeni satırda | [Tab](qa/evidence-271/focus-Enter.png) · [Enter](qa/evidence-271/opened-Enter.png) | [Tab](qa/evidence-271/focus-Enter.json) · [Enter](qa/evidence-271/opened-Enter.json) |

`aria-expanded` false → true → false; `aria-controls` listeyi gösteriyor. Enter ve Space ilk yeni satıra odaklanıyor; kapatınca odak düğmede ve liste başta kalıyor. 8 sonuçlu İngilizce panelde iç yükseklik sınırı yok. İki sütun, 28 px avatar, fotoğrafsız baş harf, sanatçıya ve profil eylemine gezinme önceki başsız regresyonda doğrulandı. Karelerdeki görseller sentetik. Chrome `--headless=new --mute-audio`; bu fikstürde medya öğesi ve oynatma API'si yok. **Görünür pencere: 0 · ses: 0.**

## Doğrulama ve teslim

| Mutant (`node qa/related-disclosure-mutants.mjs`) | Beklenen kırmızı |
|---|---|
| `no-scroll-into-view` | İlk yeni hücre kartın altında kırpılıyor. |
| `single-state` | Açıldıktan sonra `Daha az` eylemi sunulmuyor. |
| `no-inner-limit` | Uzun ızgara 320 px sınırını kaybediyor. |

Üç mutant da yalnız geçici dist kopyalarında çalıştırıldı; üçü de ilgili davranış iddiasında çıkış 1 verdi. Mutant çalıştırıcısı çıkış 0. `npm test`: **229/229**. `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check`, `WTG_QA_RELATED=candidate` ve `WTG_QA_TASTING=1` başsız regresyonları: çıkış 0. Derlemede mevcut Sass legacy-JS API uyarısı var. İki son derleme aynı SHA-256'yı üretti: `5851a371b65581cfcdd5e72dbd1b1d292d18e3e8513b85af5a90c4fa2e1efb66` (`dist/whatsThatGenre-plus.js`). Kurulum, push, merge veya sürüm yayını yok.

Tekrar üretme: `mkdir -p .scratch && git show 0d129ff:dist/whatsThatGenre-plus.js > .scratch/270.js`; taban (beklenen çıkış 1): `WTG_QA_DISCLOSURE=1 WTG_QA_DIST=.scratch/270.js node qa/discovery-headless.mjs .scratch/baseline`; aday (beklenen çıkış 0): `WTG_QA_DISCLOSURE=1 node qa/discovery-headless.mjs .scratch/candidate`.

---

# Tür paneli 2.7.0 — Benzer sanatçılar (yerel aday)

**226 taban testi + 3 yeni test = 229/229 yeşil. Kartın 4 mutantı ve mevcut 9 mutant KIRMIZI.** Kurulum, canlı Spotify testi, push veya merge yapılmadı.

| Durum | Kanıt | Sonuç |
|---|---|---|
| Önce, `76c65d4` | [420 px kare](qa/evidence-270/before.png) · [DOM](qa/evidence-270/before.json) | Altı altı çizili bağlantı; profil eylemi listenin üstünde. |
| Sonra, aynı Syd Barrett fikstürü | [420 px kare](qa/evidence-270/after.png) · [DOM ve ölçümler](qa/evidence-270/after.json) | 2 sütun, 6 × 40 px hücre, 28 px avatar, 4/12 px boşluk; 20 px çekirdek avatarı ve sağ altta 32 px profil eylemi. Ana sanatçı ve Radyo etiket/sıraları aynı. |
| Klavye, fare ve açma | [Odak karesi](qa/evidence-270/focus.png) · [DOM](qa/evidence-270/focus.json) · [Eylemler](qa/evidence-270/actions.json) | Altı hücre doğal Tab sırasıyla odaklanır; 2 px yeşil halka ve chevron görünür. `+2 daha` Enter ile 8'e çıkar, odak yeni ilk hücreye geçer. Son hücre Enter ve ilk hücre fare ile doğru profili açar. İngilizce etiketler de doğrulandı. |
| 0 sonuç | [Kare](qa/evidence-270/empty.png) · [DOM](qa/evidence-270/empty.json) | `Benzer sanatçı bulunamadı`; ızgara yok, profil eylemi çalışıyor. |

Spotify araması fotoğraf için tam ad (büyük/küçük harf, NFC ve boşluk normalizasyonuyla) **ve** aynı sanatçı kimliğini şart koşar. Arama ve görsel yükleme birlikte en fazla 6 sn beklenir. Fikstürde yakın adlı kayıt kabul edilmedi (`KA`), 6001 ms'de iptal edilen aramanın 6305 ms'de gelen yanıtı `TH` dairesini değiştirmedi. Kırık görselde baş harflerin kaldığı birim testinde ayrıca doğrulandı. Karelerdeki görseller gerçek sanatçı fotoğrafı değil; sentetik CDN yanıtlarıdır.

| Mutant | Bozulma | Sonuç |
|---|---|---|
| m1 `related-name` | Tam ad yerine önek kabulü | KIRMIZI: yanlış görsel seçildi. |
| m2 `related-limit` | İlk yükte 6 sınırı kaldırıldı | KIRMIZI: fazladan hücre çizildi. |
| m3 `related-empty-grid` | 0 sonuçta boş ızgara çizildi | KIRMIZI: ızgara DOM'da bulundu. |
| m4 `related-no-navigation` | Hücre gezinme dinleyicisi kaldırıldı | KIRMIZI: tıklama bağlantısı çalışmadı. |

`npm test`, `npm run typecheck`, `npm run lint`, `npm run build-local` ve `node qa/discovery-mutants.mjs` çıkış kodu 0. Derleyici, mevcut Sass legacy-JS API uyarısını veriyor. Başsız eski keşif regresyonu: 7/7 senaryo, 19 Tab+Enter ve 1 Space, 700/826 px kaydırma. Chrome koşuları `--headless=new --mute-audio`; yeni fikstürde medya öğesi ve oynatma API'si yok. **Görünür pencere: 0 · ses: 0.**

Tekrar üretme: `git show 76c65d4:dist/whatsThatGenre-plus.js > baseline-270.js`, ardından `WTG_QA_RELATED=baseline WTG_QA_DIST=baseline-270.js node qa/discovery-headless.mjs qa/evidence-270` ve `WTG_QA_RELATED=candidate node qa/discovery-headless.mjs qa/evidence-270`. Paket: `dist/whatsThatGenre-plus.js` · SHA-256 `58936c31a10548d6ccba7693c6cdc0fb1d974b74145a976cad7b973df85e14c1`.

---

# Tür paneli 2.6.1 — yerel aday (arşiv)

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
