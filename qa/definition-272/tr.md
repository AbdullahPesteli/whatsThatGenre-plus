# 2.72.0 — TR arayüzde tür tanımı İngilizce: TR Wikipedia yolu

Ölçüm: gerçek ağ, ürün modülü (`src/sources/genre-info.ts`), 9 Aralık 2026.
Komutlar: `qa/definition-272/{probe,measure,tr-variants,route-compare,search-probe,kiyas}.mjs`
Üretilen veri: `hip-hop-tr.json`, `once-30.json`, `sonra-30.json`, `tr-varyantlar.json`,
`kiyas-30.json`, `kiyas-tek.json`.

## 1. Tanı: canlıdaki İngilizce tanım nereden geliyor

Canlı kayıt `wtg:genre:v1:tr:hip-hop/rap` İngilizce metni taşıyordu
(«A genre of music that originated in African American and Latino communities in the Bronx…»).
Bu metin **İngilizce ayna** (`lucasoe.github.io/spicetify-genres`) açıklamasıdır; TR Vikipedi
yolu hiç çalışmadı. Dört sorunun cevabı, `probe.mjs` çıktısıyla:

1. **TR sayfası var mı?** Evet: `tr.wikipedia.org/api/rest_v1/page/summary/Hip hop müzik`
   200 + `type=standard`, «Hip hop, rap eşliğinde ritmik bir müzik ve kafiyeli ifadelerle
   oluşturulan bir müzik tarzıdır.» Ayrıca `Hip hop`, `Hiphop`, `Hip-hop` bu sayfaya gider.
   Ama `Hip-Hop` (büyük H) **başka** sayfaya gider: `Hip hop (kültür)` — kültür maddesi.
2. **Wikidata `trwiki` sitelink ne döndürüyor?** `wbsearchentities "Hip-Hop/Rap"` yalnız
   `Q2529400 = urban contemporary` döndürüyor (takma ad). 2.62 kuralı bunu eliyor
   (`sameGenreName("urban contemporary","Hip-Hop/Rap") = false`), dolayısıyla **entity yok** ve
   `trwiki` sitelink'i de yok.
3. **2.62 «türün kendi sayfası» kuralı TR sayfayı eledi mi?** Hayır — kural hiç çalışmadı.
   Entity yokken aday listesi `[query, query+" (müzik)", …]` üretiliyordu ve
   `.filter(c => !c.includes("/"))` **hepsini** atıyordu: `"Hip-Hop/Rap"` eğik çizgi taşıyor,
   türevleri de taşıyor. Sonuç: TR Vikipedi'ye **tek istek bile** gitmedi
   (`tried` çıktısında `wikipedia` yok, doğrudan `musicalyst`).
4. **Zaman bütçesi mi doldu?** Hayır, harcanacak istek yoktu. Sağlayıcı kovası
   (`Hip-Hop/Rap`, `R&B/Soul`) bir madde başlığı değildir; ama **iki tarafı ayrı türlerdir**
   ve her ikisinin kendi maddesi vardır (bkz. `normalizeGenreName` aynı ayrımı zaten yapıyor).
5. **Önbellekte önce EN mi yazıldı?** Evet: ayna açıklaması bulununca TR kaydı İngilizce
   gövdeyle yazıldı (`descLang:"en"`, `fallbackNote:true`). Bu yüzden düzeltme sürüm önekiyle
   geçersiz kılınıyor (`cacheRevision(tr) 5 → 6`).

## 2. Düzeltme

`src/sources/genre-info.ts`:

- `genreTitleParts()` — sağlayıcı kovasını kendi taraflarına ayırır (`Hip-Hop`, `Rap`).
- `titleCandidates(name, wl)` — dile göre madde başlığı adayları. TR için
  `"<tür> müzik"`, küçük harfli `"<tür> müzik"` (MediaWiki yalnız ilk harfin büyüklüğünü
  katlar), çıplak ad ve `"<tür> (müzik)"`; EN için mevcut biçimler. Aday listesi 8 ile sınırlı
  (her aday etkileşimli bütçeden bir saniye yer).
