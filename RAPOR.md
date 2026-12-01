# 2.11.1 — Sanatçı panelinde geri dönüş

**Yerel aday hazır.** Benzer sanatçı aynı panelde açılır; profil yalnız ayrı **Profili aç** eylemiyle açılır. ←, Alt+Sol ve Backspace önceki sanatçıya döner. Son 10 geri adımı panel kapanana kadar saklanır.

![Solda A→B: geri düğmesi odakta. Sağda B→A: Midnight Circuit başlığı odakta, geri düğmesi yok.](qa/evidence-2111/once-sonra.png)

*Kare: 900×800 başsız Chrome’da gerçek fare/klavye ile çizilen panel, iki durum yan yana. Soldaki uzun ad 2.11.0’ın tek satır/üç nokta davranışını korur; tam ad başlığın ipucunda ve panelin erişilebilir etiketinde bulunur.*

## Davranış

| Senaryo | Doğrulanan sonuç |
| --- | --- |
| A → benzer B | Aynı panel DOM öğesi, başlık B, ← görünür, profil rotası yok. |
| ← ile B → A | Son adım tüketilince ← gizli; A başlığı odakta, kaydırma 0. |
| 11 ileri tıklama | Başlangıçla birlikte 12 ayrı sanatçı; tam 10 geri dönüş. En eski A düşer, kalanlar ters sırada. |
| Aynı sanatçıya tekrar tıklama | Gerçek ızgara tıklamasında aynı Spotify kimliği tekrar geçmişe girmez. |
| × → yeniden aç | Eski adımlar gelmez; kapatma odağı açan ızgara düğmesine döndürür. |
| Tab / Alt+Sol / Backspace / Esc | Başlıktan ilk Tab ←; iki geri kısayolu birer adım; Esc kapatır ve odağı açan düğmeye döndürür. |
| Satırın sağ ucu | Chevron yerine sağ bölmesi işaretli panel simgesi; `aria-label` ve `title` aynı: `<sanatçı> panelini aç`. Açıklama İngilizcede de sınandı. |
| 320 px çekmece | A→B→A; başlık ve kapatma düğmesi çakışmaz. |

## Taban ve mutantlar

2.11.0 kaynak devri `5fac43a0d1b52b0334e525494a6c28d71870d23c`; taban dist SHA-256 `84b9406ef3f159cfd6dae45b9f1771e6778eea1c2d9af3b8c914a32b1481ee81`. Aynı yeni başsız test tabanda A→B’ye ulaştı ve «Geçmişli gezinmede geri düğmesi var» kontrolünde **çıkış 1** verdi. Aday **çıkış 0**.

`node qa/artist-history-mutants.mjs`: temiz kopya bayt bayt aynı ve yeşil. Her hata ayrı kaynak kopyasında derlendi; derleme başarılı, davranış testi belirtilen iddiada kırmızı.

| Mutant | Hedef kontrol | Çıkış |
| --- | --- | ---: |
| ← hep gizli | Geçmişli gezinmede geri düğmesi var | 1 |
| Sınırsız yığın | Geçmiş en çok 10 geri adımı tutar | 1 |
| Ardışık aynı sanatçı | Aynı sanatçı art arda geçmişe eklenmez | 1 |
| Kapanışta geçmiş korunur | × ile kapanıp açılınca geçmiş boş | 1 |

## Regresyon ve teslim

- `npm test`: **230/230**. İlgili İngilizce erişilebilir etiket beklentisi yeni sözleşmeye uyarlandı; ayrıca `title` eşitliği kontrol edildi. Satır metni, sıra, panel kimliği, odak ve rota kontrolleri korundu.
- `npm run typecheck`, `npm run lint`, `npm run build-local`: **0**. Mevcut Sass legacy API uyarısı sürüyor. `python3 scripts/generic-veri-tara.py`: **43 dosya, 0 eşleşme**.
- 2.11.0 tipografi ve seçili ızgara testleri yeşil; 696 ve 760 px kartlarda yatay taşma **0 px**, parça ve benzer satırları **36 px**. Tipografi mutantları 4/4, yan panel 5/5, fare 3/3, tür eşleme 3/3 beklenen yerde kırmızı.
- Başsız regresyon: 26/26 fare/tekerlek; 7/7 genel senaryo ve tadımlık; sanatçı paneli, yan panel, benzerleri genişletme, dört relevance senaryosu ve 125 türde eşleme (42 eşleşme; 125 soğuk → 0 sıcak çağrı) geçti.
- Eski `WTG_QA_RELATED=1` yerleşim kontrolü **hem 2.11.0 tabanında hem adayda** aynı iddiada kırmızı: iki sütun döneminden `4px 12px` gap bekliyor, tek sütunlu panel `4px` veriyor. Dört eski mutant aracı da iki uçta aynı yerde duruyor: `artist-panel-mutants` (`multi-panel` deseni), `related-disclosure-mutants` (`no-scroll-into-view` deseni), `discovery-layout-mutants` (kaydırma deseni), `discovery-mutants` (`related-name` filtresi hedef testi seçmiyor). Bu kapılar geçer sayılmadı ve değiştirilmedi.
- Aday dist SHA-256: `3ece67a99b78f75fc677400d2cd39fc9366e1421a730fd4237778c47bbe1d5fc`. İzole kopyadan yeniden derleme bayt bayt aynı.
- Ölçüm ortamı: localhost sentetik Spotify fikstürü ve `--headless=new --mute-audio` Chrome; canlı Spotify ölçümü, kurulum, push, merge yok.

Yeniden koşu: `WTG_QA_PANEL_HISTORY=1 node qa/discovery-headless.mjs <çıktı-dizini>` (taban kırmızısı için `WTG_QA_DIST=<2.11.0 dist>` ekleyin).
