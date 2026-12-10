// Rotaları karşılaştır: (a) Wikidata arama (parça adı), (b) tr.wikipedia search API
const UA = {
  "Api-User-Agent":
    "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
};
const j = async (url) => {
  const r = await fetch(url, { headers: UA });
  return r.ok ? r.json() : { status: r.status };
};
const wd = "https://www.wikidata.org/w/api.php?format=json&origin=*&";

for (const [term, language] of [
  ["Hip-Hop", "en"],
  ["Hip-Hop", "tr"],
  ["hip hop", "tr"],
  ["Rap", "tr"],
  ["R&B", "tr"],
  ["Soul", "tr"],
]) {
  const s = await j(
    `${wd}action=wbsearchentities&search=${encodeURIComponent(
      term,
    )}&language=${language}&uselang=${language}&type=item&limit=5`,
  );
  console.log(
    `wbsearch "${term}" (${language}): ${(s.search ?? [])
      .map((c) => `${c.id}:${c.label}|${c.description ?? ""}`)
      .join(" ; ")}`,
  );
  await new Promise((r) => setTimeout(r, 300));
}

const ids = "Q11401|Q6010|Q1779";
const e = await j(
  `${wd}action=wbgetentities&ids=${ids}&props=labels|descriptions|claims|sitelinks&languages=en|tr&sitefilter=enwiki|trwiki`,
);
for (const id of ids.split("|")) {
  const ent = e.entities?.[id];
  if (!ent) continue;
  console.log(
    `${id} en=${ent.labels?.en?.value} tr=${ent.labels?.tr?.value} P31=${JSON.stringify(
      (ent.claims?.P31 ?? []).map((c) => c?.mainsnak?.datavalue?.value?.id),
    )} enwiki=${ent.sitelinks?.enwiki?.title} trwiki=${ent.sitelinks?.trwiki?.title}`,
  );
}

console.log("\n== tr.wikipedia search API ==");
for (const q of ["Hip-Hop", "hip hop müzik", "Rap", "House müzik", "Jazz", "Disco", "Lo-fi"]) {
  const s = await j(
    `https://tr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q,
    )}&srlimit=4&format=json&origin=*`,
  );
  console.log(
    `"${q}": ${(s.query?.search ?? [])
      .map((x) => `${x.title}`)
      .join(" | ")}`,
  );
  await new Promise((r) => setTimeout(r, 300));
}
