import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function testCila({
  send,
  evaluate,
  poll,
  load,
  mouse,
  tag,
  dest,
}) {
  const label = process.env.WTG_QA_CILA;
  assert.ok(["once", "sonra"].includes(label));
  await send("Emulation.setEmulatedMedia", {
    features: [{ name: "prefers-reduced-motion", value: "reduce" }],
  });
  const reports = [];
  const call = (fn, ...args) =>
    evaluate(`(${fn})(${args.map((x) => JSON.stringify(x)).join(",")})`);
  const check = async (name, rootSelector, fields, screenshot) => {
    await poll(() =>
      call(
        (root, fields) =>
          document.querySelector(root)?.getBoundingClientRect().width > 0 &&
          fields.every(([sel]) =>
            document.querySelector(sel)?.textContent.trim(),
          ),
        rootSelector,
        fields,
      ),
    );
    const result = await call(
      (root, fields) => {
        const node = document.querySelector(root);
        const r = node.getBoundingClientRect();
        const details = fields.map(([selector, numeric, count]) => {
          const el = document.querySelector(selector);
          const rect = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          const text = el.textContent.trim();
          const left = Math.max(rect.left, r.left, 0);
          const right = Math.min(rect.right, r.right, innerWidth);
          const top = Math.max(rect.top, r.top, 0);
          const bottom = Math.min(rect.bottom, r.bottom, innerHeight);
          const range = document.createRange();
          range.selectNodeContents(el);
          const ink = range.getBoundingClientRect();
          // Only the fixture labels explicitly supplied below must be fully visible.
          // An offscreen row in an intentional vertical scroll region is not a failure.
          return {
            selector,
            numeric,
            count,
            text,
            fontVariantNumeric: s.fontVariantNumeric,
            visible:
              ink.width > 0 &&
              ink.height > 0 &&
              ink.left >= left - 1 &&
              ink.right <= right + 1 &&
              ink.top >= top - 1 &&
              ink.bottom <= bottom + 1,
            overflow: el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1,
          };
        });
        const scrollers = [
          node,
          ...node.querySelectorAll(".wtg-info-main, .wtg-artist-scroll"),
        ]
          .filter((el) => el.clientWidth > 0 && !el.closest("[hidden]"))
          .map((el) => ({
            name: el.className,
            client: el.clientWidth,
            scroll: el.scrollWidth,
          }));
        const errors = qa.errors;
        const crop =
          root === ".scene"
            ? {
                left: 0,
                top: r.top,
                right: Math.min(innerWidth, 460),
                bottom: Math.min(
                  innerHeight,
                  Math.max(
                    r.bottom,
                    ...fields.map(
                      ([selector]) =>
                        document.querySelector(selector).getBoundingClientRect()
                          .bottom + 8,
                    ),
                  ),
                ),
              }
            : r;
        const bounds = {
          x: Math.floor(crop.left),
          y: Math.floor(crop.top),
          width: Math.ceil(crop.right) - Math.floor(crop.left),
          height: Math.ceil(crop.bottom) - Math.floor(crop.top),
          scale: 1,
        };
        return {
          viewport: [innerWidth, innerHeight],
          details,
          scrollers,
          bounds,
          errors,
        };
      },
      rootSelector,
      fields,
    );
    reports.push({ name, ...result });
    const { details, scrollers, bounds, viewport, errors } = result;
    assert.deepEqual(errors, [], name);
    assert.ok(
      bounds.width > 0 &&
        bounds.height > 0 &&
        bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= viewport[0] &&
        bounds.y + bounds.height <= viewport[1],
      JSON.stringify(result),
    );
    assert.deepEqual(
      scrollers.filter((el) => el.scroll > el.client + 1),
      [],
      name,
    );
    if (label === "sonra")
      assert.deepEqual(
        details.filter((el) => !el.visible || el.overflow),
        [],
        name,
      );
    for (const field of details.filter((el) => el.numeric)) {
      assert.match(field.text, /\d/, `${name}: empty number`);
      if (field.count)
        assert.ok(
          field.text.endsWith(` · ${field.count}`),
          `${name}: wrong track count: ${field.text}`,
        );
      if (label === "sonra")
        assert.equal(
          field.fontVariantNumeric,
          "tabular-nums",
          `${name} ${field.selector}`,
        );
    }
    if (screenshot) {
      const { data } = await send("Page.captureScreenshot", {
        format: "png",
        clip: bounds,
      });
      await writeFile(
        join(dest, `${label}-${name}.png`),
        Buffer.from(data, "base64"),
      );
    }
  };
  const cycle = async (width, height, screenshots) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await load("pointer-badge");
    await check(
      "cip-satiri",
      ".scene",
      [[tag], [".genre-source-badge"]],
      screenshots,
    );
    await load("pointer-full");
    await mouse(tag);
    const card = ".spicetify-popup-container:has(.wtg-info-card)";
    const playlistMeta = ".wtg-info-playlist-meta";
    await poll(() =>
      evaluate(
        `!!document.querySelector('.wtg-info-artist') && !!document.querySelector(${JSON.stringify(playlistMeta)})`,
      ),
    );
    // Put the first playlist on screen if the narrow viewport requires scrolling.
    if (!screenshots)
      await call(
        (sel) =>
          document.querySelector(sel).scrollIntoView({ block: "center" }),
        playlistMeta,
      );
    await check(
      "tur-karti",
      card,
      [[".spicetify-popup-title"], [playlistMeta]],
      screenshots,
    );
    await call(() =>
      document
        .querySelector(".wtg-info-artist")
        .scrollIntoView({ block: "center" }),
    );
    await mouse(".wtg-info-artist");
    await poll(() =>
      evaluate(
        "!!document.querySelector('.wtg-artist-track .wtg-artist-duration')",
      ),
    );
    await check(
      "sanatci-paneli",
      ".wtg-info-artist-panel",
      [
        [".wtg-artist-name"],
        [".wtg-artist-listeners", true],
        [".wtg-artist-tracks h5", label === "sonra", 5],
        [".wtg-artist-track .wtg-artist-duration", true],
      ],
      screenshots,
    );
    await load("pointer-family-full");
    await mouse(".wtg-family-all");
    await poll(() =>
      evaluate(
        "!!document.querySelector('.wtg-family-track .wtg-artist-duration')",
      ),
    );
    await check(
      "komsular",
      card,
      [
        [".wtg-family-title"],
        [".wtg-family-body > section:first-of-type > h3", label === "sonra", 8],
        [".wtg-family-track .wtg-artist-duration", true],
      ],
      screenshots,
    );
  };
  try {
    await cycle(1000, 900, true);
    await cycle(320, 720, false);
  } finally {
    await writeFile(
      join(dest, `${label}-geometri.json`),
      JSON.stringify(reports, null, 2) + "\n",
    );
  }
  console.log(
    `${label}: ${reports.length} surface/viewport checks; screenshots are headless, offline fixtures`,
  );
}
