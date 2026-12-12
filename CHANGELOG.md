# Changelog

All notable changes to **What's That Genre? Plus** are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.0.2] - 2026-12-12

- Linux test ortamında kapak menüsü testi düzeltildi; eklentinin davranışı değişmedi.
- Derleme aracındaki cross-spawn bağımlılığı güvenlik yamasıyla güncellendi; bu bağımlılık eklenti dosyasına girmez.

## [3.0.1] - 2026-12-12

### Düzeltmeler

- Yol satırı artık **Tür › Sanatçı › Parça** sırasını gösterir.
- Çalan parçanın sanatçısına ait öneride **Aynı sanatçı** etiketi görünür. Seçili sanatçının solunda bir vurgu çubuğu belirir.
- Klavyeyle açtığınız menüyü kapatınca odak açtığınız düğmeye döner. Enter ve Boşluk her düğmede çalışır.
- «Komşu bulunamadı» yerine «Bu parçaya yakın sonuç bulunamadı» mesajı gösterilir.

## [3.0.0] - 2026-12-12

### Yenilikler

- Rafta **Parçalar | Sanatçılar** seçimi artık görünür; iki liste arasında doğrudan geçebilirsiniz.
- Sanatçıya tıkladığınızda parçası hemen altında açılır. Çalan parçanın sanatçısı artık sanatçı listesinde tekrarlanmaz.
- **Parça radyosunu başlat** ayrı bir düğme oldu; raftaki üç nokta kaldırıldı.
- Parça detayı artık kendiliğinden açılmaz. Yol satırı gezinme geçmişini biriktirmek yerine **Tür › Parça** sırasını gösterir.
- Menüler rafın dışında açılır, böylece seçenekler daha rahat okunur.

## [2.98.0] - 2026-12-11

### Düzeltmeler

- **Kaynak kesintisinde gelen zayıf benzer sanatçı listesi artık 30 gün boyunca tutulmuyor.** O an cevap veremeyen kaynak yüzünden ekrana gelen liste kısa süreli: kaynak düzelir düzelmez yerini doğru listeye bırakıyor.
- **Kesinti sırasında aynı parçayı tekrar tekrar açmak kaynakları istekle boğmuyor.** Kısa süre içinde aynı parçaya dönüldüğünde istek yağmuru olmuyor.
- **Hızlı geçişte iki parçanın bilgisi karışmıyor.** Bir parçadan diğerine hızla geçildiğinde ekranda önceki parçanın türü ya da benzer sanatçıları kalmıyor.

## [2.97.0] - 2026-12-10

### Düzeltmeler

- **İlk açılış yaklaşık 2 saniye daha hızlı.** Sonuç aynı: parçanın türü yine kaynakların ortak kararından geliyor, yalnız bekleme kısalıyor.
- MusicBrainz'e giden istekler arasında en az 1 saniye var; pay bırakıldığı için art arda isteklerde site engeli yemiyoruz.
- **Yarım kalan arama «tür yok» sayılmıyor.** Ağ hatası, iptal ya da yavaş kalan bir kaynak yüzünden cevapsız kalan arama türü kaybettirmiyor; parçaya dönüldüğünde tür yeniden soruluyor.
- Önceki sürümlerin «türü bulunamadı» kayıtları artık dikkate alınmıyor: parçaya dönüldüğünde tür her durumda yeniden soruluyor, satır boş kalmıyor.

## [2.96.0] - 2026-12-10

### Düzeltmeler