- **İki geçiş:** önce *güvenilir* yol (entity'nin `trwiki`/`enwiki` maddesi — kimlik odur),
  ancak o yoksa *başlık* yoluna geçilir. Böylece yeni aday istekleri entity maddesini
  geciktirmez (ayna zarafet penceresi 2 s).
- `genrePageTitle()` sertleşti: parantezli niteleme müzik demiyorsa sayfa başka bir konudur.
  `"Hip hop (kültür)"` reddedilir, `"Hip hop müzik"` kabul. (İlk denemede
  `tür` deseni `kültür` içinde eşleşti; kural bu yüzden `tür` içermiyor.)
- `definitionLang: "tr" | "en"` alanı eklendi: **okunan paragrafın** dili. `descLang` bunu
  söyleyemez — Türkçe kısa tanım İngilizce paragrafın önüne eklendiğinde `descLang:"tr"`
  oluyor ama gövde İngilizce; mikro `EN` etiketi gövdeye aittir.
- Önbellek: TR revizyonu 6, EN 5; okuma yolunda `definitionLang` yoksa kayıt atılır.

## 3. Born-red: Hip-Hop/Rap (gerçek ağ, taban = `dfd9ec6`)

| ağaç | title | descLang | definitionLang | kaynak |
| --- | --- | --- | --- | --- |
| taban | null | en | (alan yok) | musicalyst |
| aday | Hip hop müzik | tr | tr | wikipedia |

Aday tanım (TR): «Hip hop, rap eşliğinde ritmik bir müzik ve kafiyeli ifadelerle oluşturulan bir müzik tarzıdır. Hip hop kültürünün bir parçasıdır.…»
Kaynak: https://tr.wikipedia.org/wiki/Hip_hop_m%C3%BCzik

Aynı karşılaştırma interleaved koşuda iki kez daha tekrarlandı (`kiyas-30.json`,
`kiyas-tek.json`): Hip-Hop/Rap ve R&B/Soul satırlarında sonuç değişmedi — tabanda
`en/musicalyst`, adayda `tr/wikipedia`, iki tarafta da hata yok.

## 4. 30 tür tablosu

«TR tamam» sayısı: **önce 8/30 → sonra 12/30** (tüm satırlar),
kota açısından temiz satırlarda **2/4 → 4/4**.

DÜRÜSTLÜK NOTU: ölçüm sırasında paylaşılan Wikidata araması sürekli
`429 / cirrussearch-too-busy` döndürdü (`wikidata-search:error`); bu, entity bulunamayınca
tanımı aynaya düşürüyor ve **her iki ağacı da** aynı şekilde vuruyor. 30 satırın yalnız
4 tanesi iki tarafta da temiz kaldı; geri kalan 26 satırda
sayılar koşudan koşuya işaret değiştiriyor (ör. Funk: bir koşuda önce=tr sonra=en, başka
koşuda tersi). Bu yüzden 30 türlük sayı **kota kirli** olarak işaretlendi; kararlı bir
30/30 ölçümü kota sakin bir pencerede tekrarlanmalı. Ürün davasını taşıyan satırlar
(Hip-Hop/Rap, R&B/Soul) temiz ve tekrarlanabilir.

| tür | TR sayfa (gerçek ağ) | durum | önce | sonra | not |
| --- | --- | --- | --- | --- | --- |
| Hip-Hop/Rap | Hip hop müzik | tamam | en | tr | temiz |
| R&B/Soul | Rhythm and blues | tamam | en | tr | temiz |
| Electronic | Elektronik müzik | tamam | — | tr | kota (429) kirli |
| Dance | Dans müziği | tamam | tr | tr | yeniden ölçüldü, temiz |
| Alternative | — | yok | tr | en | kota (429) kirli |
| Indie | — | yok | — | — | kota (429) kirli |
| Pop | Pop müzik | yönlendirme | en | en | kota (429) kirli |
| Rock | Rock müzik | tamam | en | en | kota (429) kirli |
| Jazz | — | yok | en | en | kota (429) kirli |
| Classical | Klasik müzik | tamam | tr | tr | kota (429) kirli |
| Reggae | — | yok | en | en | kota (429) kirli |
| Latin | — | yok | en | en | kota (429) kirli |
| K-Pop | — | yok | en | en | kota (429) kirli |
| Metal | Heavy metal | tamam | en | tr | kota (429) kirli |
| Country | — | yok | en | en | kota (429) kirli |
| Folk | Folk müzik | tamam | en | tr | kota (429) kirli |
| Blues | Blues | tamam | en | en | kota (429) kirli |
| Soundtrack | Soundtrack | tamam | en | tr | kota (429) kirli |
| Ambient | Ambient müzik | tamam | tr | tr | kota (429) kirli |
| House | House müzik | tamam | en | en | kota (429) kirli |
| Techno | Tekno müzik | yönlendirme | en | en | kota (429) kirli |
| Trap | Trap müzik | tamam | en | tr | kota (429) kirli |
| Lo-fi | — | yok | en | en | kota (429) kirli |
| Disco | — | yok | en | en | kota (429) kirli |
| Funk | Funk | tamam | tr | en | kota (429) kirli |
| Synth-Pop | Synthpop | tamam | tr | tr | yeniden ölçüldü, temiz |
| Nu-Disco | Nu-disko | tamam | tr | tr | kota (429) kirli |
| Indie Pop | Bağımsız pop | tamam | tr | en | kota (429) kirli |
| Electronica | — | yok | en | en | kota (429) kirli |
| World | — | yok | en | en | kota (429) kirli |

TR sayfa sütunu modülden bağımsız ölçüldü (`tr-variants.mjs`: `<tür>`, `<tür> müzik`,
`<tür> (müzik)`, tire→boşluk biçimleri). «yok» = bu biçimlerde `type=standard` sayfa yok
(ör. Disco'nun TR maddesi «Disko», Jazz'ın maddesi «Caz» adında olduğu için bu taramada
görünmüyor; modülün ürettiği adaylar da aynı sınırla malul).
