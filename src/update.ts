// The service worker opens the app from its saved copy and downloads a new version meanwhile.
// Without this, that version would only be seen the next time the app is opened.
let isBusy = false;
let isUpdateReady = false;

const reloadIfIdle = () => {
  if (isUpdateReady && !isBusy) window.location.reload();
};

/** While busy (music loaded or the AI working) the update waits, so nothing is interrupted. */
export const setBusy = (busy: boolean) => {
  isBusy = busy;
  reloadIfIdle();
};

export const watchForUpdates = () => {
  // On the very first visit there is no previous version to replace
  if (!navigator.serviceWorker?.controller) return;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    isUpdateReady = true;
    reloadIfIdle();
  });
};
