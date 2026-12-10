# 2.89.0 — «Electronic» temsilcileri: sağlayıcı kovaları geniş say, MB yedeğinde derleme sanatçısı yasak

Kart: `t_6aa350d2`. Jack'in ek maddesi (ilgili türler) dahil.

## 1. Kök neden — ÖLÇÜLDÜ (varsayılmadı)

Canlı kusur (Jack, kurulu 465a133 dist, gerçek CDP): Bonobo – Kerala ve
Roosevelt – Moving On, flyout türü «Electronic», TÜR sütunu
«Temsilci sanatçılar: **Various Artists, U2, David Bowie, Depeche Mode, The
Smashing Pumpkins**», İlgili türler «Müzik».

Üç ölçüm, üç halka:

| # | Ölçüm (2026-12-10, canlı kaynak) | Sonuç |
|---|---|---|
| 1 | `GET lucasoe.github.io/…/api/electronic.json` | **HTTP 404** — mirror'ın «Electronic» sayfası yok |
| 2 | `GET musicbrainz.org/ws/2/artist?query=tag:"Electronic"&inc=tags` | **tam olarak canlıdaki beşli**: Various Artists (MBID `89ad4ac3-39f7-470e-963a-56509c546377`, `type=Other`), U2, David Bowie, Depeche Mode, The Smashing Pumpkins |
| 3 | `GET …/api/downtempo.json`, `…/trip-hop.json`, `…/nu-disco.json` | relatedGenres: *trip hop, electronica, indietronica, instrumental hip hop, jazztronica* — «electronic» **yok**; `nu-disco`: filter house, electrofox, balearic, indietronica, indie soul |

Mekanizma: `alternate` boş sayfada **erken dönüyordu** (`if (!d) return;`), yani
ince/komşu merdiveni hiç çalışmıyordu; `otherArtists` boş listeyi görüp
`tag:"Electronic"` aramasına düşüyordu ve o arama derleme sahte sanatçısını
ilk sıraya koyuyordu. İkinci halka: ince sayfa kapısı (`fit`) kovayı akraba
olarak adlandırmayı istiyordu — umbrella bir kovada hiçbir ince sayfa bunu
yapamaz.

## 2. Yapılanlar

`src/sources/family-evidence.ts`
- `providerBuckets`: Deezer/Spotify raf adları (Electronic, Pop, Rock, Dance,
  Alternative, R&B, R&B/Soul, Soul & Funk, Funk, Jazz, Classical, Hip-Hop/Rap,
  Latin, World, Reggae, Metal, Folk, Country, Blues, Soundtrack, Film/Games,
  Turkish Pop…) **tek ölçüye** eklendi (`isBroadGenre` = şemsiyeler ∪ raflar ∪
  ölçülen genişlik). Kova olmayan dar kovalar (Nu-Disco, Indie Pop) değişmedi.
- `isProviderBucket`: raf mı, kendi sayfası olan tür mü (`downtempo`, `house`)?
- `isCompilationArtist`: «Various Artists» MBID'i, adı veya MB `type=Other` —
  hiçbir kaynaktan temsilci olamaz.
- `bucketlessFamilyArtists`: sayfası olmayan kovanın satırı — önce flyout'un
  komşuları, sonra seed'in ince sayfası; ortak ad fine sayfanın görselini/kimliğini
  korur; derleme sahte sanatçısı iki havuzdan da reddedilir.

`src/sources/genre-info.ts`
- `representativeLadder()`: merdiven artık mirror sayfasından **bağımsız**
  çalışır. Dört şekil: (sayfa var/yok) × (ince tür var/yok). Sayfasız + ince
  türsüz satır = komşular; sayfasız + ince türlü = komşular + ince sayfa.
- `mirrorFinePages`: umbrella ve sayfasız kovada `fit` kapısı **waived**
  (`shelfWithoutPage`) — sayfa zaten sanatçının kimliğinden geldi.
- MusicBrainz tür-sanatçı yedeği (`otherArtists`): `inc=tags`; derleme sahte
  sanatçısı süzülür; satırın kendi etiketleri seed'in ince türüyle kesişmiyorsa
  liste **genel liste** olarak etiketlenir (`artistSource: "bucket"` →
  «Genel liste»), kesişiyorsa aile (`musicbrainz`).
