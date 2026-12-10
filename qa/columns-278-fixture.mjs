// 2.78 — the columns' art fixture. `installColumns` (2.74) hands the reviews
// `https://i.scdn.co/image/fixture-N`; the art under measurement has to look
// like what the client really gets, because the fix chooses a smaller CDN file
// from the hash's size prefix. This wrapper rewrites every artist avatar to the
// 640 px artist hash and every album cover to the 640 px album hash, with a
// deterministic tail per index. The runner serves those hashes as a real
// 640×640 image, so a box that does not size its <img> is measurably wrong.
export function installColumns278(mode) {
  const previous = Spicetify.GraphQL.Request;
  /** A stable 40 hex-digit tail, so the URL is shaped like Spotify's own. */
  const hash = (text) => {
    let h = 2166136261;
    for (const char of String(text))
      h = Math.imul(h ^ char.codePointAt(0), 16777619) >>> 0;
    let out = "";
    for (let index = 0; index < 5; index++) {
      h = (Math.imul(h, 16777619) ^ index) >>> 0;
      out += h.toString(16).padStart(8, "0");
    }
    return out.slice(0, 40);
  };
  const artist = (n) => `https://i.scdn.co/image/ab6761610000e5eb${hash(n)}`;
  const album = (n) => `https://i.scdn.co/image/ab67616d0000b273${hash(n)}`;
  /** Rewrite one `sources` list in place; the loader wants the URL it gets. */
  const rewrite = (sources, url) => {
    if (Array.isArray(sources))
      sources.forEach((source, index) => {
        if (source) source.url = url(index);
      });
  };
  let seed = 0;
  const walk = (node, seen = new Set()) => {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (node.visuals?.avatarImage)
      rewrite(node.visuals.avatarImage.sources, (index) =>
        artist(`avatar-${seed++}-${index}`),
      );
    if (node.profile?.avatarImage)
      rewrite(node.profile.avatarImage.sources, (index) =>
        artist(`profile-${seed++}-${index}`),
      );
    if (node.coverArt)
      rewrite(node.coverArt.sources, (index) =>
        album(`cover-${seed++}-${index}`),
      );
    if (node.albumOfTrack?.coverArt)
      rewrite(node.albumOfTrack.coverArt.sources, (index) =>
        album(`album-${seed++}-${index}`),
      );
    for (const value of Object.values(node)) walk(value, seen);
  };
  Spicetify.GraphQL.Request = async (...args) => {
    const answer = await previous(...args);
    walk(answer);
    return answer;
  };
}
