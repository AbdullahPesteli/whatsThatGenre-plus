// 2.74 — the fixture the column QA runs on. Applied on top of the shell +
// family fixture: the fallback family installer supplies the neighbour rows,
// this one supplies what the child columns need and nothing else.
//   queryArtistOverview → five named top tracks, four similar artists, avatar
//   genre info cache    → the definition/representative artists/related genres
//                         the genre column draws (no network in QA)
export function installColumns(mode) {
  const id = (n) => String(n).padStart(22, "0");
  const cover = (n) => ({ url: `https://i.scdn.co/image/fixture-${n}` });
  const saved = {
    reggae: {
      description:
        "Karayip kökenli, aksak ritimli bir popüler müzik ailesi; 1960'ların Jamaika'sında doğdu.",
      artists: [{ name: "Bob Marley" }, { name: "Peter Tosh" }],
      related: [{ name: "Dub" }, { name: "Ska" }],
    },
    dub: {
      description:
        "Reggae'nin stüdyoda yeniden kurulan, yankı ve bas odaklı alt türü.",
      artists: [{ name: "King Tubby" }],
      related: [{ name: "Reggae" }, { name: "Roots Reggae" }],
    },
    "roots reggae": {
      description: "Rastafaryan temalı, köklerine dönük reggae dalı.",
      artists: [{ name: "Burning Spear" }],
      related: [{ name: "Reggae" }],
    },
    dancehall: {
      description: "Dijital ritimlerle kurulan, dans odaklı reggae biçimi.",
      artists: [{ name: "Yellowman" }],
      related: [{ name: "Reggae" }],
    },
    ska: {
      description: "Reggae'nin öncülü: hızlı, nefesli ve dans odaklı.",
      artists: [{ name: "The Skatalites" }],
      related: [{ name: "Reggae" }],
    },
    electronic: {
      description:
        "Elektronik üretim araçlarıyla kurulan müzik; türlerin ortak şemsiyesi.",
      artists: [{ name: "Kraftwerk" }],
      related: [{ name: "House" }],
    },
    house: {
      description:
        "Dört vuruşluk davul makinesiyle Chicago kulüplerinde doğan dans müziği.",
      artists: [{ name: "Frankie Knuckles" }],
      related: [{ name: "Deep House" }],
    },
    leftfield: {
      description:
        "Kulüp formatının dışında duran, deneysel elektronik müzik etiketi.",
      artists: [{ name: "Aphex Twin" }],
      related: [{ name: "Ambient" }],
    },
    "future bass": {
      description:
        "Sentetik bas ve kesik vokallerle kurulan 2010'lar elektronik türü.",
      artists: [{ name: "Flume" }],
      related: [{ name: "Trap" }],
    },
  };
  for (const [key, value] of Object.entries(saved)) {
    localStorage.setItem(
      `wtg:genre:v1:tr:${key}`,
      JSON.stringify({
        revision: 5,
        until: Date.now() + 30 * 864e5,
        value: {
          query: key,
          lang: "tr",
          descLang: "tr",
          fallbackNote: false,
          title: key,
          description: value.description,
          descSource: "wikipedia",
          descUrl: `https://tr.wikipedia.org/wiki/${encodeURIComponent(key)}`,
          artists: value.artists,
          related: value.related,
          attribution: [],
          tried: [],
        },
      }),
    );
  }
  const previous = Spicetify.GraphQL.Request;
  // The columns speak the same language as the shelf; the QA session is TR.
  localStorage.setItem(
    "whatsthatgenre:settings",
    JSON.stringify({ v: 1, lang: "tr" }),
  );
  // The «no neighbours» scenario: every artist overview is real (a profile,
  // similar artists) but carries no top tracks, so the family has nothing to
  // build rows from while the columns still have data to draw.
  const blank = /-empty$/.test(mode);
  Spicetify.GraphQL.Request = async (def, vars, ...rest) => {
    if (def?.name === "queryArtistOverview") {
      const n = Number(
        String(vars?.uri ?? "")
          .split(":")
          .at(-1),
      );
      const name = `Sanatçı ${n}`;
      const top = [1, 2, 3, 4, 5, 6].map((index) => ({
        track: {
          uri: `spotify:track:${id(n * 10 + index)}`,
          name: `Top Parça ${index}`,
          playability: { playable: true },
          duration: { totalMilliseconds: 180_000 + index * 7_000 },
          albumOfTrack: {
            uri: `spotify:album:${id(n)}`,
            name: `Fixture Albüm ${n}`,
            coverArt: { sources: [cover(n)] },
          },
        },
      }));
      const related = [11, 12, 13, 14, 15].map((index) => ({
        uri: `spotify:artist:${id(index)}`,
        profile: { name: `Benzer Sanatçı ${index}` },
        visuals: { avatarImage: { sources: [cover(index)] } },
        stats: { monthlyListeners: 40_000 + index },
      }));
      return {
        data: {
          artistUnion: {
            uri: vars.uri,
            profile: { name, biography: { text: "Fixture biography." } },
            visuals: { avatarImage: { sources: [cover(n)] } },
            stats: { monthlyListeners: 120_000 },
            discography: {
              topTracks: { items: blank ? [] : top },
              albums: { items: [] },
            },
            relatedContent: { relatedArtists: { items: related } },
          },
        },
      };
    }
    return previous(def, vars, ...rest);
  };
  qa.columns = { mode, queued: [], played: [] };
  // The real client has a queue; a column's «Sıraya ekle» is only drawn when
  // the host can actually do it.
  Spicetify.addToQueue = async (items) => {
    qa.columns.queued.push(items);
  };
  const playUri = Spicetify.Player.playUri;
  Spicetify.Player.playUri = async (uri) => {
    qa.columns.played.push(uri);
    return playUri?.(uri);
  };
}
