# 2.75.0 — komşu sayımı: ekranda çip var, parça türü yok

2.69'un 5 parçalık sayımı, **canlı senaryosuyla** yeniden koşuldu: parçanın kendi
tür sonucu yok (`metadata.genre` boş, tür araması boş döner), ekrandaki tek tür
hapı **sanatçı/Deezer** yolundan geliyor (`Hip-Hop/Rap · Deezer`, kardeş kayıttan).

Fikstür: 5 parça (aynı sanatçı), her biri için kardeş kayıtta Deezer gözlemi;
katalog (`queryArtistOverview`) her sanatçı için 5 üst parça döndürür — yani
satırlar **var**, soru yalnızca «soruluyor mu?».

Komut (aynı script, iki ağaç):

```bash
node qa/neighbours-275/counts.mjs candidate                     # aday ağaç
WTG_SRC=<taban>/src node qa/neighbours-275/counts.mjs base      # 2.71 tabanı
```

| metrik | taban (2.71 `b6cfad8`) | aday (2.75.0) |
| --- | --- | --- |
| `hasGenres` doğru olan parça | 0 / 5 | **5 / 5** |
| `evidenceCount` (parça başı) | 0 | **1** (Hip-Hop/Rap · Deezer) |
| katalog sorusu atan parça | 0 / 5 | **5 / 5** |
| dönen komşu satırı (toplam) | 0 | **30** (parça başı 6) |
| `lastReason` | `no-genres` (5/5) | `rows` (5/5) |
| GraphQL isteği (parça başı) | 0 | 17 |
| `fetch` isteği (parça başı) | 0 | 2 |

Ham çıktı: `counts-base.json`, `counts-candidate.json` (aynı klasör).

## Ne değişti

- `src/app.tsx` `paint()`: `setGenres` artık **ekrandaki bütün çiplerden** besleniyor
  (`result.genres` + `artistChips(...)`), tekrar eden ad tek satıra iniyor
  (`mergeGenreEvidence`). Taban yalnız parça sonucunu veriyordu; parça sonucu
  yokken `evidence` boş kalıyor, `hasGenres()` false oluyor, `neighborTracks`
  «no-genres» ile hiç istek atmıyordu.
- `setupTrackActions`: `chipEvidence()` kanıt listesine kurulumda ve her
  `setGenres` çağrısında ekleniyor — ekranda tür hapı varken `hasGenres()` asla
  false değil.
- `neighborTracks`: tür henüz gelmediyse soru «no-genres» diye ölmüyor, en fazla
  4 s bekliyor ve `setGenres` geldiğinde yeniden yürüyor (geç gelen tür ilk
  soruyu boşa düşürmüyor).

Born-red: `src/__tests__/neighbours-275.test.mjs` — taban ağaçta 2 kırmızı,
adayda 3/3 yeşil.
