const BAR = '[data-testid="now-playing-bar"], .main-nowPlayingBar-container';

/** Watch the dock, not its byline. The strip belongs directly to body. */
export function watchStrip(
  strip: HTMLElement,
  syncCover: () => void,
  layout: () => void,
) {
  let bar: Element | null = null;
  const measure = () => {
    const height = bar?.getBoundingClientRect().height;
    if (height) strip.style.setProperty("--wtg-bar-h", `${height}px`);
    else strip.style.removeProperty("--wtg-bar-h");
  };
  const resize = new ResizeObserver(measure);
  const refresh = () => {
    const next = document.querySelector(BAR);
    if (bar !== next) {
      resize.disconnect();
      bar?.removeAttribute("data-wtg-strip-dock");
      bar = next;
      if (bar) {
        bar.setAttribute("data-wtg-strip-dock", "");
        resize.observe(bar);
      }
      measure();
    }
    syncCover();
  };
  const mutations = new MutationObserver((records) => {
    if (records.some(({ target }) => !strip.contains(target))) refresh();
  });
  mutations.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("resize", layout);
  refresh();
  return () => {
    mutations.disconnect();
    resize.disconnect();
    bar?.removeAttribute("data-wtg-strip-dock");
    window.removeEventListener("resize", layout);
  };
}
