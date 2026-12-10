// 2.78 — the columns' art, measured in headless Chromium against a built dist
// and the shell fixture:
//   (1) every `.wtg-col-cover img` / `.wtg-col-avatar img` fills its box
//       (`getBoundingClientRect` = the container, ±1 px) and is cropped, never
//       painted at the host's 640 px size
//   (2) while the image is painted no fallback letter is left in the box
//   (3) the track column's cover is 64 px, the artist's avatar 56 px, a similar
//       artist's 28 px — and the image is asked at a size the CDN really has
// Frames land in `dest` (parça + sanatçı sütunu), plus `rects.json`.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const WIDTH = 1440;

function measure() {
  const round = (value) => Math.round(value * 10) / 10;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return {
      left: round(r.left),
      top: round(r.top),
      width: round(r.width),
      height: round(r.height),
    };
  };
  const arts = [...document.querySelectorAll(".wtg-col-cover, .wtg-col-avatar")]
    .map((el) => {
      const outer = box(el);
      const style = getComputedStyle(el);
      const img = el.querySelector("img");
      const letter = el.querySelector(".wtg-col-letter");
      const inner = img ? box(img) : null;
      const imgStyle = img ? getComputedStyle(img) : null;
      return {
        kind: el.classList.contains("wtg-col-cover")
          ? "cover"
          : el.classList.contains("wtg-col-avatar-lg")
            ? "avatar-lg"
            : "avatar",
        className: el.className,
        box: outer,
        boxRadius: style.borderRadius,
        boxOverflow: style.overflow,
        img: inner
          ? {
              width: inner.width,
              height: inner.height,
              offsetX: round(inner.left - outer.left),
              offsetY: round(inner.top - outer.top),
              natural:
                img.naturalWidth && img.naturalHeight
                  ? { width: img.naturalWidth, height: img.naturalHeight }
                  : null,
              complete: img.complete,
              objectFit: imgStyle.objectFit,
              display: imgStyle.display,
              position: imgStyle.position,
              src: img.currentSrc || img.src,
            }
          : null,
        // The stand-in the box draws when there is no image.
        letter: letter ? letter.textContent : null,
        text: el.textContent,
      };
    })
    .filter((art) => !art.className.includes("wtg-shelf"));
  const columns = [...document.querySelectorAll(".wtg-col[data-kind]")];
  return {
    state: document.querySelector(".wtg-shelf")?.dataset.state ?? null,
    kinds: columns.map((el) => el.dataset.kind),
    arts,
    errs: window.__errs ?? [],
  };
}

