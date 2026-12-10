# 2.71.0 — canlıda 0 komşu, 0 istek: kalıcı `empty` bayrağı + teşhis kancası

TABAN: `~/wtg-s12` @ `5073a57` (2.70). Aday: bu commit (2.71.0).

## 1. Canlı kanıtın neyi kanıtladığı (ve neyi kanıtlamadığı)

Jack'in CDP ölçümü (Spotify 9229, `Runtime.evaluate`):

- Çalan `spotify:track:0jt487Y3pMgcdD3WITDOS8` (Nujabes – Another Reflection), flyout tanımı doğru,
  satır «Bu parça için komşu bulunamadı · Yeniden dene».
- `Yeniden dene` tıklandı, 15 s beklendi, `window.fetch` üzerinden **0 istek**.

**Ölçümün sınırı:** bu 0 yalnız _fetch tabanlı_ yolu (Deezer, MusicBrainz) susturur.
Katalog katmanının ağır kısmı (`queryArtistOverview`, `searchV2`) `Spicetify.GraphQL`/`CosmosAsync`
üzerinden gider ve `window.fetch`'te **hiç görünmez**. Yani «0 istek» = «hiç istek atılmadı»
değil; «Deezer/MusicBrainz'e hiç gidilmedi» demek. Bu yüzden 2.70'in «H4 bütçe» teşhisi gibi
2.71'in de canlıda doğrulanması için yolun kendini anlatması gerekiyordu — bu kartın 1. işi o.

## 2. Hipotez tablosu

Her satır: (a) kod okuması, (b) tabanda koşan test, (c) tek başına «0 istek + bulunamadı»
üretir mi, (d) canlıda hangi alan ayırt eder.

