import { channelSpec } from "./telemetry.js";
import { lowerBound, overlap } from "./analysis.js";
import { request } from "./rpc.js";
import {
  $,
  t,
  f,
  seconds,
  timecode,
  icon,
  option,
  message,
  signalName,
  unitName,
  eventName,
  rootPath,
} from "./ui.js";
import { createImporter, createExporter } from "./dialogs.js";
import { drawPlot, edges, mapX, chartLabel } from "./plot.js";
import { createPathView } from "./path-view.js";
import { FRAME_KEY, frameTimes } from "./frame-math.js";
import { sourceVideoTime } from "./media-time.js";

for (const n of document.querySelectorAll("[data-icon]"))
  n.innerHTML = icon(n.dataset.icon);
const sides = ["a", "b"],
  runs = { a: null, b: null };
const query = new URLSearchParams(location.search);
const initialExample =
  query.get("example") === "rosma"
    ? "rosma"
    : query.get("view") === "video"
      ? "video"
      : "handoff";
const languageURL = new URL($("lang-link").href);
function linkExample(example) {
  languageURL.search =
    example === "rosma"
      ? "?example=rosma"
      : example === "video"
        ? "?view=video"
        : "";
  $("lang-link").href = languageURL.href;
}
let anchors = new Map(),
  result = null,
  range = { start: 0, end: 0 },
  current = 0,
  offsets = { a: 0, b: 0 };
let playing = false,
  waitingForVideo = false,
  raf = 0,
  lastWall = 0,
  analysisVersion = 0,
  projectVersion = 0,
  drawnSize = 0;
let frameJob = null,
  paintFrame,
  mapIndex = -1;
const videos = { a: $("video-a"), b: $("video-b") },
  media = { a: {}, b: {} };
if (initialExample !== "rosma") {
  for (const side of sides)
    videos[side].poster = rootPath + "examples/" + side + "-peak.webp";
}
const frameMode = () => $("signal").value === FRAME_KEY;
const durationFor = (side) =>
  (frameMode() && runs[side]?.videoInfo?.duration) || runs[side]?.duration || 0;
const specFor = (key) =>
  key === FRAME_KEY ? { unit: "%", limit: 2 } : channelSpec(key);
