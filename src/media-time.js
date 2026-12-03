// LeRobot packs consecutive episodes into a single video. Keep both endpoint
// seeks inside the selected half-open interval despite rounded file metadata.
export function sourceVideoTime(localTime, window) {
  if (!window) return localTime;
  const inset = Math.min(0.001, (window.end - window.start) / 4);
  return Math.min(
    window.end - inset,
    Math.max(window.start + inset, window.start + localTime),
  );
}
