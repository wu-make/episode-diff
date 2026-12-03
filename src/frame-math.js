export const FRAME_KEY = "frameRGB";
export const MAX_FRAME_PAIRS = 241;

export function frameTimes(start, end, rate) {
  if (![start, end, rate].every(Number.isFinite) || end <= start || rate <= 0)
    throw new RangeError("Invalid frame sampling interval");
  const intervals = Math.min(
    MAX_FRAME_PAIRS - 2,
    Math.max(1, Math.ceil((end - start) * rate)),
  );
  const times = Array.from({ length: intervals + 1 }, (_, i) =>
    i === intervals ? end : start + ((end - start) * i) / intervals,
  );
  if (start < 0 && end > 0) {
    const i = times.findIndex(
      (t, j) => j > 0 && j < intervals && Math.abs(t) <= 1e-9,
    );
    if (i !== -1) times[i] = 0;
    else
      times.splice(
        times.findIndex((t) => t > 0),
        0,
        0,
      );
  }
  return Float64Array.from(times);
}

export function frameLayout(a, b) {
  for (const { width, height } of [a, b])
    if (![width, height].every((n) => Number.isInteger(n) && n > 0))
      throw new RangeError("Invalid video dimensions");
  const ratio = Math.min(a.width / a.height, b.width / b.height);
  const crops = [a, b].map(({ width, height }) => {
    const cropWidth = Math.min(width, height * ratio);
    return { x: (width - cropWidth) / 2, y: 0, width: cropWidth, height };
  });
  const height = Math.max(
    1,
    Math.floor(Math.min(a.height, b.height, 256, 256 / ratio)),
  );
  return {
    width: Math.max(1, Math.min(256, Math.round(height * ratio))),
    height,
    crops,
  };
}

// Inputs are decoded, resampled 8-bit sRGB canvases. Alpha is excluded.
// Rounding only affects the displayed map. The score uses the full channel sum.
export function pixelDifference(a, b) {
  if (!a.length || a.length !== b.length || a.length % 4)
    throw new RangeError("Expected two equally sized RGBA frames");
  const map = new Uint8Array(a.length / 4);
  let sum = 0;
  for (let p = 0, i = 0; p < map.length; p++, i += 4) {
    const diff =
      Math.abs(a[i] - b[i]) +
      Math.abs(a[i + 1] - b[i + 1]) +
      Math.abs(a[i + 2] - b[i + 2]);
    sum += diff;
    map[p] = Math.round(diff / 3);
  }
  return { value: (100 * sum) / (3 * 255 * map.length), map };
}

export function frameSummary(times, values, limit) {
  let peak = 0,
    first = -1,
    integral = 0;
  const connected = new Uint8Array(times.length);
  for (let i = 0; i < times.length; i++) {
    if (values[i] > values[peak]) peak = i;
    if (first < 0 && values[i] >= limit) first = i;
    if (i) {
      connected[i] = 1;
      integral += ((times[i] - times[i - 1]) * (values[i - 1] + values[i])) / 2;
    }
  }
  const start = times[0],
    end = times.at(-1);
  return {
    key: FRAME_KEY,
    unit: "%",
    start,
    end,
    times,
    values,
    connected,
    peak,
    first,
    limit,
    valid: times.length,
    coverage: end - start,
    mean: integral / (end - start),
  };
}
