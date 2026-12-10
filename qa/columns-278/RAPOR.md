# 2.78.0 — sütun görselleri: kapanış raporu

Kart: `t_72b2e6bd` · taban: 2.77 (`b26a1f5`) · kapsam: `src/flyout-columns.ts`,
`src/flyout-columns.scss`, `src/__tests__/columns-278.test.mjs`, `qa/columns-278*`.
Başka ürün dosyasına dokunulmadı.

## Kök neden

Sütunların görselini kuran kod (`rowImage`, app.tsx) `<div class=…>C<img src=…></div>`
üretiyor: `<img>` için **hiçbir ölçü kuralı yok**. Canlı ölçüm (CDP, kurulu
`b26a1f5`): `.wtg-col-avatar-lg` 56×56, içindeki `img` **640×640, position static,
display block** → kutuya yalnız görselin sol üst köşesi düşüyor; harf (`C`) de
DOM'da görselin yanında kalıyor. Kapak 64 px'te aynı: «bulanık renk lekesi».

## Karar

1. **Görsel kutuyu doldurur.** `.wtg-col-cover img, .wtg-col-avatar img`
   `position:absolute; inset:0; width:100%; height:100%; object-fit:cover;
   display:block`; kapsayıcı `position:relative` (kapak zaten `overflow:hidden`,
   avatar yuvarlak → daire korunur). Ölçüm: kapak 64×64, avatar 56×56, benzer
   sanatçı 28×28 — `img` `getBoundingClientRect` = kapsayıcı, `offset 0,0`.
2. **Harf yalnız yedek.** Sütunun kendi kurucusu (`art`) harfi `<span
   class="wtg-col-letter">` olarak basıyor; `img` `load` olunca harf **DOM'dan
   çıkıyor**, `error`'da `img` düşüyor ve harf kalıyor. Görsel yoksa yalnız harf.
   (Kutu `aria-hidden`; harf dekoratif, adı satır taşıyor.)
3. **URL boyutu.** Spotify tek varlığı sabit boyutlarda sunuyor; hash'in ilk 16
   hanesi boyutu adlandırıyor. CDN'de ölçüldü (`curl -o /dev/null -w %{size_download}`):
   - albüm `ab67616d0000b273` (640) = 53 700 B → `ab67616d00001e02` (300) = 17 187 B
   - sanatçı `ab6761610000e5eb` (640) → `ab6761610000f178` (320) = 7 161 B
   `columnImage` yalnız bu iki bilinen 640 öneki için küçük eşi seçiyor; başka
   kaynak (fixture, CDN dışı, zaten küçük) aynen geçiyor.

## Kanıt

- `qa/columns-278-born-red.mjs`: **2.77 kaynağından derlenen taban KIRMIZI**
  (`1-parca-kapagi: img width 640 vs box 64`, `2-sanatci-avatari: img 640×640 vs
  box 56×56`), **aday YEŞİL**, iki mutant KIRMIZI (ölçü kuralı silinince görsel
  yine 640; `load` dinleyicisi silinince harf görselin yanında kalıyor).
  Loglar: `_tmp/columns-278-born-red/*.log`.
- `qa/columns-278/once/` (2.77) ve `qa/columns-278/sonra/` (2.78): parça kapak
  sütunu + sanatçı sütunu kareleri, `*-yakin.png` 4× yakın çekim (kırıkta büyük
  görselin köşesi, düzgünde resmin tamamı) ve `rects.json` ölçümleri.
- Birim: `src/__tests__/columns-278.test.mjs` — 5 test: URL boyut seçimi, kapak
  `img` + harfin `load` ile kalkması, `error` yedeği, görselsiz kutu, avatar
  56/28 boyutları. Taban kodunda `img` hiç kurulmadığı için bu dosya tabanda
  kırmızıdır.

### Ölçüm (sonra, `qa/columns-278/sonra/rects.json`)

| kutu | kapsayıcı | `img` | doğal | harf |
|---|---|---|---|---|
| parça kapağı | 64×64 | 64×64 (0,0) | 640×640 | yok |
| sanatçı avatarı | 56×56 | 56×56 (0,0) | 640×640 | yok |
| benzer sanatçı ×4 | 28×28 | 28×28 (0,0) | 640×640 | yok |

## Kapılar

- `npx tsc --noEmit`: temiz
- `npm run lint` (prettier --check src): temiz
- `npm run design-lint`: 0 ihlal (spacing 0/188, 9 izinli)
- `npm run build-local`: başarılı
- `npm test`: 427/427 geçti
- `qa/columns-277` (paylaşılan fixture/runner değişikliği sonrası): yeşil

## Not

`dist/` commit edilmedi (2.61'den beri sürüm commit'lerinde güncellenmiyor);
canlıya çıkacak dist kaynaktan üretilmeli — `npm run build-local`.
