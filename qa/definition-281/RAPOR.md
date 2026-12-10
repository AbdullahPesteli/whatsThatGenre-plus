# 2.81.0 — «bir müzik türü» totoloji tanımı + sütunlar açıkken flyout altında boş gövde

## Ne değişti

**1. Tanım kalitesi (`src/sources/genre-info.ts`)**

- `isGenreClassOnly()` — yalnız sınıf adı söyleyen metni tanım saymayan tek kapı
  (TR + EN): «bir müzik türü», «müzik tarzı», «alt tür», «türüdür», «a music
  genre», «genre of music», «type of music», «musical style», «subgenre of
  music». Boş metin tautoloji değildir.
- Wikidata'nın kısa açıklaması artık **yalnızca tautoloji değilse** öne eklenir;
  tautoloji ise ne önek olur ne de tek başına tanım sayılır (satır çizilmez).
- Aynı kapı Musicalyst metnine ve **son kapı** olarak birleşmiş `description`'a da
  uygulanır: hangi rotadan gelirse gelsin «bir müzik türü» satıra çıkmaz.
- **Canlı kök neden (a):** ayna (Musicalyst) tanımı geldiğinde `startGrace()`
  çağrılıyordu; 2 s'lik grace, hâlâ uçuşta olan **TR Vikipedi** isteğini kesiyordu
  (canlıda pop bu yüzden İngilizce aynaya düşüyordu). Grace artık yalnızca ayna
  veya Wikidata metni **fiilen tanım olarak seçildiğinde** başlar. Sıra korunur:
  TR Vikipedi → EN Vikipedi (`EN` etiketi) → ayna (en) → Wikidata kısa açıklaması
  (tautoloji değilse) → hiçbiri yoksa satır çizilmez.
- `cacheRevision`: **tr 7 / en 6**. Ayrıca `savedGenreInfo` ve boşta önbellek
  okuması, gövdesinde tautoloji satırı taşıyan kaydı **siler** (canlı
  `{description:"bir müzik türü\n…"}` kaydı bir daha ekrana gelmez).

**2. Yükseklik (`src/flyout-columns.scss`)**

- `.wtg-shelf-panel`: `align-items: stretch` → **`flex-end`**. Panel `bar.top − 8`
  alt çapasında kalır; flyout kendi içeriği kadar kalır, uzun sütun uzun kalır.

## Born-red (taban `d9db4d8` KIRMIZI → aday YEŞİL)

```
WTG_SRC=<base>/src node --test src/__tests__/genre-definition-quality.test.mjs
taban: 1/7 geçti (6 KIRMIZI) · aday: 7/7 yeşil
```

| test | taban | aday |
|---|---|---|
| `isGenreClassOnly` tablosu (TR+EN) | ✖ (fonksiyon yok) | ✔ |
| pop: TR totolojisi İngilizce paragrafın önüne geçmez | ✖ `"bir müzik türü\nPop music…"` | ✔ `"Pop music is a genre…"`, `definitionLang:en` |
| yalnız sınıf adı söyleyen ayna satırı hiç çizilmez | ✖ `"A music genre."` | ✔ `description:null` |
| Wikidata kısa açıklaması tautoloji değilse korunur | ✔ | ✔ (gerileme yok) |
| `cacheRevision` tr 7 / en 6 | ✖ 6/5 | ✔ 7/6 |
| ayna, uçuştaki TR Vikipedi'yi artık kesmiyor | ✖ ayna (en) | ✔ TR Vikipedi |
| tautoloji taşıyan kayıt reddedilir **ve silinir** | ✖ kayıt kalıyor | ✔ siliniyor |

Yükseklik (headless Chromium, `qa/definition-281/kolon-yukseklik.mjs`,
`WTG_QA_HEIGHT_281=1`, kare + `rects.json`):

| durum | taban (`once`) | aday (`sonra`) |
|---|---|---|
| flyout yalnız | 306 px | 306 px |
| flyout + parça sütunu | 306 px | 306 px |
| flyout + sanatçı sütunu (uzun sütun) | **662 px** (sütuna uzuyor) | **306 px** |
| son komşu satırı ile flyout zemini arası | **397 px** ← KIRMIZI | **41 px** (foot 28 + 12 padding + 1) |

Kareler: `qa/definition-281/{once,sonra}/{1-flyout-yalniz,2-sutun-acik,3-sanatci-sutunu}.png`
(+ `rects.json`, `probe.json`).

## 30 tür tablosu

`qa/definition-281/tablo.md` (`tür | önce | sonra | dil`), ham koşular
`once.json` / `sonra.json` (`interactive:true` — panelin kendi çağrısı).

- gösterilen metinde tautoloji: **taban 1 → aday 0** (tabanda `Soundtrack` =
  «müzik türü»; canlı karede pop aynı şekildeydi)
- TR tanım gösterilen tür: taban 6/30 → aday 9/30 (Pop, Rock, House, Techno,
  Trap, Ambient, R&B/Soul, Indie, Folk)
- İki koşu bağımsız canlı koşulardır; bir satırın tabanda TR, adayda EN olması
  Wikipedia'nın o an 429 vermesidir (`tried` alanı satır satır kayıtlı). Kuralın
  deterministik kanıtı yukarıdaki born-red testidir.
- **Kapsam dışı bulgu:** `World` türü «Drowned World/Substitute for Love» şarkı
  maddesini kendi sayfası sayıyor (`genrePageTitle` "world" kelimesini "Drowned
  World" içinde buluyor) — ayrı kart açılmalı.

## Kapılar

- `node --test src/__tests__/genre-definition-quality.test.mjs` → 7/7
- `node --test src/__tests__/flyout-height.test.mjs` → 4/4
- `node --test src/__tests__/genre-info.test.mjs` → 19/19
- `npm run typecheck` → temiz
- `npx prettier --check src` → temiz
- `npm run design-lint` → PASS, 0 ihlal (spacing 0/188, 9 izinli)
- Tam `npm test` bu kartta koşulmadı (2.79 `t_15f48fe8` yayın kapısını koşuyor);
  `dist/` commit edilmedi.

## Dokunulan dosyalar

- `src/sources/genre-info.ts` — tautoloji kapısı, grace sırası, revision 7/6
- `src/flyout-columns.scss` — panel `align-items: flex-end`
- `src/__tests__/genre-definition-quality.test.mjs` (yeni)
- `src/__tests__/flyout-height.test.mjs` (yeni)
- `src/__tests__/genre-info.test.mjs` — **yalnız 4 sayı**: tr kayıtlarının
  `revision: 6` → `7` beklentisi (2.81 revision'ı büyüttüğü için; assertion
  silinmedi/gevşetilmedi). Paralel 2.79 bu dosyada çalışıyorsa not düşüldü.
- `qa/discovery-headless.mjs` — 3 satır: `WTG_QA_HEIGHT_281` bayrağı + dispatch
  dalı (2.79 aynı dosyada CI/sandbox düzenlemelerini yapıyor; satırlar eklemeli).
- `qa/definition-281/**` — ölçüm hattı, tablo, kareler.

## Bilinen sınır

- `qa/definition-281/kolon-yukseklik.mjs` kare/rect üretir; suite'e bağlanmadı
  (Chromium koşusu; 2.79 yayın kapısını aynı makinede koşuyor). Kuralın
  stylesheet tarafı `flyout-height.test.mjs` ile her koşuda doğrulanıyor.
