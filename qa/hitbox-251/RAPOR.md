# 2.51.0 — tek metadata satırı

Başsız Chromium, üretim dist’i ve sentetik Spotify çubuğu. Canlı Spotify doğrulanmadı; kurulum yapılmadı. Otomatik dil, fikstürde Türkçeye çözülür.

Dist SHA-256: `b59d65ac7570e949f458e1620d8dbf2b2012ba95da15be44e9ef3f16a0bce78d`.
80 kare; 4 px ızgarada 306,680 nokta, 0 sapma. Minimum başlık aralığı 2 px, minimum alt boşluk 20 px.
2.50 (`231b98e2…`): sözleşme kırmızı (72 ihlal); ikinci satıra taşıma mutantı kırmızı (21 ihlal). Taban sentetik geometride fiziksel örtüşme üretmek zorunda değil; ayrı satır/64 px’te gizli sanatçı koşulu testi kırmızı yapar.

| Genişlik | Satır | Öğe sırası (TR, kapsül) | Çakışma |
|---:|---|---|---:|
| 670 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → +6 → Komşular | 0 |
| 760 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Dub → +5 → Komşular | 0 |
| 900 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Reggae → Dub → +4 → Komşular → ALBÜM · DEEZER | 0 |
| 1280 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Reggae → Dub → +4 → Komşular → ALBÜM · DEEZER | 0 |
| 670 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → +6 → Komşular | 0 |
| 760 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Dub → +5 → Komşular | 0 |
| 900 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Reggae → Dub → +4 → Komşular → ALBÜM · DEEZER | 0 |
| 1280 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Reggae → Dub → +4 → Komşular → ALBÜM · DEEZER | 0 |
| 670 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → +1 → Komşular | 0 |
| 760 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular | 0 |
| 900 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular → ALBÜM · DEEZER | 0 |
| 1280 px | 72 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular → ALBÜM · DEEZER | 0 |
| 670 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → +1 → Komşular | 0 |
| 760 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular | 0 |
| 900 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular → ALBÜM · DEEZER | 0 |
| 1280 px | 64 px çubuk / 20 px metadata | Sanatçı → ayırıcı → Alternative → Komşular → ALBÜM · DEEZER | 0 |
