# 2.79.0 — yayın kapısı: kırmızı tablosu

Makine: MacBook-Pro-3.local (18 çekirdek, macOS 26.7.3). Chromium: sistem Google Chrome, **yalnız `--headless=new`**.
Ürün dosyası değişmedi; `dist/` commit edilmedi (kapı koşuları için `npm run build-local` ile üretildi).

## Koşular

| # | ağaç | komut | sonuç | log |
|---|------|-------|-------|-----|
| run0 | `d9db4d8` + uçuştaki 2.81 düzenlemeleri (ana ağaç) | `npm test` (eski: paralel, 18 dosya) | 427 test · 425 geçti · **2 kırmızı** · 68 s · load ~70 | `qa/suite-279/run0-preserial.log` |
| W1 | `d9db4d8` + bu kartın yaması (izole worktree) | `npm test` (yeni: `--test-concurrency=1`) | 427 · **427** · 0 · 3 dk 30 s | `qa/suite-279/run-w1-d9db4d8.log` |
| W2 | aynı | aynı | 427 · **427** · 0 · 3 dk 30 s | `qa/suite-279/run-w2-d9db4d8.log` |
| H0 | `6c74f35` (2.81 commit'i) temiz worktree, **düzeltme öncesi** | `npm test` | 438 · 426 · **12 kırmızı** | `qa/suite-279/head-6c74-before-fix.log` |
| A1 | `6c74f35` + bu kartın yaması (izole worktree) | `npm test` | 438 · **438** · 0 · 5 dk 12 s | `qa/suite-279/run-a1.log` |
| A2 | aynı | aynı (arka arkaya 2.) | 438 · **438** · 0 · 5 dk 27 s | `qa/suite-279/run-a2.log` |
| M1 | ana ağaç, **2.82 uçuşta** (`src/app.tsx`, `shelf.ts`, `cover-menu.ts`, `shelf-harness.mjs` yarım) | `npm test` | 438 · 420 · **18 kırmızı** (12'si H0'ın aynısı, 6'sı 2.82'nin yarım yaması) | `qa/suite-279/run1.log` |
| F1 | `63d99d6` (**bu kartın commit'i**) izole worktree | `npm test` | 438 · **438** · 0 · 5 dk 25 s | `qa/suite-279/run-final-63d99d6.log` |

Kabul: **A1 + A2 arka arkaya 2 kez 0 kırmızı** (438/438, aynı ağaçta, arada başka koşu yok).
Not: `M1` bilinçli olarak ana ağaçta alındı; 2.82 kartı 01:39'da başlayıp aynı ağaçta ürün dosyalarını yazdığı için
ana ağaçta o an yeşil ölçmek mümkün değildi (aşağıdaki «Çakışma» satırı).

## Kırmızı tablosu

| test | run0 / M1 | A1 | A2 | tek başına ×3 | taban `43114f7` tek başına | sınıf |
|------|-----------|----|----|---------------|----------------------------|-------|
| `bar-layout K2: full names and compact source have distinct computed styles` (Chromium `layout`) | run0 **KIRMIZI** — `Condition timed out` (flyout-259.mjs:175 → `load()`, 5 s sayfa hazırlık poll'u) | ✔ | ✔ | 3/3 ✔ (`bar-k2-alone-{1,2,3}.log`) | **KIRMIZI** — deterministik: `long/collapsed: overlaps 1: genre-source-badge×wtg-shelf-toggle` (`base-bar-k2.log`) | adayda **FLAKE-yük**; tabanda **ESKİ-kırmızı** (gerçek ürün kusuru, 2.77'ye kadar düzeldi) |
| `shelf in Chromium: S2 and S3 draw fixture catalog data and nothing else` (Chromium `data`) | run0 **KIRMIZI** — `TypeError: Cannot read properties of null (reading 'click')` (flyout-259.mjs:411), 4.0 s | ✔ | ✔ | 3/3 ✔ (`shelf-data-alone-{1,2,3}.log`) | ✔ (`base-shelf-data.log`) | **FLAKE-yük** (ilk kırmızının kaskadı + 18 eşzamanlı Chromium) |
| `quality layout: …` ×15 | run0 ✔ | ✔ | ✔ | — | — | KASKAD (tek `verifyShelf()` promise'i; hakemdeki 15 kırmızı ilk kırmızının tekrarı) |
| `layout: known genres occupy their own visible band at both dock heights` | run0 ✔ / M1 **KIRMIZI** (`ENOTEMPTY` — bu kartın ilk teardown denemesi) | ✔ | ✔ | ✔ (`base-layout-known.log` tabanda da ✔) | ✔ | KASKAD/artefakt — teardown yarışı, `rm().catch()` ile kapatıldı |
| `wtg-now-playing-dom`: `… Turkish note …` ×9, `English card never renders a Turkish seed note…`, `Zorbling Core…`, `selecting a hidden genre…` | H0 **KIRMIZI** (12) — `.wtg-info-description` hiç çizilmiyor | ✔ | ✔ | dosya tek başına 22/22 ✔ | — | **REGRESYON** (aşağıda) |
| `port-acceptance: P1 green: popover contract is implemented`, `shelf state: Esc…` ×2 | M1 **KIRMIZI** | ✔ | ✔ | temiz `6c74f35`'te ✔ | — | **2.82 uçuşta** — bu kartın konusu değil, ürün dosyası 2.82'nin |

## REGRESYON satırı (düzeltildi)

**Belirti:** `6c74f35`'te (2.81) 12 test kırmızı: kart hiç çizilmiyor (`click renders the card, not only a loading modal`, `actual: null`).

**Kök neden:** testler `localStorage`'a «sıcak» tanım kaydı yazıp kartın onu servis etmesini bekliyor; kaydı
`revision: lang === "tr" ? 6 : 5` ile yazıyorlardı. 2.81 `cacheRevision`'ı **tr 7 / en 6** yaptı
(`src/sources/genre-info.ts:92`), `savedGenreInfo` revizyonu **tam eşitlikle** arıyor ve uymayan kaydı siliyor
(`genre-info.ts:556-570`) → kayıt düşüyor, kart kaynağa gidiyor, stub 404 dönüyor, `.wtg-info-description` hiç doğmuyor.
Ürün kararı (revizyon bump) doğru; bayat olan **test fikstürüydü**.

**Dar düzeltme (`src/__tests__/wtg-now-playing-dom.test.mjs`, bu kartın dosya sahipliği):** revizyon sabiti
kaldırıldı; fikstür artık kaynağın kendi ifadesinden okuyor
(`/const cacheRevision = \(lang: Lang\) => \(lang === "tr" \? (\d+) : (\d+)\)/`). Bir sonraki bump'ta test
«no description» diye 12 kez değil, kendi mesajıyla tek satırda düşer. **Hiçbir assert silinmedi/gevşetilmedi** —
not satırı, dili, `lang` etiketi ve araç ipucu aynı şekilde ölçülüyor.

**Kanıt:** düzeltme öncesi dosya 10/22 → sonrası **22/22** (`node --test src/__tests__/wtg-now-playing-dom.test.mjs`),
tam suit **438/438** (A1, A2).

## BİLİNEN satırı: `760 !== 420`

`qa/discovery-headless.mjs:486` (`assert.equal(dom.width,420)`) — **yalnız** betik hiçbir `WTG_QA_*` env'i olmadan
çalıştırıldığında girilen «default» dalda. `npm test` bu dalı **hiç koşmuyor** (Chromium koşuları `qa/shelf-harness.mjs`
üzerinden `WTG_QA_SHELF`/`WTG_QA_FLYOUT` ile geliyor; grep: `discovery-headless` yalnız `shelf-harness.mjs` ve
`shelf-layout.test.mjs` yorumunda).

Ölçüm: aynı komut **tabanda da, uçta da** aynı yerde düşüyor →
`node qa/discovery-headless.mjs <dest>` · taban `43114f7`: `760 !== 420` (`disc-base.log`) · uç `d9db4d8`: `760 !== 420`
(`disc-cand-d9db4d8.log`). Yani regresyon değil, **ESKİ/harness kayması**: o dal 2.60'ın 420 px kart sözleşmesini
tutuyor, ürün ise 2.66'dan beri tür kartını tasarım varyantıyla çiziyor —
`src/claude-surfaces.scss:28-32` `:has(.wtg-design-genre) { width: min(760px, calc(100vw - 24px)) }`.
Aynı dala sırayla bakıldı: genişlik 760'a çekilince bir sonraki assert de düşüyor (`bgcolor` `rgb(24,24,24)`
beklenen `rgb(18,18,18)`), yani dal bir bütün olarak 2.66 öncesi sözleşme (avatar 40, kapak 48, 5 link…).
Bu dalı taşımak ayrı bir iş (tüm default matrisi yeniden yazmak) — bu kartta **sessizce atlanmadı**, burada
gerekçesiyle `BİLİNEN` olarak kayıtlı. Kapıyı etkilemiyor: `npm test` bu dalı koşmuyor.

## Çakışma (dürüstlük notu)

Aynı çalışma ağacında (`~/wtg-s12`) üç kart birden koştu:

- `t_017fb8ee` (2.81) 01:04→01:36, commit `6c74f35` — kendi commit'ine `qa/discovery-headless.mjs`'deki **bu kartın
  üç harness düzeltmesini de** aldı (dosya ortak; `git add` genişti). İşlevsel olarak uçta duruyorlar.
- `t_48a0ec36` (2.82) 01:39'da başladı ve **hâlâ uçuşta**: `src/app.tsx`, `src/shelf.ts`, `src/cover-menu.ts`,
  `src/flyout-columns.*`, `src/__tests__/shelf-harness.mjs` yarım. `M1`'deki 6 kırmızı (Esc/popover sözleşmesi)
  bunun yarım yamasıdır; temiz `6c74f35`'te aynı testler yeşil.
- Bu yüzden kabul koşuları (A1, A2) `6c74f35`'i sabitleyen izole bir worktree'de alındı; ana ağaçta 2.82
  commit'leyince aynı komut tekrar koşulmalıdır.

## Gevşetme denetimi (`git diff 43114f7 -- src/__tests__`)

Aralıkta `src/__tests__` toplam **18 satır silinmiş, 4452 eklenmiş**. Silinen satırların 5'i assert:

| silinen assert | neden (davranış bilinçli değişti) |
|----------------|-----------------------------------|
| `assert.deepEqual(f.model.explored, ["House"])` · `… ["House","House"]` | 2.74: `explored` → `asked` yeniden adlandı; yerine aynı sayımı daha sıkı ölçen assert var |
| `assert.equal(f.at(), "open")` ×2 | 2.74: «komşu yok → S3 yine açılır»; yerine yeni beklenti yazıldı |
| `assert.deepEqual(requests, ["queryArtistOverview","queryArtistOverview"])` | 2.69: ikinci rung çağrı listesi güncellendi (uçuş tekilleştirme sonrası profil aynı, çağrı sayısı farklı) |

Bu kartın kendi değişikliğinde **hiçbir assert silinmedi**: `wtg-now-playing-dom.test.mjs` diff'i yalnız 3 yorum
satırı + 1 fikstür literali (`revision: lang === "tr" ? 6 : 5`) siliyor, yerine kaynaktan okunan aynı değer geliyor.

## Kapılar (bu kartın yamasıyla, `6c74f35` tabanında)

- `npm run typecheck` → 0 hata
- `npx prettier --check src` → «All matched files use Prettier code style!»
- `npm run design-lint` → `PASS (source): 0 violations; spacing 0/188, 9 allowed`
- `npm test` → **438/438, iki kez arka arkaya**
