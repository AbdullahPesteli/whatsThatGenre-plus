# Göz izi — bugün vs. önerilen (kart t_d8e53839)

Yöntem: her öğenin **sol kenarı + dikey ortası** bir durak sayılır. Duraklar soldan sağa, yukarıdan aşağıya okunur. İki durak arasında sola >24 px veya yukarı >24 px gidiliyorsa **geri sıçrama** sayılır. Hesap `goz-izi.mjs` ile yapılır, ham sayılar `goz-izi.json` içindedir.
Sınır: "önce" duraklarını canlı karelerden elle okudum (`goz-izi-once.png`, `goz-izi-once-flyout.png`). Bu bir okuma-sırası modelidir, gerçek göz takibi değildir. "Sonra" durakları prototipten ölçülen gerçek kutulardır.

## Sayılar
| Yüzey | Durak | Geri sıçrama |
|---|---|---|
| BUGÜN flyout + parça + sanatçı (zincir-278) | 40 | **14** (6 yukarı, 8 sola) |
| BUGÜN yalnız flyout (273-kirpik) | 20 | **6** (hepsi sola) |
| ÖNERİLEN S2 flyout | 13 | **0** |
| ÖNERİLEN S3 flyout + 2 sütun (1280 ve 1600) | 9 (+Çal dalıyla 10) | **2** (ikisi de sütun geçişinde yukarı) |

Sonuç: 14→2 ve 6→0. Kabul ölçütü sağlandı.
S3'ün kalan 2 sıçraması sütun geçişidir: seçili satırdan parça sütunu başlığına (4→13) ve parça sütunundan sanatçı sütunu başlığına. Sütunları üst kenarda hizalamak bunları sıfıra indirmez, çünkü satır akışın ortasındadır. Bu 2 sıçrama kabul edilmiş bir bedeldir.

## Bugünkü kare (numaralar `goz-izi-once.png` üzerinde, kırmızı = geri sıçrama)
Flyout kolonu: 1 «Pop» başlık → 2 «bir müzik türü · EN» → 3-4 sağ üstteki iki ikon (hedef, ^) → 5-7 üç düğme (Parça radyosu / Komşular / Tür kartı) → 8-18 satırlar → 19 «Tümünü aç» → 20 alt çapa.
Sıçramalar:
- 2→3: gözü başlıktan sağ üst köşeye çeker.
- 4→5, 7→8: ikonlardan ve düğmelerden satırlara dönüş.
- 9→10, 12→13, 15→16, 18→19: her satırda **ad → süre → sonraki satır adı** zigzagı. Süre en sağdadır, 7 kez sola dönülür.
- 20→21: alt çapadan breadcrumb'a büyük çapraz sıçrama.
- 23→24, 26→27, 29→30, 31→32 ve diğerleri: parça sütununda kapak, başlık, bağlantı, Çal ve ikincil 3 düğme (2×2 ızgara) arasında gidip gelme.
- 34→35, 37→38: sanatçı sütununda başlık ve listelerin sol/sağ geçişleri.

## Bağlamsız öğeler
| Öğe | Sorun |
|---|---|
| Sağ üstte iki küçük ikon (hedef, ^) | Etiketsiz. Birincil değil ama başlıkla aynı yükseklikte olduğundan göz ilk 3 saniyede buraya gider. |
| «EN» (başlığın altında) | Dil kodu, kullanıcıya bilgi taşımıyor. |
| DEEZER mikro kaynak, alt çapada | 10 px büyük harf, kapsülde tür ve Komşular'la aynı ağırlıkta. Etiket mi, düğme mi belli değil. |
| «F» harf avatarı | Görsel yokken harf geliyor. Harf kimliksiz, yanlış sanatçıyı çağrıştırıyor. Önerilen tasarımda avatar yok. |
| «Benzer sanatçı · Spotify» (her satırda) | Aynı etiket 3 kez tekrar ediyor, satırı 2 satıra böler, neden bilgisi taşımıyor. |
| 3 düğme şeridi (Parça radyosu / Komşular / Tür kartı) | Üç eşit birincil eylem, hiçbiri öne çıkmıyor. |
| Parça sütununda 4 düğme (Çal, Sıraya ekle, Parça radyosu, Buradan devam et) | Dörtlü 2×2 ızgara. Çal öne çıksa da üçü onunla yarışıyor. Parça radyosu flyout'ta zaten var. |
| Sanatçı sütununda «Profile git» ve 3 ayrı liste | Çok katmanlı, sütun başlığı «SANATÇI» + sağında adı yineliyor. |

## Önerilen tek okuma yolu
*ne çalıyor (tür) → neden bu tür → yakınlar → derinlik*, aynı sol→sağ ve yukarı→aşağı akışta.
1. Kapsül (S1): yalnız tür adı, 1 kelime.
2. Flyout başlık (20/24 600): tür adı.
3. Flyout alt satırı: «Deezer etiketi · geçmişinde 116 parça». Tek satır, neden bu tür.
4. «Yakınlar» etiketi.
5. 5 komşu satırı: parça adı + «sanatçı · ortak tür 1-2». Ad ve neden birlikte tek bakışta.
6. Alt sağda «Tür kartı →». Tek ikincil bağlantı, her yerde aynı yer.
7. Sütun 1 (parça): ad, sanatçı bağlantısı, **Çal** (tek kırmızı eylem), ortak türler.
8. Sütun 2 (sanatçı): ad, Geçmişinde (4 parça), Türler (çip). Çip tıklamak flyout'u o türe çevirir ve döngüyü kapatır.

Kaldırılanlar: sağ üst ikonlar, «EN», 3 düğme şeridi, süre sütunu, her satırdaki «Benzer sanatçı · Spotify», DEEZER mikro kaynak, harf avatar, «Tümünü aç», breadcrumb, «Sıraya ekle / Parça radyosu / Buradan devam et / Profile git».

## Kelime tavanları (ölçüldü, `goz-izi.mjs` çıktısı)
| Yüzey | Ölçü | Tavan |
|---|---|---|
| Kapsül | 1 kelime | ≤4 |
| Flyout (satır adları hariç, görünür metin) | 18 (ham 39) | ≤40 |
| Sütun başlığı | 1 («Parça», «Sanatçı») | ≤3 |
