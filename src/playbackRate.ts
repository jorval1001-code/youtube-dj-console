// Convert Pitch change to YouTube PlaybackRate multiplier
export const calculatePlaybackRate = (ptch: number) => {
  const multiplier = 1 + ptch / 100;
  if (multiplier <= 0.4) return 0.25;
  if (multiplier <= 0.6) return 0.5;
  if (multiplier <= 0.85) return 0.75;
  if (multiplier <= 1.15) return 1.0;
  if (multiplier <= 1.35) return 1.25;
  if (multiplier <= 1.7) return 1.5;
  return 2.0;
};