- **Jack'in ek maddesi:** ilgili türler artık gösterilen listenin kendi
  sayfasından gelir (`familyRelated` = kabul edilen ince sayfaların
  `relatedGenres`'ı); kovanın kendi relatedGenres'ı yalnız genel listede kalır.
  «müzik»/«music» sınıf etiketi ilgili tür çipinden düşürüldü.
- `diagnostics`: `{ broad, fineGenres, artistSource, artistOrigin, finePages,
  pool: { fine, neighbours, bucket, musicbrainz } }`.

`src/app.tsx` (yalnız debug kancası)
- `window.__wtgGenreDebug` kaydına `decision` alanı eklendi
  (`genreDebugDecision`) — Jack canlıda `__wtgGenreDebug.at(-1).decision` okur.

## 3. Kanıt

### 3.1 Gerçek ağla canlı simülasyon — `qa/dna-289/canli-sim.mjs`

Canlı şekil: `seedGenres: ["Electronic"]`, gerçek sanatçı, gerçek Deezer komşu
listesi (kart metnindeki `__wtgGenreDebug` kaydı). ≤1 istek/s.

```
=== Bonobo / Electronic ===
  temsilciler : Nightmares On Wax, Catching Flies, Maribou State, Zero 7, Four Tet
  ilgili türler: Trip Hop, Electronica, Indietronica, Instrumental Hip Hop, Jazztronica,
                 Broken Beat, Nu Jazz, Indie Jazz, Japanese Jazztronica, Jazz Rap
  teşhis      : {"broad":true,"fineGenres":["downtempo","trip hop","nu jazz","acid jazz"],
                 "artistSource":"fine","artistOrigin":"neighbours",
                 "finePages":["downtempo","acid-jazz"],
                 "pool":{"fine":20,"neighbours":8,"bucket":0,"musicbrainz":0}}

=== Roosevelt / Electronic ===
  temsilciler : Miami Horror, Poolside, Satin Jackets, Paco Versailles, The Knocks
  ilgili türler: (kova sayfası yok, ince tür yok — uydurulmuyor)
  teşhis      : {"broad":true,"fineGenres":[],"artistSource":"neighbours",
                 "artistOrigin":"neighbours","pool":{"fine":0,"neighbours":8,"bucket":0,"musicbrainz":0}}
```

İstenen beşli (Various Artists, U2, David Bowie, Depeche Mode, The Smashing
Pumpkins) **yok**; ilk beşin tamamı aile. Roosevelt'in MB kimliği yalnız
`synth-pop` taşıyor (`84825fb6-…`, «German producer & DJ from Cologne»), bu
etiket `-pop` kuralıyla ince tür sayılmıyor → satır komşularla kuruluyor,
uydurma ince tür yok.

### 3.2 Born-red — `src/__tests__/genre-broad-buckets.test.mjs` (9 test)

Taban (465a133) ağacına karşı:

```
✖ sağlayıcı kovaları geniş sayılır            (Reggae)
✖ «Various Artists» hiçbir kaynaktan temsilci olamaz (isCompilationArtist yok)
✖ Bonobo/Electronic: derleme listesi değil seed'in ailesi
     AssertionError: Various Artists must not be a representative
✖ Roosevelt/Electronic: aynı kural, nu-disco akrabaları
     AssertionError: Various Artists must not be a representative
✖ Nujabes/Hip-Hop/Rap: 2.88 sonucu değişmez (regresyon — ilgili türler kovadan)
✖ MB tür-sanatçı yedeği: derleme sanatçısı süzülür, kanıt yoksa «genel liste»
     AssertionError: Various Artists, U2, David Bowie, Depeche Mode, The Smashing Pumpkins
✖ MB tür-sanatçı yedeği: seed'in ince türü sayfayı açar, yedeğe düşülmez
✖ MB tür-sanatçı yedeği: kanıt kesişen satır aile olur…
✖ __wtgGenreDebug teşhisi…
```

Bu ağaçta **9/9 yeşil**. Fixture'lar canlının kendi listeleridir (mirror
sayfaları ve MB etiketleri yukarıdaki ölçümlerden).

### 3.3 30 seed ölçümü — `qa/dna-289/olcum.json`

Canlı şekil (`seedGenres = [kova]`), 2.88 ile aynı generic/uyum tanımı; her
satır 2.88'in kendi satırıyla karşılaştırıldı.

| kabul | sonuç |
|---|---|
| jazz-hop generic −10 | PASS (0,117) |
| downtempo generic −10 | PASS (0,067) |
| hip-hop generic ≤ 2.88 | PASS (0,70) |
| nu-disco ≤ taban | PASS (0,017) |
| indie ≤ taban | PASS (0,10) |
| **hiçbir seed 2.88'den kötü değil** | PASS (0 satır) |
| **30/30 satır 2.88 ile aynı liste** | PASS |
| **ilgili türler fine/neighbours satırlarında kovadan gelmiyor** | PASS (0 sızıntı) |

Toplam: generic 0,257 → **0,157**; uyum 0,748 → **0,78**. (2.88 ile birebir.)

Hip-Hop/Rap satırları (2.88'in canlıda ✅ olan satırı) değişmedi; ilgili türleri
artık kovanın «Rap, Pop Rap, Gangster Rap…» listesi değil, gösterilen ince
sayfanın kendi listesi:

```
29 jay z    → fine [hardcore-hip-hop, pop-rap]  ilgili: Hip Hop, East Coast Hip Hop, Gangster Rap,
                                                         Alternative Hip Hop, Queens Hip Hop, Rap, Trap…
30 doja cat → fine [pop-rap]                    ilgili: Rap, Trap, Hip Hop, Southern Hip Hop, Dance Pop
```

### 3.4 Kapılar

```
npm test            → 517/517 pass (seri)
npx tsc --noEmit    → 0
npx prettier --check src → temiz
npm run design-lint → PASS (source): 0 violations
```

## 4. Sınırlar / notlar

- Mirror'da sayfası olan ama **kendi başına tür olan** kovalarda (Downtempo,
  House) ilgili türler o sayfanın kendi relatedGenres'ıdır — 2.87 ölçümü bunları
  zaten aile sayıyor; 2.89 onları değiştirmedi (30/30 aynı liste).
- Roosevelt gibi ince türü olmayan + sayfasız kovada ilgili tür **uydurulmuyor**;
  satır flyout'un komşularıdır (görsel/kimlik fine sayfada varsa oradan alınır).
- Dist ve canlı kontrol Jack'te; bu kart yalnız kaynak + ölçüm üretir.
