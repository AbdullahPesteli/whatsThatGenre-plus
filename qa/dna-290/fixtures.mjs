/**
 * 2.90 — CANLI ŞEKİL fixture'ları (tek kaynak).
 *
 * Kart `t_2b112b4a`. Bu dosya, canlı kusurun (Bonobo/Roosevelt «Electronic»,
 * Nujabes «Hip-Hop/Rap») ölçülen gerçek yanıtlarını taşır; hem headless
 * harness (qa/dna-290/dist-live-shape.mjs) hem node probe (qa/dna-290/probe.mjs)
 * aynı fixture'ı kullanır, böylece "ölçüm yolu" ile "canlı yol" ayrı veri
 * okumaz.
 *
 * Kaynaklar:
 *   • mirror `api/electronic.json` → HTTP 404 (qa/dna-289 §1 #1; 2026-12-10)
 *   • MusicBrainz `tag:"Electronic"` → tam olarak canlıdaki beşli (Various
 *     Artists type=Other + U2, David Bowie, Depeche Mode, The Smashing Pumpkins)
 *   • mirror `api/downtempo.json` relatedGenres: trip hop, electronica,
 *     indietronica, instrumental hip hop, jazztronica
 *     `api/acid-jazz.json`, `api/trip-hop.json`, `api/nu-jazz.json`
 *   • Deezer `related` listeleri: qa/dna-282/komsular.json (Bonobo no 15)
 *   • MusicBrainz sanatçı etiketleri: qa/dna-282/komsular.json temsilcileri
 */

export const VARIOUS_ARTISTS_MBID = "89ad4ac3-39f7-470e-963a-56509c546377";
export const BONOBO_MBID = "9c9b4b1e-1b1f-4b4b-9e2b-0d6a0e6c1a11";
export const ROOSEVELT_MBID = "84825fb6-4b0f-4b9e-9a5e-4c1f0a2b3c4d";
export const NUJABES_MBID = "a5b7c1d2-1111-4222-8333-944455556666";

/** Canlı «Electronic» kovasının sağlayıcı listesi (MB tag araması). */
export const electronicBucketArtists = [
  { name: "Various Artists", id: VARIOUS_ARTISTS_MBID, type: "Other" },
  { name: "U2", id: "a3cb23fc-acd3-4ce0-8f36-1e5af6a3e8f2", type: "Group" },
  {
    name: "David Bowie",
    id: "5441c29d-3602-4898-b1a1-b77fa23b8e50",
    type: "Person",
  },
  {
    name: "Depeche Mode",
    id: "8538e728-ca0b-4321-b7e6-cff875ee54e7",
    type: "Group",
  },
  {
    name: "The Smashing Pumpkins",
    id: "ba0d6274-db14-4ef5-b28d-657ebde1a396",
    type: "Group",
  },
];

/** `tag:"Electronic"` yanıtının bu kartta yasak olan adları. */
export const forbiddenNames = [
  "Various Artists",
  "U2",
  "David Bowie",
  "Depeche Mode",
  "The Smashing Pumpkins",
];

/** Bonobo'nun canlı Deezer komşuları (qa/dna-282/komsular.json, no 15). */
export const bonoboNeighbours = [
  {
    name: "Four Tet",
    genres: ["electronic", "downtempo", "idm", "folktronica"],
  },
  {
    name: "Nightmares on Wax",
    genres: ["downtempo", "trip hop", "electronic", "ambient"],
  },
  { name: "Tycho", genres: ["downtempo", "idm", "chillwave", "ambient"] },
  { name: "Maribou State", genres: ["electronic", "downtempo", "house"] },
  { name: "Weval", genres: ["electronic", "downtempo", "idm"] },
  { name: "Jamie xx", genres: ["electronic", "house", "future garage"] },
  { name: "Romare", genres: ["downtempo", "house", "left-field house"] },
  { name: "Lusine", genres: ["downtempo", "ambient", "idm", "glitch"] },
  {
    name: "Emancipator",
    genres: ["downtempo", "trip hop", "ambient", "electronica"],
  },
  { name: "Caribou", genres: ["electronic", "folktronica", "house"] },
];

/** Roosevelt'in canlı komşuları (qa/dna-282/komsular.json, no 8). */
export const rooseveltNeighbours = [
  {
    name: "Miami Horror",
    genres: ["electronic", "electro", "disco", "nu-disco"],
  },
  { name: "Poolside", genres: ["electronic", "chill", "daytime disco"] },
  {
    name: "Satin Jackets",
    genres: ["electronic", "house", "disco", "nu disco"],
  },
  { name: "Flight Facilities", genres: ["electronic", "house", "nu disco"] },
  { name: "Goldroom", genres: [] },
  { name: "Anoraak", genres: ["electronic", "french", "france"] },
  { name: "The Knocks", genres: ["electronic", "dance", "nu-disco"] },
  { name: "Hot Chip", genres: ["indietronica", "electropop", "synth-pop"] },
  { name: "Kraak & Smaak", genres: ["electronic", "nu funk", "nu disco"] },
  { name: "Holy Ghost!", genres: ["electronic", "synth-pop", "nu disco"] },
];

