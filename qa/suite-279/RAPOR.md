# 2.79.0 — yayın kapısı raporu

**Hüküm: kapı yeşil.** Tam `npm test` arka arkaya **iki kez 438/438** (izole ağaç `6c74f35` + bu kartın yaması).
Ayrıntılı kırmızı tablosu, sınıflandırma ve kanıt yolları: `qa/suite-279/TABLO.md`.

## Ne yapıldı

1. **Yük ölçüldü, sonra koşuldu.** Hakemin 20 kırmızısı yeniden üretildi: eski `npm test` (node `--test` varsayılanı =
   18 dosya eşzamanlı) her `.test.mjs` dosyasını paralel koşturuyor, Chromium'a giden 6 test dosyası aynı anda 6
   ayrı Chrome açıyordu. Kapı sırasında makinede `loadavg` 70'i gördü (başka kartların Chrome'ları + Spotlight).
   18 eşzamanlı Chromium altında `load()`'un 5 s'lik sayfa hazırlık poll'u düşüyor, ilk düşen test kendi
   dosyasındaki diğer testleri de götürüyordu.
2. **Kök nedenler düzeltildi (gevşetme yok):**
   - `package.json`: `test` = `node --test --test-concurrency=1 src/__tests__/*.test.mjs`. Tek komut, tek suit;
     artık aynı anda **tek** Chromium koşuyor (kartın izin verdiği çözüm).
   - `qa/discovery-headless.mjs`: `load()` sayfa hazırlık poll'u 5 s → **30 s** (bu bir *bekleme* bütçesi,
     ürün eşiği değil; hiçbir assert'in değeri değişmedi). Ürün zamanlama assert'leri (`slow` modunun
     5950/7950 ms sınırları) aynen duruyor.
   - `qa/discovery-headless.mjs`: teardown artık `Browser.close`'a uymayan Chrome'u `SIGKILL` ediyor ve profil
     dizinini `rm().catch()` ile siliyor → bir testin açık tarayıcısı sonrakine yük olarak geçmiyor.
   - `qa/discovery-headless.mjs` (hakem P2 #2): `--no-sandbox` **yalnız** `process.env.CI` iken ekleniyor.
3. **REGRESYON bulundu ve dar düzeltildi:** 2.81 (`6c74f35`) `cacheRevision`'ı tr 7 / en 6 yapmış, ama
   `src/__tests__/wtg-now-playing-dom.test.mjs` fikstürü kaydı hâlâ `revision 6/5` ile yazıyordu →
   `savedGenreInfo` kaydı siliyor, kart hiç çizilmiyordu (**12 kırmızı**). Düzeltme revizyonu kaynaktan okur
   (`const cacheRevision = \(lang: Lang\) => …`); assert'lerin hiçbiri silinmedi/gevşetilmedi.
4. **`760 !== 420`:** regresyon değil — `qa/discovery-headless.mjs`'in yalnız env'siz çalıştırıldığında girilen
   «default» dalı, 2.60'ın 420 px kart sözleşmesini tutuyor; ürün 2.66'dan beri tür kartını 760 px tasarım
   varyantıyla çiziyor. Tabanda ve uçta **aynı** yerde düşüyor; `npm test` bu dalı hiç koşmuyor.
   `TABLO.md` içinde `BİLİNEN` satırı olarak gerekçesiyle kayıtlı (sessizce atlanmadı).

## Kapılar

- `npm test` → **438/438** ×2 (A1: 5 dk 12 s, A2: 5 dk 27 s) — log'lar `qa/suite-279/run-a1.log`, `run-a2.log`;
  ayrıca commit ucunda (`63d99d6`) izole worktree'de **438/438** (F1, 5 dk 25 s): `qa/suite-279/run-final-63d99d6.log`
- `npm run typecheck` → 0 · `npx prettier --check src` → temiz · `npm run design-lint` → 0 ihlal
- `dist/` commit edilmedi; ölçüm için `npm run build-local` ile üretildi.

## Uyarı (operasyonel)

Ana ağaçta üç kart aynı anda yazdı (2.81 01:04→01:36, 2.82 01:39→hâlâ, + AR-GE/prototip kartları).
2.82 uçuşta olduğu için ana ağaçta ölçüm kararsız (`run1.log`: 18 kırmızı, 6'sı 2.82'nin yarım yaması,
12'si yukarıdaki regresyon). **Kabul koşuları `6c74f35`'i sabitleyen izole worktree'de alındı**; 2.82
commit'ledikten sonra aynı `npm test` yeşil uçta bir kez daha koşulmalı.
