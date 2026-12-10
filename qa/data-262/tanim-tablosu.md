# 2.62.0 — tür tanımı tablosu (30 yaygın tür)

Ölçüm: `qa/data-262/genre-definitions.mjs`, `src/sources/genre-info.ts`in kendisi
üzerinden gerçek Wikipedia/Wikidata/Musicalyst yanıtlarıyla; TR arayüz dili,
tarih 2026-12-09T14:48:13.414Z. Tanım yalnız türün **kendi** sayfasından gelir.

- **tamam** — tanım, türün kendi adını taşıyan sayfadan (yalnız "… music" kuyruğu farkı).
  Musicalyst'te başlık alanı yoktur: dosya adı doğrudan türün kendi slug'ıdır.
- **yönlendirme** — sayfa başlığı türün başka bir adı (ör. `Hip-Hop/Rap` → `Hip-hop`); tanım o sayfadan.
  Wikidata satırlarında "başlık" öğenin etiketidir; kimlik P31 + etiket eşleşmesiyle doğrulanır.
- **yok** — hiçbir sayfa bu türün sayfası sayılmadı: tanım çizilmez (yanlış tanımdansa yok).

| tür | kaynak başlığı | eşleşme | kaynak URL |
|---|---|---|---|
| Hip-Hop/Rap | Hip-hop (wikipedia) | yönlendirme | https://en.wikipedia.org/wiki/Hip-hop |
| R&B/Soul | Rhythm and blues (wikipedia) | yönlendirme | https://en.wikipedia.org/wiki/Rhythm_and_blues |
| Electronic | elektronik müzik (wikidata) | tamam | https://www.wikidata.org/wiki/Q9778 |
| Dance | Dance music (wikipedia) | tamam | https://en.wikipedia.org/wiki/Dance_music |
| Alternative | alternatif müzik (wikidata) | tamam | https://www.wikidata.org/wiki/Q1695023 |
| Indie | Indie music (wikipedia) | tamam | https://en.wikipedia.org/wiki/Indie_music |
| Pop | pop (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/pop.json |
| Rock | rock (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/rock.json |
| Jazz | jazz (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/jazz.json |
| Classical | classical (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/classical.json |
| Reggae | reggae (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/reggae.json |
| Latin | latin (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/latin.json |
| K-Pop | k-pop (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/k-pop.json |
| Metal | metal (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/metal.json |
| Country | country (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/country.json |
| Folk | folk (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/folk.json |
| Blues | blues (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/blues.json |
| Soundtrack | soundtrack (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/soundtrack.json |
| Ambient | ambient (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/ambient.json |
| House | house (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/house.json |
| Techno | techno (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/techno.json |
| Trap | trap (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/trap.json |
| Lo-fi | lo-fi (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/lo-fi.json |
| Disco | disco (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/disco.json |
| Funk | Funk (wikipedia) | tamam | https://tr.wikipedia.org/wiki/Funk |
| Synth-Pop | synth-pop (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/synthpop.json |
| Nu-Disco | Nu-disko (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/nu-disco.json |
| Indie Pop | indie-pop (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/indie-pop.json |
| Electronica | electronica (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/electronica.json |
| World | world (musicalyst) | tamam | https://lucasoe.github.io/spicetify-genres/api/world.json |

Sayım: tamam 28, yönlendirme 2, yok 0 — 30 satır.
429 sonrası yeniden denenen satır: 3.