/** Nujabes'in canlı Deezer komşuları (2.88 kartının kaydı). */
export const nujabesNeighbours = [
  {
    name: "MF DOOM",
    genres: ["hip hop", "east coast hip hop", "abstract hip hop"],
  },
  {
    name: "The Alchemist",
    genres: ["hip hop", "boom bap", "east coast hip hop"],
  },
  { name: "J Dilla", genres: ["hip hop", "instrumental hip hop", "neo soul"] },
  { name: "Nujabes", genres: [] },
  { name: "Uyama Hiroto", genres: ["jazz hop", "instrumental hip hop"] },
  { name: "Nomak", genres: ["jazz hop", "instrumental hip hop"] },
  { name: "DJ Premier", genres: ["hip hop", "boom bap", "east coast hip hop"] },
  { name: "Pete Rock", genres: ["hip hop", "boom bap", "east coast hip hop"] },
  { name: "Kero One", genres: ["hip hop", "jazz hop", "instrumental hip hop"] },
  { name: "Funky DL", genres: ["hip hop", "jazz hop"] },
];

/**
 * Mirror sayfaları: `electronic` (ve `hip-hop/rap`) sayfası YOK; ince sayfalar
 * var ve her biri kendi relatedGenres'ını taşıyor.
 */
export const mirrorPages = {
  downtempo: {
    description: "Downtempo is a genre of electronic music.",
    topArtists: [
      "Nightmares on Wax",
      "Bonobo",
      "Tycho",
      "Four Tet",
      "Emancipator",
      "Maribou State",
      "Caribou",
      "Lusine",
      "Romare",
      "Weval",
    ],
    relatedGenres: [
      "trip hop",
      "electronica",
      "indietronica",
      "instrumental hip hop",
      "jazztronica",
    ],
  },
  "acid-jazz": {
    description: "Acid jazz is a genre that combines jazz with dance music.",
    topArtists: [
      "Jamiroquai",
      "Brand New Heavies",
      "Incognito",
      "US3",
      "Galliano",
      "Mother Earth",
      "Corduroy",
    ],
    relatedGenres: ["jazz funk", "nu jazz", "funk", "rare groove", "boogaloo"],
  },
  "trip-hop": {
    description: "Trip hop is a genre of electronic music.",
    topArtists: [
      "Massive Attack",
      "Portishead",
      "Tricky",
      "UNKLE",
      "DJ Shadow",
    ],
    relatedGenres: ["downtempo", "electronica", "breakbeat", "trip hop"],
  },
  "nu-jazz": {
    description: "Nu jazz is a genre of jazz.",
    topArtists: [
      "St Germain",
      "Jazzanova",
      "Nicola Conte",
      "Koop",
      "Nils Petter Molvær",
    ],
    relatedGenres: ["acid jazz", "jazz house", "broken beat", "nu jazz"],
  },
  "hardcore-hip-hop": {
    description: "Hardcore hip hop is a subgenre of hip hop music.",
    topArtists: ["Nas", "Mobb Deep", "Big L", "Kool G Rap", "Black Moon"],
    relatedGenres: [
      "boom bap",
      "east coast hip hop",
      "gangster rap",
      "hardcore hip hop",
    ],
  },
  "instrumental-hip-hop": {
    description: "Instrumental hip hop is hip hop music without vocals.",
    topArtists: ["J Dilla", "Madlib", "Nujabes", "DJ Shadow", "RJD2"],
    relatedGenres: [
      "trip hop",
      "downtempo",
      "abstract hip hop",
      "instrumental hip hop",
    ],
  },
};

/** MusicBrainz sanatçı etiketleri: kimliğin kanıtladığı ince türler. */
export const artistTags = {
  [BONOBO_MBID]: [
    "downtempo",
    "trip hop",
    "nu jazz",
    "acid jazz",
    "electronic",
    "chillout",
  ],
  [ROOSEVELT_MBID]: ["synth-pop", "nu-disco", "electronic", "house"],
  [NUJABES_MBID]: [
    "instrumental hip hop",
    "jazz hop",
    "alternative hip hop",
    "boom bap",
    "jazz fusion",
    "downtempo",
  ],
};

/** Spotify sanatçı kimlikleri (canlıdaki `seedArtistId`). */
export const spotifyIds = {
  Bonobo: "0cmWgDlu9CwTgxPhf403hb",
  Roosevelt: "0xUDR9cZJN1S4UrPMK8cPn",
  Nujabes: "4BqF2n7FQ6c9BHIkRSDRlr",
};