- **Ana tür artık kaynakların ortak kararı.** Satırdaki başlık tek bir kaynağın söylediği ilk etiket değil; kaynakların etiketleri aile kovalarına katlanıp oylanıyor ve yalnız tek kaynağın verdiği, başka kanıtla desteklenmeyen bir ad başlık olamıyor. Roosevelt – Moving On artık «Ambient» değil.
- **İlk açılışta yanlış tür bir an bile görünmüyor.** Önceki sürümde kayıtlı tek kaynaklı ad satıra hemen çiziliyor, uzlaşı sonradan gelince ad değişiyordu; artık satır ya doğru adı çiziyor ya hiçbir şey çizmiyor.
- **«İlgili türler» geri geldi.** Synth-pop gibi türlerde alt tür listesi boş kalıyordu; ilgili türler artık gerçekten listeleniyor.
- Yerel dosyalarda tür doğru görünüyor: kimliği (sanatçı tarafından doğrulanmış kaydı) olmayan bir parçada başlık uydurulmuyor.
- Bir kaynak cevap vermezse satır 8 saniye beklemiyor; bekleme 1 saniyeye indi, cevap gelmeyen kaynak satırı kilitlemiyor.
- MusicBrainz'e saniyede en fazla bir istek gidiyor; hızlı geçişlerde site engeli yemiyoruz.
- Türü kesinleşen parça tekrar açıldığında yeniden sorulmaz (anında açılır).
- Geçici kayıtlar temizleniyor: süresi dolmuş anahtarlar diskte birikmiyor.

### Altyapı

- Testler artık her koşuda taze derleme üzerinde çalışıyor (`pretest`); önceki sürümlerde testler depodaki eski derlemeyi ölçebiliyordu.
- CI düzeltmesi: test işi taze derlemeyi kullanıyor, sürüm notları ve test sayısı güncel.

## [2.90.0] - 2026-12-10

### Yeni

- Flyout artık bir öneri zinciri: komşu satırına tıklayınca sağında parça, sanatçı ve tür sütunları açılıyor; üstteki zincir halkaları bir tık geri götürüyor ve dar pencerede en soldaki sütun katlanıyor, zincir kaybolmuyor.
- Sütunlar sadeleşti: 280 px kart, 52 px satır, her sütunda tek birincil düğme (`Çal`, `Tür kartı →`), kalan eylemler tek `…` menüsünde; flyout başlığında kaynak ve gerçek sayım duruyor.
- Panelden kurtulmak kolaylaştı: dışına tıklama flyout'u kapatıyor, `Esc` tek basışta tek katman indiriyor (önce açık modal, sonra sütun, sonra flyout), `Açık tut` paneli sabitliyor; kompakt kapsülden geniş panele geçiş kendiliğinden oluyor (760 px altı flyout + 1 sütun, 1060 px üstü flyout + 2 sütun).
- Her komşu satırı neden önerildiğini söylüyor: `Aynı albüm`, `Ortak ince tür`, `Benzer sanatçı` gibi mikro etiket parçanın yanında; kanıtı olmayan satır etiketsiz kalıyor.
- Tür tanımları Türkçe arayüzde Türkçe geliyor: tanım önce Türkçe sayfadan okunuyor, yalnızca İngilizce bulunabildiğinde yanına `EN` etiketi konuyor.
- TÜR sütununun temsilci sanatçıları çalan parçanın ailesinden seçiliyor: geniş kovanın popüler listesi değil, parçanın komşuları ve sanatçının taşıdığı ince tür kanıtı öne geçiyor — Nujabes çalarken MF DOOM, The Alchemist, J Dilla ve Flying Lotus; Bonobo çalarken Nightmares on Wax, Maribou State, Zero 7 ve Four Tet listeleniyor.
- Geniş sağlayıcı kovalarında (`Electronic`, `Pop`, `Rock`…) `Various Artists` gibi derleme sanatçıları temsilci olarak listelenmiyor; yerine çalan parçayla kanıtı kesişen sanatçılar geliyor.

### Düzeltmeler

