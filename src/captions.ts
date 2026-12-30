/** YouTube turns subtitles on by itself on some devices. They are loaded with each video, so call this on each one. */
export const hideCaptions = (player: any) => {
  try {
    player.unloadModule?.("captions");
  } catch {}
};
