// 2.77 — the fixture the column-defect run needs on top of the 2.74 one.
//   installPlayback277: a player that records what was asked to play (and moves
//   its seed entry when it does), so a row click's consequence is visible
//   without touching the host's listener registry — replacing that registry
//   before the dist starts kept the whole page from mounting.
//   It also reshapes the popup into live Spicetify's `GenericModal` (a plain
//   div with classes and no dialog role) and gives the host its own Escape
//   closer, which is exactly the layer the shelf must not swallow.
// `steps` lets a run take one piece at a time ("play", "modal", "esc").
export function installPlayback277(steps = "play,modal,esc") {
  const enabled = new Set(String(steps).split(","));
  const player = Spicetify.Player;
  qa.live = { plays: [] };
  if (enabled.has("play")) {
    // The host's own Play: it records the URI. The fixture deliberately does
    // not move `Player.data.item` — the app re-reads it and the headless page
    // wedged when a click rewrote it. The seed change itself is covered by the
    // shelf's own setModel test.
    player.playUri = async (uri) => {
      qa.columns.played.push(uri);
      qa.live.plays.push(uri);
    };
  }
  if (enabled.has("titles")) {
    // The live complaint is about real titles («All The Stars (with SZA) -
    // Fro…», «Swimming Pools (Dran…»): the fixture's short «Top Parça 1»
    // cannot show whether a 300 px column wraps or clips.
    const request = Spicetify.GraphQL.Request;
    Spicetify.GraphQL.Request = async (definition, vars, ...rest) => {
      const answer = await request(definition, vars, ...rest);
      const items = answer?.data?.artistUnion?.discography?.topTracks?.items;
      if (Array.isArray(items))
        items.forEach((item, index) => {
          if (item?.track)
            item.track.name = `Top Parça ${index + 1} (with SZA) - From Black Panther: The Album`;
        });
      return answer;
    };
  }
  if (enabled.has("modal")) {
    // Live shape: Spotify's shell mounts `.GenericModal` inside
    // `.GenericModal__overlay` — no role, no aria-modal.
    const display = Spicetify.PopupModal.display;
    Spicetify.PopupModal.display = (options) => {
      display(options);
      const inner = document.querySelector("generic-modal .GenericModal");
      if (inner) {
        inner.removeAttribute("role");
        inner.removeAttribute("aria-label");
      }
    };
  }
  if (enabled.has("esc")) {
    // The host closes its own layer on Escape; a shelf that stops the key
    // leaves the card on screen (the live defect).
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(".GenericModal")) Spicetify.PopupModal.hide();
    });
  }
}
