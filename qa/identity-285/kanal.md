# 2.85.0 — albüm kanalı kapsaması: isim sorgusu vs kimlik sorgusu

Ölçüm: 2026-12-10T00:52:21.164Z · 30 seed (qa/dna-282/secim.json) · ürünün kendi filtresi (score ≥ 90 + normalize başlık eşitliği)

| sorgu | parçayı bulan seed |
|---|---|
| taban — `recording:"<parça>" AND artist:"<ad>"` | **25/30** |
| kimlik — `recording:"<parça>" AND arid:<MBID>` | **26/29** çözülen seed'de |

Kimlik sorgusunun kazandırdığı: **1** · kaybettiği: **0**

## Kimlik sorgusunun bulduğu, isim sorgusunun kaçırdığı

- 1 seed — parça/sanatçı adı yayın gizliliği nedeniyle anılmıyor (MB kredisi sanatçının kanonik adından farklı)

## Notlar

- Kimlik sorgusu, çözülemeyen sanatçıda hiç sorulmaz (satır gizlenir — kural 1c); bu yüzden payda çözülen seed sayısı.
- `score ≥ 90` + normalize başlık eşitliği ürünün kendi filtresidir; iki sorgu da aynı filtreden geçti.
