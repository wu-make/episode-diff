import { channelSpec, fail } from "./telemetry.js";
const EPS = 1e-9;
export function lowerBound(a, x) {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (a[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
export function overlap(a, b, anchorA, anchorB) {
  return {
    start: Math.max(-anchorA, -anchorB) || 0,
    end: Math.min(a.duration - anchorA, b.duration - anchorB),
  };
}
function valueAt(run, key, t, width, out) {
  const times = run.times,
    data = run.series[key];
  let j = lowerBound(times, t - EPS);
  if (j >= times.length || (!j && t < -EPS)) return false;
  let i = j,
    ratio = 0;
  if (Math.abs(times[j] - t) > EPS) {
    if (j === 0 || run.breaks[j]) return false;
    i = j - 1;
    ratio = (t - times[i]) / (times[j] - times[i]);
  }
  for (let k = 0; k < width; k++) {
    const left = data[i * width + k],
      right = data[j * width + k];
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    out[k] = left + (right - left) * ratio;
  }
  return true;
}
function crossesBreak(run, time) {
  const j = lowerBound(run.times, time - EPS);
  return (
    j < run.times.length && Math.abs(run.times[j] - time) < EPS && run.breaks[j]
  );
}

// Keep the numerical comparison at full resolution. Send a bounded set of
// paired poses for interactive projection, carrying breaks between kept points.
function pathPreview(a, b, r) {
  const stride = Math.max(1, Math.ceil(r.valid / 2400));
  const time = [],
    xyz = [],
    links = [],
    va = [],
    vb = [];
  let ordinal = 0,
    gap = true;
  for (let i = 0; i < r.times.length; i++) {
    if (!r.connected[i]) gap = true;
    if (!Number.isFinite(r.values[i])) continue;
    const keep =
      ordinal % stride === 0 ||
      ordinal === r.valid - 1 ||
      i === r.peak ||
      i === r.first;
    ordinal++;
    if (!keep) continue;
    const t = r.times[i];
    valueAt(a, r.key, t + r.anchorA, 3, va);
    valueAt(b, r.key, t + r.anchorB, 3, vb);
    time.push(t);
    xyz.push(...va, ...vb);
    links.push(gap ? 0 : 1);
    gap = false;
  }
  return {
    time: Float64Array.from(time),
    xyz: Float64Array.from(xyz),
    links: Uint8Array.from(links),
  };
}

export function compare(a, b, { key, anchorA, anchorB, limit }) {
  if (!a.series[key] || !b.series[key])
    fail(
      "两段录制没有这个共同通道。",
      "This signal is missing from one of the recordings.",
    );
  if (
    ![anchorA, anchorB, limit].every(Number.isFinite) ||
    anchorA < 0 ||
    anchorB < 0 ||
    anchorA > a.duration ||
    anchorB > b.duration ||
    limit <= 0
  )
    fail(
      "请检查对齐时间和阈值。",
      "Check the anchor times and enter a positive threshold.",
    );
  const { start, end } = overlap(a, b, anchorA, anchorB);
  if (end - start <= EPS)
    fail(
      "两个锚点只在一个瞬间相交，请调整对齐时间。",
      "These anchors leave no overlapping interval. Adjust either anchor.",
    );
  const grid = [start, 0, end];
  for (const [run, anchor] of [
    [a, anchorA],
    [b, anchorB],
  ]) {
    for (const t of run.times) {
      const aligned = t - anchor;
      // The grid already contains an exact zero, including when converting
      // millisecond timestamps leaves a tiny negative remainder at the anchor.
      if (
        Math.abs(aligned) > EPS &&
        aligned > start + EPS &&
        aligned < end - EPS
      )
        grid.push(aligned);
    }
  }
  grid.sort((x, y) => x - y);
  const times = Float64Array.from(
    grid.filter((t, i) => !i || t - grid[i - 1] > EPS),
  );
  const values = new Float64Array(times.length).fill(NaN);
  const connected = new Uint8Array(times.length);
  const { width, factor, unit } = channelSpec(key),
    va = [],
    vb = [];
  let peak = -1,
    first = -1,
    coverage = 0,
    area = 0,
    valid = 0;
  for (let i = 0; i < times.length; i++) {
    const ta = times[i] + anchorA,
      tb = times[i] + anchorB;
    if (!valueAt(a, key, ta, width, va) || !valueAt(b, key, tb, width, vb))
      continue;
    let squared = 0;
    for (let k = 0; k < width; k++) squared += (va[k] - vb[k]) ** 2;
    const d = Math.sqrt(squared) * factor;
    if (!Number.isFinite(d))
      fail(
        "数值超过了此通道的计算范围。",
        "A signal value exceeds the numeric range for this channel.",
      );
    values[i] = d;
    valid++;
    if (peak < 0 || d > values[peak]) peak = i;
    // A decimal gap such as 0.6 − 0.5 can round just below 10 percentage points.
    if (first < 0 && d >= limit - Number.EPSILON * Math.max(d, limit) * 4)
      first = i;
    if (
      i &&
      Number.isFinite(values[i - 1]) &&
      !crossesBreak(a, ta) &&
      !crossesBreak(b, tb)
    ) {
      const dt = times[i] - times[i - 1];
      connected[i] = 1;
      coverage += dt;
      area += (dt * (d + values[i - 1])) / 2;
    }
  }
  if (!valid)
    fail(
      "重合时段没有可配对的有效数据，请更换通道或锚点。",
      "No paired values in this overlap. Change the signal or anchors.",
    );
  const result = {
    times,
    values,
    connected,
    peak,
    first,
    coverage,
    valid,
    mean: coverage ? area / coverage : null,
    start,
    end,
    key,
    unit,
    anchorA,
    anchorB,
    limit,
  };
  if (width === 3) result.path = pathPreview(a, b, result);
  return result;
}