const paths = createPathView((time) => {
  pause();
  setTime(time, true);
});
function notice(text = "") {
  $("notice").textContent = text;
  $("notice").hidden = !text;
}
function status(text) {
  $("settings-status").textContent = text;
}
function pause() {
  playing = false;
  waitingForVideo = false;
  cancelAnimationFrame(raf);
  for (const s of sides) videos[s].pause();
  $("play").innerHTML = icon("play");
  $("play").setAttribute("aria-label", t("播放", "Play"));
}
function mediaPosition(side, force) {
  const r = runs[side],
    v = videos[side],
    m = media[side];
  if (!r) return;
  const time = Math.max(
    0,
    Math.min(durationFor(side), current + offsets[side]),
  );
  $("time-" + side).textContent = timecode(time);
  if (m.deferred && (playing || Math.abs(time - m.posterTime) > 1e-6)) {
    m.deferred = false;
    m.loading = true;
    v.preload = "auto";
    v.src = m.src;
    v.load();
  }
  const end = m.window
    ? m.window.end - m.window.start
    : Number.isFinite(v.duration)
      ? v.duration
      : Infinity;
  let note = "";
  if (!m.src) note = t("仅轨迹 · 未附视频", "Trajectory only · No video");
  else if (m.failed)
    note = r.count
      ? t(
          "此视频无法解码，轨迹仍可分析。",
          "Video unavailable. Telemetry is ready.",
        )
      : t(
          "视频无法读取，请重新导入。",
          "Video unavailable. Import a playable file.",
        );
  else if (time > end + 0.04)
    note = t("已超出这段视频的时长", "Beyond this video’s duration");
  const target = m.window
    ? sourceVideoTime(time, m.window)
    : Math.min(time, Math.max(0, end - 0.001));
  const distance = Math.abs(v.currentTime - target);
  const sameSeek =
    m.lastSeek !== undefined && Math.abs(m.lastSeek - target) < 0.001;
  if (
    m.loading &&
    v.readyState >= 2 &&
    !v.seeking &&
    (distance < 0.002 || sameSeek)
  )
    m.loading = false;
  if (
    !m.deferred &&
    v.hasAttribute("poster") &&
    (!m.loading || Math.abs(time - m.posterTime) > 0.001)
  )
    v.removeAttribute("poster");
  const caption =
    note || (m.loading ? t("正在读取画面…", "Loading video…") : "");
  const overlay = $("media-note-" + side);
  if (overlay.textContent !== caption) overlay.textContent = caption;
  overlay.hidden = !caption;
  if (m.deferred || v.readyState < 1 || note) {
    if (!v.paused) v.pause();
    return;
  }
  if (m.window && time >= end - 0.001 && !v.paused) v.pause();
  if (
    (force || waitingForVideo || !playing || distance > 0.12) &&
    distance > 0.001 &&
    (!sameSeek || distance > 0.12) &&
    (force || !v.seeking)
  ) {
    try {
      v.currentTime = target;
      m.lastSeek = target;
    } catch {
      /* Metadata may be changing during a source swap. */
    }
  }
  if (
    playing &&
    !waitingForVideo &&
    v.paused &&
    !m.starting &&
    !m.blocked &&
    time < end - 0.01
  ) {
    m.starting = true;
    v.playbackRate = Number($("speed").value);
    v.play()
      .catch((e) => {
        if (e.name === "NotAllowedError") m.blocked = true;
      })
      .finally(() => {
        m.starting = false;
      });
  }
}
function cursor() {
  paths.cursor(current);
  if (!result || !drawnSize) return;
  const r = result,
    box = edges(drawnSize, 0),
    x = mapX(r, current, box);
  $("plot-cursor").style.left = x + "px";
  const j = lowerBound(r.times, current),
    exact = j < r.times.length && Math.abs(r.times[j] - current) < 1e-8;
  let sample = -1;
  if (exact) sample = j;
  else if (j > 0 && j < r.times.length && r.connected[j]) {
    sample = current - r.times[j - 1] <= r.times[j] - current ? j - 1 : j;
  }
  $("point-value").textContent =
    sample >= 0 && Number.isFinite(r.values[sample])
      ? t("采样 ", "Sample ") +
        seconds(r.times[sample]) +
        "  /  " +
        f(r.values[sample]) +
        " " +
        unitName(r.unit)
      : t("此处无有效采样", "No valid sample here");
  if (r.frames && sample >= 0 && sample !== mapIndex) {
    mapIndex = sample;
    const v = r.frames;
    paintFrame($("frame-map"), v.maps[sample], v.width, v.height);
    $("frame-readout").textContent =
      seconds(r.times[sample]) + "  ·  " + f(r.values[sample]) + "%";
  }
}
function setTime(value, force = false) {
  current = Math.max(range.start, Math.min(range.end, value));
  const fraction =
    range.end > range.start
      ? (current - range.start) / (range.end - range.start)
      : 0;
  $("seek").value = String(current);
  $("seek").style.setProperty("--played", fraction * 100 + "%");
  $("clock").textContent = timecode(current);
  for (const s of sides) mediaPosition(s, force);
  cursor();
}
function tick(now) {
  if (!playing) return;
  const dt = waitingForVideo
    ? 0
    : ((now - lastWall) / 1000) * Number($("speed").value);
  lastWall = now;
  if (waitingForVideo) {
    waitingForVideo = sides.some((s) => {
      const m = media[s],
        v = videos[s];
      return (
        m.loading &&
        !m.failed &&
        !(
          Number.isFinite(v.duration) &&
          current + offsets[s] >
            (m.window ? m.window.end - m.window.start : v.duration) + 0.04
        )
      );
    });
  }
  setTime(current + dt);
  if (current >= range.end - 1e-5) {
    pause();
    setTime(range.end, true);
    return;
  }
  raf = requestAnimationFrame(tick);
}
function togglePlay() {
  if (playing) {
    pause();
    setTime(current, true);
    return;
  }
  if ($("play").disabled) return;
  if (current >= range.end - 1e-5) setTime(range.start, true);
  playing = true;
  waitingForVideo = true;
  lastWall = performance.now();
  $("play").innerHTML = icon("pause");
  $("play").setAttribute("aria-label", t("暂停", "Pause"));
  for (const s of sides) {
    media[s].blocked = false;
    mediaPosition(s, true);
  }
  raf = requestAnimationFrame(tick);
}
$("play").onclick = togglePlay;
$("open-manual").onclick = () => {
  pause();
  $("quick-manual").showModal();
};
$("quick-manual").addEventListener("close", () => {
  $("open-manual").focus({ preventScroll: true });
});
$("speed").onchange = () => {
  for (const s of sides) videos[s].playbackRate = Number($("speed").value);
  lastWall = performance.now();
};
$("seek").oninput = (e) => {
  pause();
  setTime(Number(e.target.value), true);
};
$("go-zero").onclick = () => {
  pause();
  setTime(0, true);
};
$("go-frame").onclick = () => {
  if (result?.frames && mapIndex >= 0) seekMarker(mapIndex);
};
$("cancel-frames").onclick = () => frameJob?.abort();
function step(dir) {
  if ($("play").disabled) return;
  pause();
  if (frameMode()) {
    const grid =
      result?.times ||
      frameTimes(range.start, range.end, Number($("frame-rate").value));
    const index =
      dir > 0
        ? lowerBound(grid, current + 1e-8)
        : lowerBound(grid, current - 1e-8) - 1;
    setTime(grid[Math.max(0, Math.min(grid.length - 1, index))], true);
    return;
  }
  let next = dir > 0 ? range.end : range.start;
  for (const s of sides) {
    const times = runs[s].times,
      now = current + offsets[s];
    const i =
      dir > 0
        ? lowerBound(times, now + 1e-8)
        : lowerBound(times, now - 1e-8) - 1;
    if (i >= 0 && i < times.length) {
      const at = times[i] - offsets[s];
      next = dir > 0 ? Math.min(next, at) : Math.max(next, at);
    }
  }
  setTime(next, true);
}
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
});
document.addEventListener("keydown", (e) => {
  if (
    document.querySelector("dialog[open]") ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest("input,select,textarea,button,a,summary,[contenteditable]")
  )
    return;
  if (e.code === "Space") {
    e.preventDefault();
    togglePlay();
  }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    step(e.key === "ArrowLeft" ? -1 : 1);
  }
});
function forget(r) {
  if (!r) return;
  if (r.blobUrl) URL.revokeObjectURL(r.blobUrl);
  request("forget", { id: r.id }).catch(() => {});
}
function mount(side, run) {
  const old = runs[side],
    v = videos[side];
  runs[side] = run;
  if (run.blob) {
    run.blobUrl = URL.createObjectURL(run.blob);
    delete run.blob;
  }
  const preferAlternate =
    run.alternateVideo && !v.canPlayType('video/mp4; codecs="avc1.42E01E"');
  const m = {
    src:
      run.blobUrl ||
      (preferAlternate ? run.alternateVideo : run.videoURL) ||
      "",
    alternative: preferAlternate ? run.videoURL : run.alternateVideo,
    window: run.videoWindow,
    deferred: run.posterTime !== undefined,
    posterTime: run.posterTime,
    loading: Boolean(run.blobUrl),
    failed: false,
    starting: false,
  };
  media[side] = m;
  document.querySelector(".replay").classList.toggle(
    "tracks-only",
    sides.every((s) => runs[s] && !media[s].src),
  );
  v.onloadedmetadata =
    v.onloadeddata =
    v.onseeked =
    v.oncanplay =
      () => {
        if (media[side] === m && !m.deferred) mediaPosition(side, false);
      };
  v.onerror = () => {
    if (media[side] !== m || m.deferred || !m.src || !v.error) return;
    if (m.alternative) {
      m.src = m.alternative;
      m.alternative = null;
      m.lastSeek = undefined;
      v.src = m.src;
      v.load();
      return;
    }
    m.failed = true;
    mediaPosition(side, true);
  };
  v.pause();
  v.removeAttribute("poster");
  if (m.deferred) v.poster = rootPath + "examples/" + side + "-peak.webp";
  v.preload = m.deferred ? "none" : "auto";
  if (m.src && !m.deferred)
    v.src = m.window
      ? m.src + "#t=" + m.window.start + "," + m.window.end
      : m.src;
  else v.removeAttribute("src");
  v.load();
  forget(old);
  $("name-" + side).textContent = run.name;
  $("name-" + side).title = run.name;
  const source = $("source-" + side);
  source.textContent =
    run.example === "handoff"
      ? t("交接台模拟示例", "Simulated workbench")
      : run.format;
  if (run.example === "rosma") {
    const link = document.createElement("a");
    link.textContent = "ROSMA · dVRK";
    link.href = rootPath + t("", "en/") + "guide/#rosma";
    link.target = "_blank";
    link.rel = "noopener";
    source.replaceChildren(link);
  }
  $("source-" + side).title = run.source;
  $("info-" + side).textContent =
    (run.count
      ? run.count + " " + t("点", "pts")
      : run.videoInfo.width + " × " + run.videoInfo.height) +
    " · " +
    f(run.duration, 2) +
    " s";
  if (m.deferred) {
    $("time-" + side).textContent = timecode(m.posterTime);
    $("media-note-" + side).hidden = true;
  } else mediaPosition(side, true);
}
function pairedEvents(a, b) {
  const byName = new Map(),
    seen = new Map(),
    matches = [];
  for (const e of b.events) {
    if (!byName.has(e.name)) byName.set(e.name, []);
    byName.get(e.name).push(e.t);
  }
  for (const e of a.events) {
    const occurrence = seen.get(e.name) || 0;
    seen.set(e.name, occurrence + 1);
    const list = byName.get(e.name);
    if (!list || list.length <= occurrence) continue;
    const label =
      eventName(e.name) +
      (list.length > 1 || occurrence ? " #" + (occurrence + 1) : "");
    matches.push({
      key: JSON.stringify([e.name, occurrence]),
      text: label,
      a: e.t,
      b: list[occurrence],
    });
    if (matches.length === 300) break;
  }
  return matches;
}
function compatible(k) {
  if (!runs.b.channels.includes(k)) return false;
  if (k.startsWith("lr_"))
    return runs.a.signals[k].label === runs.b.signals[k].label;
  if (!k.includes("Q")) return true;
  const side = k.startsWith("left") ? "left" : "right",
    n = Number(k.split("Q")[1]);
  const x = runs.a.jointNames[side]?.[n],
    y = runs.b.jointNames[side]?.[n];
  return !x || !y || x === y;
}
function resetSettings(preferDemo = false) {
  pause();
  anchors = new Map([
    ["start", { text: t("录制起点", "Recording start"), a: 0, b: 0 }],
  ]);
  const a = runs.a,
    b = runs.b,
    selector = $("anchor"),
    prev = selector.value;
  if (a && b) for (const e of pairedEvents(a, b)) anchors.set(e.key, e);
  selector.replaceChildren(
    ...[...anchors].map(([k, v]) => option(k, v.text)),
    option("manual", t("手动指定时间", "Manual timestamps")),
  );
  const handoff = JSON.stringify(["handoff", 0]);
  selector.value =
    preferDemo && anchors.has(handoff)
      ? handoff
      : anchors.has(prev)
        ? prev
        : "start";
  for (const s of sides) {
    $("manual-" + s).value = "0";
    $("manual-" + s).max = runs[s] ? String(runs[s].duration) : "0";
  }
  const signals = a && b ? a.channels.filter(compatible) : [];
  if (a?.videoInfo && b?.videoInfo) signals.push(FRAME_KEY);
  const prevSignal = $("signal").value;
  $("signal").replaceChildren(
    ...signals.map((k) => option(k, signalName(k, a.signals?.[k]))),
  );
  if (signals.includes(prevSignal) && !preferDemo)
    $("signal").value = prevSignal;
  if (signals.length) {
    $("threshold").value = String(specFor($("signal").value).limit);
    $("threshold-unit").textContent = unitName(specFor($("signal").value).unit);
  }
  changed(true, preferDemo);
}
function tracker(auto, showPoster) {
  const a = runs.a,
    b = runs.b,
    isManual = $("anchor").value === "manual";
  $("manual").hidden = !isManual;
  for (const s of sides) $("manual-" + s).max = String(durationFor(s));
  if (isManual)
    for (const s of sides) {
      const slider = $("scrub-anchor-" + s);
      slider.max = String(durationFor(s));
      slider.value = String($("manual-" + s).valueAsNumber || 0);
    }
  if (!a || !b) {
    range = { start: 0, end: 0 };
    return false;
  }
  const at = isManual
    ? { a: $("manual-a").valueAsNumber, b: $("manual-b").valueAsNumber }
    : anchors.get($("anchor").value);
  if (
    !at ||
    !sides.every(
      (s) => Number.isFinite(at[s]) && at[s] >= 0 && at[s] <= durationFor(s),
    )
  ) {
    range = { start: 0, end: 0 };
    $("anchor-note").textContent = t(
      "锚点须位于各自录制的时长内。",
      "Each anchor must lie inside its recording.",
    );
    return false;
  }
  offsets = { a: at.a, b: at.b };
  range = overlap(
    { duration: durationFor("a") },
    { duration: durationFor("b") },
    at.a,
    at.b,
  );
  $("anchor-note").textContent =
    "A " +
    seconds(at.a) +
    " · B " +
    seconds(at.b) +
    t("，都记作零秒。", " · both are time zero.");
  $("t-start").textContent = seconds(range.start);
  $("t-end").textContent = seconds(range.end);
  $("seek").min = range.start;
  $("seek").max = range.end;
  $("zero-label").textContent =
    (isManual ? t("手动对齐", "Manual anchor") : at.text) + " · 0 s";
  if (range.end > range.start)
    $("zero-tick").style.left =
      (-range.start / (range.end - range.start)) * 100 + "%";
  setTime(showPoster ? media.a.posterTime - at.a : auto ? 0 : current, true);
  return range.end > range.start + 1e-9;
}
function changed(resetTime = false, showPoster = false) {
  pause();
  for (const side of sides) {
    if (runs[side]) continue;
    videos[side].removeAttribute("poster");
    $("name-" + side).textContent = t("尚未导入录制", "No recording");
    $("source-" + side).textContent = "";
    $("time-" + side).textContent = "—";
    const note = $("media-note-" + side);
    note.textContent = t(
      "可用上方的替换按钮导入录制。",
      "Use the replace button above to import a recording.",
    );
    note.hidden = false;
  }
  frameJob?.abort();
  frameJob = null;
  $("cancel-frames").hidden = true;
  $("frame-options").hidden = !frameMode();
  $("frame-panel").hidden = true;
  mapIndex = -1;
  result = null;
  paths.set(null);
  analysisVersion++;
  $("open-export").disabled = true;
  $("result-body").hidden = true;
  $("result-empty").hidden = false;
  $("result-signal").textContent = "—";
  const ok = tracker(resetTime, showPoster),
    key = $("signal").value,
    limit = $("threshold").valueAsNumber;
  $("signal-note").textContent = !key
    ? t(
        "可选项目来自两段录制共有的数据。",
        "Choices come from data recorded in both runs.",
      )
    : frameMode()
      ? t(
          "比较同一时刻两幅画面的颜色差异，用 RGB 满量程的百分比表示。",
          "Compares the colours of aligned frames as a percentage of the full RGB range.",
        )
      : key.startsWith("lr_")
        ? t(
            "按数据集的原始数值计算该分量的绝对差。",
            "Absolute difference of this component in the dataset’s native units.",
          )
        : key.endsWith("Tip")
          ? t(
              "看两次操作中，同一末端相距多少毫米。",
              "Distance between this tip’s two positions, in millimetres.",
            )
          : key.endsWith("Jaw")
            ? t(
                "例如开度从 40% 到 55%，相差 15 个百分点。",
                "For example, 40% and 55% open differ by 15 percentage points.",
              )
            : t(
                "看同一关节在两次操作中相差多少度。",
                "Difference between the two angles of this joint, in degrees.",
              );
  const text =
    !runs.a || !runs.b
      ? t("导入 A 和 B 两段录制后即可比较。", "Import both A and B to compare.")
      : !ok
        ? t(
            "请调整两个锚点，使录制有重合时段。",
            "Adjust the anchors to leave an overlapping interval.",
          )
        : !key
          ? t(
              "两段需要各有一段视频，或各有同一项轨迹数据。请检查文件与列映射。",
              "Both runs need video or a shared telemetry signal. Check the files and column mappings.",
            )
          : !(Number.isFinite(limit) && limit > 0) ||
              (frameMode() && limit > 100)
            ? frameMode()
              ? t(
                  "画面阈值须大于 0 且不超过 100%。",
                  "Enter a frame threshold above 0 and at most 100%.",
                )
              : t("请输入大于零的阈值。", "Enter a positive threshold.")
            : t(
                "运行分析即可更新下方曲线。",
                "Run the analysis to update the plot.",
              );
  status(text);
  $("result-empty").textContent = text;
  $("play").disabled =
    $("go-zero").disabled =
    $("prev").disabled =
    $("next").disabled =
    $("seek").disabled =
      !ok;
  $("zero-tick").hidden = !ok;
  $("analyze").disabled =
    !ok ||
    !key ||
    !Number.isFinite(limit) ||
    limit <= 0 ||
    (frameMode() && limit > 100);
}
$("anchor").onchange = () => changed(true);
for (const s of sides) {
  const field = $("manual-" + s),
    slider = document.createElement("input"),
    label = document.createElement("label");
  slider.type = "range";
  slider.min = "0";
  slider.step = "any";
  slider.id = "scrub-anchor-" + s;
  label.className = "anchor-scrub";
  label.textContent = s.toUpperCase();
  slider.setAttribute(
    "aria-label",
    t("单独预览并设置锚点 ", "Preview and set anchor ") + s.toUpperCase(),
  );
  label.append(slider);
  $("manual").append(label);
  slider.oninput = () => {
    field.value = String(
      Math.min(Number(slider.max), Number(Number(slider.value).toFixed(6))),
    );
    changed(true);
  };
  field.oninput = () => changed(true);
}
$("signal").onchange = () => {
  const spec = specFor($("signal").value);
  $("threshold").value = spec.limit;
  $("threshold-unit").textContent = unitName(spec.unit);
  changed();
};
$("frame-rate").onchange = () => changed();
$("threshold").oninput = () => changed();
function metric(id, n, unit, digits = 2) {
  const el = $(id);
  el.textContent = Number.isFinite(n) ? f(n, digits) : "—";
  if (Number.isFinite(n)) {
    const small = document.createElement("small");
    small.textContent = unit;
    el.append(small);
  }
}
function paint() {
  if (!result || $("result-body").hidden) return;
  const canvas = $("plot"),
    bounds = canvas.getBoundingClientRect();
  drawnSize = bounds.width;
  drawPlot(
    canvas,
    result,
    Math.round(bounds.width),
    Math.round(bounds.height),
    Math.min(devicePixelRatio || 1, 2),
  );
  cursor();
}
if (window.ResizeObserver) new ResizeObserver(() => paint()).observe($("plot"));
else window.addEventListener("resize", paint);
function showResult(r) {
  $("result-body").hidden = false;
  $("result-empty").hidden = true;
  $("frame-panel").hidden = !r.frames;
  mapIndex = -1;
  paths.set(
    r,
    sides.every((side) => !media[side].src || media[side].failed),
  );
  $("result-signal").textContent = signalName(r.key, r.signal);
  $("chart-label").textContent = chartLabel(r);
  metric("metric-mean", r.mean, unitName(r.unit));
  metric("metric-peak", r.values[r.peak], unitName(r.unit));
  metric("metric-coverage", r.coverage, "s", 2);
  if (r.first >= 0) metric("metric-first", r.times[r.first], "s", 3);
  else $("metric-first").textContent = t("未达到", "Not reached");
  $("go-first").disabled = r.first < 0;
  const notes = [];
  if (r.frames) {
    const { width, height, inputs, crops } = r.frames;
    const cropped = inputs.some(
      (v, i) => Math.abs(v.width - crops[i].width) > 0.01,
    );
    notes.push(
      r.valid +
        t(" 对采样画面，比较尺寸 ", " sampled frame pairs at ") +
        width +
        " × " +
        height +
        " px. " +
        (cropped
          ? t(
              "宽画面按中心裁到共同宽高比。",
              "The wider frame was centre-cropped to the shared aspect ratio.",
            )
          : t("两路使用完整画幅。", "Both full frames are used.")) +
        t(
          " 机位、光照和压缩都会影响数值。",
          " Camera position, lighting and compression affect this value.",
        ),
    );
  }
  if (r.key.endsWith("Tip"))
    notes.push(
      t(
        "位置比较采用同一坐标系下的三维距离。",
        "Tool-tip positions are compared in a shared coordinate frame.",
      ),
    );
  if (
    r.key.endsWith("Tip") &&
    runs.a.frame &&
    runs.b.frame &&
    runs.a.frame !== runs.b.frame
  )
    notes.push(
      t(
        "坐标系说明不同，请先核对参考系。",
        "The coordinate-frame descriptions differ. Verify the reference frames.",
      ),
    );
  if (r.end - r.start - r.coverage > 1e-6)
    notes.push(
      t("已排除缺失或中断时段 ", "Excluded missing or interrupted time: ") +
        seconds(r.end - r.start - r.coverage) +
        ".",
    );
  for (const s of sides) {
    if (runs[s].interrupted)
      notes.push(s.toUpperCase() + " " + t("为中断录制。", "was interrupted."));
    if (runs[s].missingVideo)
      notes.push(
        s.toUpperCase() +
          " " +
          t("未附清单中的视频。", "is missing its listed video."),
      );
  }
  if (runs.a.caseId && runs.b.caseId && runs.a.caseId !== runs.b.caseId)
    notes.push(
      t(
        "两个 MIRA 场景不同，请核对坐标的物理含义。",
        "These MIRA cases differ. Check the physical meaning of their coordinates.",
      ),
    );
  $("quality-note").textContent = notes.join(" ");
  status(t("分析完成，可导出报告。", "Analysis ready to export."));
  $("open-export").disabled = false;
  paint();
}
async function analyze(focusPeak = false) {
  if ($("analyze").disabled) return;
  const version = ++analysisVersion;
  $("analyze").disabled = true;
  $("open-export").disabled = true;
  status(t("正在比较采样点…", "Comparing samples…"));
  try {
    const config = {
      key: $("signal").value,
      anchorA: offsets.a,
      anchorB: offsets.b,
      limit: $("threshold").valueAsNumber,
    };
    let r;
    if (config.key === FRAME_KEY) {
      pause();
      const job = new AbortController();
      frameJob = job;
      result = null;
      $("result-empty").hidden = false;
      $("result-empty").textContent = t(
        "正在读取两段视频的画面…",
        "Reading frames from both videos…",
      );
      $("result-body").hidden = true;
      $("cancel-frames").hidden = false;
      const { compareVideos, paintDifference } = await import(
        "./video-analysis.js"
      );
      if (job.signal.aborted) throw new DOMException("Cancelled", "AbortError");
      paintFrame = paintDifference;
      r = await compareVideos(
        sides.map((s) => media[s]),
        { ...config, rate: Number($("frame-rate").value) },
        job.signal,
        (n, total) => {
          if (version === analysisVersion)
            status(t("正在比较画面 ", "Comparing frames ") + n + " / " + total);
        },
      );
    } else r = await request("compare", { a: runs.a.id, b: runs.b.id, config });
    if (version !== analysisVersion) return;
    result = r;
    showResult(r);
    if (focusPeak || r.frames) setTime(r.times[r.peak], true);
  } catch (e) {
    if (version === analysisVersion) {
      result = null;
      $("result-body").hidden = true;
      $("result-empty").hidden = false;
      const reason =
        e.name === "AbortError"
          ? t(
              "已取消。可以调整设置后重新分析。",
              "Cancelled. Adjust the settings or run the comparison again.",
            )
          : message(e);
      $("result-empty").textContent = reason;
      status(reason);
    }
  } finally {
    if (version === analysisVersion) {
      $("analyze").disabled = false;
      $("cancel-frames").hidden = true;
      frameJob?.abort();
      frameJob = null;
    }
  }
}
$("analyze").onclick = () => analyze();
function seekMarker(index) {
  if (!result || index < 0) return;
  pause();
  setTime(result.times[index], true);
  const replay = document.querySelector(".replay");
  if (replay.getBoundingClientRect().bottom < 80)
    replay.scrollIntoView({ block: "start" });
}
$("go-peak").onclick = () => seekMarker(result?.peak ?? -1);
$("go-first").onclick = () => seekMarker(result?.first ?? -1);
$("plot").onclick = (e) => {
  if (!result) return;
  const bounds = e.target.getBoundingClientRect(),
    box = edges(bounds.width, bounds.height);
  pause();
  setTime(
    result.start +
      ((e.clientX - bounds.left - box.left) / (box.right - box.left)) *
        (result.end - result.start),
    true,
  );
};
function anchorLabel() {
  return $("anchor").selectedOptions[0]?.textContent || "";
}
const exporter = createExporter(async (format, notes) => {
  if (!result) throw new Error(t("请先运行分析。", "Run the analysis first."));
  const snapshot = {
    result,
    a: runs.a,
    b: runs.b,
    anchor: anchorLabel(),
    plane: paths.plane(),
  };
  const { buildReport } = await import("./report.js");
  return buildReport(
    format,
    snapshot.result,
    snapshot.a,
    snapshot.b,
    snapshot.anchor,
    notes,
    snapshot.plane,
  );
});
$("open-export").onclick = () => {
  pause();
  exporter.open();
};
let datasetImporter;
async function openLeRobot(files) {
  pause();
  try {
    if (datasetImporter) return datasetImporter(files);
    const { createLeRobotImporter } = await import("./lerobot-dialog.js");
    datasetImporter ??= createLeRobotImporter({
      load: async (selection) => {
        const run = await request("dataset-read", selection);
        try {
          if (run.blob) {
            const { inspectVideo } = await import("./video-analysis.js");
            run.videoInfo = await inspectVideo(run.blob, run.videoWindow);
            run.videoWindow.end =
              run.videoWindow.start + run.videoInfo.duration;
            if (!run.count) run.duration = run.videoInfo.duration;
          }
          return run;
        } catch (error) {
          forget(run);
          if (run.count)
            throw new Error(
              message(error) +
                " " +
                t(
                  "也可选「不读取视频」继续比较数值。",
                  "You can also select No video to compare numeric data.",
                ),
            );
          throw error;
        }
      },
      discard: forget,
      apply: (a, b) => {
        projectVersion++;
        pause();
        notice();
        mount("a", a);
        mount("b", b);
        exporter.clear();
        resetSettings();
        $("lang-link").target = "_blank";
        $("lang-link").rel = "noopener";
        if (!$("analyze").disabled) analyze();
      },
    });
    datasetImporter(files);
  } catch (error) {
    notice(message(error));
  }
}
const importer = createImporter({
  openLeRobot,
  load: async (files, options) => {
    const info = await request("import", { files, options });
    if (info.blob) {
      try {
        const { inspectVideo } = await import("./video-analysis.js");
        info.videoInfo = await inspectVideo(info.blob);
        if (!info.count) info.duration = info.videoInfo.duration;
      } catch (error) {
        if (!info.count) {
          forget(info);
          throw error;
        }
      }
    }
    return info;
  },
  discard: forget,
  apply: (s, info) => {
    projectVersion++;
    pause();
    notice();
    mount(s, info);
    exporter.clear();
    resetSettings();
    $("lang-link").target = "_blank";
    $("lang-link").rel = "noopener";
  },
});
$("open-import").onclick = () => {
  pause();
  importer(runs.a?.example || !runs.a ? "a" : "b");
};
for (const s of sides)
  $("replace-" + s).onclick = () => {
    pause();
    importer(s);
  };
