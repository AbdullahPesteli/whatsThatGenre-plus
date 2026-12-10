# 2.76.0 — canlıda tanım hâlâ İngilizce: kök neden, düzeltme, kanıt

Taban: `740737e` (2.72). Kart: t_c01591ec.

## 1. Ekrandaki İngilizce metni hangi okuyucu veriyordu

Önbellek anahtarının (`wtg:genre:v1:`) tek okuyucusu var: `src/sources/genre-info.ts`.
`git grep -n "fallbackNote|descLang|localStorage.*genre"` ve kurulu paket
(`~/.config/spicetify/Extensions/whatsThatGenre-plus.js`, sha256 `95b142c4…`)
içinde de tek okuyucu doğrulandı — 2.72 öncesi alan adlarını okuyan ikinci bir yol
yok. Yani rev 5 kaydı `savedGenreInfo`'nın revizyon kapısından geçemiyordu ve
**ekrana hiçbir zaman o kayıttan gelmiyordu**.

Ekrandaki İngilizce iki ayrı yoldan geliyordu:

1. **`describe` ağdan İngilizce dönüyordu.** 2.72'nin TR Vikipedi yolu Wikidata
   sitelink'ine bağlıydı. Canlı istemcide Wikidata'nın paylaşılan IP bütçesi
   429/503 dönünce (`wikidata-search:error`), TR sayfasının başlığı hiç elde
   edilemiyor ("Hip-Hop/Rap" → "Hip hop müzik" türetilemez), zincir EN aynasına
   düşüyordu. Satır EN etiketi de taşımadığı için "tanım İngilizce" görünüyordu.
2. **Yeni sonuç hiç yazılmıyordu.** `fetchGenreInfo`'nun yazma kapısı
   (`!grace.signal.aborted || (lang === "en" && info.description)`) canlıda her
   zaman kapalıydı: isteğe bağlı zenginleştirme (Musicalyst/Wikidata) 2 s'lik
   grace'ten uzun sürüyor, grace abort olunca **TR sonucu cache'e
   yazılmıyordu**. Bu yüzden anahtar haftalarca `revision: 5` kaldı — Jack'in
   ölçtüğü kayıt tam olarak bu.

Buna ek ikinci bir ekran yolu vardı: **rev 6 + `definitionLang:"en"` kaydı**
geçerli sayılıyor, `app.tsx` `note:` satırı bunu model notu olarak veriyor ve
`shelf.ts` not doluysa `describe`'ı hiç çağırmıyor (`if (note) { … return; }`).
Kayıt bir kez EN'e düşünce panel bir daha TR sormuyordu.

## 2. Düzeltme (yalnız `src/sources/genre-info.ts` + testleri)

1. **TR rotası Wikidata'dan bağımsız:** `list=search&srsearch=<tür> müzik` ile TR
   Vikipedi'nin kendi araması; başlık `genrePageTitle` ve müzik kanıtı ile
   doğrulanıyor. Sıra: maddenin TR makalesi → TR wiki araması → maddenin EN
   makalesi → tahmin başlıklar. EN aynası artık TR rotalarından önce devreye
   giremiyor.
2. **Yazma kapısı:** bulunan bir tanım, zenginleştirme penceresi kapandı diye
   atılmıyor. Yalnız 12 s'lik sert abandon yazmayı engelliyor; boş sonuç ise
   yarıda kesilen bir istekten sonra negatif olarak cache'lenmiyor.
3. **Yaşlı kayıt ne okunur ne de kalır:** `savedGenreInfo` şekli tutmayan kaydı
   (eski revizyon, `definitionLang` yok) reddediyor **ve siliyor**; panelin
   dilinde yazılmamış tanımı (EN fallback) reddediyor ama saklıyor. Böylece
   `note:` boş kalıyor, `describe` her açılışta TR'yi yeniden soruyor ve sonuç
   `revision: 6 / definitionLang: "tr"` olarak yazılıyor.

`app.tsx`'e dokunulmadı (dosya sahipliği yalnız `note:`/`describe:` satırlarıydı;
düzeltme okuma katmanında yapıldığı için o satırlar aynı kalıyor). `shelf.ts`
2.74'ün — dokunulmadı.

## 3. Kanıt

### 3.1 Born-red (başsız, ürün modülü, `qa/genre-stale-276.mjs`)

