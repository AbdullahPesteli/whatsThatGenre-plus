import test from "node:test";
import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { shelfDom } from "./shelf-harness.mjs";

// 2.78: the columns' art. The live build gave a 640 px <img> to a 56 px circle
// and kept the fallback letter beside it. Here the image owns the box, the
// letter is only a stand-in, and the host's 640 px URL is asked at the size the
// box can show.
const { outputFiles } = buildSync({
  entryPoints: [new URL("../flyout-columns.ts", import.meta.url).pathname],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { createColumns, columnImage } = await import(
  "data:text/javascript;base64," +
    Buffer.from(outputFiles[0].text).toString("base64")
);

const flush = () => new Promise(setImmediate);

// The two hashes whose smaller sibling was measured on the CDN.
const ALBUM_640 =
  "https://i.scdn.co/image/ab67616d0000b2739b9b36b0e22870b9f542d937";
const ALBUM_300 =
  "https://i.scdn.co/image/ab67616d00001e029b9b36b0e22870b9f542d937";
const ARTIST_640 =
  "https://i.scdn.co/image/ab6761610000e5ebcb6926f44f620555ba444fca";
const ARTIST_320 =
  "https://i.scdn.co/image/ab6761610000f178cb6926f44f620555ba444fca";

const track = (n, image) => ({
  uri: `spotify:track:${String(n).padStart(22, "0")}`,
  name: `Track ${n}`,
  artist: `Artist ${n}`,
  artistId: String(n).padStart(22, "0"),
  duration: 185_000,
  image,
});
const artist = (n, image) => ({
  id: String(n).padStart(22, "0"),
  name: `Artist ${n}`,
  image,
});

/** A host that answers like the product's providers do. */
function source(extra = {}) {
  return {
    lang: "tr",
    // The host's own builder is not what the columns use for their art; the
    // product still supplies it for the shelf's rows.
    cover: (_image, _fallback, css) => {
      const node = document.createElement("div");
      node.className = css;
      return node;
    },
    playing: track(1),
    ...extra,
  };
}

function mount(t, host) {
  const dom = shelfDom(t);
  const cols = createColumns(() => host);
  return { ...dom, cols };
}

const columns = (cols) => cols.root.all("wtg-col");

test("2.78 image sizing: a 640 px URL is asked at the size the box shows", () => {
  assert.equal(columnImage(ALBUM_640), ALBUM_300);
  assert.equal(columnImage(ARTIST_640), ARTIST_320);
  // Already small, or not a Spotify CDN asset: untouched.
  assert.equal(columnImage(ALBUM_300), ALBUM_300);
  assert.equal(columnImage(ARTIST_320), ARTIST_320);
  assert.equal(
    columnImage("https://i.scdn.co/image/fixture-9"),
    "https://i.scdn.co/image/fixture-9",
  );
  assert.equal(columnImage(""), "");
});

test("2.78/2.83 cover: the image is the box, and no letter is invented", (t) => {
  const { cols } = mount(t, source());
  cols.openTrack(track(2, ALBUM_640));
  const box = columns(cols)[0].find("wtg-col-cover");
  assert.ok(box, "the track column draws a cover box");
  assert.equal(box.has("wtg-col-art"), true);
  const img = box.querySelector("img");
  assert.ok(img, "the cover is an <img>, not a background");
  assert.equal(img.src, ALBUM_300, "the 300 px file, not the 640 px one");
  assert.equal(img.alt, "", "decorative image");
  // 2.83 (Jack 6): no letter avatar, with or without the image.
  assert.equal(box.find("wtg-col-letter"), undefined);
  assert.equal(box.textContent, "", "the box carries no invented letter");
});

test("2.78/2.83 cover: a broken image leaves a neutral box, no letter", (t) => {
  const { cols } = mount(t, source());
  cols.openTrack(track(3, "https://i.scdn.co/image/fixture-gone"));
  const box = columns(cols)[0].find("wtg-col-cover");
  const img = box.querySelector("img");
  assert.ok(img, "the host's image is tried first");
  img.dispatchEvent(new Event("error"));
  assert.equal(box.querySelector("img"), null, "the broken <img> is dropped");
  assert.equal(box.find("wtg-col-letter"), undefined);
  assert.equal(box.textContent, "", "nothing is written into the empty box");
});

test("2.78/2.83 cover: no image at all is an empty neutral box", (t) => {
  const { cols } = mount(t, source());
  cols.openTrack(track(4, undefined));
  const box = columns(cols)[0].find("wtg-col-cover");
  assert.equal(box.querySelector("img"), null, "nothing invented");
  assert.equal(box.find("wtg-col-letter"), undefined);
  assert.equal(box.textContent, "");
});

test("2.83 avatars: the artist column draws no avatar and no letter", async (t) => {
  const { cols } = mount(
    t,
    source({
      artist: async () => ({
        artist: artist(7, ARTIST_640),
        genres: [{ name: "Jazz-Hop", label: "Jazz-Hop" }],
        topTracks: [trend()],
        similar: [artist(11, ARTIST_640)],
      }),
    }),
  );
  cols.openArtist(artist(7, ARTIST_640));
  await flush();
  const column = columns(cols)[0];
  // 2.83: the artist's name is the hero; there is no avatar box at all.
  assert.equal(column.find("wtg-col-avatar"), undefined);
  assert.equal(column.find("wtg-col-avatar-lg"), undefined);
  assert.equal(column.find("wtg-col-letter"), undefined);
  // A history row is a name, not a picture.
  const rows = column.all("wtg-col-row");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].querySelector("img"), null);
});

function trend() {
  return track(8, ALBUM_640);
}