async function demo(example = "handoff") {
  const generation = ++projectVersion;
  const rosma = example === "rosma";
  $("load-demo").disabled = true;
  notice();
  pause();
  const attempts = await Promise.allSettled(
    sides.map(async (side) => {
      const trial = side === "a" ? "04" : "05";
      const filePath = rosma ? "rosma/" + trial + ".csv" : side + ".csv";
      const name = rosma
        ? "Wire Chaser I · " + trial
        : side === "a"
          ? t("直接交接", "Direct handoff")
          : t("交接后绕行", "Handoff with detour");
      const response = await fetch(rootPath + "examples/" + filePath);
      if (!response.ok)
        throw new Error(
          t(
            "示例轨迹无法加载，请重试或导入自己的文件。",
            "Could not load the example. Retry or import your own files.",
          ),
        );
      const file = new File(
        [await response.blob()],
        filePath.split("/").pop(),
        {
          type: "text/csv",
        },
      );
      const info = await request("import", {
        files: [file],
        options: { name },
      });
      if (rosma)
        return {
          ...info,
          example: "rosma",
          source: "X07_Wire_Chaser_I_" + trial + ".csv",
          credit:
            "ROSMA · Irene Rivas-Blanco, Carlos Pérez-del-Pulgar, Andrea Mariani, Giuseppe Tortora. https://doi.org/10.5281/zenodo.7100542 · CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). " +
            t(
              "保留原始 PSM1（右）、PSM2（左）XYZ 坐标，时间从各自录制起点计算。",
              "Original PSM1 (right) and PSM2 (left) XYZ coordinates with time relative to each recording start.",
            ),
        };
      return {
        ...info,
        example: "handoff",
        videoInfo: { width: 1120, height: 630, duration: info.count / 24 },
        posterTime: (side === "a" ? 179 : 197) / 24,
        videoURL: rootPath + "examples/" + side + ".mp4",
        alternateVideo: rootPath + "examples/" + side + ".webm",
        source: side + ".csv + " + side + ".mp4",
      };
    }),
  );
  const error = attempts.find((r) => r.status === "rejected");
  if (error || generation !== projectVersion) {
    for (const v of attempts) if (v.status === "fulfilled") forget(v.value);
    if (error && generation === projectVersion) {
      notice(message(error.reason));
      if (!runs.a || !runs.b) changed();
    }
  } else {
    for (let i = 0; i < 2; i++) mount(sides[i], attempts[i].value);
    exporter.clear();
    linkExample(example);
    $("lang-link").removeAttribute("target");
    resetSettings(!rosma);
    if (rosma || example === "video") {
      $("signal").value = rosma ? "leftTip" : FRAME_KEY;
      $("signal").onchange();
    }
    await analyze(true);
  }
  $("load-demo").disabled = false;
}
$("load-demo").onclick = () => {
  if (!runs.a && !runs.b) {
    demo(initialExample);
    return;
  }
  if (
    sides.some((s) => runs[s] && !runs[s].example) &&
    !confirm(
      t(
        "用内置示例替换当前工作台里的录制？",
        "Replace the runs in this workbench with the built-in example?",
      ),
    )
  )
    return;
  const address = new URL(location.href);
  address.searchParams.delete("example");
  address.searchParams.delete("view");
  history.replaceState(null, "", address);
  demo();
};
demo(initialExample);
if (query.get("import") === "lerobot") openLeRobot();
