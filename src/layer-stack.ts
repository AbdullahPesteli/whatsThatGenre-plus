/**
 * 2.82 — one Escape stack for every layer this extension draws.
 *
 * Before this module three separate places listened for Escape (the +N
 * selector popover in `app.tsx`, the artist/genre card's own key handler, and
 * the shelf's root listener) and each decided on its own whether it was "on
 * top". Two of them ran in the capture phase, one only saw keys that started
 * inside the shelf, so a press could close two layers — or none, when the
 * focus sat in Spotify's main view. Escape now has exactly one owner: this
 * stack, bottom to top.
 *
 * The stack is also the answer to "is something of ours above you?" — the
 * shelf's outside-click handler asks `topLayerId()` so a right-click menu or a
 * popover swallows the click instead of the flyout closing behind it.
 *
 * Layers the host owns are NOT on this stack: Spotify's `GenericModal` /
 * `spicetify-popup` / context menu closes itself, and while one is really
 * drawn the press belongs to it. `hostLayerOpen()` answers that, and it only
 * counts a layer that is actually painted — a class left on a detached or
 * `hidden` node must not silence every Escape and every outside click (the
 * 2.82 live defect: the flyout stayed open on a click in the main view).
 */
export type Layer = {
  id: string;
  close: () => void;
  /** The node this layer draws, when it has one. */
  element?: Element;
};

/**
 * Host layers above us. Every selector is a real Spicetify/Spotify shape seen
 * in the live client; a modal with another class name still counts, because
 * any class whose name contains `GenericModal` is Spotify's modal shell.
 */
const HOST_LAYERS = [
  "generic-modal",
  ".generic-modal",
  ".GenericModal",
  ".GenericModal__overlay",
  ".spicetify-popup",
  ".spicetify-popup-container",
  "[role=dialog]",
  "[aria-modal=true]",
  // A right-click menu: Spotify's own context menu, which must close first.
  ".main-contextMenu-menu",
  "#context-menu",
  "[data-testid=context-menu]",
  // The +N selector popover. Ours while it is on the stack (see `hostLayerOpen`,
  // which ignores a node one of our layers draws); otherwise something above us.
  ".genre-more-popover",
];

const layers: Layer[] = [];
let installedOn: Document | undefined;

/** A host layer only owns the press while it is really on screen. */
function drawn(node: Element | null): node is Element {
  if (!node) return false;
  if (node.getAttribute?.("hidden") !== null) return false;
  if (node.getAttribute?.("aria-hidden") === "true") return false;
  const html = node as HTMLElement;
  if (html.inert) return false;
  const rect = html.getBoundingClientRect?.();
  if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
  const style =
    typeof getComputedStyle === "function" ? getComputedStyle(node) : undefined;
  if (style && (style.display === "none" || style.visibility === "hidden"))
    return false;
  return true;
}

/**
 * Is a layer the host owns really open above us? While one is, Escape is the
 * host's (it closes its own modal), and a click outside belongs to its
 * backdrop — the flyout must not react to either.
 */
export function hostLayerOpen(): boolean {
  if (typeof document === "undefined") return false;
  // A node one of our own layers draws is not a host layer, even when it sits
  // inside a host shell: the stack above owns that press, not the host. The
  // card lives inside Spicetify's own popup, so an ancestor that contains one
  // of our layers counts as ours too.
  const owned = (node: Element) =>
    layers.some(
      (layer) =>
        layer.element !== undefined &&
        (node === layer.element || node.contains(layer.element)),
    );
  const open = (node: Element | null) =>
    drawn(node) && !owned(node) ? true : false;
  for (const selector of HOST_LAYERS)
    if (open(document.querySelector(selector))) return true;
  return open(document.querySelector('[class*="GenericModal"]'));
}

function onKey(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  if (hostLayerOpen()) return;
  const top = layers[layers.length - 1];
  if (!top) return;
  // One press, one layer: the top of the stack takes it and nothing below
  // hears it. No layer re-checks "am I on top?" — the stack already decided.
  event.preventDefault();
  event.stopPropagation();
  top.close();
}

function ensureInstalled() {
  if (typeof document === "undefined") return;
  // One listener per document: a reload swaps the document, and the stack
  // follows it instead of hanging onto a dead one.
  if (installedOn === document) return;
  if (typeof document.addEventListener !== "function") return;
  // Capture: a Spotify handler that stops propagation further down the tree
  // must not be able to hide the press from us.
  document.addEventListener("keydown", onKey, true);
  installedOn = document;
}

/**
 * Put a layer on top of the stack — or refresh one already there without
 * moving it, so repeated paints cannot reorder modal, popover, columns and
 * flyout. The returned function is the layer's own pop.
 */
export function pushLayer(id: string, close: () => void, element?: Element) {
  // A new document (a reload, or a fresh stub in a test) starts a fresh stack:
  // the layers of the old one can never close anything on the new page.
  if (
    typeof document !== "undefined" &&
    installedOn &&
    installedOn !== document
  )
    layers.length = 0;
  const at = layers.findIndex((layer) => layer.id === id);
  if (at >= 0) layers[at] = { id, close, element };
  else layers.push({ id, close, element });
  ensureInstalled();
  return () => popLayer(id);
}

export function popLayer(id: string) {
  const at = layers.findIndex((layer) => layer.id === id);
  if (at < 0) return false;
  layers.splice(at, 1);
  return true;
}

/** The layer an Escape would close, or undefined when nothing is stacked. */
export function topLayerId(): string | undefined {
  return layers[layers.length - 1]?.id;
}

/** Bottom-to-top ids: what Escape would walk through, in order. */
export function stackedLayers(): string[] {
  return layers.map((layer) => layer.id);
}

/** Close the top layer without a keyboard: `+` for a caller that owns it. */
export function closeTop(): boolean {
  const top = layers[layers.length - 1];
  if (!top) return false;
  top.close();
  return true;
}

/** Tests mount a fresh stack; production never needs this. */
export function clearLayers() {
  layers.length = 0;
}
