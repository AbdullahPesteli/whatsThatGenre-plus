# 2.24.2 — Benzer sanatçı tıklaması ve Komşular tanısı

**Yerel aday hazır.** Kurulu 2.22.0 dist’inde kapanma başsız Chrome’da gerçek pointer ile yeniden üretildi; adayda aynı panel açık kalıyor, başlık seçilen sanatçıya dönüyor ve veri beklerken üç iskelet satırı çıkıyor. Veri hatasında aynı panelde «Sanatçı bilgisi yüklenemedi · Yeniden dene» görünür. Yeniden deneme başarılı yanıtı aynı panele çizer.

### Kök neden

Taban `89d3d0d` dist’i; SHA-256 `5e1ddf9264264aed729dac5d413e3bc26ef3d731f2909177a53753a7178d17f1`. 1000×900 Chrome, sağ kolon, `isTrusted=true`. İlk fikstür yalnız popup’ın × dinleyicisini içerdiği için hata görünmedi. Yeni koşu [Spicetify v2.46.7 overlay dinleyicisinin](https://github.com/spicetify/cli/blob/v2.46.7/src/jsHelper/spicetifyWrapper/popup.js) `contains(event.target)` kararını aynı DOM sınırında çalıştırır; canlı Spotify oturumu değildir.

| Çağrı | Ölçüm | Sonuç |
| --- | --- | --- |
| Satır → `select()` → iskelet | Sabit ve klonlanan kartta `click=1`, `select=1`, hedef sanatçı isteği başladı | Olağan kapanmada erken çıkış yok; senkron çizim tıklanan satırı DOM’dan çıkardı. |
| Tık → host overlay | İki koşuda da overlay’e ulaştı, `inside=false`, `hide=1` | **Kapanmayı başlatan olay kabarması.** Host artık bağlı olmayan eski hedefi dış tık saydı. |
| 500 ms bağlılık kontrolü → `dismiss(popup-detached)` | Taban `1`, aday satır tıklamalarında `0`. Ayrı sökme testinde ilk ölçüm açık, iki kalıcı kopuk ölçümde `1`. | Sayaç kabuğun kapanmasını sonradan kaydediyor; timer ilk sebep değil. |
| Tık sırasında geçici kabuk kopması → `select()` | Taban `click=1`, `select=0`, `hide=0`; eski başlık kaldı. Aday `click=1`, `select=1`, `dismiss=0`, yeni başlık. | Erken çıkış ayrı bir **tepkisizlik** yolu, normal kapanmanın nedeni değil. |

Satır tıklaması özgün olay yolu üzerinden tanınır; `preventDefault` ve `stopPropagation`, iskelet çiziminden önce çalışır. Tık sırasında geçici DOM kopması seçimi engellemez. Kullanıcı kapatmaları (×/Esc/backdrop) ve gerçek kabuk kopması ayrıdır; başka bir kart açıldığında eski kart emekliye ayrılır.

### İki girişin ölçümü

| Tıklama | handler_çağrıldı | panel_açıldı |
| --- | --- | --- |
| Benzer sanatçı, taban; churn’süz ve klonlu | 1 / 1 | Hayır; var olan panel kapandı. |
| Benzer sanatçı, aday; churn’süz ve klonlu | 1 / 1 | Evet; aynı panel açık, yeni başlık, `dismiss=0`. |
| Komşular, başsız normal katalog; taban → aday | Taban: 9 GraphQL çağrısıyla doğrulandı → aday: `calls=1`, `opened` | Evet → evet. |
| Komşular, aday; veri boş / popup API kullanılamıyor / host kabuğu bağlamıyor | Her biri `calls=1`; sırasıyla `empty`, `disabled`, `error` | Hayır; gerekçe sayaçta, bildirim görünür. |
| Komşular, operatörün canlı ölçümü (kurulu taban) | Ölçülmedi; canlı sayaç yok | Hayır, 0/3. |

`localStorage.setItem('wtg:debug','1')` ile tanı açılır; çip kurulduğunda `window.__wtgPanelDebug.family` `calls=0`, `last=idle` ile başlar. Tıklama işleyiciye ulaşırsa sayaç artar; akış `loading`, `opened`, `empty`, `disabled`, `busy`, `stale` veya `error` ile ayırt edilir. Canlı Komşular vakasının hangi dala düştüğü doğrulanmadı; başsız verili başarı canlı doğrulama yerine geçmez. Veri yokken önceki sözleşme korunur: boş sonuç paneli açılmaz ve kullanıcıya bildirim gösterilir.

### Kabul ve teslim

- `WTG_QA_PANEL_CLICK=1 node qa/discovery-headless.mjs <çıktı>`: kurulu taban **kırmızı**, aday **9/9 yeşil**. [Önce](qa/evidence-2242/01-once.png) → [sonra](qa/evidence-2242/02-sonra.png) → [hata/yeniden dene](qa/evidence-2242/03-hata.png). [Taban ölçümü](qa/evidence-2242/baseline.json), [aday ölçümü](qa/evidence-2242/panel-click.json).
- `node qa/panel-click-mutants.mjs`: kabarma engeli kaldırıldı, erken çıkış geri geldi ve tek ölçümle kapatma mutantları **3/3 kırmızı**. Eski churn kapısı **4/4 mutant kırmızı**; kontrol derlemeleri adayla bayt-eş.
- `npm test` **271/271**, atlanan 0; `typecheck`, `lint`, `build-local`, `git diff --check` başarılı; `generic-veri-tara` **56 dosyada 0 eşleşme**. Başsız panel, klonlama, geçmiş, durum, sidebar, tipografi, aile ve aile girişi kapıları geçti.
- `dist/whatsThatGenre-plus.js`: **197.280 bayt**, SHA-256 `db8d703867d239667f76c91064e45c7404fb8f2c9458b83c3a0e05254474d692` (paket damgası 2.22.0 olarak bırakıldı). Kurulum, canlı GUI etkileşimi, push ve merge yok.

---

# 2.24.1 — Kaynak rozeti ve metin alt sınırı

**Yerel aday hazır.** Kaynak rozeti artık **10 px**, tam opak, `#1ed760`, `font-weight: 600` ve `letter-spacing: .02em`. Kod ve README, dekoratif olmayan metin için 10 px alt sınırını ve 10–11 px için en az 7:1 kontrastı kaydediyor. Kaynak taramasında 8 px metin kalmadı; 9 px avatar baş harfi stili de kaldırılarak ortak 11 px stiline dönüldü. Oynatma simgeleri ve boşluk ölçüleri değişmedi.

| Senaryo | Boyut | Renk | Zemin | Oran | Kapı |
| --- | ---: | --- | --- | ---: | --- |
| Taban | 8 px | `#1db954` · %80 opak | `#181818` | **4,81:1** | KIRMIZI · boyut + kontrast |
| Aday | 10 px | `#1ed760` · %100 opak | `#181818` | **9,25:1** | YEŞİL |
| Mutant: eski boyut | 8 px | `#1ed760` · %100 opak | `#181818` | **9,25:1** | KIRMIZI · boyut |
| Mutant: eski opaklık | 10 px | `#1ed760` · %80 opak | `#181818` | **6,30:1** | KIRMIZI · kontrast |
| Mutant: eski renk | 10 px | `#1db954` · %100 opak | `#181818` | **6,87:1** | KIRMIZI · kontrast |

Başsız Chrome, Spotify’ın varsayılan oynatıcı renkleriyle oluşturulan yerel fikstürde gerçek dist’i çalıştırdı. Aynı test görünür tür satırı metinlerinin hesaplanan CSS değerlerini okur, ön planı alfa ve opaklıkla zemine bileştirir, WCAG bağıl parlaklığı üzerinden oranı hesaplar ve ≥7:1 ile ≥10 px eşiklerini doğrular. Adayın 9,25:1 değeri sabit beklenen sayı değil, ölçüm sonucudur. Taban aynı testte 1, aday 0 ile çıktı. Mutantların her biri ayrı kaynak kopyasında derlendi ve hedeflenen nedenle 1 ile çıktı; değişiklik yapılmayan kontrol kopyası adayla bayt-eş.

![Başsız Chrome’da 10 px MANUAL kaynak rozeti, 3× piksel yoğunluğunda yakın plan](qa/evidence-2241/source-badge.png)

- `WTG_QA_POINTER=1 WTG_QA_SOURCE_BADGE=1 node qa/discovery-headless.mjs .scratch/badge` ve `node qa/source-badge-mutants.mjs`: aday yeşil, **3/3 mutant kırmızı**.
- `npm test`: **271/271**, atlanan 0. `generic-veri-tara`: **56 dosyada 0 eşleşme**. `typecheck`, `lint`, `build-local`, `git diff --check`, başsız tipografi **T1–T6 (20 rol)** ve aile girişi **6/6** geçti.
- `dist/whatsThatGenre-plus.js`: **196.470 bayt**, SHA-256 `a4177149af647b2d063114f14a4e9d742d12dcb2919ebe1caa6bf57dd073cc0c`; yeniden derleme bayt-eş. Kurulum, canlı Spotify etkileşimi, push ve merge yapılmadı.

---

# 2.21.1 — Tür araması: 2,5 / 6 / 8 saniye

**Yerel aday hazır.** Türün henüz bilinmediği ilk karede «Tür aranıyor…» görünür. İlk isabet gerçek kaynak rozetiyle yazılır; arka plan isabeti aynı satıra sessizce gelir. Ağ kapalı olsa veya tüm kaynaklar erken boş dönse de son-çare satırı 8. saniyeden önce çıkmaz. Geçerli önbellek, yerel sözlük ve manuel seçim ekranda kalır; hareketi azaltma tercihinde metin nabızsızdır.

| Aşama | Tavan | Ölçülen (medyan / p90, ms) | Kullanıcı ne görür |
| --- | --- | --- | --- |
| Hızlı — önbellek, sözlük, iTunes şarkı, Deezer şarkı | 2.500 ms | 676 / 707 → **669 / 710** (iTunes fikstürü) | Downtempo · iTunes; sonuç yoksa «Tür aranıyor…» |
| Arka plan — Deezer albüm, MusicBrainz, Discogs, eski albüm/sanatçı basamakları | İlk başlangıçtan 6.000 ms | 3.339 / 3.382 → **2.857 / 2.860** (Deezer albüm fikstürü) | Jazz · Albüm · Deezer; kutu veya tıklama yok |
| Tam sonuçsuzluk | Hata **8.000 ms'den önce yok** | 6.021 / 6.022 → **8.017 / 8.019** (asılı yanıtlar); erken boş yanıtta **8.018 / 8.020** | Nabızlı «Tür aranıyor…», ardından «Tür bulunamadı · Tekrar dene» |

- Yukarıdaki süreler gerçek başsız Chrome'da (`--headless=new --mute-audio`) dış ağ kesikken görünür ilk kareye kadar ölçüldü; senaryo başına 5 tekrar. Son ağ iptali asılı yanıtlarda fikstür başlangıcından 6.009–6.016 sn: ağ tavanı isteğin başlangıcından 6 sn, ölçümde sayfa hazırlığı ve zamanlayıcı farkı da var. Aday **20/20**. Tabanın B/C senaryoları **10/10 kırmızı**: B'de sessiz güncelleme öncesi nabız yok; C'de hata yaklaşık 6. saniyede. Bu taban fikstüründe statik arama metni zaten görünüyordu.
- `node qa/genre-timing-mutants.mjs`: merdivensiz, erken hata, arama durumsuz ve ayrık sabit **4/4 kırmızı**. Kontrol derlemesi dist ile bayt-eş; yalnız merkezî son sınırı 3 sn'ye alıp gerçek satırı ölçen kontrol yeşil, tüketiciye 8 sn sabitleyen mutant kırmızı.
- `npm test` **271/271**, atlanan 0. `typecheck`, `lint`, `build-local`, `git diff --check` yeşil; `generic-veri-tara` **55 dosya / 0 eşleşme**. Başsız dayanıklılık 14/14, aile girişi, aile/radyo, Modjo, Thank You, Matador/CORS ve tipografi yeşil. Yeniden derleme bayt-eş; mevcut Sass legacy uyarısı değişmedi.
- Kapsam listeleri değişmedi: 60 ve 20 parça aynen koşuldu. 60'lık tek geçişte 59 → 58 isabet: **Storm** adayda iTunes sanatçı isteğinin zaman aşımına uğradı; eşli tekrarda ikisi de aynı `Alternative · Sanatçı` sonucunu verdi (2.286 → 2.780 ms). **Rhubarb** iki tarafta da bulundu; tek geçişte aday MusicBrainz, taban sanatçı kaynağından döndü. 20'lik listede **17 → 17**, kaynak ve türler eşit. Canlı Node HTTPS medyanı 60 için 107,5 → 98 ms, 20 için 129,5 → 131,5 ms. Aşağıda 2.20.0 tarihsel değerleri korunup yalnız yeni ölçüm süresi eklendi; `†` ilk geçişteki zaman aşımıdır. Ham süre, 8 sn hata boyama süresi değildir.
- Dist: 191.996 bayt, SHA-256 `c5fda15ddce64046ff53c5357d44c5a09259dc9c5d1355d7017c53870ecfce30`. Kurulum, canlı Spotify etkileşimi, push ve merge yok.

---

# 2.17.0 kartı — Parçanın ailesi girişleri (2.20.0 tabanı)

**Yerel aday hazır.** Çift halka kaldırıldı. 24 px `Tümü` / `All` çipi, türlerin sonunda kaynak rozetinden önce yer alıyor. Tık ve Enter mevcut aile panelini rota değiştirmeden açıyor. Kapak menüsü sağ tık veya Shift+F10 ile açılıyor; Tab öğeleri dolaşıyor, Esc kapağa odak döndürüyor, dış tık ve parça değişimi menüyü kapatıyor.

| Kabul | Ağsız başsız Chromium sonucu |
| --- | --- |
| A/B — birincil giriş | Tabanda çip yok ve eski ikon var; adayda bir `Tümü` çipi, eski ikon sayısı 0. Gerçek işaretçi ve Enter aile panelini açtı; rota değişimi 0. İngilizce etiket `All`. |
| C — üç hedef | Menüden aile paneli; parça seed isteğinden `spotify:radio:track:<id>` ile `Player.playUri`; çalan sanatçının paneli ve doğrulanmış profil URI’si. |
| D — klavye | Kapak Tab ile odaklanıyor. Shift+F10 aynı menüyü açıyor; Tab birinci → ikinci → üçüncü öğe; Esc kapatıyor. |
| E — geçersiz seçenekler | Tür kanıtı yoksa aile çipi ve menü öğesi yok; sanatçı/parça kimliği yoksa ilgili öğe yok. Tür var ama sağlayıcılar hiç öneri döndürmezse boş panel açılmaz: bildirim gösterilir ve çip kaldırılır. |

- Doğan kırmızı: `WTG_QA_FAMILY_ENTRY=1 WTG_QA_POINTER=1 WTG_QA_DIST=<taban-dist> node qa/discovery-headless.mjs <çıktı>` → taban 5/5 kırmızı, adayda aynı denetimler 5/5 yeşil. `node qa/track-family-entry-mutants.mjs` → 4/4 hedefte kırmızı: çip açmıyor, eski ikon geri geliyor, radyo hedefsiz, Esc kapatmıyor.
- Regresyon: `npm test` **271/271**, atlanan 0. Başsız modlar: dayanıklılık **14/14**, aile/radyo **7/7**, tipografi, panel durumu **4/4**, panel churn, seed **5/5**, Thank You ve Matador yeşil. `node qa/track-family-mutants.mjs` → 5/5 kontrol yeşil, 9/9 mevcut mutant hedefte kırmızı; kontrol derlemeleri aday dist ile bayt-eş.
- `typecheck`, `lint`, `build-local` ve `git diff --check` başarılı; `python3 scripts/generic-veri-tara.py`: **55 dosya / 0 eşleşme**. Dist: 191171 bayt, SHA-256 `d05db6f620b88dd32b6741b29e355e1ae43d98e90c024e7c4933e67b12e352e0`.
- Üç kare `.scratch/217/verified/`: `01-tumu.png`, `02-kapak-menusu.png`, `03-menuden-aile.png` (After Hours test fikstürü; gerçek katalog veya canlı oynatma kanıtı değildir).
- 2.17.0 kartı, daha yeni 2.20.0 tabanının üzerine uygulandı; paket, kilit ve manifest geriye çekilmedi. Kurulum, canlı Spotify etkileşimi, push ve merge yapılmadı.

---

# 2.19.0 — Parça merkezli aile paneli

**Yerel aday:** Ağsız Modjo senaryosunda Taylor Swift **1 → 0**, French House komşuları **0 → 4** (Daft Punk, Stardust, Cassius, Alan Braxe). Beş öneri var; liste sekize tamamlanmıyor. Alt çubuk ve tür kartının tür merkezli keşfi değişmedi.

| Çip | Kaynak | Granülerlik | Öneri kaynağı |
| --- | --- | --- | --- |
| French House (Modjo) | Discogs | İnce stil, ilk çip | `Stil · Discogs`: stil terimiyle Spotify adayları. Discogs yanıtı yoksa fikstürde `Stil · MusicBrainz`. |
| House (Modjo) | MusicBrainz | French House yanında daha geniş, soluk | Açıklama; Modjo testinde öneri araması başlatmaz. |
| Pop (Modjo) | iTunes | Geniş, soluk | Yakın sonuçlar yoksa `Geniş · iTunes`; normal Modjo senaryosunda Pop araması yok. |
| Dance (Thank You) | iTunes | Geniş | Çip korunur; öneri `Sanatçı · Spotify` ve `Plak şirketi · MusicBrainz`. |
| Türden bağımsız | Spotify, MusicBrainz | Çalan kayıt/ilk sanatçı; eşleşen resmî albüm ve doğrulanmış plak şirketi | `Sanatçı · Spotify` → `Albüm · MusicBrainz` → `Plak şirketi · MusicBrainz` → ince stil; geniş tür ancak bunların tümü boşsa. |

**Birleştirme:** Aynı tür yazımının tek çipi kalır; eşit granülerlikte Discogs → MusicBrainz → Last.fm → Spotify → iTunes sırası uygulanır. Last.fm sıralamada tanımlı; bu sürüm ayrı bir Last.fm ağ isteği yapmaz. Daha geniş, farklı etiket silinmez; soluk çip olur. Oynatılabilir sonuçlar Spotify parça/album URI’si ve sanatçı ID’siyle birleşir; ada göre birleşmez. Aynı kimliğe dair en yakın bağ (sanatçı, albüm, şirket, ince stil, geniş) kazanır. Benzer parçalar en çok 8 ve sanatçı başına en çok 1; çalan parça hariç. Kaynak sanatçılar benzer sanatçı ve albüm bölümlerinden hariç.

## Modjo — önce / sonra

| Taban 2.18.0 | Aday 2.19.0 |
| --- | --- |
| ![Modjo: yalnız Pop ve Taylor Swift](qa/evidence-219/modjo-once.png) | ![Modjo: French House önde ve dört komşu](qa/evidence-219/modjo-sonra.png) |

[Thank You](qa/evidence-219/thank-you.png) · [320 px Modjo](qa/evidence-219/modjo-320px.png). Başsız Chrome, ses kapalı, gerçek CDP tıklaması ve dış ağ engelli. Karelerdeki parça/Spotify önerileri ve Discogs stil yanıtı `qa/cases/modjo.json` ve ilgili QA fikstüründen; canlı öneri sayımı değildir. Salt-okur canlı sorgularda iTunes `Pop`, MusicBrainz’in [kayıt künyesi](https://musicbrainz.org/recording/388b09af-f87d-4e35-91d0-b41f03f364ad/tags) `French House` döndürdü. Discogs API kimlik doğrulama istedi; canlı `French House · Discogs` gösterimi ve Spotify komşu listesi ölçülmedi. [Discogs albüm sayfası](https://www.discogs.com/master/101110-Modjo-Modjo) parçanın albümde olduğunu gösterir; sayfa, fikstürdeki Discogs stil alanını doğrulamaz.

**Kanıt:** `WTG_QA_SEED=1 WTG_QA_POINTER=1 node qa/discovery-headless.mjs <çıktı>`: eski dist ile Modjo ve Thank You hedefleri kırmızı; aday beş senaryoda yeşil (normal Modjo, Thank You, MusicBrainz yedeği, geniş son çare, albüm). 320 px’de panel taşması ve kesilen kaynak rozeti 0. `node qa/family-seed-mutants.mjs`: **4/4 kırmızı**; `node qa/track-family-mutants.mjs`: **9/9 kırmızı**, kontrol derlemeleri dist ile bayt-eş.

**Regresyon:** `npm test` **265/265**, atlanan 0; 8 sıralama örneği ve 2 kimlik birleştirme testi dahil. Başsız QA: dayanıklılık 14/14, aile/radyo 7/7, panel durumu 4/4, panel churn, tipografi ve 2.18 Thank You yeşil. `typecheck`, `lint`, `build-local`, `git diff --check` başarılı; `generic-veri-tara` 53 dosyada **0 eşleşme**. Mevcut Sass legacy API uyarısı sürüyor.

**Dist:** `dist/whatsThatGenre-plus.js`, 184.064 bayt, SHA-256 `65f3301b4018b9a6876bfc2d7cd4278b0b9e507be00425418e1274eeb37398bd`. Kurulum, canlı Spotify oturumu, push ve merge yok.

---

# 2.18.0 — Tür arama kapsamı

**Yerel aday:** doğan-kırmızı «Tür bulunamadı» → **Dance · iTunes**. Canlı ağda sabit 60 parçanın 44 → **58** tanesinde bir kaynak doğrulanmış sonuç döndürdü (%73,3 → **%96,7**, ölçülmüş alt sınır).

## Arama ve kanıt

- İlk sonuç kazanır: iTunes parça → MusicBrainz recording → Discogs release → iTunes albüm araması ve koleksiyon kimliğiyle lookup → sanatçı (iTunes; gerekirse MusicBrainz). Ayarlarda yeni sabit sıra gösterilir; eski tercih verisi silinmez.
- Sıralı ve yinelenmeyen sorgular: tam başlık + ilk kredi; tam başlık + ilk iki kredi; temiz başlık + ilk kredi; temiz başlık. Arama metni eşleşme ölçütü değildir: özgün parça adı, birincil kredi, varyant kimliği ve varsa süre korunur. `W&W` gibi tek harfli birleşik adlar bölünmez.
- Varyant başına en fazla 1,5 s, toplam 6 s. Sonsuza dek bekleyen sağlayıcılar sonraki basamakları tüketmesin diye üst bütçeler: iTunes 2,5 s; MusicBrainz 1,5 s; Discogs 0,5 s; Albüm 0,7 s; Sanatçı 1,5 s; tümüne ortak 6 s tavan. Hızlı cevaplardan kalan süre boşa beklenmez. İsabetten sonra sonraki basamak başlamaz; süre ve parça değişimi sinyalleri ağ işini iptal eder.
- Sanatçı: ilk kredi 2, kalanlar 1 ağırlık; kaynak içindeki sırayla ağırlık azalır. En fazla 8 ayrı kredi, 3 benzersiz tür. Albüm/sanatçı sonucu parça düzeyinde katalog kanıtı değildir; rozet ayrıdır. Sanatçı tahmini bilinen parça/albüm sonucunun üzerine yazılmaz; diğer geçerli isabetler 2.14 parça önbelleğine girer.

| Varyant | Sağlayıcı | İsabet | Süre |
| --- | --- | --- | --- |
| Thank You (Not So Bad) Dimitri Vegas & Like Mike | 2.16.1, ağsız başsız test | Tür bulunamadı | 5025 ms (ekrana kadar) |
| Thank You (Not So Bad) Dimitri Vegas | 2.18.0, ağsız başsız test | Dance · iTunes | 32 ms (ekrana kadar) |
| Thank You (Not So Bad) Dimitri Vegas | iTunes, 60 parça canlı koşusu | Dance | 63 ms |

## Sabit liste — canlı ve eşli ölçüm

`node qa/genre-coverage .scratch/218-base/src` (taban `422d599`, güncel aday; anahtarsız GET, Node, kullanıcı önbelleği yok). Sıra çift/tek satırda dönüşümlü. Tür sonucu dönmediyse erişim hatası, kaynak soğuma süresi veya zaman aşımı `UNMEASURED`; bu satırlar `MISS` kabul edilmedi. Başarı yalnız dönen etiket sayımıdır, bağımsız tür taksonomisi doğruluğu değildir. Kaynaklar bazen 4xx/503 döndürdüğü için sıfır canlı MusicBrainz/Discogs isabeti bu kataloglarda hiç veri bulunmadığını göstermez. Süreler tek koşunun toplam duvar saati; Spotify içi canlı gecikme değildir. Süresi bilinmeyen parçada süre eşleşmesi yapılmadı.

| Basamak | Taban | Aday |
| --- | ---: | ---: |
| iTunes | 42 | 42 |
| MusicBrainz | 2 | 2 |
| Discogs | 0 | 0 |
| Albüm | 0 | 6 |
| Sanatçı | 0 | 8 |
| MISS | 0 | 0 |
| UNMEASURED | 16 | 2 |
| **Doğrulanan kapsam / 60** | **44/60 (%73,3)** | **58/60 (%96,7)** |

| # | Grup | Parça — sanatçı | Taban (ms) | Aday (ms) |
| ---: | --- | --- | --- | --- |
| 1 | TR pop | Şımarık — Tarkan | iTunes: Turkish Pop (325) | iTunes: Turkish Pop (25) |
| 2 | TR pop | Kuzu Kuzu — Tarkan | iTunes: Turkish Pop (54) | iTunes: Turkish Pop (35) |
| 3 | TR pop | Gülümse — Sezen Aksu | iTunes: Pop (82) | iTunes: Pop (94) |
| 4 | TR pop | Hadi Bakalım — Sezen Aksu | UNMEASURED (2502) | Albüm: Pop (1689) |
| 5 | TR pop | Yaparım Bilirsin — Kenan Doğulu | iTunes: Pop (15) | iTunes: Pop (27) |
| 6 | TR pop | Araba — Mustafa Sandal | iTunes: Pop (173) | iTunes: Pop (46) |
| 7 | TR pop | Aşkın Olayım — Simge | iTunes: Pop (49) | iTunes: Pop (57) |
| 8 | TR pop | Bir Sebebi Var — İzel | UNMEASURED (2502) | Albüm: Pop (1728) |
| 9 | TR pop | Yalnız Kuş — Yalın | UNMEASURED (2502) | Albüm: Turkish Pop (1645) |
| 10 | EDM | Thank You (Not So Bad) — Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | UNMEASURED (2501) | iTunes: Dance (63) |
| 11 | EDM | Levels — Avicii | iTunes: Dance (105) | iTunes: Dance (20) |
| 12 | EDM | One More Time — Daft Punk | iTunes: Dance (169) | iTunes: Dance (48) |
| 13 | EDM | Strobe — deadmau5 | iTunes: Electronic (17) | iTunes: Electronic (15) |
| 14 | EDM | Animals — Martin Garrix | iTunes: Dance (16) | iTunes: Dance (20) |
| 15 | EDM | Adagio for Strings — Tiësto | iTunes: Dance (51) | iTunes: Dance (97) |
| 16 | EDM | Satisfaction — Benny Benassi | iTunes: Dance (94) | iTunes: Dance (19) |
| 17 | EDM | Insomnia — Faithless | iTunes: Dance (12) | iTunes: Dance (14) |
| 18 | EDM | A Moment Apart — ODESZA | iTunes: Electronic (41) | iTunes: Electronic (30) |
| 19 | Rock | Bohemian Rhapsody — Queen | iTunes: Rock (17) | iTunes: Rock (82) |
| 20 | Rock | Creep — Radiohead | UNMEASURED (2501) | Sanatçı: Alternative (1709) |
| 21 | Rock | Smells Like Teen Spirit — Nirvana | iTunes: Rock (21) | iTunes: Rock (23) |
| 22 | Rock | Black Dog — Led Zeppelin | iTunes: Rock (65) | iTunes: Rock (50) |
| 23 | Rock | Dream On — Aerosmith | iTunes: Hard Rock (89) | iTunes: Hard Rock (12) |
| 24 | Rock | Paint It Black — The Rolling Stones | iTunes: Rock (150) | iTunes: Rock (127) |
| 25 | Rock | Everlong — Foo Fighters | iTunes: Rock (18) | iTunes: Rock (16) |
| 26 | Rock | Du Hast — Rammstein | iTunes: Metal (56) | iTunes: Metal (356) |
| 27 | Klasik | Clair de lune — Claude Debussy | UNMEASURED (3825) | Sanatçı: Classical (1712) |
| 28 | Klasik | The Four Seasons: Spring — Antonio Vivaldi | UNMEASURED (2501) | Sanatçı: Classical (2326) |
| 29 | Klasik | The Blue Danube — Johann Strauss II | iTunes: Classical (152) | iTunes: Classical (21) |
| 30 | Klasik | Für Elise — Ludwig van Beethoven | iTunes: Instrumental (14) | iTunes: Instrumental (21) |
| 31 | Klasik | Gymnopédie No. 1 — Erik Satie | iTunes: Alternative (41) | iTunes: Alternative (66) |
| 32 | Klasik | Pavane, Op. 50 — Gabriel Fauré | UNMEASURED (2502) | UNMEASURED (2153) |
| 33 | Klasik | Boléro — Maurice Ravel | iTunes: Classical (82) | Sanatçı: Classical (2116) |
| 34 | Klasik | Spiegel im Spiegel — Arvo Pärt | UNMEASURED (2501) | UNMEASURED (2161) |
| 35 | Hip-hop | Lose Yourself — Eminem | iTunes: Soundtrack (15) | iTunes: Soundtrack (16) |
| 36 | Hip-hop | Juicy — The Notorious B.I.G. | iTunes: Hip-Hop/Rap (18) | iTunes: Hip-Hop/Rap (67) |
| 37 | Hip-hop | N.Y. State of Mind — Nas | iTunes: Hip-Hop/Rap (46) | iTunes: Hip-Hop/Rap (46) |
| 38 | Hip-hop | HUMBLE. — Kendrick Lamar | iTunes: Hip-Hop/Rap (47) | iTunes: Hip-Hop/Rap (29) |
| 39 | Hip-hop | Ms. Jackson — Outkast | UNMEASURED (2501) | MusicBrainz: hip hop / dirty south / electronic (1326) |
| 40 | Hip-hop | C.R.E.A.M. — Wu-Tang Clan | UNMEASURED (2502) | Albüm: Pop (1686) |
| 41 | Hip-hop | Alright — Kendrick Lamar | iTunes: Hip-Hop/Rap (24) | iTunes: Hip-Hop/Rap (17) |
| 42 | Hip-hop | California Love — 2Pac, Dr. Dre, Roger Troutman | UNMEASURED (2501) | Sanatçı: Hip-Hop/Rap / Gangsta Rap (3322) |
| 43 | Indie | Reptilia — The Strokes | iTunes: Alternative (15) | iTunes: Alternative (31) |
| 44 | Indie | Fluorescent Adolescent — Arctic Monkeys | iTunes: Alternative (74) | iTunes: Alternative (53) |
| 45 | Indie | 1901 — Phoenix | iTunes: Pop (88) | iTunes: Pop (25) |
| 46 | Indie | Skinny Love — Bon Iver | iTunes: Alternative (11) | iTunes: Alternative (40) |
| 47 | Indie | Myth — Beach House | iTunes: Alternative (25) | iTunes: Alternative (18) |
| 48 | Indie | Heartbeats — The Knife | iTunes: Electronic (17) | iTunes: Electronic (15) |
| 49 | Indie | My Girls — Animal Collective | iTunes: Alternative (70) | iTunes: Alternative (86) |
| 50 | Indie | The Less I Know the Better — Tame Impala | MusicBrainz: psychedelic rock / neo-psychedelia / rock (1107) | Sanatçı: Alternative (2142) |
| 51 | Niche | An Ending (Ascent) — Brian Eno | iTunes: Ambient (36) | iTunes: Ambient (17) |
| 52 | Niche | Rhubarb — Aphex Twin | MusicBrainz: ambient / experimental / electronic (1154) | Sanatçı: Electronic (2203) |
| 53 | Niche | Dopesmoker — Sleep | iTunes: Metal (46) | iTunes: Metal (79) |
| 54 | Niche | Storm — Godspeed You! Black Emperor | UNMEASURED (3001) | MusicBrainz: post-rock / experimental / instrumental (2238) |
| 55 | Niche | Shut Up and Dance — DJ Rashad | UNMEASURED (2509) | Sanatçı: Electronic (2229) |
| 56 | Niche | Xtal — Aphex Twin | iTunes: Electronic (18) | iTunes: Electronic (18) |
| 57 | Niche | Djed — Tortoise | iTunes: Alternative (11) | iTunes: Alternative (12) |
| 58 | Niche | The Great Silence — The Caretaker | UNMEASURED (2502) | Albüm: Electronic (2107) |
| 59 | Niche | A I A : Alien Observer — Grouper | UNMEASURED (2501) | Albüm: Alternative (1851) |
| 60 | Niche | Feral Love — Chelsea Wolfe | iTunes: Alternative (12) | iTunes: Alternative (58) |

## Kapılar

- `npm test`: 253/253; 12 sıralı varyant örneği, albüm kimliği, sanatçı ağırlığı, yanlış eşleşme ve sonucu önbelleğe yazma.
- `node qa/genre-ladder-mutants.mjs`: kontrol yeşil, 4/4 mutant davranış assert’inde kırmızı (parantez, albüm, sanatçı, sıra).
- `WTG_QA_RESILIENCE=1 node qa/discovery-headless.mjs`: 14/14. Taban eski yarış ve 5 s sınırı ile 14/14; aday ilk isabetten sonra yeni istek açmama ve 6 s tavanı ile 14/14. Ortak çevrimdışı, önbellek, yeniden dene, yeniden bağlanma, tür kartı ve harita beklentileri korundu. Başsız Chrome `--headless=new --mute-audio`.
- `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış 0. `python3 scripts/generic-veri-tara.py`: 50 dosya, 0 eşleşme. Sass derleyicisinin mevcut eski API uyarısı sürüyor.
- Dist SHA-256: `3f2fa4a24c8de6b38abac3ca95d1370825e1615c82600c7342dd0c8d312411fd`. Kurulum, push, merge veya deploy yok.

---

# 2.15.0 — Parçanın ailesi

**Yerel aday hazır.** Jack’in güncel kabulüne göre radyo çağrısını başsız testte doğrulamak yeterli; canlı Spotify’da gerçek çalma kurulum sonrasında tek tıkla kontrol edilecek. Aşağıdaki örnekler başsız test fikstüründen; gerçek katalog verisi veya Sam Gellaitry için öneri iddiası değildir.

| Bölüm | Kaynak | Örnek | Kapsam |
| --- | --- | --- | --- |
| Aile başlığı ve türler | Mevcut parça türleri + oynatıcının sunduğu sanatçı/parça türleri + `searchGenres` doğrulanmış eşlemesi | House / Leftfield / Future Bass / Deep House / Synth-Pop | Tekrarsız; 4 çip + açılır sayaç. Tür verisi hiç yoksa ikon çizilmez. |
| Benzer parçalar | Tür başına `searchArtists`, sıralı adayların `queryArtistOverview.discography.topTracks` verisi | Track 12.1 · 3:05 | En çok 8; sırada tür eşleşmesi sayısı önde, kaynak sanatçılar hariç. Tıklama `playUri`; rota aynı. |
| Benzer sanatçılar | Tür başına en çok 8 `searchArtists` sonucu | Artist 12, 3 tür aramasında yer alıyor | 6 görünür + kalanlar açılabilir; sanatçı detayı aynı panelde. |
| Albümler | `queryArtistOverview.discography.albums.items[].releases.items[]` | Album 12 | Bir sanatçıdan en çok 2, toplam en çok 4; albüm rotasını açar. |
| Radyo | Spotify masaüstünün «Radyoya git» eylemiyle aynı `inspiredby-mix/v2/seed_to_playlist/{uri}`; dönen Spotify bağlamı `playUri`'ye gider | Fikstür: `spotify:radio:track:0000000000000000000001` | Yerel öneri listesi veya kuyruk üretmez. Spotify hizmeti radyo URI'si veya Spotify playlist URI'si döndürürse o değer değiştirilmeden kullanılır. |

- **Radyo kanıtı:** `src/sources/discovery-extras.ts:187–208` Spotify’ın parça radyosu hizmetinden gelen bağlamı doğrular; `src/app.tsx:1304–1309` bağlamı değiştirmeden `playUri`’ye geçirir. `src/__tests__/track-radio.test.mjs` doğru parça isteğini, tam radyo URI’sini, hizmetin döndürdüğü playlist bağlamını ve hatalı yanıtı sınar. Gerçek fare tıklamasında yakalanan `playUri` argümanı `spotify:radio:track:0000000000000000000001`; ham kayıt `qa/track-family-radio.json`. Canlı Spotify’da URI biçimi ve gerçek çalma ölçülmedi; kurulum sonrası tek tık doğrulaması Jack’te. Kullanıcının çalan müziğine dokunulmadı.
- **Boş/yavaş kaynak:** Etiketi olan parça için sonuç yoksa panel hiç açılmaz, ikon devre dışı kalır. Kaynak arızası yalnız etkilenen bölümü gizler. Panelden önce ikonun yanında yükleme göstergesi görünür; böylece boş modal açılmaz. Başsız dolu fikstürde ilk gösterge **14,8 ms**, sonuçlar **452,1 ms**; aşama bütçeleri toplamı 7,75 s. Canlı ağ süresi ölçülmedi.
- **Kapılar:** `WTG_QA_POINTER=1 WTG_QA_FAMILY=1 node qa/discovery-headless.mjs` → 4/4 senaryo (dolu, sonuçsuz, kısmi kaynak hatası, türsüz); 2.14.0 doğan kırmızı: ikon 0 ≠ 1. `node qa/track-family-mutants.mjs` → dört mutantın dördü beklenen nedenle kırmızı; kontrol derlemesi dist ile bayt-eş. `npm test` 233/233, tipografi T1–T6 ve standart panel state koşusu 4/4. Ek proxy’li panel state koşusunda ilk aday denemesinde B/C zaman aşımına uğradı; tekrar aday 4/4, 2.14 tabanı A1 zaman aşımıyla 3/4. Typecheck/lint/build-local çıkış 0; `generic-veri-tara` 47 dosyada 0. Derlemede mevcut Dart Sass API uyarısı var.
- **Dist SHA-256:** `1ccc8ed99faaf6a3481fe55e3436c579971f0558282e3d3e4e7dfb8f0db6671a`. Kareler: `01-aile-ikonu`, `02-aile-paneli`, `02b-uc-bolum`, `03-aile-bos`. Kurulum, push ve merge yok.

---

# 2.13.0 — Tür başına tek panel kaydı

**Yerel aday doğrulandı.** Aynı türe dönüldüğünde 30 dakika dolmamışsa son sanatçı, ← geçmişi ve kaydırma konumu geri gelir. Kaydı olmayan tür kapalı başlar. Kapatmak kaydı silmez. Popup yeniden çizimi çalmayı yeniden başlatmaz ve eski kart görünür kalmaz.

| Durum | Kim tutuyor | Ne zaman sıfırlanır |
| --- | --- | --- |
| Sanatçı, son 10 geri adımı, kaydırma ve son değişim zamanı | Modül düzeyinde `panelState`; doğrulanmış Spotify tür kimliği, yoksa `term:` önekli normalleştirilmiş tür kimliği. Sonradan kimlik doğrulanırsa geçici kayıt taşınır. | Son seçim/gezinme/kaydırma değişiminin üstünden ≥30 dk geçince, sonraki açılışta; sayfa yenilenince de bellek silinir. Sırf geri yükleme süreyi uzatmaz. |
| Panel görünürlüğü | Yalnız canlı kartın denetleyicisi; DOM görünürlüğü bunun çıktısı | ×, Esc, panel arka perdesi veya kart kapanışı; tür kaydı korunur. |
| Kart sahipliği ve yeniden bağlama | `genreRequestId` + tek canlı kart; işaretli kopya ya da aynı popup içindeki boş içerik yuvası yeniden bağlama hedefidir. | Yeni kart açılınca veya popup kapanınca; eski kart etkisizleştirilir ve kaldırılır. Geçici ayrılma iki ardışık 500 ms örnek boyunca tolere edilir. |
| Çalan satır | Spotify `Player.data` (parça + sanatçı bağlamı + duraklama durumu) | Oynatıcı durumu değişince; panel kapanışı oynatma durumunu değiştirmez. |

`localStorage.setItem('wtg:debug','1')` sonrası `window.__wtgPanel` bir kopya sunar: `{open, genreId, artistId, history}`. Sanatçı üstverisi ve bekleyen istekler çizim verisidir; DOM’dan sanatçı/geçmiş okunmaz. Kaydırma girdisi yalnız scroll olayında kayda işlenir, tekrar çizimde kayıt uygulanır.

| Başsız Chrome, gerçek CDP girişi | 2.12.2 tabanı | 2.13.0 adayı |
| --- | --- | --- |
| A1 · Kartı kapat, aynı türü aç | Panel yok | Sanatçı + ← + aynı kaydırma |
| A2 · Farklı tür, host eski kartı geri takıyor | 2 kart | 1 kart, panel kapalı |
| B/C · Parçaya tıkla, popup içeriğini baştan çiz, eski klonu tak | Panel yok | 1 kart / 1 panel / 1 görünür panel; aynı sanatçı, kaydırma ve çalan satır; 1 oynatma çağrısı |
| TTL · 29:59.999 ve 30:00.000 | İlk sınırda geri yükleme yok | İlk sınırda açık, ikinci sınırda kapalı |

Kareler: [Aynı tür](qa/evidence-2130/01-ayni-tur.png) · [Farklı tür](qa/evidence-2130/02-farkli-tur.png) · [Yeniden çizim ve çalan satır](qa/evidence-2130/03-yeniden-cizim.png) · [Ölçüm](qa/evidence-2130/panel-state.json).

- `WTG_QA_PANEL_STATE=1 node qa/discovery-headless.mjs qa/evidence-2130`: 4/4. Aynı testler 2.12.2 dist’inde 4/4 beklenen kırmızı.
- `node qa/panel-state-mutants.mjs`: 4/4 kırmızı (DOM’u otorite sayma, eski kartı bırakma, TTL’yi kaldırma, istek kimliğini anahtar yapma). Geçmiş ve churn mutantları da 8/8 kırmızı; üç temiz kontrol derlemesi adayla bayt bayt aynı.
- `npm test`: 230/230, atlanan 0. `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış 0 (mevcut Sass legacy API uyarısı). `python3 scripts/generic-veri-tara.py`: 43 dosya, 0 eşleşme.
- Başsız regresyon: 2.12.1 yükleme/yeniden deneme ve kaynak kontrastı 8,02:1; 2.12.2 churn, iptal ve odak; tipografi 696/760 px kartta 0 px taşma ve 36 px satırlar; 26/26 fare/tekerlek eylemi, 19/19 klavye, 7/7 keşif; tür haritası 42/125 eşleşme, çağrı 125→0. Geçmiş ve klavye testleri yeni kapanış sözleşmesine uyarlandı: geçmişin korunması ve ← için ilave Tab durağı da doğrulanıyor.

Aday dist SHA-256: `e1873444d7122ece787230e291f0cfd80dbb032c19e71eaecf56ca8c8c905018`. Ölçüm sessiz başsız Chrome ve sentetik Spotify fikstürüyle yapıldı; canlı Spotify’a dokunulmadı. Kurulum, push ve merge yok.

---

# 2.12.2 — Benzer sanatçı tıklaması popup yeniden çiziminde kaybolmuyor

**Kök neden fikstürde doğrulandı.** 2.12.1 (`6d01671`) `src/app.tsx:1043–1044` asıl karta bağlı `current()` kullanıyordu; `1716` seçimi daha başta yutabiliyor, `1739–1750` gövde gözlemcisi aynı koşulla paneli kapatıyordu. Ayrıca `1478`'deki satır dinleyicisi DOM klonuna taşınmıyordu. Canlı Spotify'da gözlem yapılmadı; React davranışı başsız Chrome fikstüründe `replaceWith(cloneNode(true))` ile canlandırıldı.

| Gerçek CDP tıklaması | 2.12.1 tabanı (çıkış 1) | 2.12.2 adayı (çıkış 0) |
| --- | --- | --- |
| Eski kart ayrıldı, yeni kart takıldı; aynı satıra `isTrusted=true` | Asıl panel gizlendi. Klonda `Midnight Circuit` kaldı; yalnız `101` isteği | Asıl panel açık kaldı. `The Mothers Of Invention` + ←; `101 → 801` |

### Düzeltme ve davranış kanıtı

- `src/app.tsx:1664–1708`: Aynı mantıksal popup kimliğindeki yeni karta (veya yeniden kurulan kart içeriğine) asıl düğümler taşınıyor. Sadece popup kabuğunu izleyen gözlemci düğümleri geri takıyor, **kapatmıyor**. Açık panelde 500 ms örnekleyici ardışık iki yoklukta kapatıyor; tek yokluk ve yeniden takma kapatmıyor. Tadımlık için ayrı eski gövde gözlemcisi paneli kapatmıyor.
- `1735–1745`, `1813–1847`: `data-artist-id` ile panel üzerinde tek dinleyici; satırı klonladıktan sonra da fare çalışıyor. Aynı sanatçıya iki gerçek tıklama, tek yeni istek ve tek geçmiş adımı. Panel canlılığı `open` + `hidden`; eski yanıtlar ayrıca istek iptaliyle eleniyor.
- `1847–1902`: Yeni başlık ve üç iskelet hemen geliyor. Veri isteği reddedilince panelde «Sanatçı bilgisi yüklenemedi · Yeniden dene» görünür; ikinci tıklama aynı sanatçıyı tekrar ister (`101 → 801 → 801`), yeni geçmiş adımı oluşturmaz.
- Gerçek Esc ve × paneli kapatır; Esc sonrasında odak canlı ızgara düğmesine döner. Dar görünümde panelin kendi arka perdesi kapatır; geniş görünümde panel dışındaki popup başlığına tıklamak kapatmaz.
- `1575`: `localStorage.setItem('wtg:debug','1')` ile panel kurulumunda `window.__wtgPanelDebug` sayaçları açılır: `click`, `select`, nedene göre `dismiss`, `refetch`, `render`. Varsayılan kapalı, temiz sayfada global yok.

### Tekrar ve mutantlar

```sh
WTG_QA_PANEL_CHURN=1 node qa/discovery-headless.mjs <çıktı-dizini>
# Taban için ayrıca WTG_QA_CHURN_ONLY=1 WTG_QA_DIST=<2.12.1-dist>
node qa/artist-churn-mutants.mjs
```

Aynı kaynakların temiz kontrol derlemesi aday dist ile bayt bayt aynı. Dört ayrı kaynak mutantı derlendi ve beklenen davranış iddiasında çıkış **1** verdi: eski kart kimliği ve eski gövde gözlemcisi → yeniden çizim sonrası başlık değişmedi; satır başına dinleyici → klon satır çalışmadı; sessiz kapanma → görünür hata/yeniden deneme yok.

Kareler: [Yeniden çizimden sonra, tıklamadan önce](qa/evidence-2122/01-churn-oncesi-tik.png) · [Tıklamadan sonra, ← ile](qa/evidence-2122/02-churn-sonrasi-tik.png) · [Hata ve yeniden deneme](qa/evidence-2122/03-panel-hatasi.png) · [Ham ölçüm](qa/evidence-2122/artist-churn.json).

### Regresyon

- `npm test`: **230/230**, atlanan yok. `npm run typecheck`, `npm run lint`, `npm run build-local`: çıkış **0** (mevcut Sass legacy API uyarısı). `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- 2.12.1 tekrar koşusu: üç iskelet ve `aria-busy`; **8.013,9 ms** sonra hata; reddedilen istek, GraphQL hatası ve geçerli boş sonuç ayrımı; yeniden denemede sanatçı **1→2**, liste **2→2**; kaynak kontrastı **8,02:1**.
- Başsız regresyon: genel keşif **7/7** ve tadımlık, **26/26** fare/tekerlek eylemi, geçmiş **11 ileri / 10 geri**, sanatçı paneli, yan panel, benzer liste genişletme ve uygunluk senaryoları geçti. Tipografi: 696/760 px kartta taşma **0 px**, iki satır türü de **36 px**. Tür eşlemesi: **42/125** eşleşme, **125→0** arama.

Aday dist SHA-256: `e3ab69e9b590726f8d3869e241f67facca35a3884d3345650ec4a7e971280fe8`. Yalnız yerel aday; canlı Spotify'a dokunulmadı, kurulum, push ve merge yok.

---

# 2.12.1 — Sanatçı ızgarası ve kaynak kontrastı

**Yerel aday hazır.** Sanatçı bölümü üç iskeletle açılıyor; hata, zaman aşımı veya boş sonuçta yerinde kalıyor. **Yeniden dene** yalnız sanatçı aramasını tekrar başlatıyor. Kurulum, push ve merge yapılmadı.

## CDP kabulü

Başsız/sessiz Chrome (`--headless=new --mute-audio`), localhost Spotify fikstürü ve gerçek CDP fare olayları kullanıldı. Canlı Spotify penceresine dokunulmadı.

| Senaryo | Gözlenen sonuç |
| --- | --- |
| Açılış | Başlık görünür; `aria-busy="true"`; üç adet 40×40 px daire ve 12 px çubuk. Normal harekette hafif opaklık nabzı, azaltılmış harekette statik. |
| Yanıt yok | 8.016,4 ms sonra «Sanatçılar yüklenemedi» + «Yeniden dene». Bölüm yerinde, 5 topluluk listesi görünür. |
| Arama reddi / GraphQL hata yanıtı | İkisinde de aynı hata satırı ve düğme; boş sonuç olarak gösterilmiyor. |
| Geçerli boş yanıt | «Bu türde sanatçı bulunamadı» + «Yeniden dene». |
| Gerçek düğme tıklaması | Dört durumda da sanatçı istek sayısı **1→2**, liste arama sayısı **2→2**; üç iskelet → sekiz sanatçı. Zaman aşımına uğrayan ilk isteğin geç yanıtı yeni yüklemeyi değiştirmedi. |
| Liste araması reddi | Sekiz sanatçı görünür; liste yok, sanatçı yüklemesi etkilenmedi. Ayrı yavaş senaryoda listenin 6 sn bütçesi korunuyor. |

## Kontrast (WCAG)

Hesap: Chrome `getComputedStyle` rengi gerçek zeminle alfa bileştirildi; bağıl parlaklıklardan kontrast hesaplandı.

| Metin | Boyut | Hesaplanan ön renk | Zemin | Oran |
| --- | ---: | --- | --- | ---: |
| Kaynak (taban) | 11 px | `rgba(255, 255, 255, 0.55)` | `rgb(24, 24, 24)` | 6,08:1 |
| Kaynak (aday) | 11 px | `rgba(255, 255, 255, 0.65)` | `rgb(24, 24, 24)` | **8,02:1** |
| Hata/boş metni | 13 px | `rgba(255, 255, 255, 0.85)` | `rgb(31, 31, 31)` | 12,18:1 |
| Yeniden dene | 12 px | `rgba(255, 255, 255, 0.75)` | `rgb(31, 31, 31)` | 9,75:1 |

Mevcut 20 rolün tipografi kapısı artık tüm ölçülen rollerde 7:1 eşiğini denetliyor; en düşük ölçüm panel bölüm etiketinde **7,59:1**.

## Taban, mutant ve regresyon

Taban commit `18e2d07d1299fc6d0cee7a7fdb572a1912d488a2`, dist SHA-256 `3ece67a99b78f75fc677400d2cd39fc9366e1421a730fd4237778c47bbe1d5fc`. Aynı CDP testi tabanda üç kez beklenen iddiada çıkış **1** verdi: başlık bu fikstürde mevcuttu ama iskelet **0/3**, redden sonra bölüm yok, kaynak **6,08:1**. Aday çıkış **0**.

| İzole mutant | Hedef iddia | Çıkış |
| --- | --- | ---: |
| İskelet kaldırıldı | Üç görünür 40/40/12 hücre | 1 |
| Hata sonrası bölüm silindi | Sanatçı başlığı ve bölümü yerinde | 1 |
| Düğme istek başlatmıyor | Gerçek tıklamadan sonra yeni istek | 1 |
| Kaynak %55 | Kontrast en az 7:1 | 1 |

- `npm test` **230/230**; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check`: **0**. Derlemede mevcut Sass legacy API uyarısı var. `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- Başsız regresyon: genel keşif **7/7**, uygunluk **4/4**, fare/tekerlek **26/26**, panel geçmişi **11 ileri / 10 geri** (900/320 px), tipografi **20 rol**, 696/760 px kartta **0 px** yatay taşma. Dört önceki tipografi mutantı da beklenen iddiada kırmızı.
- Aday dist SHA-256: `23621de4ce5b8b6fc7ae94b82047cf9f101ede000c26814edff0053e979466ec`. İzole kontrol derlemesi bayt bayt aynı.
- Tekrar: `WTG_QA_ARTIST_STATES=1 node qa/discovery-headless.mjs <çıktı-dizini>`; mutantlar: `node qa/artist-states-mutants.mjs`.
- Kareler: [İskelet](qa/evidence-2121/01-iskelet.png) · [Hata ve Yeniden dene](qa/evidence-2121/02-hata-yeniden-dene.png) · [Dolu ızgara](qa/evidence-2121/03-dolu.png). [Ham ölçüm](qa/evidence-2121/artist-states.json).

---

# 2.11.1 — Sanatçı panelinde geri dönüş

**Yerel aday hazır.** Benzer sanatçı aynı panelde açılır; profil yalnız ayrı **Profili aç** eylemiyle açılır. ←, Alt+Sol ve Backspace önceki sanatçıya döner. Son 10 geri adımı panel kapanana kadar saklanır.

![Solda A→B: geri düğmesi odakta. Sağda B→A: Midnight Circuit başlığı odakta, geri düğmesi yok.](qa/evidence-2111/once-sonra.png)

*Kare: 900×800 başsız Chrome’da gerçek fare/klavye ile çizilen panel, iki durum yan yana. Soldaki uzun ad 2.11.0’ın tek satır/üç nokta davranışını korur; tam ad başlığın ipucunda ve panelin erişilebilir etiketinde bulunur.*

## Davranış

| Senaryo | Doğrulanan sonuç |
| --- | --- |
| A → benzer B | Aynı panel DOM öğesi, başlık B, ← görünür, profil rotası yok. |
| ← ile B → A | Son adım tüketilince ← gizli; A başlığı odakta, kaydırma 0. |
| 11 ileri tıklama | Başlangıçla birlikte 12 ayrı sanatçı; tam 10 geri dönüş. En eski A düşer, kalanlar ters sırada. |
| Aynı sanatçıya tekrar tıklama | Gerçek ızgara tıklamasında aynı Spotify kimliği tekrar geçmişe girmez. |
| × → yeniden aç | Eski adımlar gelmez; kapatma odağı açan ızgara düğmesine döndürür. |
| Tab / Alt+Sol / Backspace / Esc | Başlıktan ilk Tab ←; iki geri kısayolu birer adım; Esc kapatır ve odağı açan düğmeye döndürür. |
| Satırın sağ ucu | Chevron yerine sağ bölmesi işaretli panel simgesi; `aria-label` ve `title` aynı: `<sanatçı> panelini aç`. Açıklama İngilizcede de sınandı. |
| 320 px çekmece | A→B→A; başlık ve kapatma düğmesi çakışmaz. |

## Taban ve mutantlar

2.11.0 kaynak devri `5fac43a0d1b52b0334e525494a6c28d71870d23c`; taban dist SHA-256 `84b9406ef3f159cfd6dae45b9f1771e6778eea1c2d9af3b8c914a32b1481ee81`. Aynı yeni başsız test tabanda A→B’ye ulaştı ve «Geçmişli gezinmede geri düğmesi var» kontrolünde **çıkış 1** verdi. Aday **çıkış 0**.

`node qa/artist-history-mutants.mjs`: temiz kopya bayt bayt aynı ve yeşil. Her hata ayrı kaynak kopyasında derlendi; derleme başarılı, davranış testi belirtilen iddiada kırmızı.

| Mutant | Hedef kontrol | Çıkış |
| --- | --- | ---: |
| ← hep gizli | Geçmişli gezinmede geri düğmesi var | 1 |
| Sınırsız yığın | Geçmiş en çok 10 geri adımı tutar | 1 |
| Ardışık aynı sanatçı | Aynı sanatçı art arda geçmişe eklenmez | 1 |
| Kapanışta geçmiş korunur | × ile kapanıp açılınca geçmiş boş | 1 |

## Regresyon ve teslim

- `npm test`: **230/230**. İlgili İngilizce erişilebilir etiket beklentisi yeni sözleşmeye uyarlandı; ayrıca `title` eşitliği kontrol edildi. Satır metni, sıra, panel kimliği, odak ve rota kontrolleri korundu.
- `npm run typecheck`, `npm run lint`, `npm run build-local`: **0**. Mevcut Sass legacy API uyarısı sürüyor. `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- 2.11.0 tipografi ve seçili ızgara testleri yeşil; 696 ve 760 px kartlarda yatay taşma **0 px**, parça ve benzer satırları **36 px**. Tipografi mutantları 4/4, yan panel 5/5, fare 3/3, tür eşleme 3/3 beklenen yerde kırmızı.
- Başsız regresyon: 26/26 fare/tekerlek; 7/7 genel senaryo ve tadımlık; sanatçı paneli, yan panel, benzerleri genişletme, dört relevance senaryosu ve 125 türde eşleme (42 eşleşme; 125 soğuk → 0 sıcak çağrı) geçti.
- Eski `WTG_QA_RELATED=1` yerleşim kontrolü **hem 2.11.0 tabanında hem adayda** aynı iddiada kırmızı: iki sütun döneminden `4px 12px` gap bekliyor, tek sütunlu panel `4px` veriyor. Dört eski mutant aracı da iki uçta aynı yerde duruyor: `artist-panel-mutants` (`multi-panel` deseni), `related-disclosure-mutants` (`no-scroll-into-view` deseni), `discovery-layout-mutants` (kaydırma deseni), `discovery-mutants` (`related-name` filtresi hedef testi seçmiyor). Bu kapılar geçer sayılmadı ve değiştirilmedi.
- Aday dist SHA-256: `3ece67a99b78f75fc677400d2cd39fc9366e1421a730fd4237778c47bbe1d5fc`. İzole kopyadan yeniden derleme bayt bayt aynı.
- Ölçüm ortamı: localhost sentetik Spotify fikstürü ve `--headless=new --mute-audio` Chrome; canlı Spotify ölçümü, kurulum, push, merge yok.

Yeniden koşu: `WTG_QA_PANEL_HISTORY=1 node qa/discovery-headless.mjs <çıktı-dizini>` (taban kırmızısı için `WTG_QA_DIST=<2.11.0 dist>` ekleyin).

---

# 2.14.0 — Tür bilgisi kesintide kaybolmaz

**Yerel aday:** 14/14 başsız kabul, 4/4 mutant beklenen davranışta kırmızı. Canlı Spotify, kurulum, push, merge ve dağıtım yapılmadı.

| Durum | Kaynak | Kullanıcı ne görür |
| --- | --- | --- |
| A · Kayıt var, servisler yanıt vermiyor | `wtg:genre-cache:v1`, yoksa önceki pozitif önbellek | Tür anında görünür ve kalır; güncelleme etiketi veya hata yok. |
| B · Kayıt yok, bağlantı yok, eşleme var | Oynatıcıdan gelen tür veya yerel parça eşlemesi + gömülü sözlük | Tür ve açıklama aynı satırda; örnek «Deeper Soul · Flamingo Pier» → Disco. |
| C · Kayıt ve eşleme yok, ağ kapalı/sonuçsuz | Yerel kontrol ve varsa iki aşamalı arama | «Tür aranıyor…»; 8. saniyede «Tür bulunamadı · Tekrar dene», kırmızı çerçeve yok. |
| D · Kullanıcı yeniden dener | Yeni iki aşamalı arama | İlk eşleşen tür gerçek kaynak rozetiyle görünür. |
| E · Kayıt 31 günlük | Bayat kayıt → canlı eşleşme | İlk kare House, sessizce Downtempo olur ve yeni değer yazılır. |
| Kart açıklaması, çevrimdışı/servis yok | Kayıt + 250/250 Türkçe tek satır | Açıklama hemen kalır; yoksa türün yerel kısa açıklaması. |
| Spotify tür sayfası eşlemesi hata veriyor | Doğrulanmış map kaydı veya ağ | Eski doğrulanmış bağlantı kalır; hiç yoksa yalnız tür sayfası düğmesi yoktur, hata kutusu yok. |

2.21.1 ile güncel parça sözleşmesi: hızlı arama ≤2,5 sn, arka plan merdiveni başlangıçtan ≤6 sn, kesin sonuç yoksa hata 8 sn sonra. O ana kadar «Tür aranıyor…» görünür. İlk isabet sonraki basamakları açmaz; mevcut kaynak hız sınırları korunur ve ilk iTunes denemesi başarısızsa bütçe içinde 800 ms arayla tekrar denenebilir. Kartta açıklama için toplam 5 sn ve kaynak denemesi başına 3 sn; kaynaklar açıklama, ilgili türler ve sanatçı gibi farklı alanları beslediğinden kısa zenginleştirme penceresinde birleştirilir. Spotify map'inde sıcak kayıtta yeniden istek atılmaz, süresi dolmuş pozitif kayıt sessizce doğrulanır. Çevrimiçi olunca açık kart ve çalan parça kendiliğinden kontrol edilir. Eski kayıt yaşı nedeniyle silinmez; parça kaydı 2.000 girişle sınırlıdır.

Sözlük: depodaki `src/data/genres.json` temel alındı (ayrı `hapbilgi/oneliners.txt` bu klonda yok); 60 kaynak-etiketi gerçek açıklamayla değiştirildi. Bir tür sözlüğü, metadata veya güvenilir bir eşleme yokken bilinmeyen bir parçanın türünü tahmin etmez. Deeper Soul eşlemesi [Soundway'in kendi albüm kaydındaki](https://soundwayrecords.com/release/219892-flamingo-pier-flamingo-pier) disco sınıflandırmasını kullanır.

## Sayaçlar

`localStorage.setItem('wtg:diag', '1')` etkinleştirir; `JSON.parse(localStorage.getItem('wtg:diag:v1') ?? '{}')` okur. Birimler `{ok, fail, lastErr}`; geçerli ama eşleşmesiz yanıt `ok`, kazanan nedeniyle yapılan iptal sayaç dışı. `lastErr` son hata kodudur; sonraki başarı onu silmez. Parça adı, URL ve ham hata mesajı yazılmaz. Aşağıdakiler canlı kurulum verisi değil, başsız fikstür ölçümüdür.

| Senaryo | Discogs | MusicBrainz | Apple Music | Kart / Spotify |
| --- | --- | --- | --- | --- |
| Çevrimdışı, sözlükte var/yok | — | — | — | —; parça çağrısı 0 |
| Cache dolu, DNS hatası | 0/2/network | 0/2/network | 0/2/network | — |
| Gerçek tıklama ile kurtarma | 0/1/network | 0/1/network | 1/0/— | — |
| İlk başarılı kaynak, diğerleri asılı | iptal | iptal | 1/0/— | — |
| Tüm kaynaklar asılı | 0/2/timeout | 0/2/timeout | 0/2/timeout | 6 iptal; sonrasında yeni parça isteği yok |
| Kart kaynakları hata, Spotify 2. denemede başarılı | — | — | — | Wikipedia, Wikidata, Musicalyst ve MusicBrainz (card) her biri 0/2/network; Spotify 1/1/network |
| Spotify iki denemede de hata | — | — | — | Spotify 0/2/network; kayıt yoksa düğme yok |

## Tekrar üretim

- `WTG_QA_RESILIENCE=1 node qa/discovery-headless.mjs <çıktı>` — 14/14 aday. Orijinal alt çubuk matrisi 2.13.0 dist'inde 9/9 kırmızı; kartın beş ek senaryosu kart değişikliğinden önce 5/5 kırmızı. `node qa/genre-resilience-mutants.mjs` — kontrol derlemesi dist ile birebir, dört mutant hedef testte kırmızı.
- `npm test` **230/230** (atlanan 0); `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` başarılı. Sass derleyicisinin mevcut legacy API uyarısı sürüyor. `python3 scripts/generic-veri-tara.py` **44 dosyada 0 eşleşme**. Pop rock artık açıklamalı pozitif örnek; sözlük dışı negatif kontrol korundu.
- Başsız kart/panel: 26 fare/tekerlek eylemi; panel durumu ve kaydırma/TTL 4/4; yeniden çizim, seçim ve panelden yeniden deneme geçti. Spotify eşleme: 125 sentetik tür, 42 doğrulanmış rota, 125 soğuk → 0 sıcak istek.
- `dist/whatsThatGenre-plus.js` — SHA-256 `43bb8b009aca53475154c5f597d7e90e6ee7b00e1ba828e6b6d734133b1bc9be`, 158.837 bayt.

---

# 2.16.1 — Parçanın ailesinde sanatçı başına en fazla bir parça

**F1 düzeltildi.** Bu bölüm, 2.15.0 raporundaki «kaynak sanatçılar hariç» parça kuralının yerine geçer. Taban `7aa38af`.

| Bölüm | Kural | Taban → aday kanıtı |
| --- | --- | --- |
| Benzer parçalar | Sanatçı kimliği başına en fazla bir uygun parça. En çok 8 satır; eksik satırlar tekrarla doldurulmaz. | **F1-a:** 2 sanatçı × 5 üst parça → **8 → 2 satır**, tekrar **6 → 0**. Aday: `Track 12.1`, `Track 13.1`. |
| Benzer parçalar / kaynak sanatçı | Kaynak sanatçıya kota veya öncelik ayrılmaz; ortak skora göre yarışır. Çalan parça ve yinelenen parça URI’leri gösterilmez. | **F1-b:** arama sırası `12, 9, 13`; kaynak sanatçının uygun parçası **0 → 1**. Çalan `9.1` atlandı; panel sırası `12.1, 9.2, 13.1`. |
| Benzer sanatçılar | Kaynak sanatçı kendisine benzer öneri sayılmaz. | **F1-c:** `Artist 9` **0 → 0**; `Artist 12`, `Artist 13` kalır. |
| Albümler | Kaynak sanatçının kendi diskografisi önerilmez. | **F1-c:** `Album 9` **0 → 0**; `Album 12`, `Album 13` kalır. |
| Benzer parçalar / geniş korpus | 8 uygun sanatçı bulunursa 8 farklı sanatçıdan 8 parça. | **F1-d:** **8 → 8 satır**, **8 → 8 farklı sanatçı**. |

Tür eşleşmesi sayısı ve en iyi arama sırası skoru belirler; kaynak kimliği bu hesabı değiştirmez. Parça ve albüm adaylarının ilk sekizi ayrı alınır ve ortak sanatçı ayrıntıları bir kez istenir; kaynağın parça adaylığı albüm havuzunu daraltmaz.

**Kanıt:** Başsız Chrome `--headless=new --mute-audio`, gerçek CDP fare tıklaması, sentetik Spotify köprüsü. [İki satırlık aile paneli](.scratch/family-2161/family/04-aile-dar-iki-parca.png). Taban logları `base-narrow.log` ve `base-seed.log`: iki hedef iddia da düzeltmeden önce beklenen nedenle kırmızı. Üç kaynak testi de taban kaynağıyla sınandı: F1-a ve F1-b kırmızı, F1-c yeşil; adayda 3/3 yeşil.

**Mutantlar:** `node qa/track-family-mutants.mjs` — sayaçsız (8 satır), kaynak sanatçı yeniden dışlanmış (0 kaynak parçası), 8’e tekrar doldurma, sanatçı filtresi yok, albüm filtresi yok: **5/5 hedef iddiada kırmızı**. Önceki dört aile mutantı da kırmızı; dört kontrol yeşil ve kontrol derlemeleri aday dist ile bayt-eş.

**Regresyon:** `npm test` **236/236**, 0 atlama; `npm run typecheck`, `npm run lint`, `npm run build-local`, `git diff --check` başarılı. `python3 scripts/generic-veri-tara.py`: **48 dosya / 0 eşleşme**. Aile QA **7/7**, dayanıklılık QA **14/14**, panel durumu **4/4**, tipografi ve churn yeşil. Önceki bağımsız düzenekle 2.14/2.15 **22/22**; radyo fikstüründe hizmetin döndürdüğü `spotify:radio:track:<id>` bağlamı aynen `playUri`’ye gitti.

Yeniden üretim: `WTG_QA_POINTER=1 WTG_QA_FAMILY=1 node qa/discovery-headless.mjs .scratch/family-2161/family`. Tek senaryo için `WTG_FAMILY_CASE=narrow|seed|seedfilters|full` seçeneklerinden biri; taban için `WTG_QA_DIST=.scratch/family-2161/backup/whatsThatGenre-plus.js`. Ölçüm ve loglar `.scratch/family-2161/` altında.

**Dist:** `dist/whatsThatGenre-plus.js` — 171.302 bayt; SHA-256 `079f207026277e25dd31dc66a5fa2a187b932b89db7c94940f29fd684f6a07a6`. Yerel teslim; kurulum, canlı Spotify testi, push ve merge yapılmadı.

---

# 2.20.0 — Deezer tür sağlayıcısı


**Matador · ARY: «Tür bulunamadı» → Pop · Albüm · Deezer.** Taban: `dbb9823` (2.19.0).

iTunes şarkı → Deezer şarkı/albüm → MusicBrainz → Discogs → albüm/sanatçı. Deezer, eşleşmede normalleştirilmiş başlık ve birinci sanatçıyı doğrular; albüm ve süre bilgisi varsa kayıt seçiminde kullanılır. Sanatçı son çare basamağı birinci sanatçının tekil profilindeki ilk üç albümden en fazla iki farklı tür alır. Bu tahmin önceden bulunan parça/albüm sonucunu ezmez.

Deezer ağ çağrıları sabit API adreslerine Cosmos üzerinden gider; Cosmos yoksa fetch, ulaşım hatasında normal son-çare görünümü. [Spicetify belgesi](https://spicetify.app/docs/development/api-wrapper/methods/cosmos-async) harici adresler için risk uyarısı yapıyor; [güncel sarmalayıcı](https://raw.githubusercontent.com/spicetify/cli/main/src/jsHelper/spicetifyWrapper/platform.js) harici adresleri kendi CORS vekiline yönlendiriyor ve Spotify Authorization başlığını harici isteklerde eklemiyor. Yerel Spotify/Spicetify sürümünün canlı oturum yolu denenmedi.

Canlı, kimliksiz HTTP kanıtı: [Deezer arama](https://api.deezer.com/search?q=Matador%20ARY) doğru ARY kaydını gösterdi; [971361821](https://api.deezer.com/album/971361821) `genres.data` içinde `132 / Pop` döndürdü. Doğrudan API yanıtında `Access-Control-Allow-Origin` yoktu. [Spicetify vekili](https://cors-proxy.spicetify.app/https://api.deezer.com/album/971361821) aynı türü `132 / Поп музика` olarak döndürdü, Spotify origin için OPTIONS `204` verdi. Bölgeye göre değişen bu tek etiket sabit Deezer tür kimliğiyle Pop olarak gösterilir.

Ağsız başsız kanıt: [taban](qa/evidence-220/matador-baseline.png), [aday](qa/evidence-220/matador-candidate.png), [CORS](qa/evidence-220/matador-cors.png). Aynı aday testi tabanda Pop beklentisinde kırmızı; adayda iki Cosmos çağrısıyla geçer. Cosmos olmayan CORS durumunda hata kutusu ve yakalanmamış hata 0; «Tür bulunamadı · Tekrar dene» görünür. Bunlar gerçek Spotify oturumu değil, derlenmiş eklentinin başsız Chrome içinde ağsız testleridir.

Kapılar: `npm test` **271/271**, atlanan 0; `typecheck`, `lint`, `build-local` ve `git diff --check` başarılı. `generic-veri-tara`: 54 dosyada 0 eşleşme. Başsız 2.14 dayanıklılık 14/14; 2.18 Thank You → Dance · iTunes; 2.19 Modjo/Thank You çekirdek senaryoları yeşil. `node qa/deezer-mutants.mjs` dört kabul mutantını, 2.14 ve 2.18 mutant düzenekleri dörder regresyon mutantını hedef iddiada kırmızıya çevirdi. Sass’ın mevcut legacy API derleme uyarısı sürüyor.

Dist SHA-256: `915ccbb991bd620b15394b00459c3af570fdae289747a0a31e2293a9b130c86d`. Kurulum, uygulama yeniden başlatma, push/merge yok.

## Canlı kapsam — önce / sonra


Aynı 60 parça ve 20 zorluk örneği, önbelleksiz ve kimliksiz HTTPS GET ile gerçek merdivenden geçirildi. Yeni 20’nin ilk üçü karttaki örnekler, diğer 17’si bu çalışma için önceden seçilmiş benzer zorluk örnekleridir; bunların tamamının önceden kullanıcıda eksik olduğu iddia edilmez. Özellikle Thank You ve Modjo tabanda iTunes ile bulundu. Süre duvar saati, canlı Node HTTP üzerinden; Cosmos ve Spotify renderer gecikmesi dahil değil. Kapsam koşusu son Pop yerelleştirmesi değişikliğinden önce yüklendi; bu değişiklik arama ve eşleşmeyi değiştirmiyor, doğrudan Deezer çıktısındaki Pop etiketi zaten kanonik. Ayrı vekil kanıtı yukarıda.

`ENGELLİ` karşılığı: tür dönmedi ve isteklerin birinde ağ/HTTP hatası, bekleme veya süre sınırı kaydı var; kesin katalog yokluğu değil. Bütün satırlarda gerçek çağrı ve süre var. Ham kayıtlar: [60](qa/evidence-220/coverage-60.jsonl), [20](qa/evidence-220/coverage-20.jsonl).

### Eski 60

| Ölçüt | Taban | Aday |
| --- | ---: | ---: |
| Bulunan | 58/60 (%96,7) | 59/60 (%98,3) |
| Sağlayıcı engeli/zaman aşımıyla sonuçsuz | 2 | 1 |
| Doğrulanmış sonuçsuz | 0 | 0 |
| Albüm | 7 | 4 |
| Albüm · Deezer | 0 | 9 |
| Sanatçı | 9 | 4 |
| iTunes | 42 | 42 |
| Medyan süre (ms) | 70 | 52.5 |

| # | Parça · sanatçı | Taban kaynak / sonuç | Taban ms | Aday kaynak / sonuç | Aday ms | Aday tür | 2.21.1 ms |
| ---: | --- | --- | ---: | --- | ---: | --- | ---: |
| 1 | Şımarık · Tarkan | iTunes | 176 | iTunes | 15 | Turkish Pop | 116 |
| 2 | Kuzu Kuzu · Tarkan | iTunes | 12 | iTunes | 12 | Turkish Pop | 97 |
| 3 | Gülümse · Sezen Aksu | iTunes | 48 | iTunes | 65 | Pop | 166 |
| 4 | Hadi Bakalım · Sezen Aksu | Albüm | 1702 | Albüm · Deezer | 905 | Pop | 896 |
| 5 | Yaparım Bilirsin · Kenan Doğulu | iTunes | 30 | iTunes | 136 | Pop | 34 |
| 6 | Araba · Mustafa Sandal | iTunes | 170 | iTunes | 23 | Pop | 44 |
| 7 | Aşkın Olayım · Simge | iTunes | 26 | iTunes | 24 | Pop | 72 |
| 8 | Bir Sebebi Var · İzel | Albüm | 1950 | Albüm | 2602 | Pop | 2742 |
| 9 | Yalnız Kuş · Yalın | Albüm | 1648 | Albüm | 2534 | Turkish Pop | 2285 |
| 10 | Thank You (Not So Bad) · Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | iTunes | 15 | iTunes | 24 | Dance | 16 |
| 11 | Levels · Avicii | iTunes | 12 | iTunes | 17 | Dance | 13 |
| 12 | One More Time · Daft Punk | iTunes | 50 | iTunes | 14 | Dance | 15 |
| 13 | Strobe · deadmau5 | iTunes | 71 | iTunes | 168 | Electronic | 77 |
| 14 | Animals · Martin Garrix | iTunes | 20 | iTunes | 27 | Dance | 46 |
| 15 | Adagio for Strings · Tiësto | iTunes | 51 | iTunes | 46 | Dance | 86 |
| 16 | Satisfaction · Benny Benassi | iTunes | 69 | iTunes | 48 | Dance | 29 |
| 17 | Insomnia · Faithless | iTunes | 99 | iTunes | 16 | Dance | 91 |
| 18 | A Moment Apart · ODESZA | iTunes | 51 | iTunes | 17 | Electronic | 11 |
| 19 | Bohemian Rhapsody · Queen | iTunes | 172 | iTunes | 23 | Rock | 15 |
| 20 | Creep · Radiohead | Sanatçı | 2108 | Albüm · Deezer | 889 | Alternatif | 1012 |
| 21 | Smells Like Teen Spirit · Nirvana | iTunes | 42 | iTunes | 70 | Rock | 24 |
| 22 | Black Dog · Led Zeppelin | iTunes | 13 | iTunes | 81 | Rock | 70 |
| 23 | Dream On · Aerosmith | iTunes | 75 | iTunes | 12 | Hard Rock | 131 |
| 24 | Paint It Black · The Rolling Stones | iTunes | 36 | iTunes | 21 | Rock | 30 |
| 25 | Everlong · Foo Fighters | iTunes | 27 | iTunes | 12 | Rock | 205 |
| 26 | Du Hast · Rammstein | iTunes | 111 | iTunes | 102 | Metal | 129 |
| 27 | Clair de lune · Claude Debussy | Sanatçı | 2241 | Albüm · Deezer | 747 | Pop | 806 |
| 28 | The Four Seasons: Spring · Antonio Vivaldi | Sanatçı | 1694 | Sanatçı | 2781 | Classical | 2285 |
| 29 | The Blue Danube · Johann Strauss II | iTunes | 50 | iTunes | 16 | Classical | 107 |
| 30 | Für Elise · Ludwig van Beethoven | iTunes | 57 | iTunes | 14 | Instrumental | 89 |
| 31 | Gymnopédie No. 1 · Erik Satie | iTunes | 129 | iTunes | 23 | Alternative | 249 |
| 32 | Pavane, Op. 50 · Gabriel Fauré | ENGELLİ | 2123 | ENGELLİ | 3368 | — | 3303 |
| 33 | Boléro · Maurice Ravel | Sanatçı | 1607 | Albüm · Deezer | 871 | Klasik | 939 |
| 34 | Spiegel im Spiegel · Arvo Pärt | ENGELLİ | 2125 | Albüm · Deezer | 633 | Klasik | 806 |
| 35 | Lose Yourself · Eminem | iTunes | 31 | iTunes | 83 | Soundtrack | 45 |
| 36 | Juicy · The Notorious B.I.G. | iTunes | 106 | iTunes | 16 | Hip-Hop/Rap | 16 |
| 37 | N.Y. State of Mind · Nas | iTunes | 20 | iTunes | 32 | Hip-Hop/Rap | 14 |
| 38 | HUMBLE. · Kendrick Lamar | iTunes | 53 | iTunes | 166 | Hip-Hop/Rap | 87 |
| 39 | Ms. Jackson · Outkast | Albüm | 1664 | Albüm · Deezer | 756 | Rap/Hip Hop | 737 |
| 40 | C.R.E.A.M. · Wu-Tang Clan | Albüm | 1712 | Albüm · Deezer | 748 | Rap/Hip Hop, Pop, East Coast | 986 |
| 41 | Alright · Kendrick Lamar | iTunes | 15 | iTunes | 23 | Hip-Hop/Rap | 12 |
| 42 | California Love · 2Pac, Dr. Dre, Roger Troutman | Sanatçı | 3219 | Albüm · Deezer | 710 | Rap/Hip Hop | 1265 |
| 43 | Reptilia · The Strokes | iTunes | 139 | iTunes | 13 | Alternative | 101 |
| 44 | Fluorescent Adolescent · Arctic Monkeys | iTunes | 13 | iTunes | 14 | Alternative | 99 |
| 45 | 1901 · Phoenix | iTunes | 12 | iTunes | 37 | Pop | 16 |
| 46 | Skinny Love · Bon Iver | iTunes | 11 | iTunes | 53 | Alternative | 89 |
| 47 | Myth · Beach House | iTunes | 93 | iTunes | 118 | Alternative | 52 |
| 48 | Heartbeats · The Knife | iTunes | 14 | iTunes | 12 | Electronic | 67 |
| 49 | My Girls · Animal Collective | iTunes | 152 | iTunes | 22 | Alternative | 112 |
| 50 | The Less I Know the Better · Tame Impala | Sanatçı | 1691 | Albüm · Deezer | 731 | Alternatif | 901 |
| 51 | An Ending (Ascent) · Brian Eno | iTunes | 11 | iTunes | 52 | Ambient | 41 |
| 52 | Rhubarb · Aphex Twin | Sanatçı | 1603 | Sanatçı | 2365 | Electronic | 2015 |
| 53 | Dopesmoker · Sleep | iTunes | 37 | iTunes | 61 | Metal | 151 |
| 54 | Storm · Godspeed You! Black Emperor | Sanatçı | 1684 | Sanatçı | 2191 | Alternative | 4478† |
| 55 | Shut Up and Dance · DJ Rashad | Sanatçı | 1711 | Sanatçı | 2263 | Electronic | 2212 |
| 56 | Xtal · Aphex Twin | iTunes | 13 | iTunes | 62 | Electronic | 109 |
| 57 | Djed · Tortoise | iTunes | 11 | iTunes | 17 | Alternative | 16 |
| 58 | The Great Silence · The Caretaker | Albüm | 1632 | Albüm | 2566 | Electronic | 2488 |
| 59 | A I A : Alien Observer · Grouper | Albüm | 1650 | Albüm | 2413 | Alternative | 2172 |
| 60 | Feral Love · Chelsea Wolfe | iTunes | 22 | iTunes | 12 | Alternative | 12 |

### Yeni 20

| Ölçüt | Taban | Aday |
| --- | ---: | ---: |
| Bulunan | 15/20 (%75,0) | 17/20 (%85,0) |
| Sağlayıcı engeli/zaman aşımıyla sonuçsuz | 5 | 3 |
| Doğrulanmış sonuçsuz | 0 | 0 |
| Albüm | 2 | 2 |
| Albüm · Deezer | 0 | 2 |
| Sanatçı | 1 | 1 |
| iTunes | 12 | 12 |
| Medyan süre (ms) | 591 | 415 |

| # | Parça · sanatçı | Taban kaynak / sonuç | Taban ms | Aday kaynak / sonuç | Aday ms | Aday tür | 2.21.1 ms |
| ---: | --- | --- | ---: | --- | ---: | --- | ---: |
| 1 | Matador · ARY | ENGELLİ | 4929 | Albüm · Deezer | 624 | Pop | 758 |
| 2 | Thank You (Not So Bad) · Dimitri Vegas & Like Mike, Tiësto, Dido, W&W | iTunes | 67 | iTunes | 23 | Dance | 33 |
| 3 | Music Takes You Back · Modjo | iTunes | 283 | iTunes | 84 | Pop | 28 |
| 4 | I.Q. · ARY | ENGELLİ | 2596 | ENGELLİ | 5713 | — | 3533 |
| 5 | Childhood Dreams · ARY | iTunes | 704 | iTunes | 13 | Pop | 37 |
| 6 | Higher · ARY | ENGELLİ | 2042 | Albüm · Deezer | 1983 | Pop | 971 |
| 7 | Hunger · ARY | ENGELLİ | 4362 | ENGELLİ | 3236 | — | 3015 |
| 8 | As the Years Go By · ARY | ENGELLİ | 3036 | ENGELLİ | 5272 | — | 3014 |
| 9 | My Awe Sustains · ARY | iTunes | 231 | iTunes | 31 | Pop | 63 |
| 10 | Angel · ARY | Albüm | 1672 | Albüm | 5053 | Pop | 2612 |
| 11 | On Vos · Delroy Edwards | Albüm | 3638 | Albüm | 2141 | Electronic | 2044 |
| 12 | Love Cry · Four Tet | iTunes | 42 | iTunes | 404 | Electronic | 95 |
| 13 | 9 Samurai · Kode9 & The Spaceape | iTunes | 651 | iTunes | 78 | Electronic | 97 |
| 14 | Anti War Dub · Digital Mystikz | Sanatçı | 1631 | Sanatçı | 4379 | Electronic | 2342 |
| 15 | Archangel · Burial | iTunes | 316 | iTunes | 16 | Electronic | 70 |
| 16 | In the Morning · Junior Boys | iTunes | 14 | iTunes | 599 | Alternative | 92 |
| 17 | Embody · SebastiAn | iTunes | 381 | iTunes | 45 | Electronic | 12 |
| 18 | Aulos · Vladimir Cauchemar | iTunes | 13 | iTunes | 426 | Electronic | 168 |
| 19 | Feeling For You · Cassius | iTunes | 531 | iTunes | 22 | Electronic | 24 |
| 20 | Gym Tonic · Bob Sinclar | iTunes | 39 | iTunes | 401 | Dance | 166 |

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

---

# A1–A5 düzeltme turu — yerel aday

**Hüküm: Jack’in güncel kabulüne göre yerel kapı geçti.** P0 5/5; P1 4/5 (%80); P2 3/3. Denetim tabanı `0cc294f` (`Keep artist panel open when selecting a related artist`); ikinci koşu tabanı `4b73dd6`. Kurulum, push, merge, deploy veya canlı Spotify etkileşimi yapılmadı. A2’nin tarihsel 23/120 ölçümü ile yeni 56/120 → 119/120 karşılaştırması farklı koşulardır; yalnız yeni çift aynı fikstürü kullanır.

| Bulgu | Öncelik | Durum | Kanıt kaynağı | Kırmızı → yeşil kanıt / takip işi |
|---|---|---|---|---|
| **Komşu motoru** — tür adı sanatçı aramasıydı | P0 | KAPALI | fikstür | Sıra: Spotify → Deezer → albüm/label → oylu ince stil → oylu geniş tür. `Spotify related precedes Deezer and never searches for a genre as an artist` ve `Deezer related uses an exact seed ID and bridges only unambiguous Spotify names` (`aaa14e2`, kırmızı→yeşil). `recorded Spotify related artist identity and artwork reach the panel ahead of Deezer`: [yayımlanmış kayıt](https://spotify.checkleaked.cc/endpoints/artists/artist-related) içinden id/ad/görsel; test yalnız `data.artist` zarfını `artistUnion` olarak uyarlıyor. Canlı Spotify: **UNMEASURED**, kurulum sonrası Jack doğrular. |
| **İnce tür önceliği** — alt çubuk ilk kaba isabette durabiliyor | P0 | KAPALI | fikstür | `a confirmed narrow recording upgrades an already displayed broad Deezer result`: ilk kaba boyamadan sonra doğrulanmış MusicBrainz kaydı `Modal Jazz` ile yükseltiliyor; 2,2 sn sınırı ve parça iptali var. `cbce4a3`. |
| **Sağlayıcı çeşitliliği** — A2'de %84 tek sağlayıcı | P0 | KAPALI | MusicBrainz canlı → fikstür | `real A2 replay reduces Deezer-only chips`: aynı 120 giriş çipiyle 0cc294f kırmızı → aday yeşil. Ana Deezer albüm kaynağı 101/120 → 91/120 parça ve 129/151 (%85,4) → 116/155 (%74,8) çip; MusicBrainz 0 → 15 parça / 24 çip, ayrıca iki bağımsız doğrulama. `independent providers corroborate the same chip without inventing agreement` (`055f467`). A2’nin %84’ü parça oranıdır. Bu, donmuş A2 çiplerine gerçek MusicBrainz kayıtlarıyla iyileştirme tekrarıdır, yeni canlı merdiven dağılımı değildir. 91 parçada en az bir zaman aşımı/servis hatası/kayıt eksikliği vardı; bu yanıtlar için sonuç **UNMEASURED**, mevcut çip korunur. |
| **Yazım normalizasyonu** — 28 yazım | P0 | KAPALI | fikstür | `localized Deezer album genres resolve to canonical labels before caching` ve `saved automatic chips use the same vocabulary as new provider chips`: 7 → 6 ve `[Dans, Dance, turkish, House]` → `[Dance, House]`; otomatik kaynakların ve eski önbelleğin ortak sözlüğü, elle girilen türler değişmez. `0e867a9`. |
| **Panel doluluğu** — 97/120 tohum sanatçıya düşüyordu | P0 | KAPALI | Deezer canlı → fikstür · PROXY (Deezer) | `120-track panel contains at least one non-seed row in >=80% of cases`: aynı fikstür ve modelde **56/120 → 119/120 (%99,2)**, 96/120 eşiği kırmızı→yeşil; 119 vakada tohum dışı parça satırı da var. `an ambiguous Deezer artist name resolves through the exact seed recording`: ad araması tek kimlik vermiyorsa parça, sanatçı, albüm ve süreyi birlikte doğrula; birden çok kimlikte sonuç yok. Boş kalan tek vaka: el10 / Praise You. Gerçek Deezer yanıtları, ürünün panel satırı modelinde yeniden oynatıldı; Spotify URI ve oynatılabilirlik: **UNMEASURED**. |
| Tür çipine klavye erişimi | P1 | KAPALI | fikstür | `WTG_QA_CHIP_KEYBOARD`: Tab odak alamıyor → gerçek Tab ardından Enter ve Space ayrı ayrı House kartını açıyor. Pointer 26/26. `7f87bc4`. |
| Aynı sanatçının parçalarında anlamsal çip tutarsızlığı | P1 | KAPANMADI | kod taraması · UNMEASURED | Yazım düzeltmesi anlamsal farkı kapatmaz. Takip kartı: ortak sanatçı kanıtı ve parça/album istisnaları; 27 çok parçalı sanatçıyla ölç. |
| iTunes 401/403 hızlı merdivende boş tekrar | P1 | KAPALI | fikstür | `an iTunes 403 sends the track to Deezer without retrying refused song requests`: 5 iTunes isteği → 1; iki uçta da Deezer isabeti korunuyor. `7f87bc4`. |
| 850 ms sınırı doğrulanmış Deezer albümünü kesiyor | P1 | KAPALI | fikstür | `a verified Deezer album arriving at 900 ms retains its genre`: `undefined` → Deezer albümü/Pop, aşama 1000 ms. `7f87bc4`. |
| MusicBrainz kayıt aşamasında 503 ve uzun Retry-After | P1 | KAPALI | fikstür | `slow verified MusicBrainz recordings survive beyond the old stage deadline` (`055f467`): 1650 ms artık kesilmiyor. `MusicBrainz recording retries one 503 with a short Retry-After`: başka varyanta atlama → aynı isteği bir kere yineleme. `MusicBrainz does not retry a recording before a long Retry-After`: 3 istek → 1. Mevcut FAST 2500 / LADDER 6000 / TOTAL 8000 sözleşmesi korunuyor. A3’ün daha uzun 7500/8500 bütçe önerisi ayrı bir gecikme/başarı karşılaştırması gerektirir; **UNMEASURED**, uygulanmadı. |
| Rozet ve çalan satırda yeşil sızıntısı | P2 | KAPALI | fikstür | `audit-visual: accent`: yeşil → beyaz metin/kırmızı nokta ve ekolayzer; `once-bar/sonra-bar`, `once-panel/sonra-panel`. Rozet 10 px/17,76:1; boyut/opaklık/renk mutantları 3/3 kırmızı. `7f87bc4`. |
| Zayıf bölüm çizgisi ve fazla yüzey basamakları | P2 | KAPALI | fikstür | `audit-visual: surfaces`: bölüm `#1f1f1f` → `#1e1e1e`, çizgi .08 → .12, panel `#202020` → `#1c1c1c`; `once-kart/sonra-kart`, panel çiftleri. Toplam yüzey basamağı hedefi yeniden sayılmadı. `7f87bc4`. |
| Dikey dolgu, liste aralığı ve sayısal hizalama | P2 | KAPALI | fikstür | `audit-visual: rhythm`: 7/9 → 8/8 px, liste takipçisi ve dinleyici sayısı artık tabular. Kart/panel kareleri; mevcut tipografi 11/16 kapısı yeşil. A1'in ayrı 10/14 etiket reçetesi bu turda uygulanmadı. `7f87bc4`. |
| Musicalyst slug isabeti, tarayıcı sağlık kanaryası, anonim Discogs maliyeti | P3 | KAPANMADI | kod taraması · UNMEASURED | Takip kartı: statik slug listesini yeniden ölç, kanaryayı ürün bağlamına sabitle, anonim Discogs keşif trafiğini durdururken mevcut kaynak sözleşmelerini yeniden doğrula. Deezer proxy ve gövde kota eşlemesi tabanda zaten doğru. |
| Panel kapalıyken kart Esc | P3 | KAPANMADI | kod taraması · UNMEASURED | A4'te kusur olarak sayılmadı; gerçek GenericModal host davranışı fikstürde yok. Takip kartı: izole host doğrulaması. |

Kalan takipler: sanatçı düzeyinde anlamsal çip tutarlılığı (P1), önerilen bütçe artışının ayrı değerlendirmesi, sağlayıcı bakım işleri ve panel kapalıyken host Esc (P3). Bunlar kapanmış veya canlı doğrulanmış sayılmadı.

## Kapı ve tekrar üretim

- `npm test`: **287/287**, 0 atlanan, çıkış 0; `npm run typecheck`, `npm run lint`, `npm run build-local`, `python3 scripts/generic-veri-tara.py`: çıkış 0 (57 dosya, 0 eşleşme). `git diff --check`: 0. Eski davranış güvenlik, kontrast ve panel iddiaları silinmedi; değişen ürün sözleşmeleri için fikstürler güncellendi: renk, gerçek ilişki kaynağı ve albüm komşusunun başka bir sanatçı olması.
- Başsız Chrome/CDP: `WTG_QA_CHIP_KEYBOARD=1`, `WTG_QA_POINTER=1` (26 eylem), `WTG_QA_FAMILY=1` (7), `WTG_QA_FAMILY_ENTRY=1` (6), `WTG_QA_MICRO=1` (3), `WTG_QA_TYPOGRAPHY=1` ve `WTG_QA_SOURCE_BADGE=1`. Bunlar gerçek Spotify hesabı değil; gerçek tuş ve pointer olayları ürün derlemesinde fikstürle yürütüldü.
- `WTG_QA_SEED=1`: bağımsız incelemede `993a38c` üzerinde anında tıklamayla **3/5 geçti**; 3,5 sn beklemeli kontrol **5/5**. Beklemeli sonuç normal akışın geçtiği anlamına gelmez; MusicBrainz kuyruğu çakışması ayrı ürün takibidir.
- Görsel kırmızı→yeşil: `git show 0cc294f:dist/whatsThatGenre-plus.js > .scratch/fix-base.js`; `WTG_QA_DIST=.scratch/fix-base.js WTG_QA_AUDIT_VISUAL=1 WTG_VISUAL_LABEL=once node qa/discovery-headless.mjs qa/fix` → 1/üç iddia kırmızı. `WTG_QA_AUDIT_VISUAL=1 WTG_VISUAL_LABEL=sonra node qa/discovery-headless.mjs qa/fix` → 0/üç iddia yeşil. Altı kare `qa/fix/` altında.

### Yeni çevrimdışı karşılaştırmaları tekrarla

- `mkdir -p .scratch/fix-replay-base .scratch/fix-original`; `git archive 4b73dd6 src | tar -x -C .scratch/fix-replay-base`; `git archive 0cc294f src | tar -x -C .scratch/fix-original`.
- Panel: `node qa/replay-deezer-family.mjs qa/fix/deezer-panel-responses.json .scratch/panel.json <src> gate` — `.scratch/fix-replay-base/src` kırmızı, `src` yeşil. Gerçek sonuçlar `qa/fix/deezer-panel-before.json` ve `qa/fix/deezer-panel-after.json`.
- Çipler: `node qa/measure-chip-sources.mjs qa/fix/deezer-panel-responses.json .scratch/chips.json <src> qa/fix/chip-sources-recorded.json gate` — `.scratch/fix-original/src` kırmızı, `src` yeşil. Sağlayıcı kayıtları ürünün okuduğu alanlara daraltıldı; tam kayıtla özet ve tüm sonuçlar aynı SHA-256 verdi.
