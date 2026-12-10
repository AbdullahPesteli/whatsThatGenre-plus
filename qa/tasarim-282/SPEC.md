# SPEC — flyout + sütunlar, tek okuma yolu (uygulama kartına çevrilebilir)

Kaynak: `prototip.html` (`#s1`/`#s2`/`#s3` ile açılır, `,k` geçişsiz). Ürün kodu bu kartta değişmedi.

## 1. Okuma yolu ve eylemler
*Tür adı → neden (1 satır) → yakınlar (parça + sanatçı + ortak tür) → derinlik (parça sütunu → sanatçı sütunu → tür çipi ile başa dön)*.
Her yüzeyde **tek birincil eylem**:
| Yüzey | Birincil eylem |
|---|---|
| S1 kapsül | Aç (kapsülün kendisi) |
| S2 flyout | Komşu satırı (tıkla → parça sütunu) |
| Parça sütunu | **Çal** (tek kırmızı #E5484D dolgu) |
| Sanatçı sütunu | Tür çipi (flyout'u o türe çevirir) |

İkincil: yalnız «Tür kartı →» (flyout alt sağ) ve sütunda sanatçı bağlantısı.

## 2. Düzen ve ölçüler
| Yüzey | Genişlik | Konum |
|---|---|---|
| Kapsül | içeriğe göre (1 kelime), yükseklik 32 | alt çapa = bar.top − 8, sol 16 |
| Flyout | 340 | kapsülün üstünde, sol 16 |
| Sütun 1, 2 | 280 | flyout'un sağında, 8 boşlukla, **üst kenar hizalı** |

- **Geniş (≥1200 px)**: flyout + parça sütunu + sanatçı sütunu yan yana, sağa açılır.
- **Dar (<1200 px, örn. 900)**: sütun flyout'un **yerine** geçer (aynı yuva, aynı 340 genişlik). Sütun başlığındaki 28 px geri halkası bir katman geri gider. Esc de aynı.
- Açılma yönü yalnız sağa (flyout'un solu ekran kenarıdır). Sağa-sola açılma yok.
- Geçiş: 160 ms `transform` (translateX −12 → 0) + opacity. `prefers-reduced-motion` ve `#…,k` ile anında.
- Dış tık hepsini kapatır, Esc bir katman geri gider.

## 3. Tipografi (4 boyut, sistem fontu)
Font: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Helvetica Neue", system-ui`.
| Token | Boyut / satır | Ağırlık | Kullanım |
|---|---|---|---|
| `--f-title` | 20 / 24 | 600, −0.01em | flyout başlığı, sanatçı adı |
| `--f-body` | 14 / 20 | 500 (ad), 400 (gövde), 600 (Çal, kapsül) | satır adları, parça adı, düğmeler |
| `--f-sub` | 12 / 16 | 400 | neden satırı, komşu alt satırı, bağlantılar, çip |
| `--f-label` | 11 / 16 | 500, büyük harf YOK | «Yakınlar», «Ortak», «Geçmişinde», «Türler», sütun etiketi |

Bugünkü 10 px büyük harf, 700 ağırlık, 0.08em aralıklı mikro etiket kalkar.

## 4. Boşluk (yalnız 4/8/12/16/24)
`--s1` 4 · `--s2` 8 · `--s3` 12 · `--s4` 16 · `--s5` 24. Panel iç kenar 16, satır dikey aralık 4, satır yüksekliği 52 (bugün 30), panel arası 8, panel köşe 12, satır köşe 8.

## 5. Renk token'ları (nötr, yeşil tint yok)
| Token | Değer | Kullanım |
|---|---|---|
| `--panel` | #1C1C1E | flyout, sütun, kapsül |
| `--panel-2` | #242426 | kapsül hover |
| `--line` | rgba(255,255,255,.08) | kenarlık, ayraç |
| `--hover` / `--sel` | rgba(255,255,255,.06) / .10 | satır hover / seçili |
| `--t1` / `--t2` / `--t3` | .92 / .62 / .40 beyaz | birincil / ikincil / etiket |
| `--accent` | #E5484D | yalnız **Çal** dolgusu ve seçili satırın 2 px çubuğu |

Hapa dönüşen tür etiketi yok. Tür adı başlıktır.

## 6. Öğe tablosu
| Öğe | Bugün | Önerilen | Neden (göz izi) |
|---|---|---|---|
| Kapsül | tür + Komşular + DEEZER (3 öğe, ≤240) | yalnız tür adı + ince ok, 32 yükseklik | 20→21 çapraz sıçrama ve «DEEZER» bağlamsızlığı biter. ≤4 kelime (ölçülen: 1) |
| Flyout başlığı | 12/16 600 hap + başlık | 20/24 600 başlık | göz ilk durağı net bulur |
| Neden satırı | «bir müzik türü · EN» / kırpık açıklama | «Deezer etiketi · geçmişinde N parça» 12/16 .62 | başlığın hemen altında, 2→3 sıçraması yok |
| Sağ üst ikonlar | hedef + ^ | yok | etiketsiz, gözü sağ üste çekiyordu (2→3, 4→5) |
| Düğme şeridi | Parça radyosu, Komşular, Tür kartı (eşit) | yok. «Tür kartı →» alt sağda ikincil | 3 birincil eylem → 0; 4→5, 7→8 sıçramaları biter |
| Komşu satırı | 30 yükseklik, ad + sağda süre + 3. satır «Benzer sanatçı · Spotify» | 52 yükseklik: kapak 40, ad 14/20, alt satır «sanatçı · ortak tür» 12/16 | süre sütunu kalktı: 9→10, 12→13, 15→16, 18→19 zigzagı 0 |
| Seçili satır | yok / koyu | .10 arka plan + sol 2 px #E5484D | akış sütuna nereden geçtiğini gösterir |
| «Tümünü aç →» | alt sol | yok (5 komşu yeter) | 19. durak ve geri sıçrama kalkar |
| Alt çapa DEEZER | 10/16 700 .08em .50 | yok. Kaynak, neden satırında «Deezer etiketi» olarak yazılı | bağlamsız mikro kaynak kalkar |
| Breadcrumb | sütun üstünde 3 seviye | yok. Dar pencerede geri halkası (28 px) | 20→21 çapraz sıçrama biter |
| Parça sütunu | kapak, başlık, bağlantı, süre, etiket, 4 düğme 2×2 | etiket «Parça», kapak 56, başlık 14/20, sanatçı bağlantısı, **Çal**, «Ortak» türler | tek birincil eylem; ızgara kalktı |
| Çal | 4 eşit düğmeden biri (kırmızı dolgu) | tek kırmızı dolgu 32 yükseklik, başlığın altında sol hizalı | göz başlık→sanatçı→Çal dikey iner, sola dönmez |
| Sanatçı sütunu | «SANATÇI» + ad + avatar + 5 parça + 4 benzer sanatçı + «Profile git» | etiket «Sanatçı», ad 20/24, «Geçmişinde» (4 parça), «Türler» (çip) | avatar/harf bağlamı yok; liste sayısı 3→2; döngü çiple kapanır |
| Harf avatarı «F» | var | yok (sanatçı için görsel yoksa yer ayrılmaz) | bağlamsız |
| Sütun başlığı | büyük harf mikro + ad | 11/16 «Parça» / «Sanatçı» (1 kelime) | ≤3 kelime |

## 7. Kelime ve sayı bütçesi (prototipte ölçüldü)
Kapsül 1 · flyout 18 (ham 39) · sütun başlığı 1. Göz izi: bugün 14 / 6 geri sıçrama → önerilen 2 (S3) / 0 (S2). Ayrıntı: `GOZ-IZI.md`.

## 8. Uygulama kartı için kapsam dışı notlar
- Ortak tür ve komşu sırası prototipte veriden basit puanlama ile üretildi. Ürün mevcut komşu mantığını korur, yalnız gösterimi değiştirir.
- Kapak görselleri prototipte nötr degrade yer tutucudur (uydurma kapak yok).
- Prototipte sağlanmayanlar: Tür kartı, Çal'ın gerçek davranışı, sağdan sola (RTL).
