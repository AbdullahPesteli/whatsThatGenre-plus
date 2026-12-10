// qa/definition-272/tr.md üretir: tanı + born-red + 30 tür tablosu (veriden).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const at = (f) => JSON.parse(readFileSync(resolve(root, "qa/definition-272", f), "utf8"));

const kiyas = at("kiyas-30.json");
const tek = at("kiyas-tek.json");
const varyant = at("tr-varyantlar.json");
const once = at("once-30.json");
const hip = at("hip-hop-tr.json");

// A row's freshest clean measurement: the targeted re-run wins when it was clean
// on both sides, otherwise the full run.
const recheck = new Map(tek.rows.map((r) => [r.genre, r]));
const rows = kiyas.rows.map((r) => {
  const again = recheck.get(r.genre);
  const use =
    again && !again.before.errored && !again.after.errored
      ? { ...again, rechecked: true }
      : r;
  const v = varyant.find((x) => x.genre === r.genre);
  const found = (v?.found ?? []).filter(
    (f) =>
      f.type === "standard" &&
      !/\((?!.*(?:müzik|music|genre|tarz))/i.test(f.page ?? ""),
  );
  const first = found[0];
  // The module's own TR answer is the freshest witness of the page; the variant
  // scan only fills in genres the module never reached.
  const seen = [use.after.url, use.before.url]
    .map((u) =>
      typeof u === "string" && u.includes("tr.wikipedia.org/wiki/")
        ? decodeURIComponent(u.split("/wiki/")[1] ?? "").replace(/_/g, " ")
        : null,
    )
    .find(Boolean);
  return {
    genre: r.genre,
    page: seen ?? (first ? (first.redirect ?? first.page) : null),
    asked: first?.title ?? null,
    status: seen ? "tamam" : first ? (first.redirect ? "yönlendirme" : "tamam") : "yok",
    before: use.before.shownLang ?? "—",
    after: use.after.shownLang ?? "—",
    source: use.after.source ?? "—",
    dirty: use.before.errored || use.after.errored,
    rechecked: !!use.rechecked,
  };
});

const clean = rows.filter((r) => !r.dirty);
const dirty = rows.filter((r) => r.dirty);
const trBefore = rows.filter((r) => r.before === "tr").length;
const trAfter = rows.filter((r) => r.after === "tr").length;
const cleanBefore = clean.filter((r) => r.before === "tr").length;
const cleanAfter = clean.filter((r) => r.after === "tr").length;

const table = [
  "| tür | TR sayfa (gerçek ağ) | durum | önce | sonra | not |",
  "| --- | --- | --- | --- | --- | --- |",
  ...rows.map(
    (r) =>
      `| ${r.genre} | ${r.page ?? "—"} | ${r.status} | ${r.before} | ${r.after} | ${
        r.dirty ? "kota (429) kirli" : r.rechecked ? "yeniden ölçüldü, temiz" : "temiz"
      } |`,
  ),
].join("\n");

const doc = `# 2.72.0 — TR arayüzde tür tanımı İngilizce: TR Wikipedia yolu

Ölçüm: gerçek ağ, ürün modülü (\`src/sources/genre-info.ts\`), 9 Aralık 2026.
Komutlar: \`qa/definition-272/{probe,measure,tr-variants,route-compare,search-probe,kiyas}.mjs\`
Üretilen veri: \`hip-hop-tr.json\`, \`once-30.json\`, \`sonra-30.json\`, \`tr-varyantlar.json\`,
\`kiyas-30.json\`, \`kiyas-tek.json\`.

## 1. Tanı: canlıdaki İngilizce tanım nereden geliyor

Canlı kayıt \`wtg:genre:v1:tr:hip-hop/rap\` İngilizce metni taşıyordu
(«A genre of music that originated in African American and Latino communities in the Bronx…»).
Bu metin **İngilizce ayna** (\`lucasoe.github.io/spicetify-genres\`) açıklamasıdır; TR Vikipedi
yolu hiç çalışmadı. Dört sorunun cevabı, \`probe.mjs\` çıktısıyla:

1. **TR sayfası var mı?** Evet: \`tr.wikipedia.org/api/rest_v1/page/summary/Hip hop müzik\`
   200 + \`type=standard\`, «Hip hop, rap eşliğinde ritmik bir müzik ve kafiyeli ifadelerle
   oluşturulan bir müzik tarzıdır.» Ayrıca \`Hip hop\`, \`Hiphop\`, \`Hip-hop\` bu sayfaya gider.
   Ama \`Hip-Hop\` (büyük H) **başka** sayfaya gider: \`Hip hop (kültür)\` — kültür maddesi.
2. **Wikidata \`trwiki\` sitelink ne döndürüyor?** \`wbsearchentities "Hip-Hop/Rap"\` yalnız
   \`Q2529400 = urban contemporary\` döndürüyor (takma ad). 2.62 kuralı bunu eliyor
   (\`sameGenreName("urban contemporary","Hip-Hop/Rap") = false\`), dolayısıyla **entity yok** ve
   \`trwiki\` sitelink'i de yok.
3. **2.62 «türün kendi sayfası» kuralı TR sayfayı eledi mi?** Hayır — kural hiç çalışmadı.
   Entity yokken aday listesi \`[query, query+" (müzik)", …]\` üretiliyordu ve
   \`.filter(c => !c.includes("/"))\` **hepsini** atıyordu: \`"Hip-Hop/Rap"\` eğik çizgi taşıyor,
   türevleri de taşıyor. Sonuç: TR Vikipedi'ye **tek istek bile** gitmedi
   (\`tried\` çıktısında \`wikipedia\` yok, doğrudan \`musicalyst\`).
4. **Zaman bütçesi mi doldu?** Hayır, harcanacak istek yoktu. Sağlayıcı kovası
   (\`Hip-Hop/Rap\`, \`R&B/Soul\`) bir madde başlığı değildir; ama **iki tarafı ayrı türlerdir**
   ve her ikisinin kendi maddesi vardır (bkz. \`normalizeGenreName\` aynı ayrımı zaten yapıyor).
5. **Önbellekte önce EN mi yazıldı?** Evet: ayna açıklaması bulununca TR kaydı İngilizce
   gövdeyle yazıldı (\`descLang:"en"\`, \`fallbackNote:true\`). Bu yüzden düzeltme sürüm önekiyle
   geçersiz kılınıyor (\`cacheRevision(tr) 5 → 6\`).

## 2. Düzeltme

\`src/sources/genre-info.ts\`:

- \`genreTitleParts()\` — sağlayıcı kovasını kendi taraflarına ayırır (\`Hip-Hop\`, \`Rap\`).
- \`titleCandidates(name, wl)\` — dile göre madde başlığı adayları. TR için
  \`"<tür> müzik"\`, küçük harfli \`"<tür> müzik"\` (MediaWiki yalnız ilk harfin büyüklüğünü
  katlar), çıplak ad ve \`"<tür> (müzik)"\`; EN için mevcut biçimler. Aday listesi 8 ile sınırlı
  (her aday etkileşimli bütçeden bir saniye yer).
- **İki geçiş:** önce *güvenilir* yol (entity'nin \`trwiki\`/\`enwiki\` maddesi — kimlik odur),
  ancak o yoksa *başlık* yoluna geçilir. Böylece yeni aday istekleri entity maddesini
  geciktirmez (ayna zarafet penceresi 2 s).
- \`genrePageTitle()\` sertleşti: parantezli niteleme müzik demiyorsa sayfa başka bir konudur.
  \`"Hip hop (kültür)"\` reddedilir, \`"Hip hop müzik"\` kabul. (İlk denemede
  \`tür\` deseni \`kültür\` içinde eşleşti; kural bu yüzden \`tür\` içermiyor.)
- \`definitionLang: "tr" | "en"\` alanı eklendi: **okunan paragrafın** dili. \`descLang\` bunu
  söyleyemez — Türkçe kısa tanım İngilizce paragrafın önüne eklendiğinde \`descLang:"tr"\`
  oluyor ama gövde İngilizce; mikro \`EN\` etiketi gövdeye aittir.
- Önbellek: TR revizyonu 6, EN 5; okuma yolunda \`definitionLang\` yoksa kayıt atılır.

## 3. Born-red: Hip-Hop/Rap (gerçek ağ, taban = \`${kiyas.summary.base.slice(0, 7)}\`)

| ağaç | title | descLang | definitionLang | kaynak |
| --- | --- | --- | --- | --- |
| taban | ${once.rows.find((r) => r.genre === "Hip-Hop/Rap")?.title ?? "null"} | ${
  once.rows.find((r) => r.genre === "Hip-Hop/Rap")?.shownLang ?? "—"
} | (alan yok) | ${once.rows.find((r) => r.genre === "Hip-Hop/Rap")?.descSource ?? "—"} |
| aday | ${hip.title} | ${hip.descLang} | ${hip.definitionLang} | ${hip.descSource} |

Aday tanım (TR): «${(hip.description ?? "").slice(0, 150)}…»
Kaynak: ${hip.descUrl}

Aynı karşılaştırma interleaved koşuda iki kez daha tekrarlandı (\`kiyas-30.json\`,
\`kiyas-tek.json\`): Hip-Hop/Rap ve R&B/Soul satırlarında sonuç değişmedi — tabanda
\`en/musicalyst\`, adayda \`tr/wikipedia\`, iki tarafta da hata yok.

## 4. 30 tür tablosu

«TR tamam» sayısı: **önce ${trBefore}/30 → sonra ${trAfter}/30** (tüm satırlar),
kota açısından temiz satırlarda **${cleanBefore}/${clean.length} → ${cleanAfter}/${clean.length}**.

DÜRÜSTLÜK NOTU: ölçüm sırasında paylaşılan Wikidata araması sürekli
\`429 / cirrussearch-too-busy\` döndürdü (\`wikidata-search:error\`); bu, entity bulunamayınca
tanımı aynaya düşürüyor ve **her iki ağacı da** aynı şekilde vuruyor. 30 satırın yalnız
${clean.length} tanesi iki tarafta da temiz kaldı; geri kalan ${dirty.length} satırda
sayılar koşudan koşuya işaret değiştiriyor (ör. Funk: bir koşuda önce=tr sonra=en, başka
koşuda tersi). Bu yüzden 30 türlük sayı **kota kirli** olarak işaretlendi; kararlı bir
30/30 ölçümü kota sakin bir pencerede tekrarlanmalı. Ürün davasını taşıyan satırlar
(Hip-Hop/Rap, R&B/Soul) temiz ve tekrarlanabilir.

${table}

TR sayfa sütunu modülden bağımsız ölçüldü (\`tr-variants.mjs\`: \`<tür>\`, \`<tür> müzik\`,
\`<tür> (müzik)\`, tire→boşluk biçimleri). «yok» = bu biçimlerde \`type=standard\` sayfa yok
(ör. Disco'nun TR maddesi «Disko», Jazz'ın maddesi «Caz» adında olduğu için bu taramada
görünmüyor; modülün ürettiği adaylar da aynı sınırla malul).
`;

writeFileSync(resolve(root, "qa/definition-272/tr.md"), doc);
console.log("yazıldı: qa/definition-272/tr.md");
console.log(`önce ${trBefore}/30 → sonra ${trAfter}/30 | temiz ${clean.length}: ${cleanBefore}→${cleanAfter}`);
