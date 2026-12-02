import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const { outputFiles } = await build({
  entryPoints: [
    fileURLToPath(new URL("../sources/discovery-extras.ts", import.meta.url)),
  ],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { trackRadioContext } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`
);

const seed = "spotify:track:0000000000000000000001";
const radio = "spotify:radio:track:0000000000000000000001";
const playlist = "spotify:playlist:0000000000000000000002";

function service(uri, status = 200) {
  const paths = [];
  const request = {
    withHost: () => request,
    withEndpointIdentifier: () => request,
    withPath: (path) => {
      paths.push(path);
      return request;
    },
    withQueryParameters: () => request,
    withoutMarket: () => request,
    send: async () => ({ status, body: { mediaItems: [{ uri }] } }),
  };
  return { builder: { build: () => request }, paths };
}

test("uses the current track seed and preserves the exact Spotify radio context", async () => {
  const { builder, paths } = service(radio);
  assert.equal(await trackRadioContext(builder, seed), radio);
  assert.deepEqual(paths, [`/seed_to_playlist/${seed}`]);
});

test("preserves a Spotify-generated playlist context instead of synthesizing a URI", async () => {
  assert.equal(
    await trackRadioContext(service(playlist).builder, seed),
    playlist,
  );
});

test("does not return a playable target for a non-radio track response or service failure", async () => {
  assert.equal(await trackRadioContext(service(seed).builder, seed), undefined);
  assert.equal(
    await trackRadioContext(service(radio, 503).builder, seed),
    undefined,
  );
});