export async function testColumns278({ send, evaluate, poll, dest, base }) {
  await mkdir(dest, { recursive: true });
  const failures = [];
  const cells = {};
  const note = (message) => console.log(`[columns-278] ${message}`);
  const shot = async (name) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await evaluate(
          `new Promise((r) => requestAnimationFrame(() => r(true)))`,
        );
        const { data } = await send("Page.captureScreenshot", {
          format: "png",
        });
        await writeFile(join(dest, `${name}.png`), Buffer.from(data, "base64"));
        return;
      } catch (error) {
        if (attempt === 2) throw error;
      }
    }
  };
  /** A 4× crop of one small area: the frames a human actually has to judge. */
  const zoom = async (name, area) => {
    const { data } = await send("Page.captureScreenshot", {
      format: "png",
      clip: { ...area, scale: 4 },
    });
    await writeFile(join(dest, `${name}.png`), Buffer.from(data, "base64"));
  };
  const wait = (fn, ms = 20000) => poll(fn, ms);
  const frame = async () =>
    evaluate(
      `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
    );
  const click = async (selector) => {
    const done = await evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
    );
    await frame();
    return done;
  };
  const go = async (mode, level) => {
    await send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send("Page.navigate", {
      url: `${base}/?${new URLSearchParams({
        mode,
        genre: "Reggae",
        shelf: level,
        rail: "72",
      })}`,
    });
    await wait(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-shelf[data-state="${level}"]')`,
        ).catch(() => false),
      30000,
    ).catch(async (error) => {
      const dump = await evaluate(
        `({ href: location.href, errs: window.__errs, shelf: !!document.querySelector('.wtg-shelf'), body: document.body.innerHTML.length })`,
      );
      throw new Error(`${error.message}: ${JSON.stringify(dump)}`);
    });
    await frame();
  };
  /** Every image inside a column must have decoded before it is measured. */
  const imagesReady = () =>
    evaluate(
      `(() => {
        const imgs = [...document.querySelectorAll('.wtg-col-cover img, .wtg-col-avatar img')];
        return imgs.length > 0 && imgs.every((img) => img.complete && img.naturalWidth > 0);
      })()`,
    );
  const stage = async (name, run) => {
    note(name);
    try {
      cells[name] = await run();
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  };

  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__errs = [];
      addEventListener('error', (e) => window.__errs.push(['error', e.message, (e.filename || '') + ':' + e.lineno]));
      addEventListener('unhandledrejection', (e) => window.__errs.push(['rejection', String((e.reason && e.reason.stack) || e.reason)]));
      const params = new URLSearchParams(location.search);
      const level = params.get('shelf');
      if (level) { localStorage.setItem('wtg:shelf-state', level); localStorage.setItem('wtg:shelf-pin', '0'); }
      const rail = params.get('rail');
      if (rail) document.addEventListener('DOMContentLoaded', () => {
        const nav = document.querySelector('.Root__nav-bar');
        if (nav) nav.style.width = rail + 'px';
      });
    })();`,
  });

  // ── the track column's 64 px cover ────────────────────────────────────────
  await stage("1-parca-kapagi", async () => {
    await go("pointer-family-chips-six", "open");
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-shelf-nbrs .wtg-shelf-row[title]').length >= 4`,
      ),
    );
    await click(".wtg-shelf-nbrs .wtg-shelf-row");
    await wait(
      () =>
        evaluate(
          `!!document.querySelector('.wtg-col[data-kind="track"] .wtg-col-cover')`,
        ),
      8000,
    );
    await wait(imagesReady, 10000);
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("1-parca-kapagi");
    const coverBox = cell.arts.find((art) => art.kind === "cover")?.box;
    if (coverBox)
      await zoom("1-parca-kapagi-yakin", {
        x: coverBox.left - 4,
        y: coverBox.top - 4,
        width: coverBox.width + 8,
        height: coverBox.height + 8,
      });
    const cover = cell.arts.find((art) => art.kind === "cover");
    assert.ok(cover, "the track column draws a cover");
    assert.ok(cover.img, "the cover is an <img>");
    assert.equal(
      cover.img.complete,
      true,
      `the fixture image never decoded (${cover.img?.src})`,
    );
    assert.deepEqual(
      cover.img.natural,
      { width: 640, height: 640 },
      `the host's asset is 640 px (${JSON.stringify(cover.img.natural)})`,
    );
    assert.equal(
      cover.box.width,
      64,
      `the cover box is 64 px, got ${cover.box.width}`,
    );
    assert.equal(cover.box.height, 64);
    for (const [axis, got, expected] of [
      ["width", cover.img.width, cover.box.width],
      ["height", cover.img.height, cover.box.height],
    ])
      assert.ok(
        Math.abs(got - expected) <= 1,
        `img ${axis} ${got} vs box ${expected}`,
      );
    assert.ok(
      Math.abs(cover.img.offsetX) <= 1 && Math.abs(cover.img.offsetY) <= 1,
      `img sits at ${cover.img.offsetX},${cover.img.offsetY} in its box`,
    );
    assert.equal(
      cover.img.objectFit,
      "cover",
      "the image is cropped, not squashed",
    );
    assert.equal(cover.img.display, "block");
    assert.equal(cover.img.position, "absolute");
    assert.equal(cover.boxOverflow, "hidden");
    assert.equal(
      cover.letter,
      null,
      `a painted cover leaves a «${cover.letter}» letter in the box`,
    );
    assert.equal(cover.text, "", "the box carries no text under the image");
    return cell;
  });

  // ── the artist column's 56 px avatar, and the 28 px similar artists ───────
  await stage("2-sanatci-avatari", async () => {
    const opened = await click('.wtg-col[data-kind="track"] .wtg-col-link');
    assert.ok(opened, "the artist link opens its column");
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-col[data-kind="artist"] .wtg-col-person').length === 4`,
      ),
    );
    await wait(imagesReady, 10000);
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("2-sanatci-avatari");
    const lead = cell.arts.find((art) => art.kind === "avatar-lg")?.box;
    if (lead)
      await zoom("2-sanatci-avatari-yakin", {
        x: lead.left - 8,
        y: lead.top - 8,
        width: 200,
        height: lead.height + 16,
      });
    assert.deepEqual(cell.kinds, ["track", "artist"], "both columns stand");
    const big = cell.arts.find((art) => art.kind === "avatar-lg");
    assert.ok(big, "the artist column draws the 56 px avatar");
    assert.equal(
      big.box.width,
      56,
      `the avatar box is 56 px, got ${big.box.width}`,
    );
    assert.equal(big.box.height, 56);
    assert.ok(big.img, "the avatar is an <img>");
    assert.equal(big.img.complete, true, "the avatar image decoded");
    assert.ok(
      Math.abs(big.img.width - 56) <= 1 && Math.abs(big.img.height - 56) <= 1,
      `img ${big.img.width}×${big.img.height} vs box 56×56`,
    );
    assert.ok(
      Math.abs(big.img.offsetX) <= 1 && Math.abs(big.img.offsetY) <= 1,
      `avatar sits at ${big.img.offsetX},${big.img.offsetY}`,
    );
    assert.equal(big.img.objectFit, "cover");
    // 2.78: the 56 px circle asks for the CDN's 320 px artist file.
    assert.equal(
      /ab6761610000f178/.test(big.img.src),
      true,
      `the large avatar asked for ${big.img.src}`,
    );
    assert.ok(
      ["50%", "999px", "28px", "56px"].includes(big.boxRadius),
      `the avatar stays a circle (${big.boxRadius})`,
    );
    assert.equal(
      big.letter,
      null,
      `a painted avatar leaves a «${big.letter}» letter`,
    );
    const small = cell.arts.filter((art) => art.kind === "avatar");
    assert.equal(small.length, 4, `four similar artists (${small.length})`);
    for (const art of small) {
      assert.equal(art.box.width, 28, `similar avatar ${art.box.width} px`);
      assert.ok(art.img, "each similar artist draws its image");
      assert.ok(
        Math.abs(art.img.width - art.box.width) <= 1 &&
          Math.abs(art.img.height - art.box.height) <= 1,
        `img ${art.img.width}×${art.img.height} vs box ${art.box.width}×${art.box.height}`,
      );
      assert.equal(art.letter, null, "no letter beside a painted avatar");
      // 2.78: the CDN's 320 px artist file, not the 640 px one.
      assert.equal(
        /ab6761610000f178/.test(art.img.src),
        true,
        `similar avatar asked for ${art.img.src}`,
      );
    }
    assert.deepEqual(cell.errs, [], "no script errors");
    return cell;
  });

  // ── the album cover of a top track: the 300 px file, same geometry ────────
  await stage("3-parca-kapagi-album", async () => {
    const opened = await click(
      '.wtg-col[data-kind="artist"] .wtg-col-row:not(.wtg-col-person)',
    );
    assert.ok(opened, "a top track opens its own column");
    await wait(() =>
      evaluate(
        `document.querySelectorAll('.wtg-col[data-kind="track"]').length === 2`,
      ),
    );
    await wait(imagesReady, 10000);
    await frame();
    const cell = await evaluate(`(${measure})()`);
    await shot("3-parca-kapagi-album");
    const covers = cell.arts.filter((art) => art.kind === "cover");
    assert.equal(covers.length, 2, `two track columns (${covers.length})`);
    const cover = covers.at(-1);
    assert.ok(cover.img, "the album cover is an <img>");
    assert.deepEqual(cover.img.natural, { width: 640, height: 640 });
    // 2.78: the 64 px box asks for the CDN's 300 px album file.
    assert.equal(
      /ab67616d00001e02/.test(cover.img.src),
      true,
      `the album cover asked for ${cover.img.src}`,
    );
    assert.ok(
      Math.abs(cover.img.width - 64) <= 1 &&
        Math.abs(cover.img.height - 64) <= 1,
      `img ${cover.img.width}×${cover.img.height} vs box 64×64`,
    );
    assert.ok(
      Math.abs(cover.img.offsetX) <= 1 && Math.abs(cover.img.offsetY) <= 1,
      `img sits at ${cover.img.offsetX},${cover.img.offsetY} in its box`,
    );
    assert.equal(cover.letter, null, "no letter beside the painted cover");
    assert.deepEqual(cell.errs, [], "no script errors");
    return cell;
  });

  await writeFile(
    join(dest, "rects.json"),
    JSON.stringify(
      { measuredAt: new Date().toISOString(), dest, failures, cells },
      null,
      2,
    ) + "\n",
  );
  assert.deepEqual(failures, [], `2.78 column art:\n${failures.join("\n")}`);
  console.log(
    "Columns 2.78: covers and avatars fill their box at 64/56/28 px, " +
      "no letter beside a painted image",
  );
  return { cells };
}
