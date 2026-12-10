# YAKALA — canlı Spotify'dan AX dökümü + kare (Jack'in işi)

Bu dosya **yakalama** tarafını tarif eder. Değerlendirme tarafı (`check.mjs`) bu dizinde ve
senin ürettiğin dosyaları okur. Host'ta GUI otomasyonu yok: her adımı sen elle yaparsın,
hat yalnız okur.

## 0. Kural (değişmez)

- Uygulamayı kapatma/restart etme; yalnız oku ve ekran görüntüsü al.
- AX dökümü **olduğu gibi** yapıştırılır: satırları düzeltme, sıralama, kısaltma yok.
  Kısaltırsan `check.mjs` eksik düğmeyi FAIL yazar — bu doğru davranış, dökümü sen tamamla.
- Accessibility izni yoksa yakalama **yapılmamış** sayılır: run-dir'e `ax.txt` koyma,
  kareyi koy ve not düş. Sonuç UNVERIFIED kalır; sahte PASS üretilmez (şart: TRIYAJ §4).

## 1. Koşum dizini

Tek koşum = tek dizin, dört senaryo = dört alt dizin:

```
qa/live-e2e/runs/2026-12-09-nujabes/
  01-collapsed/{ax.txt,frame.png}     raf kapalı (kapsül)
  02-open/{ax.txt,frame.png}          raf açık (S2 paneli)
  03-deep/{ax.txt,frame.png}          "Komşular" ile derin panel (S3)
  04-genre-card/{ax.txt,frame.png}    "Keşfet"/"Tür kartı" modalı açık
```

Dosya adları birebir `ax.txt` ve `frame.png` olmalı — `check.mjs` başka ad aramaz.
İstersen senaryo başına `expect.json` ekle (bkz. §4).

## 2. Adımlar

Her senaryoda üç iş var: **(1)** durumu kur, **(2)** `get_app_state` ile AX dökümünü al,
**(3)** pencere karesini al. Sonra bir sonraki senaryoya geç.

1. **01-collapsed** — Spotify'da parçayı çal, raf kapalıyken bekle.
   - `get_app_state` çıktısını `01-collapsed/ax.txt`'ye yapıştır.
   - Kare: `screencapture -x -l <winID> qa/live-e2e/runs/<run>/01-collapsed/frame.png`
     (`<winID>`: `osascript -e 'tell app "Spotify" to id of window 1'` yerine pencere kimliğini
     kendi aracınla al; ekran kaydı izni yoksa `screencapture -x -R` ile pencere bölgesi).
2. **02-open** — Rafı aç (düğme etiketi `Bir kademe kapat` olur, 2.61+ sürümlerde `Kapat`).
   Komşular satırları **gelene kadar bekle** ("Komşular yükleniyor…" iken yakalama → FAIL).
   - `02-open/ax.txt` + `02-open/frame.png`.
3. **03-deep** — `Komşular` düğmesine bas, üç kolonlu panel otursun (Türler / Komşular / Detay).
   - `03-deep/ax.txt` + `03-deep/frame.png`.
4. **04-genre-card** — `Keşfet` (2.61+ `Tür kartı`) ile modalı aç, içerik yüklensin.
   - `04-genre-card/ax.txt` + `04-genre-card/frame.png`.

Not: aynı parça ve aynı arayüz dili (TR) kalsın; `check.mjs` etiketleri TR ve EN kabul eder ama
senaryolar arası dil karışırsa komşu satırı sayısı karşılaştırılamaz.

## 3. AX dökümünün beklenen satır biçimi

`get_app_state` çıktısı satır satır şu biçimde gelir (2.58 canlı örneği,
`fixtures/ax-258-open.txt`):

```
26 düğme Electronica Help: … Source: iTunes
29 düğme (expanded) Bir kademe kapat
36 düğme Radyo
37 düğme Komşular
38 düğme Keşfet
```

Ayrıştırıcı (`core.mjs` → `parseAx`) şunları tanır:

- `N <rol> [(flag)] <ad> [Help: <yardım metni>]`
- roller: `düğme/button`, `metin/text`, `başlık/heading`, `satır/row`, `liste/list`,
  `liste öğesi/listitem`, `hücre/cell`, `grup/group`, `pencere/window`, `bağlantı/link` …
- flag'ler: `(expanded)`, `(collapsed)`, `(seçili)`, `(disabled)` …
- `Help:` (ya da `Yardım:`) ikiye ayrılır: ad ↔ yardım metni. Tür düğmesi, yardım metninde
  `Source:` / `Kaynak:` taşıyan düğmedir.
- Rolü tanınmayan uzun satırlar tanım metni sayılır (`(e)` çelişki taraması bunları okur).

Dökümde satırlar `satır`/`liste öğesi` olarak görünüyorsa komşu satırı sayısı onlardan çıkar;
görünmüyorsa sayı 0 raporlanır ve `expect.json` ile sabitlenmediyse bu bir FAIL değildir.

## 4. `expect.json` (opsiyonel)

Senaryonun beklenenini sabitlemek istersen run-dizin'e koy:

```json
{ "scenario": "open", "neighbors": 5 }
```

- `scenario`: `collapsed` | `open` | `deep` — verilmezse raf düğmesinden çıkarılır.
- `neighbors`: komşu satırı sayısı beklentisi; verilirse sayı birebir eşleşmezse **FAIL**.
  Açık panelde ürün 5 satır çiziyor (S2), derin panelde 6 (S3) — sürümle değişirse buraya yaz.

## 5. Değerlendirmeyi çalıştır

```bash
node qa/live-e2e/check.mjs qa/live-e2e/runs/2026-12-09-nujabes/02-open
# → <run>/02-open/result.md + result.json, çıkış kodu 0 PASS / 1 FAIL / 2 UNVERIFIED
```

Dört senaryoyu tek tek çalıştır (her biri kendi `result.md`'sini yazar). Kanıt olarak
`result.md` + `frame.png` + `ax.txt` kartın ekinde kalsın; `result.json` içindeki
`inputs.axSha256` / `inputs.frameSha256` hangi dökümün değerlendirildiğini sabitler.

## 6. İyi yakalama / kötü yakalama

| Durum | Sonuç |
|---|---|
| Komşular satırları yüklendikten sonra yakalandı | PASS yolu açık |
| "Komşular yükleniyor…" iken yakalandı | `(c)` FAIL — komşu düğmesi hazır değil |
| AX dökümü yalnız düğmeler, satırlar yok | `(d)` 0 satır raporlanır (FAIL değil) |
| Kare yok | `frame` FAIL — kanıtsız sonuç yok |
| Accessibility izni yok | `ax.txt` yok → UNVERIFIED |
| Dökümden bir satır silinmiş | eksik düğme → FAIL (born-red, `selftest.mjs` 01–03) |
