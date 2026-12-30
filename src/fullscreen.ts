import { IS_TV } from "./tv";

// On Android phones the console hides the browser's address bar. Installed as an app there is no bar to hide.
export const USES_FULLSCREEN =
  /Android/.test(navigator.userAgent) && !IS_TV && document.fullscreenEnabled && matchMedia("(display-mode: browser)").matches;

const OFF_KEY = "ytdj_fullscreen_off";

export const isFullscreenWanted = () => localStorage.getItem(OFF_KEY) !== "true";

export const setFullscreenWanted = (wanted: boolean) => {
  if (wanted) localStorage.removeItem(OFF_KEY);
  else localStorage.setItem(OFF_KEY, "true");
  if (!wanted && document.fullscreenElement) document.exitFullscreen().catch(() => {});
};

/** Browsers only allow it in response to a tap, and leave it by themselves (file picker, other app): the next tap restores it. */
export const watchFullscreen = () => {
  if (!USES_FULLSCREEN) return;
  // On window, so that it runs after the tapped button has done its own work
  window.addEventListener("click", (e) => {
    if (document.fullscreenElement || !isFullscreenWanted()) return;
    // Links, files and text fields need the tap for themselves
    if ((e.target as Element).closest?.("a, input, label, select, textarea")) return;
    // It would cover the enlarged video and the notices, which are already on top of the page
    if (document.querySelector(":popover-open")) return;
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  });
};