Aynı senaryo iki ağaçta: `--base` = `740737e`, aday = çalışma ağacı.

| senaryo | taban (740737e) | aday |
|---|---|---|
| A: rev5 kayıt + canlı ağ (Wikidata boş) | KIRMIZI — satır boş, kayıt `revision 5` kalır | YEŞİL — satır TR, kayıt `revision 6 / definitionLang tr` |
| B: rev6 EN kaydı + canlı ağ | KIRMIZI — satır **İngilizce** (`model.note`), `describe` hiç çağrılmaz, kayıt `definitionLang en` | YEŞİL — satır TR, kayıt `definitionLang tr` |
| C: rev5 kayıt + ağ yok | KIRMIZI — kayıt rev5'te kalır | YEŞİL — yaşlı kayıt silinir (`null`) |

`BASE-740737E RED=3/3`, `CANDIDATE RED=0/3`.

Test düzeyinde de kırmızı: `src/__tests__/genre-info.test.mjs` taban ağacında
(`git archive 740737e src`) koşulduğunda eklenen 5 testin **5'i de düşüyor**
(14/19 geçer); adayda 19/19.

### 3.2 Gerçek ağ (ürün modülü, interactive yol)

`qa/genre-stale-276-live.mjs` — rev5 kayıt enjekte, gerçek ağ:

| koşu | süre | gösterilen | kayıt |
|---|---|---|---|
| 1 | 2382 ms | tr (wikipedia) | `revision 6 / definitionLang tr` |
| 2 | 2358 ms | tr (wikipedia) | `revision 6 / definitionLang tr` |

`qa/genre-stale-276-live-wd-down.mjs` — **Wikidata 503** (canlının koşulu), rev5
enjekte: 2148 ms, `wikipedia-search` → `wikipedia:hit`, kayıt
`revision 6 / definitionLang tr`. 2.72'de aynı koşuda kayıt `revision 5`'te
kalıyordu (ölçüldü) — canlıdaki "yeniden yazılmadı" tam buydu.

### 3.3 Kapılar

- `npm test`: **408/408 geçti** (yeni 5 test dahil).
- `npx tsc --noEmit`: temiz.
- `npm run design-lint`: PASS (0 ihlal).
- `npx prettier --check` (benim dosyalarım): temiz.

## 4. Jack'te canlı doğrulama (kurulumdan sonra)

1. Spotify aç, bir türün flyout'unu aç/kapat, ~9 s bekle.
2. CDP: `localStorage['wtg:genre:v1:tr:hip-hop/rap']` → `revision: 6`,
   `value.definitionLang: "tr"`, `value.descSource: "wikipedia"`,
   `value.descUrl` → `tr.wikipedia.org/wiki/Hip_hop_m%C3%BCzik`.
3. Flyout tanım satırı Türkçe: «Hip hop, rap eşliğinde ritmik bir müzik ve
   kafiyeli ifadelerle oluşturulan bir müzik tarzıdır…».
4. Not: kayıt eskiden rev5'te takılıysa ilk açılışta `savedGenreInfo` onu siler
   ve satır bir tur boş kalıp TR ile dolar (2.3 s); bu beklenen davranış.

## 5. Başka dosyada değişmesi gereken satır (bilgi)

`src/shelf.ts` (2.74) `describe()` içinde:

```ts
const note = selected.note ?? notes.get(selected.name);
if (note) { … return; }          // not varsa describe hiç sorulmaz
```

Oturum içi `notes` haritası, bir kez EN metni aldıysa paneli o oturum boyunca
EN'de tutar. Bu kartta model notu dile bağlandığı için ilk açılışta düzelecek,
ama 2.74 sahibi için doğrusu: `notes` yalnız panelin dilindeki metni tutmalı ya
da `describe` sonucu dil etiketiyle saklanmalı.

## 6. Kapsam dışı bırakılanlar

- `dist/` üretilmedi (kart: "Dist YOK").
- `src/shelf.ts`, `src/flyout-columns.*`, `src/__tests__/shelf-state.test.mjs`
  (2.74'ün işlenmemiş değişiklikleri) ellenmedi. `npm run lint` yalnız bu
  dosyadaki mevcut biçim hatası yüzünden uyarıyor; benim dosyalarım temiz.
