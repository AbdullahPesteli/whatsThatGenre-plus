# 2.50.0 — 72/64 px oynatma çubuğu

**UNMEASURED (canlı).** Spotify açılmadı, kuruluma ve canlı GUI’ye dokunulmadı. Aşağıdaki ölçümler gerçek dist ile başsız Chromium’daki sentetik çubuğa aittir.

| Yükseklik | Başlık | Sanatçı | Çipler | Toplam (6 px asgari alt payla) | Çakışma |
|---:|---:|---:|---:|---:|---:|
| 72 px | 18 px | 16 px | 22 px | 70 px | 0 |
| 64 px | 18 px | Gizli | 22 px | 52 px | 0 |

Üst pay 4 px; görünür bant araları 2 px. Ölçülen alt pay sırasıyla 8 ve 18 px. 64 px’te sanatçı görünür bir kutu üretmediğinden başlık–çip arası doğrulandı. Kapak 72 px’te 56 px + 8/8 px.

- `rects.json`, `hitmap.json`, `probe.json`: 72 ve 64 px × editorial/instrument/capsule (altı tür girdisi) × 670/760/900/1280 px; **24 kare, 24/24 görünür çip satırı, 0 hitbox ve metin çakışması, 92.004 prob noktası, 0 sapma**.
- Aynı matris durum işareti ile TR, EN ve `auto` ayarlarının her birinde 24/24 geçti (toplam 276.012 ek prob, sıfır sapma ve çakışma). Ürün iki dil destekler; `auto` üçüncü dil değil, otomatik dil seçimidir.
- **Born-red:** `e0e9ccf` ağacındaki dist SHA-256 `60be8646bd25b67a832a6e362509a79c33cdd2288e87613f91fbada252f41bdc`. Aynı 24 hücreli geometri testi çıkış 1: 72 px’te 12/12 sanatçı satırı kayıp; iki yükseklikte çip satırı 24 px. Sentetik tabanda geometrik kesişim ölçülmedi (sanatçıyı gizliyor); Jack’in bildirdiği canlı çakışma yeniden üretilmiş sayılmaz.
- **Mutant `artist-overlap`:** 72 px’te sanatçı çip bandına itildi. Çıkış 1; 9 hitbox ve 14 metin kesişimi, 174 prob sapması. **Mutant `chip18`:** çıkış 1; 9/9 hücre 22 px görünürlük eşiğinde kırmızı.
- `npm test`: 311/311. `npm run typecheck`, `npm run lint`, `npm run build-local`: geçti. `npm run design-lint`: 0 ihlal; briefteki 2 px sanatçı aralığı için tek, seçici/değer bazlı istisna.

```sh
WTG_QA_HITBOX=1 WTG_QA_EXACT=1 node qa/discovery-headless.mjs qa/hitbox-250
git show e0e9ccf:dist/whatsThatGenre-plus.js > .scratch/base-250.js
WTG_QA_DIST=.scratch/base-250.js WTG_QA_HITBOX=1 WTG_QA_EXACT=1 WTG_QA_VISIBILITY=1 node qa/discovery-headless.mjs .scratch/base-250
# Dil ayarları: WTG_QA_HITBOX=1 WTG_QA_EXACT=1 WTG_QA_VISIBILITY=1 WTG_QA_LANG=tr|en|auto
# Mutantlar: WTG_QA_HITBOX=1 WTG_QA_VISIBILITY=1 WTG_QA_MUTANT=artist-overlap|chip18
```

Aday dist SHA-256: `231b98e20b72bd00314dc16b899f02b04b8b380a34be9607170cd0f810fb7e4d`.
