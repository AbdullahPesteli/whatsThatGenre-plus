# 2.49.0 — çip satırı görünürlüğü ve kısa çubuk

| Sürüm | 72 / 64 px durum işaretli fikstürde çip satırı | Sonuç |
|---|---|---|
| 2.47.0 (`4ccd38b4…`) | 40 px, `flex`; yükseklik başına 12/12 görünür | Görünürlük yeşil; geometri kıyasın dışında |
| 2.48.0 (`f34b20a6…`) | 24 px, `flex`; yükseklik başına 0/12 görünür | Kırmızı: `visibility:hidden`, opacity 1, clip yok |
| İlk 2.49.0 adayı (`60be8646…`) | 24 px; yükseklik başına 12/12 görünür | Kırmızı: fikstürde 72 px’te sanatçı kayboldu; Jack’in gerçek 72 px penceresinde sanatçı ile çip çakıştı (`img_19a8aa06e317`) |
| Yeni 2.49.0 adayı (`bc7e60e1…`) | 22 px, `flex`; yükseklik başına 12/12 görünür | Yeşil: 72 px’te sanatçı–çip arası en az 2 px, 64 px’te yalnız sanatçı gizli; alt boşluk en az 6 px |

**2.48 fikstüründe kök neden:** Durum işareti metadata sütununun hazırlanmasını engelliyor; `dockHidden` satıra doğrudan `visibility:hidden` yazıyor.

**72 px fikstüründe kök neden:** Eski 24 px çip yüksekliğiyle bant bütçesi 74 px; sanatçıya ayrılan alan geri alınıyor. 22 px çip yüksekliğiyle, 4 px’lik başlık–sanatçı aralığı korunarak toplam bütçe 72 px’e iniyor. Gerçek Spotify DOM’u ölçülmedi; Jack’in karesi önceki derlemeyi gösteriyor, yenisini değil.

`visibility.json`: dört derleme, 72 ve 64 px. `hitmap.json` / `probe.json`: yeni adayda 24 kısa senaryo, 0 kesişim ve 0 sapma. Standart, TR durum işaretli ve EN durum işaretli koşuların her biri 42/42 geçti; 96 px yalnız ek kapsama. Aynı `chip-visibility.test.mjs` 2.48 dist’inde çıkış 1 (`row not visible`), yeni adayda `npm test` 311/311. Typecheck, lint, build-local ve design-lint (0 ihlal) geçti.

Kareler: 72 ve 64 px × 4 genişlik × 3 stil (kapsül dahil) × 2 desteklenen dil = 48 yeni kare. Türkçede `Komşular`, İngilizcede `Neighbours` doğrulandı. `auto` üçüncü dil değil; ürün yalnız TR/EN destekliyor. **Yeni adayın canlı kırpıntısı Jack’in kurulumundan sonra doğrulanacak.** Host GUI’ye dokunulmadı; kurulum yapılmadı.

Dist SHA-256: `bc7e60e183d986d5bdce2c7b7111db38966a65a4c337705d9b2641d4cf0bb977`.