- Komşu satırları boş yere «komşu bulunamadı» diyordu; artık parça başına en fazla bir kez soruluyor, yavaş yanıtta ısrar ediliyor, `Yeniden dene` gerçekten yeniden soruyor ve satırsız panel ikinci açılışta tekrar deniyor.
- Türkçe arayüzde tanım İngilizce kalıyordu; Türkçe sayfa bulunamadığında kayıt bayat sayılıp siliniyor ve tanım yeniden Türkçe soruluyor.
- «Bir müzik türü» / «a music genre» gibi hiçbir şey söylemeyen tanım cümleleri artık satıra çıkmıyor; o tür için gerçek bir tanım yoksa tanım satırı hiç çizilmiyor.
- Sütun kapakları 640 px görsel 56 px kutuya sığmıyordu; görseller kutuya tam oturuyor, yüklenene kadar görünen harf yedeği görselin yanında kalmıyor.
- Düğme adları kesiliyordu (`Radyo` yerine yarım kelime) ve kapsül listenin son satırını örtüyordu; düğmeler kendi genişliğini alıyor, liste son satıra kadar kaydırılabiliyor.
- Flyout'ta satıra tıklamak sütunu siliyordu, tür adı yanlışlıkla tür kartını açıyordu; sütunları yalnız `Tür kartı →` büyütüyor, `Esc` kartı değil flyout'u kapatıyor.
- Raf kendi çaldığı parçada kapanıyordu; rafın kendi `Çal`'ı artık paneli kapatmıyor, elle atlama kapatıyor, `Açık tut` sabitse hiç kapanmıyor.
- Sanatçı sütununun başlığı «Geçmişinde» diyordu, oysa liste sanatçının popüler parçaları; başlık «Popüler» oldu ve komşu alt satırındaki ayraç «Moyka · Benzer sanatçı» biçiminde boşluklu yazılıyor.
- Türkçe arayüzde `+N` çipinin ekran okuyucu etiketi İngilizceydi; artık «3 gizli tür».
- `clear cache` kullanıcı verisini de siliyordu: yer imleri ve koleksiyon artık korunuyor.
- MusicBrainz kimliği artık adla doğrulanıyor: kaydın kredisi başka bir sanatçıyı gösteriyorsa kimlik kabul edilmiyor.

### Altyapı

- Testler artık seri koşuyor; altı test dosyası aynı anda altı tarayıcı açıp birbirini düşürdüğü için yeşil kapı güvenilir hâle geldi.
- CI, tür ve biçim kontrollerinin yanında birim testlerini de koşuyor — davranışı bozan değişiklik artık yeşil CI ile geçemiyor.
- Canlı E2E hattı eklendi: erişilebilirlik dökümü ve kare üzerinden PASS/FAIL üreten bir hat.
- MusicBrainz kimliği artık isimle değil kimlikle çözülüyor (sanatçı sayfası → kimlik, doğrulama, ISRC yedeği); yanlış sanatçıya bağlanan satır üretilmiyor, çözülemeyen kimlik gizleniyor.
- Sanatçı kimliği ve MusicBrainz etiketleri 30 gün önbellekte; parça başına en fazla iki istek, ikinci açılışta sıfır istek.
- Önbellek geçiş testleri: testler dolu bir depoyla başlıyor ve bir önceki sürümün yazdığı kaydın bugünkü satırı cevaplamadığını kanıtlıyor.
- Temsilci seçimini üreten mantığın özeti kayıt sürümüne bağlandı: mantık değişip kayıt sürümü artmazsa test kırmızı oluyor.
- Yeni derlemenin, eski derlemenin servis ettiği eksik temsilci listesini artık servis etmediği taban derlemeye karşı koşan bir kontrolle doğrulanıyor.

### Bilinen sorunlar