| #   | hipotez                                                                                                                                                                                                               | nerede                                                           | tek başına «0 istek + bulunamadı» üretir mi?                                                                                                                                                                                                             | taban testi                                                                                                                  | canlı ayırt edici                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| H1  | **Kalıcı `empty`** — `canDeep = () => !empty && hasGenres()`; boş sonuç `empty=true` bırakıyor ve hiç sıfırlanmıyor                                                                                                   | `src/app.tsx` `setupTrackActions` (`dropChip`, `neighborTracks`) | **Evet, açılış için.** İlk açılışta `neighborTracks` hiç `readTrackFamily`'ye varmadan `[]` döner (0 istek, panel «bulunamadı»). **Ama `Yeniden dene` için hayır:** retry `empty=false` yapıyor (`again`), yani 15 s'lik retry penceresinde yol açıktır. | `neighbours-271` «an empty answer does not silence the next opening» — tabanda **KIRMIZI** (`graphql` sayacı artmadı)        | `calls` artmıyor + `lastReason` `ask`/`empty`                              |
| H2  | **Raf `fresh` mandalı** — `load()` `if (fresh && !forced) return`; boş yanıttan sonra `fresh=true` kalır, flyout kapanıp yeniden açılınca hiç sormaz                                                                  | `src/shelf.ts` `load()` / `set()`                                | **Evet, yeniden açılış için.** Panel eski «bulunamadı» satırını tekrar çizer, 0 istek. Retry yine sorar (`retrying`).                                                                                                                                    | `neighbours-271` «reopening a flyout that has no rows asks the host again» — tabanda **KIRMIZI** (`calls` 1'de kaldı)        | `window.__wtgNeighborDebug.calls` hiç artmıyor, panel anında «none»        |
| H3  | **Kanıt yok** — `hasGenres() = validTrack && title && evidence.some(...)`; `evidence` yalnız host metadata + tür sonucu. Tür sonucu hiç gelmezse `hasGenres()` false ⇒ **hem açılışta hem retry'de** 0 istek          | `src/app.tsx` `hasGenres`, `setGenres`                           | **Evet, hem açılış hem retry için** — canlı 0-fetch tablosuyla en tutarlı tek hipotez. Canlıda tanım göründüğü için (tür sonucu geldi ⇒ `setGenres` çağrıldı) zayıf, ama `validTrack`/`title` ayrı ayrı yanlış olabilir.                                 | `neighbours-271` «the answer is empty, and the path is measurable» — `hasGenres`/`evidenceCount` alanları                    | `hasGenres:false`, `evidenceCount:0`, `lastReason:"no-genres"`, `steps:[]` |
| H4  | **`loading` takılı** — `load()` `loading` true iken hiç koşmaz                                                                                                                                                        | `src/shelf.ts` `load()`                                          | **Hayır.** `missingRow` yalnız `ready()` iken çizilir; takılı `loading` panelde **iskelet** bırakır, «bulunamadı» satırını değil. Yani şikâyet edilen metni üretemez — ayrı bir hata.                                                                    | `neighbours-271` «a lookup that never lands stops claiming to load» — tabanda **KIRMIZI** (iskelet 80 ms sonra hâlâ duruyor) | panel iskelette kalır                                                      |
| H5  | **Bayat kapanış** — `neighborTracks` ilk satırda `if (!active()) return []`; `active()` = kapsayıcı DOM'da **ve** çalan URI aynı. Spotify kabuğu yeniden çizdiyse eski `actions` nesnesi her soruya sessizce `[]` der | `src/app.tsx` `active()`                                         | **Evet, hem açılış hem retry için** (0 istek, 0 satır).                                                                                                                                                                                                  | Ayırt edilemez kılındı: hook `lastReason:"stale"` yazar (test: `stale` yolu `calls`ı artırır)                                | `lastReason:"stale"`                                                       |
| H6  | **Aday var, satır yok** — `related` sanatçılar gelir, `topTracks` boş, `searchTracks` de boş ⇒ `tracks:[]`, `artists:[…]` ile döner; hiç fetch yok                                                                    | `src/sources/track-family.ts`                                    | **Evet, hem açılış hem retry için**, ve 0 `window.fetch` ile birebir uyumlu (yalnız GraphQL).                                                                                                                                                            | Hook bunu görünür kılar: `steps` `overview`/`recording`/`spare-track` `rows:0`                                               | `steps` dolu, `lastResultTracks:0`, `lastReason:"empty"`                   |

**Sonuç:** ölçülen «0 fetch» H3/H5/H6 ile de uyumludur; H1/H2 yalnız _açılış_ sessizliğini
açıklar (ikisi de base testte kanıtlandı). Bu yüzden 2.71 önce **ölçülebilirlik** ekler, sonra
doğrulanmış iki mandalı ve takılan `loading`i kapatır. Kalan H3/H5/H6'yı canlıda `steps` +
`lastReason` tek bakışta ayırır — kartın kabulü de bu alanların birebir okunmasına dayanıyor.

## 3. Düzeltmeler

1. **`empty` artık mandal değil** (`src/app.tsx`): sorma kapısı `canAsk() = hasGenres()`.
   `empty` her sorunun başında sıfırlanır, yalnız «bu soru boş döndü» der; `canDeep()` (çip ve
   aile eylemi) onu hâlâ kullanır ama retry/yeniden açılış yeni sorudur. Böylece boş sonuç
   «yalnız o seed nesli için» geçerlidir.
2. **Raf yeniden açılışta yeniden sorar** (`src/shelf.ts` `set()`): `collapsed → open/deep`
   geçişinde son karar «satırsız ve oturmuş» ise `fresh` düşürülür, `neighbors` silinir; `load()`
   host'a tekrar gider. (Tek boş yanıt bir daha susturmaz.)
3. **`loading` zaman aşımında sıfırlanır** (`src/shelf.ts` `load()`): 15 s (`SHELF_STALL_MS`,
   testte `stallMs` ile enjekte edilir) sonunda yanıt gelmediyse `loading=false`, `fresh=true`,
   panel «bulunamadı + Yeniden dene» çizer — hata yolunun aynısı. Ölü bir promise artık paneli
   iskelette bırakamaz ve sonraki `load()`leri kilitleyemez.
4. **Kalıcı teşhis kancası** (`src/sources/neighbor-debug.ts`): `window.__wtgNeighborDebug`
   bayraksız, storage'sız her zaman yayınlanır; `readTrackFamily` her aşamasını
   (`overview`, `bridge`, `deezer-related`, `recording`, `musicbrainz`, `spare-track`, `family`)
   `{name, ms, rows, err}` olarak yazar. Alan adları kabuldeki sözleşmeyle birebir aynıdır.

## 4. Testler (`src/__tests__/neighbours-271.test.mjs`)

Tabanda (`WTG_SRC=<5073a57>/src`) ve adayda aynı dosya koşuldu:

```
git archive 5073a57 src | tar -x -C /tmp/base && git show 5073a57:package.json > /tmp/base/package.json
WTG_SRC=/tmp/base/src node --test src/__tests__/neighbours-271.test.mjs
node --test src/__tests__/neighbours-271.test.mjs
```

| test                                                                                                                         | taban 5073a57                                                            | 2.71  |
| ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----- |
| «the answer is empty, and the path is measurable» — `window.__wtgNeighborDebug` alanları, `steps`, `hasGenres/evidenceCount` | **KIRMIZI** `window.__wtgNeighborDebug is published without a flag`      | yeşil |
| «an empty answer does not silence the next opening» — ilk açılış boş → ikinci açılış yine sorar                              | **KIRMIZI** `the second opening asked the catalog again … actual: false` | yeşil |
| «a retry is a new question even after an empty answer» — `Yeniden dene` katalogu yeniden sorar                               | **KIRMIZI** (`graphql` sayacı artmadı)                                   | yeşil |
| «reopening a flyout that has no rows asks the host again» — S2 kapanıp yeniden açılır                                        | **KIRMIZI** `actual: 1, expected: 2`                                     | yeşil |
| «a lookup that never lands stops claiming to load» — ölü promise ⇒ iskelet kalkar, retry çalışır                             | **KIRMIZI** (iskelet 80 ms sonra duruyor)                                | yeşil |

Adayda: `5/5` yeşil, tüm dosya ~4.2 s (her app seviyesi sorgu ~2 s: kayıtlı Deezer yolunun
gerçek gecikmesi, uydurma yok).

## 5. Canlı okuma (Jack)

Kurulumdan sonra, parça çalarken flyout'u bir kez açıp `Yeniden dene`ye basın, sonra:

```js
window.__wtgNeighborDebug;
```

Yorum:

| alan                                                   | anlamı                                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `calls`                                                | kaç kez soruldu; `Yeniden dene`/yeniden açılış **artırmalı**                                                            |
| `lastReason`                                           | `ask` · `genres` · `retry` · `rows` · `empty` · `no-genres` · `stale` · `error`                                         |
| `steps[]`                                              | her aşamanın `ms` ve `rows`u; `rows:0` + `err` yok = «yanıt geldi, satır yok», `err` = hata, adım yok = dal hiç koşmadı |
| `canDeep`                                              | soru sorulabilir mi (kanıt var mı)                                                                                      |
| `empty`                                                | son sorunun sonucu boş muydu (mandal değil)                                                                             |
| `hasGenres` / `validTrack` / `title` / `evidenceCount` | H3'ü tek bakışta eler/doğrular                                                                                          |
| `lastResultTracks`                                     | rafa dönen satır sayısı                                                                                                 |

- `lastReason:"stale"` ⇒ H5 (bayat kapanış), `steps` boş.
- `lastReason:"no-genres"` ⇒ H3.
- `lastReason:"rows"` ama panel boş ⇒ H6/şekil sorunu; `steps` hangi aşamanın 0 verdiğini söyler.
- `calls` artmıyorsa ⇒ yol hâlâ yukarıda kesiliyor (H1/H2 geri gelmiş demektir).

## 6. Kapılar

- `npx tsc --noEmit` → 0 hata
- `npx prettier --check src` → temiz
- `npm test` → 376 + 5 = **381/381 yeşil**
- `npm run design-lint` → 0
