// tr.wikipedia search API sıralaması: "<tür> müzik" sorgusu türün kendi sayfasını veriyor mu?
const UA = {
  "Api-User-Agent":
    "WhatsThatGenre/2.3.3 (https://github.com/AbdullahPesteli/whatsThatGenre-plus)",
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const search = async (q) => {
  const r = await fetch(
    `https://tr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      q,
    )}&srlimit=4&format=json&origin=*`,
    { headers: UA },
  );
  if (!r.ok) return { q, status: r.status };
  const b = await r.json();
  return { q, status: r.status, hits: (b.query?.search ?? []).map((x) => x.title) };
};

const queries = process.argv.slice(2);
const rows = [];
for (const q of queries.length ? queries : ["hip hop", "r&b", "jazz", "house"]) {
  const r = await search(q);
  rows.push(r);
  console.log(`${q} -> ${(r.hits ?? []).join(" | ") || r.status}`);
  await sleep(1500);
}