- Bazı parçalarda başlık türü kaynaklar arasında değişebilir (ör. iTunes'un yanlış etiketi); bir sonraki sürümde kaynak uzlaşısıyla düzeltiliyor.

## [2.60.0] - 2026-12-09

- **Yayın hazırlığı:** ürün kodu değişmedi; sürüm, `README`, `CHANGELOG` ve vitrin kareleri 2.59 flyout'una göre güncellendi.
- Flyout artık **altta**, oynatma çubuğunun hemen üstünde duruyor: **S1 kapsül** (≤240 px) → **S2 360 px** açık panel → **S3 560 px** geniş panel. Tam genişlik bant ve sayfayı aşağı itme kalktı; panelin alt kenarı çubuğun üst kenarından **8 px** yukarıda, sol çapa **16 px**.
- S3 solda **TÜRLER** listesini taşır (176 px kolon, seçili tür `rgba(255,255,255,.06)` + 2 px `#E5484D` şerit); sağda seçili türün tanımı ve beş komşu satırı vardır. 900 px altında tek kolona iner.
- **`Tümünü aç`** flyout'un alt satırından tür kartı modalını açar; flyout açık kalır. Katman sırası ve `Esc` kademesi korunur (modal > `+N` popover > flyout); dışına tıklama flyout'u kapatır.
- Vitrin dört karesi ürünün kendi `dist`'inden, 1280 px / 2× başsız Chromium ile yenilendi: `01-flyout-capsule`, `02-flyout-open`, `03-flyout-wide`, `04-genre-card`; `docs/social-preview.png` yeni S2 karesinden üretildi.
- **Bilinen sapma:** komşu satırları **30 px** (hedef 28); tür listesi satırı 26 px.

## [2.59.0] - 2026-12-09

- Raf, oynatma çubuğunun hemen üstünde açılan **kompakt flyout** oldu: tam genişlik bant ve sayfayı aşağı itme kalktı. Çapa sol 16 px; panelin alt kenarı çubuğun üst kenarından **8 px** yukarıda (`panel.bottom == bar.top − 8`), panel yukarı açılır.
- **S1 kapsül** (≤240 px, 32 px, radius 10): dolu tür hapı · nokta · kenarlı `Komşular` hapı · 10 px · sağlayıcı mikro (`DEEZER`, `ITUNES`) · `⌃`. Kapsül tek tür hapı taşır; kalan türler S3 listesindedir.
- **S2 flyout** (360 × ~292): başlık 17/22 700, iki satır tanım (%60), üç eşit düğme (`Radyo` / `Komşular` / `Keşfet`, 30 px), katalogdan **4 komşu satırı** ve alt `Tümünü aç →`. Eylemler ve komşular gerçek kaynaktan; alan yoksa satır çizilmez.
- **S3 geniş** (560 × 292): S2 sağa büyür, sol kenar sabit. Sol kolon 176 px tür listesi (26 px satır, seçili `rgba(255,255,255,.06)` + 2 px `#E5484D` şerit); sağ kolon seçili türün tanımı + **5 komşu satırı**. Tür seçimi flyout'u kapatmaz. 900 px altında tek kolona iner, detay gizlenir.
- Yoğunluk ölçüleri: satır 30, düğme 30, başlık boşluğu 6, düğme arası 8, bölüm arası 10, iç boşluk 12. Sağda ölü kolon yok (son öğe sağ kenardan 13 px).
- Dışına tıklama flyout'u kapatır; `Esc` kademesi korunur (modal > `+N` popover > flyout). Pin açıkken flyout yeniden açılışta `open` gelir.
- Çubuk yüksekliği değişince (72/64 px) flyout kendini yeniden çapalar (`ResizeObserver`), çubukla kesişme 0.
- Kapsül satırı taşarsa kaynak mikro önce düşer, tür hapı 88 px'te üç noktalanır (`scrollWidth` tabanlı sığma ölçümü).

## [2.58.0] - 2026-12-09

- `Esc` artık katman katman kapanıyor: **modal > `+N` popover > raf**. Tür kartı ya da `+N` listesi açıkken rafın Esc dinleyicisi hiçbir şey yapmaz, olay üstteki katmana kalır — tek basış iki katmanı birden kapatmıyor.
- Modal kapalıyken davranış aynı: `Esc` rafı bir kademe indirir (`deep → open → collapsed`) ve kademeyi `wtg:shelf-state`'e yazar.
- Katman kontrolü `generic-modal` / `[role=dialog]` / `[aria-modal=true]` / `.genre-more-popover` üzerinden yapılıyor; mutant `qa/shelf-258-mutants.mjs` her iki katman için KIRMIZI.

## [2.56.0] - 2026-12-09

- Raf satırı üç seviyeye ayrıldı: tür **dolu hap** (12/16 600, zemin `%10`), `Komşular` **kenarlı hap** (1 px `%16` kenar, 12/16 500, `%88` metin), kaynak **mikro metin** (10/16 700, `.08em`, uppercase, `%50`).
- Ölçülü aralıklar: tür → `·` 8 px → `Komşular` 8 px → kaynak 10 px; sol iç boşluk 16 px. Tüm öğeler 32 px bandın ortasında.
- Şerit `#0b0b0b`, kendi alt kenarı 1 px `%08`: satır artık içeriğe yapışmıyor. Aynı üç seviye S2 ve S3 başlık satırlarında da geçerli.

## [2.55.0] - 2026-12-09

- Türler oynatma çubuğunun üstündeki şeritten, Spotify üst çubuğunun altındaki **rafa** taşındı: 32 px kapalı, 168 px açık, 340 px derin (tür → komşu → detay). Raf içeriği aşağı iter; üstüne binmez.
- Son kademe `wtg:shelf-state` ile korunur; `⌖` açık tutar; `Esc` bir kademe kapatır. Klavye odağı kırmızı 2 px halka.
- Tür çipi artık rafı açar; tür kartı raftaki `Keşfet` ile, tam Komşular paneli kapak menüsünden açılır.
- 2.52 şeridi ve `wtg:row-style` ile ilgili kod ve QA betikleri kaldırıldı.

## [2.37.0 – 2.54.0] - 2026-12-07 / 2026-12-08

Ara sürümler, özet:

- 2.39–2.45: oynatma çubuğundaki çip hiyerarşisi netleşti; türler bütün olarak çipe sığdırıldı, kaynak etiketi nötrleşti ve çiplere yer açtı.
- 2.47–2.50: çipler çubuğun güvenli alanında kaldı, meta veri ve çip bantları ayrıldı; 72 px ve 64 px yüksekliklerde doğrulandı.
- 2.51–2.52: çipler sanatçı satırından ayrı bir şeride taşındı; şerit kendi bandını aldı.
- 2.53–2.54: şerit ölçüleri ve durum süsleri (çalan/duraklatılmış) aynı banda oturdu.

## [2.36.0] - 2026-12-04

- Claude Design yoğunluk turu: bölüm etiketleri (11 px uppercase + sayaç), sanatçı hücresi 48 px (ad + aylık dinleyici, `Radyo` bölüm başlığına taşındı), parça/liste satırı 40 px, komşu 48 px, bölüm arası 20 px; kart tavanı 752 px ve alt bant tek satır.
- 8 px ritim sapması 25/87 → 0/84, `design-lint` 0 ihlal.
- `TÜRLERİ` sayaçları birimli, pointer envanteri SEED+POINTER birlikte koşuyor.

## [2.34.0] - 2026-12-04

- Tür kartı, sanatçı paneli ve Komşular görünümü Claude Design yönüne taşındı.
- Tür kartı kaynak ve sayaçları veri varsa gösteriyor; tadım satırları ortak oynatma denetimini kullanıyor.
- Komşular ilk altı parçayı gösteriyor; kalanlar aynı panelden açılabiliyor.

## [2.33.0] - 2026-12-04

- Kart, panel ve çiplerde 4 px yarım ızgara boşlukları; gölge ve gradyan yerine düz yüzeyler.
- Dinleyici sayıları, görünen parça sayıları ve süreler eş genişlikli rakamlarla gösteriliyor.
- Yeni `npm run design-lint` kapısı CI’da boşluk, yazı boyutu ve vurgu kurallarını denetliyor.

## [2.31.0] - 2026-12-03

- Alt çubuk, aynı sanatçının parçalarında doğrulanan tür çiplerini yedi gün boyunca birleştirir. Canlı ve remix sürümleri kendi kayıtlarına özgü türleri korur.
- Komşular panelinin MusicBrainz kuyruğu alt çubuktan ayrı kalır.

## [2.22.0] - 2026-12-03

- Alt çubuktaki **Komşular** çipi (İngilizce: **Neighbours**) parçanın çevresini açar; panel başlığında parçanın adı yer alır.
- Kart ve panellerde ince, statik doku; çalan satırda kırmızı işaret; çiplerde gölgesiz, 1 px hareket. Hareketi azaltma tercihi geçişleri kapatır.

## [2.21.1] - 2026-12-03

- Alt çubuk önbelleği ve yerel sözlüğü hemen gösterir; iTunes ve Deezer parça aramasının tavanı 2,5 saniye.
- İlk yol sonuç bulamazsa albüm, kayıt ve sanatçı araması 6. saniyeye kadar sürer; sonuç ve kaynak rozeti sessizce güncellenir.
- Sonuç yokken «Tür aranıyor…» görünür; «Tür bulunamadı» ve «Tekrar dene» ancak 8. saniyede çıkar.

## [2.19.0] - 2026-12-03

- Parça ailesi önerileri sanatçı, albüm ve plak şirketinden başlar; ince stil komşularıyla devam eder. Geniş tür yalnız daha yakın öneri yoksa kullanılır.
- Aile panelinde tür çipleri ve öneriler kaynaklarını gösterir; tür kartı ayrı bir keşif yolu olarak kalır.

## [2.15.0] - 2026-12-02

- Alt çubuktaki aile ikonu, parçanın türlerini birlikte kullanarak benzer parça, sanatçı ve albümleri gösterir.
- Aile panelinden parça çalınabilir, sanatçı yerinde incelenebilir ve Spotify’ın parça radyosu başlatılabilir.
- Kurulum sonrası tek tık doğrulaması: Jack, «Radyo başlat» ile Spotify’ın gerçekten çalmaya başladığını kontrol edecek. Bu adayda radyo çağrısı başsız testte doğrulandı.

## [2.14.0] - 2026-12-02

- Alt çubuk son bilinen türü hemen gösterir; ağ yanıtı gelene kadar kayıtlı veya yerel bilgi ekranda kalır.
- Ağ ve yerel kaynaklar sonuç vermezse kırmızı hata yerine «Tür bulunamadı» ve «Tekrar dene» görünür.
- Tür kartı kayıtlı açıklamayı ve Spotify eşlemesini ağ hatasında korur; 250 tür için Türkçe tek satır çevrimdışı kullanılabilir.

## [2.13.0] - 2026-12-02

- Aynı tür 30 dakika içinde yeniden açıldığında son sanatçı, geri geçmişi ve kaydırma konumu geri gelir. Kaydı olmayan tür paneli kapalı açar.
- Popup yeniden çizildiğinde eski kart kaldırılır; seçili sanatçı ve çalan parça işareti korunur.

## [2.11.1] - 2026-12-01

- Benzer sanatçılar profil yerine aynı panelde açılır. Önceki sanatçıya ←, Alt+Sol veya Backspace ile dönülür; panel son 10 geri adımını saklar ve kapanınca geçmişi siler.

## [2.11.0] - 2026-12-01

- Tür keşfinde altı kademeli yazı ölçeği; sanatçı panelinde daha büyük başlık, fotoğraf ve okunabilir biyografi.
- Açık paneldeki sanatçı ızgarada çerçeve ve onay işaretiyle görünür. Parça ve benzer sanatçı satırları 36 px.

## [2.9.0] - 2026-12-01

- Sanatçı bilgisi geniş ekranda sağ kolonda, dar ekranda kart içi çekmecede açılır. Kartın yüksekliği değişmez.
- Başlık ve eylemler sabit kalır; içerik ayrı kayar. Tab panelde döner; Escape, kapatma düğmesi veya dar ekranda karartmaya tıklama odağı sanatçıya geri verir.

## [2.8.0] - 2026-12-01

- Sanatçı fotoğrafı ve adı, akıştan çıkmadan kart içinde bilgi, ilk beş parça ve benzer sanatçıları açar. Profil artık yalnız açık profil eylemiyle açılır.
- Parça satırları sanatçı bağlamında tam parçayı çalar. Avatardaki 30 saniyelik tadımlık ayrı kalır.
- Benzer sanatçı seçimi aynı paneli günceller. Escape paneli kapatır ve odağı açan düğmeye döndürür.

## [2.7.2] - 2026-12-01

- Çekirdek sanatçı çipi ve zaten seçili sanatçının adı, açık benzer sanatçılar paneline odaklanır; profil gezinmesi tetiklemez.
- Oynatılabilir hedef yoksa tadımlık düğmesi veya boş kap katmanı eklenmez. Ayarlardaki örnek tür metni kaldırıldı.
- Kaynak ve derleme örnek veri taraması CI’ya bağlandı; gerçek fare/tekerlek denetimi ve kanıtları eklendi.

## [2.7.0] - 2026-12-01

- Benzer sanatçılar fotoğraflı iki sütunlu ızgarada gösterilir. Satırın tamamına tıklamak veya odaktayken Enter’a basmak sanatçı sayfasını açar.
- İlk altı öneriden sonra `+N daha` kalanları açar. Seçili sanatçının profil düğmesi ızgaranın altında; klavyeyle gezinirken odak halkası görünür.

## [2.6.2] - 2026-12-01

2.6.2 — sanatçı avatarı ve topluluk listesi kapağında 30 saniyelik tadımlık (tek çalar, kart kapanınca susar, ses düzeyine dokunmaz) · öneri alakası: tür adıyla eşleşen junk sanatçı/sürüm kayıtları elenir, küratör listesi önceliklidir, yalnız doğru URI tipleri çizilir.

## [2.6.1] - 2026-12-01

2.6.1 — resmî tür listesi, Spotify küratör satırı, benzer sanatçı, radyo, kart içi kaydırma, sıfır takipçi düzeltmesi.

## [2.6.0] - 2026-12-01

2.6.0 — canlı sanatçı önerileri, topluluk çalma listeleri, boş-sonuç yedeği, düğme sözleşmesi

## [2.5.0] - 2026-11-30

### Added

- The `+N` chip lists hidden genres, and each row opens that genre's card.
- Genre tags show a one-line note on hover (Turkish when Spotify's UI is Turkish). Cards start with that note and up to six artist photos.

### Fixed

- The `+N` count now matches the number of hidden genres.
- Placeholder source strings no longer appear as genre notes.

## [2.4.0] - 2026-11-23

### Added

- Clicking a genre tag opens a card with a short description from Wikipedia or Wikidata (Turkish first when Spotify's interface is in Turkish), top artists, related genres, and links. The card shows its sources and Wikipedia's CC BY-SA attribution.

### Fixed

- The genre window no longer gets stuck on grey placeholders. Genre names are matched case-insensitively, and clicking a genre no longer shows a red "Couldn't find playlist" alert.

## [2.3.3] - 2026-11-20

### Fixed

- Genre labels no longer overlap Spotify's Lossless/quality label when that label is a button or hidden from screen readers but still visible.

## [2.3.2] - 2026-11-14

### Fixed

- Genre labels avoid Spotify's Lossless/quality line, cover, title and artist.
- Re-layout when the quality line is added, removed or shown/hidden later; when there is no room, labels are hidden and stay in the tooltip.

### Validation scope and known limits

- Validated in isolated Chromium with the compiled bundle against a layout reconstructed from a user-reported macOS screenshot; native Spotify was not run and the real quality-line DOM was not captured.
- Existing limits remain: text sharing a non-leaf container with SVG can overlap; visually visible aria-hidden text is not treated as an obstacle; many labels in narrow windows can be clipped with a +N summary.

## [2.3.1] - 2026-11-08

### Fixed

- Fix genre placement near cover/title/artist when Spotify rearranges player; recompute after internal size changes.
- Includes non-link artist bylines in the layout boundary and resize observation.

### Validation scope

- Isolated Chromium LAB coverage only; native Spotify 1.3.6 / Spicetify exact-environment E2E was not run. No claim of compatibility with every Spotify version.

## [2.3.0] - 2026-10-31

### Added

- Old-client support (host selector chain: legacy class -> testid -> structural scan).
- Settings access via right-click / double-click (for clients without a topbar icon API).

### Fixed

- Genre row is no longer hidden; on overlap it is nudged upward, hiding is the last resort.
- Genre row width now follows the horizontal intersection with the bar (clipping fixed).
- Source badge is always fully visible.

## [2.2.0] - 2026-10-31

### Added

- Topbar settings panel + PopupModal; source order selection; manual genre assign/remove.
- UI language selection (auto/tr/en), EN + TR strings.

### Changed

- Panel actions: "refresh now", "clear cache" and "reset to defaults".

## [2.1.0] - 2026-10-31

### Added

- MusicBrainz (CC0) source tier between Discogs and iTunes, weighted by tag count (count >= 2).
- Source health tracking with a circuit breaker.
- Daily canary check for sources.
- Client-side rate budgets per source.
- Cache v2: TTL, negative cache and migration from the old format.
- Lookup state machine.

### Changed

- Genre label now shows the source name (Discogs / MusicBrainz / iTunes).

## [2.0.1] - 2026-10-31

### Added

- CI now runs two jobs: `typecheck` (`npm ci` + `npm run typecheck`) and `dist-sync`
  (`npm ci` + `npm run build-local` + `git diff --exit-code -- dist/`), so a stale
  committed `dist/whatsThatGenre-plus.js` fails the build.
- Committed `package-lock.json` and switched CI from `npm install` to `npm ci` for
  reproducible installs.
- `.nvmrc` (22) and `package.json` `engines.node: ">=22"`; CI `node-version: 22` matches.
- New scripts: `dist:build`, `lint` (`prettier --check src`) and `test`
  (`node --test src/__tests__/*.test.mjs`).

### Changed

- Structural mount for the now-playing genre row: genres are attached to a structural
  anchor instead of a class-name lookup, so the row survives Spotify client markup
  changes (PR #4, [@ubemotho](https://github.com/ubemotho)).
- Cache keys are Unicode-normalised before they reach `localStorage`, so Cyrillic, CJK
  and Turkish artist/title pairs no longer collide on one stripped key; inputs that
  normalise to nothing are never written or read.
- Apple Music candidate matching rejects tribute, cover and karaoke records
  ("in the style of", "as made famous", "originally performed", …) so a cover band's
  genre never replaces the real track's genre.
- Network failures get their own path: one retry for 429/5xx honouring `Retry-After`,
  an 8 s request timeout, and an explicit "Couldn't reach Discogs/Apple Music" message
  instead of silently reporting "Genre not found".
- All user-facing strings are English (i18n EN).

## [2.0.0] - 2026-09-04

### Added

- First release of the fork: restores genres and sub-styles for the current track in
  Spotify's now-playing bar.
- Discogs lookup (up to five ranked styles/genres, no API key) with a keyless
  Apple Music / iTunes Search fallback verified against title, artist, album and
  duration.
- `DISCOGS` / `TRACK` source badge, per-track `localStorage` cache, and a click-through
  genre detail popup with related genres and top artists.
- README walkthrough, preview assets and GitHub Pages demo.

[2.0.1]: https://github.com/AbdullahPesteli/whatsThatGenre-plus/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/AbdullahPesteli/whatsThatGenre-plus/releases/tag/v2.0.0
