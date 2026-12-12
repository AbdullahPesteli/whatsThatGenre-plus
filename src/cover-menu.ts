import { popoverPosition } from "./layout";
import { popLayer, pushLayer } from "./layer-stack";

export type CoverAction = {
  label: string;
  title?: string;
  icon?: string;
  disabled?: boolean;
  run: (cover: HTMLElement) => void;
};

/** One menu per bound cover. Abort also restores attributes owned by Spotify. */
export function bindCoverMenu(
  cover: HTMLElement,
  label: string,
  actions: () => CoverAction[],
  lifetime: AbortSignal,
) {
  return bindActionMenu(cover, label, actions, lifetime);
}

export function bindActionMenu(
  cover: HTMLElement,
  label: string,
  actions: () => CoverAction[],
  lifetime: AbortSignal,
  shelf = false,
) {
  const layer = shelf ? "shelf-menu" : "cover-menu";
  const binding = new AbortController();
  const { signal } = binding;
  const original = new Map<string, string | null>();
  function set(name: string, value: string) {
    original.set(name, cover.getAttribute(name));
    cover.setAttribute(name, value);
  }
  const dispose = () => binding.abort();
  if (lifetime.aborted) return dispose;
  lifetime.addEventListener("abort", dispose, { once: true });
  if (cover.tabIndex < 0) set("tabindex", "0");
  if (!cover.hasAttribute("aria-label")) set("aria-label", label);
  set("aria-haspopup", "menu");
  if (!shelf) set("aria-keyshortcuts", "Shift+F10");
  set("aria-expanded", "false");
  let closeMenu: ((restore?: boolean) => void) | undefined;
  signal.addEventListener("abort", () => {
    closeMenu?.();
    lifetime.removeEventListener("abort", dispose);
    for (const [name, value] of original) {
      if (value === null) cover.removeAttribute(name);
      else cover.setAttribute(name, value);
    }
  });

  function open(event: MouseEvent | KeyboardEvent) {
    const entries = actions();
    if (!entries.length) return;
    event.preventDefault();
    event.stopPropagation();
    if (shelf && closeMenu) return closeMenu(true);
    closeMenu?.();
    const keyboardOpened =
      event.type === "keydown" ||
      (event.type === "click" && (event as MouseEvent).detail === 0);
    const popup = new AbortController();
    const menu = document.createElement("div");
    menu.className = shelf ? "wtg-cover-menu wtg-shelf-menu" : "wtg-cover-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    const close = (restore = false) => {
      popup.abort();
      menu.remove();
      closeMenu = undefined;
      popLayer(layer);
      cover.setAttribute("aria-expanded", "false");
      if (restore && cover.isConnected) cover.focus({ preventScroll: true });
    };
    closeMenu = close;
    // 2.82: one Escape stack — a menu on a cover is a layer, and Escape closes
    // it (and only it) while the shelf waits below.
    pushLayer(layer, () => close(true), menu);
    const buttons = entries.map(({ label, run, icon, title, disabled }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitem");
      button.textContent = label;
      if (shelf) {
        button.className = "wtg-shelf-mi";
        button.title = title ?? label;
      }
      if (icon) {
        const glyph = document.createElement("span");
        glyph.setAttribute("aria-hidden", "true");
        glyph.innerHTML = icon;
        button.insertBefore(glyph, button.firstChild);
      }
      if (disabled) button.setAttribute("aria-disabled", "true");
      button.addEventListener("click", () => {
        if (disabled) return;
        close(true);
        run(cover);
      });
      return button;
    });
    menu.append(...buttons);
    document.body.append(menu);
    const rect = cover.getBoundingClientRect();
    const anchor =
      (event as MouseEvent).button === 2
        ? {
            left: (event as MouseEvent).clientX,
            top: rect.top,
            bottom: rect.bottom,
          }
        : rect;
    const { top, left } = popoverPosition(
      anchor,
      menu.getBoundingClientRect(),
      {
        width: window.innerWidth,
        height: window.innerHeight,
      },
    );
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
    cover.setAttribute("aria-expanded", "true");
    buttons[0].focus({ preventScroll: true });
    const options = { capture: true, signal: popup.signal };
    document.addEventListener(
      "pointerdown",
      (ev) => {
        if (
          !menu.contains(ev.target as Node) &&
          (!shelf || !cover.contains(ev.target as Node))
        ) {
          // Keep native pointer focus from overwriting the keyboard return.
          if (keyboardOpened) ev.preventDefault();
          close(keyboardOpened || shelf);
        }
      },
      options,
    );
    document.addEventListener(
      "focusin",
      (ev) => {
        if (
          !menu.contains(ev.target as Node) &&
          (!shelf || ev.target !== cover)
        )
          close();
      },
      options,
    );
    document.addEventListener(
      "keydown",
      (ev) => {
        // 2.82: Escape is the layer stack's (this menu is a layer on it), so
        // the same press can never fold the flyout behind the menu as well.
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key)) {
          ev.preventDefault();
          ev.stopPropagation();
          const index = buttons.indexOf(
            document.activeElement as HTMLButtonElement,
          );
          const next =
            ev.key === "Home"
              ? 0
              : ev.key === "End"
                ? buttons.length - 1
                : (index + (ev.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                  buttons.length;
          buttons[next].focus({ preventScroll: true });
        } else if (
          ev.key === "Tab" &&
          document.activeElement ===
            buttons[ev.shiftKey ? 0 : buttons.length - 1]
        ) {
          // Continue native Tab order from the cover, not the body portal.
          close(true);
        }
      },
      options,
    );
    window.addEventListener("resize", () => close(true), options);
    // The cover is normally fixed in the player bar; dismiss on a scroll outside it.
    window.addEventListener(
      "scroll",
      (ev) => {
        if (!menu.contains(ev.target as Node)) close(true);
      },
      options,
    );
  }

  if (shelf) {
    cover.addEventListener("click", open, { signal });
    return dispose;
  }
  cover.addEventListener("contextmenu", open, { capture: true, signal });
  cover.addEventListener(
    "keydown",
    (event) => {
      if (
        event.target === cover &&
        (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))
      )
        open(event);
    },
    { capture: true, signal },
  );
  return dispose;
}
