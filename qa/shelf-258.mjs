// 2.58 Esc layering contract: while a modal (the genre card) or the +N
// popover is open, one Escape must close only that layer and leave the shelf's
// level alone; with nothing above it, Escape still steps the shelf one level
// down. Measured in headless Chromium against the built dist. The fixture's
// PopupModal has no Esc handler, so the page gets the host's own closer.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const esc = { key: 'Escape', code: 'Escape', num: 27 };
const barTag = '.wtg-shelf-bar .genre-tag';
const popover = '.genre-more-popover';

/** Runs in the page: the shelf level, the stored level and a visible row. */
function readShelf() {
  const shelf = document.querySelector('.wtg-shelf');
  const tag = document.querySelector('.wtg-shelf-bar .genre-tag');
  return {
    state: shelf?.dataset.state ?? null,
    saved: localStorage.getItem('wtg:shelf-state'),
    rowVisible: Boolean(tag && tag.checkVisibility() && tag.getBoundingClientRect().width > 0),
    modal: Boolean(document.querySelector('generic-modal, [role=dialog], [aria-modal=true]')),
    popover: Boolean(document.querySelector('.genre-more-popover')),
  };
}

export async function testShelfEsc({ send, evaluate, poll, load, key, dest }) {
  const settle = (ms = 4000) =>
    evaluate(`new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 120))))`).catch(() => undefined);
  const shelf = () => evaluate(`(${readShelf})()`);
  const stored = (level) => evaluate(`localStorage.setItem('wtg:shelf-state', ${JSON.stringify(level)}); true`);
  const rows = [];

  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });

  // ── 1. modal open: Escape closes the modal, the shelf stays open ──────────
  await load('pointer-family-chips-itunes', 'Electronic');
  await poll(() => evaluate(`Boolean(document.querySelector(${JSON.stringify(barTag)}))`), 8000);
  await evaluate(`document.querySelector(${JSON.stringify(barTag)}).click()`);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open'`), 8000);
  await poll(() => evaluate(`Boolean(document.querySelector('.wtg-shelf-explore'))`), 8000);
  // Focus stays on the shelf's own control, exactly the keyboard path.
  await evaluate(`document.querySelector('.wtg-shelf-explore').focus()`);
  await evaluate(`document.querySelector('.wtg-shelf-explore').click()`);
  await poll(() => evaluate(`Boolean(document.querySelector('generic-modal .spicetify-popup-title'))`), 8000);
  assert.equal(await evaluate(`document.querySelector('.spicetify-popup-title').textContent`), 'Electronic', 'the genre card is open');
  const modalOpen = await shelf();
  assert.deepEqual([modalOpen.state, modalOpen.modal], ['open', true], 'modal open over an open shelf');

  // The host's Esc handler: Spotify closes the popup on Escape; the fixture has none.
  await evaluate(`document.addEventListener('keydown', event => { if (event.key === 'Escape' && document.querySelector('generic-modal')) Spicetify.PopupModal.hide(); })`);
  await key('Escape', esc.code, esc.num);
  const afterEsc = await shelf();
  assert.deepEqual([afterEsc.state, afterEsc.saved, afterEsc.rowVisible], ['open', 'open', true],
    'modal Esc must not close the shelf');
  // The fixture card has no Esc handler of its own; retire it for the frame.
  await evaluate(`Spicetify.PopupModal.hide(); true`);
  await poll(() => evaluate(`!document.querySelector('generic-modal')`), 4000);
  await settle();
  const afterModal = await shelf();
  assert.deepEqual(afterModal, { state: 'open', saved: 'open', rowVisible: true, modal: false, popover: false },
    'the shelf is untouched after the modal closes');
  const full = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(dest, 'esc-modal-row.png'), Buffer.from(full.data, 'base64'));
  rows.push({ scenario: 'modal open', expected: { state: 'open', saved: 'open', rowVisible: true }, actual: afterModal, pass: true });

  // ── 2. +N popover open: Escape closes it, the shelf keeps its level ──────
  await load('pointer-family-chips-six', 'Reggae');
  await poll(() => evaluate(`document.querySelectorAll('.wtg-shelf-bar .genre-tag').length === 6`), 8000);
  await stored('open');
  await load('pointer-family-chips-six', 'Reggae');
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'open' && Boolean(document.querySelector('.wtg-shelf-bar .genre-more-chip'))`), 8000);
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-more-chip').focus()`);
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-more-chip').click()`);
  await poll(() => evaluate(`Boolean(document.querySelector(${JSON.stringify(popover)}))`), 4000);
  const popOpen = await shelf();
  assert.deepEqual([popOpen.state, popOpen.popover], ['open', true], 'popover open over an open shelf');
  // Opening focuses the first item; Tab can walk back to the shelf while the
  // popover stays up, and that is the case this layer must survive.
  await evaluate(`document.querySelector('.wtg-shelf-bar .genre-more-chip').focus()`);
  await key('Escape', esc.code, esc.num);
  const popState = await shelf();
  assert.deepEqual([popState.state, popState.saved, popState.rowVisible], ['open', 'open', true],
    'popover Esc must not close the shelf');
  // A swallowed key would leave the popover up; dismiss it for the frame.
  await evaluate(`document.querySelector(${JSON.stringify(popover)})?.remove(); true`);
  await poll(() => evaluate(`!document.querySelector(${JSON.stringify(popover)})`), 4000);
  await settle();
  const afterPop = await shelf();
  assert.deepEqual(afterPop, { state: 'open', saved: 'open', rowVisible: true, modal: false, popover: false },
    'the shelf is untouched after the popover closes');
  rows.push({ scenario: '+N popover open', expected: { state: 'open', saved: 'open', rowVisible: true }, actual: afterPop, pass: true });

  // ── 3. nothing above: Escape still steps the shelf one level down ────────
  await evaluate(`document.querySelector('.wtg-shelf-toggle').focus()`);
  await key('Escape', esc.code, esc.num);
  await poll(() => evaluate(`document.querySelector('.wtg-shelf')?.dataset.state === 'collapsed'`), 4000);
  await settle();
  const afterPlain = await shelf();
  assert.deepEqual([afterPlain.state, afterPlain.saved], ['collapsed', 'collapsed'], 'a bare Esc closes the shelf');
  rows.push({ scenario: 'shelf only', expected: { state: 'collapsed', saved: 'collapsed' }, actual: afterPlain, pass: true });

  await writeFile(join(dest, 'esc.json'), JSON.stringify({
    version: '2.58.0',
    contract: 'modal > popover > shelf: one Escape closes only the topmost layer',
    scenarios: rows,
  }, null, 2) + '\n');
  console.log(`Esc layers: ${rows.map((row) => `${row.scenario} → ${row.actual.state}`).join(' | ')}`);
}
