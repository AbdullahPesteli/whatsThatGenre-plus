// 2.73 — the fixture the «why this track» QA runs on, applied after the family
// fixture. The neighbour rows (and their reasons) come from the family fixture;
// this one only controls the *language* of a genre's definition, because the
// definition's «EN» tag is what the run measures.
//
//   normal page  the fixture's own catalog: House resolves through its Turkish
//                article, «Leftfield» through the Turkish article this fixture
//                adds — both Turkish, so neither may carry the tag.
//   ?english=1   the same page with no Turkish article anywhere: the item names
//                only an English one, so a Turkish panel is served the English
//                mirror and the row must say «EN».
//
// The switch is the page URL, not shared state: concurrent lookups for the
// screen's other chips cannot change what a genre's own request answers.
export function installReason(mode) {
  const before = window.fetch;
  const ok = (data) => new Response(JSON.stringify(data));
  const summary = /wikipedia\.org\/api\/rest_v1\/page\/summary\/(.*)$/;
  const english = new URLSearchParams(location.search).get("english") === "1";
  const log = [];
  window.fetch = (url, init) => {
    const raw = String(url);
    if (/wikidata|wikipedia/.test(raw)) log.push(decodeURIComponent(raw));
    if (log.length > 60) log.shift();
    if (english) {
      if (/wbgetentities/.test(raw))
        return ok({
          entities: {
            Q1: {
              claims: {
                P31: [
                  { mainsnak: { datavalue: { value: { id: "Q188451" } } } },
                ],
              },
              sitelinks: { enwiki: { title: "Dance music" } },
            },
          },
        });
      if (summary.test(raw))
        return raw.includes("tr.wikipedia.org")
          ? new Response(null, { status: 404 })
          : ok({
              type: "standard",
              title: "Dance music",
              extract:
                "Dance music is composed music built for the dancefloor, four beats to the bar.",
            });
    }
    const asked = decodeURIComponent(raw).match(summary);
    if (asked) {
      const title = asked[1];
      const turkish = raw.includes("tr.wikipedia.org");
      if (/^leftfield/i.test(title))
        return turkish
          ? ok({
              type: "standard",
              title: "Leftfield",
              extract:
                "Kulüp formatının dışında duran, deneysel elektronik müzik etiketi.",
            })
          : new Response(null, { status: 404 });
    }
    return before(url, init);
  };
  qa.reason = { mode, english, log };
}
