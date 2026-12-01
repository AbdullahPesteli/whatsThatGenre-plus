# 2.10.0 — Yan panel ve Spotify tür eşlemesi

**Yerel aday hazır. Canlı katalog kapsamı: UNMEASURED (canlı ölçüm Jack'te, kurulum sonrası).** Oturumsuz Pathfinder yoklaması HTTP 401 döndü. Bu işte kullanıcının Spotify oturumu kullanılmadı; kurulum, push, merge yapılmadı. Tablolardaki sentetik yanıtlar yalnız başsız kabul fikstürüdür; gerçek katalog oranı olarak yorumlanmamalı. `qa/genre-map.json` içindeki `liveCoverage: null` ölçüm yapılmadığı anlamına gelir, sıfır değil.

## A. Yüzey ayrımı

| Ölçüm | Aday |
| --- | --- |
| Geniş kabuk (900×800) | 420×752 → 772×752 px; sol 420, boşluk 12, sağ 340 px |
| Sol / sağ piksel | (67,83) RGB(24,24,24) / (833,83) RGB(16,16,16) |
| Sol sınır; içerik dolgusu | 1 px rgba(255,255,255,.10); 16 px |
| Başlık | Sticky; içerik 0→340 px kayarken başlık yerinde, gölge `0 1px rgba(255,255,255,.10)` |
| Çekmece | Computed rgba(0,0,0,.45); 1 px sol sınır; 160 ms ease-out; azaltılmış harekette animasyon yok |

[Geniş](qa/evidence-210/01-genis.png) · [Çekmece](qa/evidence-210/02-dar.png) · [Kaydırılmış](qa/evidence-210/03-kaydirilmis.png) · [DOM ölçüleri](qa/evidence-210/panel-measurements.json)

## B. Eşleme — yerel Spicetify fikstürü

Kart açılışında `searchGenres` çağrılır. Yalnız ilk sonuç, normalize ad ve geçerli `spotify:genre:<id>` ile kabul edilir. Başarılı yanıttaki eşleşmeler ve doğrulanmış yokluk 30 gün `localStorage["wtg:genre-map:v1"]` içinde normalize ada göre saklanır: `{ad, id, ts}` (`id: null` = eşleşme yok; `ts` = Unix zamanı, ms). Hata/timeout önbelleğe alınmaz; girişin bulunmaması eşleşme olmadığı anlamına gelmez. Eşleşme yokken bağlantı çizilmez; arama bağlantıları kalır. Ağsız birim testi `qa/fixtures/searchGenres-*.json` altındaki sentetik yanıtları ve enjekte edilen GraphQL çağrı sayacını kullanır.

| Tür | Fikstür rotası | İlk açılış ms | Yeniden açılış ms | searchGenres çağrısı |
| --- | --- | ---: | ---: | ---: |
| House | /genre/fixture-exact | 1018.5 | 1012.2 | 1 → 0 |
| Techno | Düğme yok | 1015.8 | 1013.9 | 1 → 0 |
| Jazz | Düğme yok | 1016 | 1012.4 | 1 → 0 |
| Arabesk | /genre/fixture-exact | 1012.5 | 1010.1 | 1 → 0 |
| Downtempo | Düğme yok | 1015.6 | 1012.3 | 1 → 0 |
| Breakbeat | Düğme yok | 1012.6 | 1013 | 1 → 0 |
| Phonk | /genre/fixture-exact | 1013.6 | 1014.8 | 1 → 0 |
| Shoegaze | Düğme yok | 1013.6 | 1019.5 | 1 → 0 |
| Amapiano | Düğme yok | 1012.2 | 1009.9 | 1 → 0 |
| Türk Sanat Müziği | /genre/fixture-exact | 1012.9 | 1018.7 | 1 → 0 |

İlk 10 için 4/10, toplamda 42/125 **fikstür** eşleşmesi. Aynı izole profilde sayfa yeniden yüklenerek 125 tür tekrar açıldı; `searchGenres` 125→0 (%100 önbellek isabeti). Bu sayaç yalnız tür eşlemesini kapsar; diğer kart sorguları ayrı. Süreler tıklamadan kartın hazır olmasına kadardır, Spotify ağ gecikmesi değildir.

[10 tür karesi](qa/evidence-210/04-tur-tablosu.png) · [125 tür JSON](qa/genre-map.json) · Yeniden koşu: `node scripts/genre-map-dene.mjs <çıktı-dizini>`.

## C. Alan bağlantıları

**Tüm satırların canlı kapsamı: UNMEASURED (canlı ölçüm Jack'te, kurulum sonrası).** Ayrı fikstür kapsamı sütunu, **başsız fikstür koşusunda** alanı bulunan tür sayısını gösterir. Örnekler bu koşuda ölçülen DOM değerleri/oynatma çağrılarıdır; canlı değer değildir. 0 ölçülen satır “fikstürde kaynak yok” diye işaretlenir. Tür eşleme kaydı yalnız tür sayfası kapsama alanını verir; diğer alanların canlı kapsamı için ayrıca kart DOM'u veya ilgili sağlayıcı yanıtları gözlemlenmelidir.

| Alan | Kaynak (operasyon / alan yolu) | Fikstür örneği | Fikstür kapsamı |
| --- | --- | --- | ---: |
| Tür adı | Now Playing tür sonucu / manuel seçim → clickGenreTag(genre) | House | 125/125 |
| Tek satır tanım | seedNoteFor → src/data/genres.json[].oneLiner / ad eşanlamlıları / yerel tür notu | Detroit'te dogmus, tekrarli ve makinemsi vurusa dayanan futuristik dans muzigi | 121/125 |
| Açıklama | Vikipedi summary.extract; Musicalyst pageProps.genresAdvancedInfo.description; Wikidata entities[].descriptions[lang].value | House, dört dörtlük ritimleriyle tanınan bir elektronik dans müziği türüdür. | 125/125 |
| Türkçe ön açıklama (iki dilli) | Wikidata entities[].descriptions.tr.value + İngilizce açıklama | Fikstürde kaynak yok | 0/125 |
| Kaynak satırı | fetchGenreInfo → attribution[], descSource, descLang, fallbackNote | Kaynak: Vikipedi · CC BY-SA 4.0 · Musicalyst (EveryNoise) · Wikidata (CC0) | 125/125 |
| Kaynak bağlantısı | fetchGenreInfo → descUrl / doğrulanmış sağlayıcı adresi | https://tr.wikipedia.org/wiki/House | 125/125 |
| Sanatçı adı | searchArtists → searchV2.artists.items[].data.profile.name; küratör adı varsa tam eşleştirme | Midnight Circuit | 125/125 |
| Sanatçı kimliği | searchArtists → searchV2.artists.items[].data.uri | spotify:artist:0000000000000000000101 | 125/125 |
| Sanatçı fotoğrafı | searchArtists → searchV2.artists.items[].data.visuals.avatarImage.sources[].url | https://i.scdn.co/image/fixture-0 | 125/125 |
| Topluluk listesi adı | searchPlaylists → searchV2.playlists.items[].data.name | House After Dark | 125/125 |
| Topluluk listesi URI | searchPlaylists → searchV2.playlists.items[].data.uri | spotify:playlist:0000000000000000000201 | 125/125 |
| Topluluk listesi kapağı | searchPlaylists → searchV2.playlists.items[].data.images.items[].sources[].url | https://i.scdn.co/image/fixture-8 | 125/125 |
| Topluluk listesi sahibi | searchPlaylists → searchV2.playlists.items[].data.ownerV2.data.name / username | Floor Archives | 125/125 |
| Topluluk listesi takipçisi | Platform.PlaylistAPI.getMetadata(playlistUri).totalLikes | 12,3B takipçi | 125/125 |
| Küratör listesi adı / etiketi | searchPlaylists → name, ownerV2.data.username / uri; tam ad ve küratör hesabı doğrulanınca etiket | Fikstürde kaynak yok | 0/125 |
| Küratör listesi URI | searchPlaylists → searchV2.playlists.items[].data.uri | Fikstürde kaynak yok | 0/125 |
| İlgili tür çipleri | Musicalyst pageProps.relatedGenres[].genre; Wikidata claims.P279 / P1269 / P737 | Deep House | 125/125 |
| Tür sayfası ID | searchGenres → searchV2.genres.items[0].data.{__typename,name,uri} | fixture-exact | 42/125 |
| Vikipedi arama URL | discoveryTargets → lang + kodlanmış tür sorgusu | https://tr.wikipedia.org/wiki/Special:Search?search=House | 125/125 |
| Discogs arama URL | discoveryTargets → kodlanmış tür sorgusu | https://www.discogs.com/search/?q=House&type=all | 125/125 |
| Spotify arama URL | discoveryTargets → /search/{kodlanmış tür} | https://open.spotify.com/search/House | 125/125 |
| Resmî liste URL | EveryNoise katalog → genre_playlist_ids.json[].{genre,uri}, tam ad | https://open.spotify.com/playlist/0000000000000000000303 | 1/125 |
| Liste arama URL (resmî liste yoksa) | discoveryTargets → /search/{kodlanmış tür}/playlists | https://open.spotify.com/search/House/playlists | 124/125 |
| Tadımlık URI (sanatçı) | queryArtistOverview → artistUnion.discography.topTracks.items[].track.uri; searchTracks → searchV2.tracksV2.items[].item.data.uri, sanatçı kimliği doğrulanır | spotify:track:0000000000000000000501 | 125/125 |
| Panel sanatçı adı | queryArtistOverview → artistUnion.profile.name; yoksa eşleşen searchArtists adı | Midnight Circuit | 125/125 |
| Panel sanatçı fotoğrafı | queryArtistOverview → artistUnion.visuals.avatarImage.sources[].url; yoksa eşleşen searchArtists fotoğrafı | https://i.scdn.co/image/fixture-101 | 125/125 |
| Aylık dinleyici | queryArtistOverview → artistUnion.stats.monthlyListeners; searchArtists → stats.monthlyListeners / monthlyListeners | 123.456 aylık dinleyici | 125/125 |
| Sanatçı biyografisi | queryArtistOverview → artistUnion.profile.biography.text | A biography from the overview. | 125/125 |
| En iyi parça adı | queryArtistOverview → artistUnion.discography.topTracks.items[].track.name | Afterglow | 125/125 |
| Parça sıra numarası | Süzülmüş topTracks sırası | 1 | 125/125 |
| En iyi parça süresi | queryArtistOverview → artistUnion.discography.topTracks.items[].track.duration.totalMilliseconds | 3:05 | 125/125 |
| En iyi parça kapağı | queryArtistOverview → artistUnion.discography.topTracks.items[].track.albumOfTrack.coverArt.sources[].url | https://i.scdn.co/image/fixture-501 | 125/125 |
| En iyi parça URI | queryArtistOverview → artistUnion.discography.topTracks.items[].track.uri → Player.playUri(skipTo) | spotify:track:0000000000000000000501 | 125/125 |
| Benzer sanatçı adı | queryArtistOverview → artistUnion.relatedContent.relatedArtists.items[].profile.name | The Mothers Of Invention | 125/125 |
| Benzer sanatçı fotoğrafı | queryArtistOverview → relatedArtists.items[].visuals.avatarImage.sources[].url; searchArtists URI + ad aynı ise avatar | https://i.scdn.co/image/fixture-801 | 125/125 |
| Benzer sanatçı URI | queryArtistOverview → relatedArtists.items[].uri | spotify:artist:0000000000000000000801 | 125/125 |
| Profili aç URI | Doğrulanmış panel sanatçısı URI → /artist/{id} | spotify:artist:0000000000000000000101 | 125/125 |
| Radyo rotası | RequestBuilder inspiredby-mix/v2/seed_to_playlist/{artistUri} → mediaItems[0].uri | /playlist/0000000000000000000700 | 125/125 |

- Boş açıklama, sanatçı/liste bölümü, eşleşmemiş tür bağlantısı, URI’siz tadımlık ve kaynak verisi olmayan biyografi/dinleyici/süre gösterilmez. Görsel yoksa baş harf veya müzik simgesi, fotoğraf/kapağın kendisi olarak sayılmaz. Topluluk listesi tadımlığı, doğrulanmış liste URI’sine gider. Liste başlığı yakın türe düştüyse iki gerçek sorgu adıyla açıklanır. `+N daha` görünmeyen benzer sanatçı satırlarından türetilir. Kontrol yazıları ve simgeler çeviri/arayüz öğeleridir; katalog verisi değildir.

## D. Regresyon ve mutantlar

| Koşu | Sonuç |
| --- | --- |
| 2.9.0 baz dist + yeni başsız yüzey testi | KIRMIZI — sol arka plan şeffaf, beklenen RGB(24,24,24) |
| Gutter 0 | KIRMIZI — DOM farkı 12 yerine 0 |
| Önbellekten okuma yok | KIRMIZI — sıcak açılışta searchGenres 1 yerine beklenen 0 |
| Eşleşme yokken rota uydurma | KIRMIZI — ilk sonuç farklıyken beklenmeyen tür bağlantısı |
| Kapsam sayacı sabit 0 | KIRMIZI — değişken girdide beklenen sayım ile uyuşmuyor |
| 2.9.0 panel mutantları | 4/4 KIRMIZI — alt panel, sınırsız yükseklik, odak tuzağı yok, karartma yok |
| `npm test` | 230/230 |
| `WTG_QA_POINTER=1 node qa/discovery-headless.mjs` | 26/26 gerçek CDP fare/tekerlek adımı (ses kapalı fikstür) |
| `npm run typecheck`, `npm run lint`, `npm run build-local` | Çıkış 0; kontrol derlemesi bayt bayt aynı; Sass bağımlılığının mevcut deprecation uyarısı sürüyor |
| `python3 scripts/generic-veri-tara.py` | 43 dosya, 0 eşleşme |

Tekrar: `WTG_QA_SIDEBAR=all node qa/discovery-headless.mjs <dizin>` · `node qa/artist-sidebar-mutants.mjs` · `node qa/genre-map-mutants.mjs`. Gerçek masaüstü etkileşimi yok; Chrome `--headless=new --mute-audio`, geçici profil.

---

# 2.9.0 — Sanatçı yan paneli

**Sonuç:** 900×800’de sanatçı açıldığında kart **420×752 → 760×752 px** oluyor; yükseklik değişmiyor. 420×800’de çekmece aynı kartın sağ kenarında açılıyor; karartmaya tıklamak çekmeceyi kapatıyor. **229/229 test, 26/26 gerçek fare/tekerlek adımı, 4/4 kırmızı mutant.** Görünür pencere **0** / ses **0**.

| Öğe | Davranış | Test |
| --- | --- | --- |
| Geniş kart | 760 px kabuk, 420 px sol kolon (396 px içerik + 24 px dolgu), 340 px sağ panel; arada 1 px ayırıcı | 900×800 kutu, ayırıcı, yükseklik ve kapanınca 420 px’e dönüş ölçümü |
| Dar çekmece | `min(340px, 92%)`, sağa yaslı; gölge ve %35 karartma | 420×800; dışına gerçek tıklama ve odak dönüşü; 759/760 px kırılımı, 320×420 ve 372 px yükseklik sınırı |
| Kaydırma | Başlık ve eylemler kaymaz; yalnız tekerleğin hedeflediği kolon kayar | Geniş ve dar boyutta gerçek tekerlek; sol kolon, kart ve sayfa ölçümleri; 700/826 px yükseklikte sol kolon erişimi |
| Başlık ve eylemler | 40 px avatar, sanatçı adı ve dinleyici sayısı; Radyo / Profili aç altta | CDP görüntüleri; Türkçe erişilebilir ad, radyo ve profil rota kontrolleri |
| İlk beş parça | Parça kaydı doğru sanatçı bağlamında çalar, ikinci tıklama duraklatır; rota aynı kalır | Tam parça URI + bağlam, `aria-pressed`, duraklatma; canlı Spotify kullanılmadı |
| Benzer sanatçılar | Tek sütun; 6 → 40 → 6; ilk yeni satır görünür; yeni seçim aynı paneli günceller | Fare, Enter/Space, tekerlek, odak ve DOM kimliği; boş sonuçta boş liste/başlık yok |
| Fotoğraf / ad ve profil | Fotoğraf/ad profili açmaz; tek profil yolu **Profili aç** | 2.8.0 panel kabulü ve 2.7.2 buton envanterinin 26 adımı |
| Tab / Shift+Tab / Esc / × | Tab her iki yönde panel içinde döner; Esc ve × odağı açan sanatçıya döndürür | Tam Tab turu, ters sarma; kart başlığına tıklama sonrası Tab; Esc/× ve gecikmeli isteğin iptali |

## Kırmızı taban ve mutantlar

2.8.0 (`e0c4730`) aynı gerçek tıklama testiyle **exit 1**: dış kabuk zaten 752 px ile sınırlıydı, ancak iç kart **884,80 → 1392,98 px** uzuyordu; sağ kolon da açılmıyordu. Aynı test 2.9.0’da geçiyor.

| Mutant | Kırmızı kontrol |
| --- | --- |
| Yan paneli alt sıraya taşı | Sağ kolon geometri koşulu, exit 1 |
| Kart yükseklik tavanını kaldır | 752 px yükseklik koşulu, exit 1 |
| Tab tuzağını kaldır | Tab panel dışına kaçar, exit 1 |
| Çekmece karartmasını saydam yap | Karartma rengi koşulu, exit 1 |

Mutantlar izole yerel kaynak kopyalarında derlendi. Mutasyonsuz kontrol derlemesi teslim edilen `dist/whatsThatGenre-plus.js` ile bayt bayt aynı; SHA-256 `7e9560b0e12c58f1ee18895553c3d4ac96f08589512a4cd172f72a741d83b68e`.

## Yeniden koşma ve kanıt

- `WTG_QA_SIDEBAR=all node qa/discovery-headless.mjs .scratch/290-evidence` — geçer. Başsız Chrome `--headless=new --mute-audio`; gerçek giriş olayları, yerel Spotify arayüzü taklidi. Canlı Spotify kurulumu veya sesle çalma yapılmadı.
- `node qa/artist-sidebar-mutants.mjs` — bir kontrol yeşil, dört mutant hedeflenen nedenle kırmızı.
- `WTG_QA_ARTIST=all`, `WTG_QA_DISCLOSURE=1`, `WTG_QA_POINTER=1` ve `WTG_QA_TASTING=1` ile ayrı `node qa/discovery-headless.mjs <kanıt-dizini>` koşuları — geçti. Disclosure ve envanter aynı tıklama/odak/görünürlük iddialarını yeni kaydırma alanında ölçüyor.
- `npm test` — 229/229; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` — exit 0. Derleme aracından mevcut Sass legacy API kullanım uyarısı var. `python3 scripts/generic-veri-tara.py` — 43 dosyada 0 eşleşme.
- Kareler (`qa/evidence-290/`): [geniş iki kolon](qa/evidence-290/01-genis.png), [dar çekmece](qa/evidence-290/02-dar.png), [kaydırılmış panel](qa/evidence-290/03-kaydirilmis.png), [çalan satır](qa/evidence-290/04-calan-satir.png).
- Yalnızca yerel teslim; kurulum, push, merge veya deploy yok.

---

# 2.8.0 — Kart içi sanatçı paneli

**Sonuç:** Fotoğraf ve ad aynı paneli açıyor; benzer sanatçılar bu paneli güncelliyor. Profil rotasını yalnız **Profili aç** değiştiriyor. 229/229 birim testi, 26/26 gerçek fare/tekerlek regresyon adımı ve dört yeni mutant doğrulandı. Görünür pencere 0 / ses 0. Oynatma, gerçek Spotify oturumuna bağlanmadan oynatıcı arayüzü taklidiyle sınandı.

| Öğe | Hedef | Tıklanınca | Test |
| --- | --- | --- | --- |
| Fotoğraf / ad | Aynı kart, ızgaranın altı | Rota değişmez; başlık odaklanır | CDP hit-test, `isTrusted`, tek panel |
| En iyi parçalar | Sanatçı URI’si + seçili parça URI’si | Tam parça başlar; ikinci tıklama panelin başlattığı oynatmayı duraklatır | `playUri` + `skipTo.uri`, pause, 30 sn zamanlayıcı yok |
| Avatarın oynat düğmesi | Tadımlık | Mevcut 30 sn davranışı devam eder | Tadımlık regresyonu: başlat, değiştir, duraklat, süre ve kapatma |
| Benzer sanatçı | Aynı panel | İçerik ve başlık odağı güncellenir; rota değişmez | Aynı DOM örneği ve ikinci sanatçı sorgusu |
| +34 daha / Daha az | İki sütunlu liste | 6 → 40 → 6; ilk yeni satır tam görünür | 505 px görünüm, fare/tekerlek ve Enter/Space |
| Radyo | Sanatçıdan dönen radyo listesi | Yalnız doğrulanmış listeye gider | CDP `/playlist/…0700`; kayıtlı radyo hatası regresyonu |
| Profili aç | `spotify:artist:<id>` | `/artist/<id>` açılır | CDP `/artist/…0101` |
| × / Esc | Açık panel ve açan düğme | Panel kapanır, istek iptal edilir, odak geri döner | Gerçek Escape ve ×; bekleyen istekte abort gözlendi |
| Boş sonuç | Sanatçı bilgisi ve eylemler | Eksik parça ve benzer bölümleri çizilmez | Sentetik boş yanıt, ekran karesi |
| 6 sn süre sınırı | Bekleyen overview isteği | İstek iptal edilir; başlık ve eylemler kalır | Chrome’da abort; en erken 5,7 sn, en geç 6,8 sn |

### Veri ve çalma

Kurulu paketin `xpui/xpui-modules.js` ve `xpui/xpui-snapshot.js` dosyaları salt okunur incelendi: `queryArtistOverview` (`uri`, `locale`), `artistUnion.profile.name`, `profile.biography.text`, `visuals.avatarImage.sources`, `stats.monthlyListeners`, `discography.topTracks.items[].track` (`uri`, `name`, `duration.totalMilliseconds`, `albumOfTrack.coverArt.sources`), `relatedContent.relatedArtists.items[]` (`uri`, `profile.name`, `visuals.avatarImage.sources`). GraphQL taşıyıcısında beşinci argüman `withAbortSignal`’a iletiliyor. Panel her yeni seçim için tek overview çağrısı yapar; grid ön filtresi ve tadımlık çözümleme bağımsızdır. `helper/spicetifyWrapper.js` oynatma seçeneklerini `Player.origin.play`’e iletir; istemcideki `skipTo: {uri}` biçimi kullanıldı. Kartı açmak, sanatçıyı değiştirmek veya kartı kapatmak tam parçayı durdurmaz ve global ses seviyesine dokunmaz.

### Doğrulama

- **Born-red:** 2.7.1 paketinde (SHA `5851a371…efb66`) aynı güvenilir fotoğraf tıklaması `/artist/…0101` rotasına gitti; `photo: route unchanged` kırmızı, çıkış 1.
- **Dört mutant:** `node qa/artist-panel-mutants.mjs` — fotoğraf profil rotası, birden çok panel, parça çağrısı yok, Esc odağı geri vermez: dördü de kendi davranış iddiasında kırmızı, çıkış 1. Mutantlar teslim paketinde değil, ayrı kopyada çalıştı.
- **Regresyon:** `npm test` 229/229. Tarayıcı: sanatçı kabulü, işaretçi envanteri (26), benzer ızgara ve aç/kapa, dört alaka senaryosu, tadımlık ve genel kart (7 durum, 19 Tab/Enter + 1 Space, 700/826 px kaydırma) yeşil. Önceki üç pointer ve üç düzen mutantı kırmızı.
- **Kapılar:** `npm run typecheck`, `npm run lint`, `npm run build-local` çıkış 0; sonuncuda Sass’ın mevcut legacy API deprecation uyarısı. `python3 scripts/generic-veri-tara.py`: 43 dosya, 0 eşleşme. Dist SHA-256: `b2f4bfa6fa46fe99ff6853e62e00d92fe30741f0b083911c72bead248f71ea9f`.
- **Kareler:** [Panel: parçalar ve benzerler](qa/evidence-280/panel.png) · [Çalan parça](qa/evidence-280/playing.png) · [Parça ve benzer yok](qa/evidence-280/empty.png). Chrome `--headless=new --mute-audio`, medya öğesi 0. Canlı Spotify oynatımı/hesap testi, kurulum, push ve merge yapılmadı.

---

# 2.7.2 — Düğme ve veri denetimi

**Sonuç:** 20/20 sözleşme öğesi, iki ek durum ve dört ek kart eylemiyle birlikte 26/26 başsız fare/tekerlek adımında beklenen tepkiyi verdi. Tabanın çekirdek sanatçı çipi düz `span` idi ve tepki vermedi; adayda açık paneli görünür biçimde odaklıyor. Sanatçı adına ilk tıklama paneli açıyor, tekrar tıklama paneli kapatmadan odaklıyor. 2.8.0'daki yeni bilgi/parça paneli bu teslimde yok. `+34 daha` → 6'dan 40'a; ilk yeni hücre görünür; `Daha az` → 6.

## A — Gerçek pointer kanıtı

`Input.dispatchMouseEvent` basma/bırakma veya tekerlek; hedef `elementFromPoint` ile, olay `isTrusted` ve gerçek DOM hedefiyle doğrulandı. [actions.json](qa/evidence-272/actions.json) her adımın tam URI/rota/URL'sini, koordinatını, olayını, önce/sonra karesini ve sonucunu içerir. Son sütundaki adlar aynı zamanda PNG dosyası önekleridir.

**Kanıtın sınırı:** Chrome `--headless=new --mute-audio` ve ayrı profil; dağıtımdaki gerçek JS/CSS çalışıyor, Spotify köprüsü ve sağlayıcı yanıtları yerel test yanıtlarıdır. Aşağıdaki `ID(…)` kısaltmaları `actions.json` içindeki 22 haneli test kimliklerine karşılık gelir; bunlar canlı katalog kimliği değildir. Rota ve oynatma Spotify köprüsünün girişinde ve oynatıcı durumunda ölçüldü; gerçek Spotify hesabı, sunucu rotası veya ses çıkışı test edilmedi. Dış URL için Chromium `Page.windowOpen` ve `userGesture:true` kaydedildi; ağ yüklemesi engellendi. Canlı, herkese açık kaynak çapraz kontrolü: [tür/listeler aynası](https://raw.githubusercontent.com/hoeci/sort-play/main/assets/genre_playlist_ids.json) `house → 6AzCASXpbvX5o3F8yaj1y0`; [Spotify oEmbed](https://open.spotify.com/oembed?url=https%3A%2F%2Fopen.spotify.com%2Fplaylist%2F6AzCASXpbvX5o3F8yaj1y0) bu kimlik için `The Sound of House` başlığını döndürdü. Bu iki URL kontrolü canlı uygulama testi değildir.

| Öğe | Gerçek hedefin biçimi / test hedefi | Veri kaynağı | Gerçek pointer sonucu | Tıklama sonrası gözlem | Test adı |
|---|---|---|---|---|---|
| 1. Alt çubuk tür çipi | House kartı | Geçerli `lookupGenres` sonucu; bu sahnede kullanıcı türü | Tık hedefte | House diyaloğu | `01-tur-cipi` |
| 2. `+N` çipi | Gizli türler menüsü | `fitTags` + tür kaynağı | Tık hedefte | `+4`, dört satır | `02-fazla-tur` |
| 3. `+N` popover satırı | Progressive Breaks kartı | Discogs `results[].style[]` | Tık hedefte | Menü kalktı, kart değişti | `03-popover-satiri` |
| 4. Sanatçı avatarında play | `spotify:track:ID(501)` | `queryArtistOverview`, yoksa `searchTracks` | Tık hedefte | `playUri` aynı URI, `aria-pressed=true` | `04-sanatci-play` |
| 5. Radyo | `spotify:playlist:ID(700)` | Spotify `inspiredby-mix/v2` (GraphQL değil) | Tık hedefte | `ID(101)` tohumu, dönen `/playlist/ID(700)` | `05-sanatci-radyo` |
| 6. Sanatçı adı | `spotify:artist:ID(101)` için kart içi panel | `searchArtists` → `queryArtistRelated` | İlk ve tekrar tık hedefte | 6 sonuç; tekrar tık paneli odakladı, ikinci istek yok, rota yok | `06-sanatci-adi`, `06b-sanatci-adi-yeniden` |
| 7. Benzer sanatçı satırı | `spotify:artist:ID(801)` | `queryArtistRelated` | Tık hedefte | Bu sürümde `/artist/ID(801)`; 2.8.0 için rota şartı değil | `07-benzer-sanatci` |
| 8. Profilini aç | `spotify:artist:ID(101)` | `searchArtists` sanatçı URI'si | Tık hedefte | `/artist/ID(101)`, kart kapandı | `08-profilini-ac` |
| 9. `+N daha` / `Daha az` | `aria-controls` ile bağlı ızgara | `queryArtistRelated` sonuç adedi | İki tık da hedefte | 6→40, ilk yeni hücre `ID(807)` görünür ve vurulabilir; 40→6 | `09a-daha-fazla`, `09b-daha-az` |
| 10. İlgili tür çipi | Deep House kartı | `fetchGenreInfo`, Musicalyst ve Wikidata | Tık hedefte | Deep House diyaloğu | `10-ilgili-tur` |
| 11. Türün resmî listesi | `spotify:playlist:ID(301)` | Sort-Play/EveryNoise tür–liste aynası | Tık hedefte | `/playlist/ID(301)`, kart kapandı | `11-resmi-liste` |
| 12. Vikipedi | `https://tr.wikipedia.org/wiki/Special:Search?search=House` | Tür metninden türetilen açık arama | Tık hedefte | `Page.windowOpen` aynı URL | `12-vikipedi` |
| 13. Discogs | `https://www.discogs.com/search/?q=House&type=all` | Tür metninden türetilen açık arama | Tık hedefte | `Page.windowOpen` aynı URL | `13-discogs` |
| 14. Spotify'da ara | `/search/House` | Tür metninden türetilen istemci rotası | Tık hedefte | `/search/House`, kart kapandı | `14-spotify-arama` |
| 15. Topluluk listesi satırı | `spotify:playlist:ID(201)` | `searchPlaylists` | Tık hedefte | `/playlist/ID(201)`, kart kapandı | `15-topluluk-listesi` |
| 16. Liste kapağında play | `spotify:playlist:ID(201)` | `searchPlaylists` liste URI'si | Tık hedefte | `playUri` aynı URI, `aria-pressed=true` | `16-liste-play` |
| 17. The Sound of … | `spotify:playlist:ID(302)` | `searchPlaylists`, tam başlık + doğrulanmış küratör hesabı | Tık hedefte | `/playlist/ID(302)`, kart kapandı | `17-kurator` |
| 18. Kartı kapat (X) | Açık modal | Yok; Spotify kabuğu | Tık hedefte | Modal kalktı, bir kapatma | `18-kapat` |
| 19. Kart içi kaydırma | `.spicetify-popup-content` | Yok; tarayıcı | Gerçek tekerlek hedefte | `scrollTop` 0→360 px | `19-kaydir` |
| 20. Çekirdek sanatçı çipi | `spotify:artist:ID(101)` için açık panel | `searchArtists` ile doğrulanan seçili sanatçı | Tık hedefte | Panel odaklandı, yeşil halka; rota yok | `20-cekirdek-sanatci` |
| 21. Tür sayfası | `/genre/house-fixture` | `searchGenres` | Tık hedefte | Tür rotası, kart kapandı | `21-tur-sayfasi` |
| 22. Tür listelerini ara | `/search/House/playlists` | Resmî kimlik yok; tür metni | Tık hedefte | Liste araması; resmî düğme çizilmedi | `22-liste-arama` |
| 23. Açıklama kaynağı | `https://tr.wikipedia.org/wiki/House` | Wikipedia özeti `title` | Tık hedefte | `Page.windowOpen` aynı URL | `23-aciklama-kaynagi` |
| 24. Avatar profil bağlantısı | `spotify:artist:ID(101)` | `searchArtists` | Tık hedefte | `/artist/ID(101)`, kart kapandı | `24-avatar-profili` |

## B — Veri izi ve tarama

- `injectGenres → lookupGenres → renderGenres/updateOverflow`: Discogs `results[].style[]` / `genre[]`, MusicBrainz kayıt ve ilişki türleri, Apple `results[].primaryGenreName`; ayrıca önceki kaynak önbelleği veya şarkı URI'sine bağlı kullanıcının kendi türü. `+N` sayısı gerçek çip ölçülerinden, menü metni gizlenen çiplerden gelir.
- `findArtists → searchArtists → data.searchV2.artists.items[].data` (`uri`, `profile.name`, `visuals.avatarImage.sources`, varsa `stats.monthlyListeners`). Öneri tohumları Musicalyst `pageProps.topArtists[].name` / MusicBrainz `artists[].name`; bunlar Spotify kimliğiyle eşleştirilmeden çizilmez. Dinleyici kontrolünde gerekirse `queryArtistOverview → data.artistUnion.stats.monthlyListeners` okunur.
- `similarArtists → queryArtistRelated → data.artistUnion.relatedContent.relatedArtists.items[]` (`uri`, `profile.name`). `similarArtistPhoto` fotoğrafı tam ad ve aynı URI ile `searchArtists` sonucundan alır. Tekrar, eksik kimlik/ad ve boş ızgara çizilmez.
- `artistTastingUri → queryArtistOverview → data.artistUnion.discography.topTracks.items[].track.uri`; yoksa `searchTracks → data.searchV2.tracksV2.items[].item.data` (`uri`, `artists.items[]`, `playability`). `mountTastingButton` hedef yoksa düğmeyi **ve** kap katmanını DOM'a eklemez. Eksik hedef sahnesinde 1 geçerli sanatçı, 0 liste, 0 play katmanı, 0 resmî liste düğmesi ölçüldü.
- `findPlaylists/curatorPlaylist → searchPlaylists → data.searchV2.playlists.items[].data` (`uri`, `name`, `images.items[].sources`, `ownerV2.data`). `playlistFollowers → Platform.PlaylistAPI.getMetadata(uri).totalLikes`; eksik veya sıfır sayıya takipçi metni basılmaz. Küratör rozeti sabit arayüz metni, görünen liste adı yanıttaki `name`.
- `officialPlaylist → loadCatalog → genre_playlist_ids.json[].{genre,uri}`: çalışan uygulamada açık kaynaktan alınır, 7 günlük yerel önbellek; pakete liste kimliği gömülmez. `genrePath → searchGenres → data.searchV2.genres.items[].data.{name,uri}`. Vikipedi, Discogs ve Spotify arama bağlantıları boş olmayan tür metninden üretildiği için sahte katalog kaydı değildir.
- `fetchGenreInfo`: ilişkili türler Musicalyst `pageProps.relatedGenres[].genre` ve Wikidata `entities[QID].claims.{P279,P1269,P737}` → `entities[QID].labels`; açıklama Wikipedia `extract`, Musicalyst `pageProps.genresAdvancedInfo.description` veya Wikidata `entities[QID].descriptions`. Mevcut TR kısa tür notları editoryal metindir (`seedNoteFor`); keşif satırı, kimlik, takipçi sayısı veya ağ açıklamasının yerine geçmez. Kaynak yoksa canlı açıklama için bulunamadı metni; liste yoksa bölüm kaldırılır.
- `python3 scripts/generic-veri-tara.py`: taban **9 eşleşme** (manuel ayar alanı metni/özniteliği), aday **`src + dist: 41 dosya, 0 eşleşme`**, çıkış 0. İki dizinin tüm dosyalarını (test kaynağı dahil), sekiz deseni ve harf büyüklüğü varyantlarını tarar. CI, yeniden derlemeden sonra taramayı çalıştırır. Başsız test verisi `qa/` altında; üretim derlemesinin girdisi değildir.

## C — Mutantlar ve yerel teslim

| Mutant | Beklenen kırmızı | Ölçüm |
|---|---|---|
| m1 `m1-null-drawn` | Hedef `null` olmasına rağmen koruma atlanırsa ölü play katmanı çizilir | Çıkış 1, `no row/button wrapper without a target` |
| m2 `m2-fixture-in-scan` | Geçici tarama ağacına `Midnight Circuit` eklenir | Çıkış 1, tam dosya/satır ve 1 eşleşme |
| m3 `m3-first-new-invisible` | 40 DOM satırı korunur ama 7. hücre boyanmaz | Çıkış 1, `first new artist must be fully visible` |

Regresyon: `npm test` **229/229**; `npm run typecheck`, `npm run lint`, `npm run build-local` ve `git diff --check` çıkış 0. Derlemenin mevcut Sass legacy-JS uyarısı sürüyor. Benzer sanatçı/klavye, tadımlık, kaydırma ve `+34 daha` başsız regresyonları geçti. Eski mutant takımları: keşif **13/13**, kaydırma/düzen **3/3**, açma/kapatma **3/3** beklenen iddiada kırmızı; iki eski kaynak çapası ve bir minifiye paket çapası güncellendi, davranış iddiaları korunuyor.

Tekrar üretme: `npm run build-local`; `python3 scripts/generic-veri-tara.py`; `WTG_QA_POINTER=1 node qa/discovery-headless.mjs .scratch/pointer-proof`; `node qa/pointer-mutants.mjs`. Mutantlar adayın dosyalarına dokunmaz. Aday paket SHA-256: `5437662d6a9c256e8fd46cdc472c2232bfaa66065e5bde018307f2819acb99f8`. Kurulum, açık Spotify oturumuna müdahale, push ve merge yok.

---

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
