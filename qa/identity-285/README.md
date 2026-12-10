# qa/identity-285 — sanatçı kimliği (2.85.0, DNA/282 Kart C)

MusicBrainz'e **isimle** sormak iki gerçek hatayı üretiyordu:

- «Roosevelt» → `artist:"Roosevelt"&limit=1` **Roosevelt Sykes** (US piano blues) dönüyor; parçanın sanatçısı
  Kölnlü nu-disco prodüktörü **Roosevelt** (DE). Aynı sayfada beş ayrı «Roosevelt» var (2 emo grubu, bir
  featuring sanatçı, Sykes ve DE prodüktör) — isim tek başına kimlik değil.
- «Uyama Hiroto» → isim sorgusu **boş** dönüyor; MusicBrainz sanatçıyı **宇山寛人** olarak tutuyor.

## Çözüm sırası (ürün kodu: `src/sources/artist-identity.ts`)

1. **`url`** — `GET /ws/2/url?resource=<spotify|deezer sanatçı URL'si>&inc=artist-rels` → MBID.
   In-app: parçanın Spotify sanatçı id'si (`open.spotify.com/artist/<id>`). Ölçümde Deezer kimliği kullanıldı
   (sahip verisinde Spotify id yok). Deezer id'si isim aramasından geldiği için cevabın adı da eşleşmek zorunda
   (yanlış Deezer id'si «La Oreja de Van Gogh» gibi bir yabancıya çözülüyor — gerçek gözlem).
2. **`ad`** — `artist:"X"` → yoksa `alias:"X"` (Latin dışı adlar) + **doğrulama**: adayın `type`/`country`'si ve
   MusicBrainz etiketleri seed'in bilinen türleriyle en az birinde kesişmeli. Alias adayı tür kanıtı olmadan kabul
   edilmez; tür kanıtı yoksa ad eşleşmesinin tek aday olması gerekir.
3. **`isrc`** — `recording?query=isrc:<isrc>` → artist-credit id'leri. ISRC çalan parçanın kendi kimliğidir;
   `/ws/2/isrc/<id>` kaynağı artist-credit döndürmüyor, o yüzden recording sorgusu kullanıldı.
4. **`null`** — hiçbiri kanıtlanmadıysa **çözülmedi**: satır gizlenir, yanlış sanatçıyla satır üretilmez.

Önbellek: `wtg:mbid:<spotifyId>`, 30 gün (`readCachedIdentity`/`writeCachedIdentity`).
MusicBrainz disiplini: 1 istek/s (`src/sources/budget.ts`), `User-Agent` zorunlu, 503'te geri çekilme (testlerde
ve ölçüm betiklerinde de aynı).

## Dosyalar

| Dosya | Ne |
|---|---|
| `probe*.mjs` · `probe*-sonuc.json` | gerçek keşif istekleri (url ilişkisi, alias, ISRC, artist detayı) |
| `fixtures/` | born-red fixture'lar: **kaydedilmiş gerçek MusicBrainz yanıtları** (uydurma yok) |
| `fixtures-yap.mjs` | fixture'ları probe çıktılarından üretir |
| `tablo.mjs` → `tablo.md` · `tablo.json` | 30 seed: taban MBID vs yeni MBID, yöntem, doğruluk kanıtı |
| `kanal.mjs` → `kanal.md` · `kanal.json` | albüm kanalı: isim sorgusu vs kimlik sorgusu kaç parçayı buluyor |
| `mb-onbellek.json` | yanıt önbelleği (tekrar koşu istek atmaz) |
| `istekler.jsonl` | her isteğin satırı (url, durum, ms, boyut) |

Test: `src/__tests__/artist-identity.test.mjs` (born-red + doğrulama + önbellek + ürün yolunun kendisi).

## Sonuç (gerçek veri, 30 seed)

- Yeni çözüm **29/30**, çözülemeyen **1** (`goodvibes sound`: ISRC MusicBrainz'de yok, sanatçının tür etiketi yok,
  url ilişkisi yok → kural 1c gereği satır gizlenir).
- **Yanlış eşleşme 0.** Her satır url-ilişkisi roundtrip'i, ISRC kaydı ya da ad/alias + tür kesişimi ile kanıtlı.
- Tabanın **kanıtlı yanlış** olduğu 2 satır: `roosevelt` (Sykes blues → DE prodüktör) ve `jungle`
  (Jungle Brothers hip hop → UK Jungle, funk/electronic). Tabanın isim sorgusu 1 seed'de tamamen boş
  (`l imperatrice` — kesme işareti), 4 seed'de etiketi hiç yok (isim tutuyor ama kanıt yok).
- Albüm kanalı: taban sorgusu 25/30, kimlik sorgusu çözülen 29 seed'de **26/29** — 1 kazanç (L'Impératrice),
  0 kayıp. Yani kanal daralmıyor; kazanç, yanlış sanatçıya çözülmenin kapanması ve sanatçı düzeyindeki
  etiket/aile satırlarının artık kanıtlı kimlikten gelmesi.

## Kapsam dışı bırakılan (dürüst sınır)

- `src/utils.ts` → `lookupArtists` (tür merdiveni) hâlâ MusicBrainz sanatçı etiketini **isimle** okuyor; aynı
  isimli sanatçıların etiketleri karışabilir. Bu kartın dosya sahipliği dışında (2.84 aynı dosyalarda koşuyor) —
  ayrı kart konusu.
- ListenBrainz `similar-artists` kimlik doğrulaması yok; aynı çözümü (MBID) oraya bağlamak ayrı iştir.
- In-app `familyMusicBrainzRecording` yolunda ISRC rung'u, parça ISRC'si bilindiğinde çalışır; bugün
  `TrackQuery` ISRC taşımıyor (Deezer track lookup'ı gerekir) — modül destekliyor, ölçüm betiği kullanıyor.
