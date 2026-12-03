import Papa from "papaparse";

export const MAX_ROWS = 200000;
const sides = ["right", "left"];
export const fieldLabels = {
  rightTip: ["右侧末端", "Right tool tip"],
  leftTip: ["左侧末端", "Left tool tip"],
  rightJaw: ["右夹爪开度", "Right gripper opening"],
  leftJaw: ["左夹爪开度", "Left gripper opening"],
};
export function channelSpec(key) {
  if (key.startsWith("lr_"))
    return { width: 1, factor: 1, unit: "native", limit: 1 };
  if (key.endsWith("Tip"))
    return { width: 3, factor: 1000, unit: "mm", limit: 10 };
  if (key.endsWith("Jaw"))
    return { width: 1, factor: 100, unit: "pp", limit: 10 };
  return { width: 1, factor: 180 / Math.PI, unit: "°", limit: 5 };
}
export function fail(zh, en) {
  throw new Error(zh + "\n" + en);
}

function numeric(value, row, field) {
  if (value == null || (typeof value === "string" && !value.trim())) return NaN;
  const n = Number(value);
  if (!["number", "string"].includes(typeof value) || !Number.isFinite(n))
    fail(
      "第 " + row + " 行的 " + field + " 不是有效数字。",
      "Invalid number in " + field + " at row " + row + ".",
    );
  return n;
}
function cleanHeader(value) {
  return value.replace(/^\uFEFF/, "").trim();
}
export function csvHeaders(text) {
  const parsed = Papa.parse(text.replace(/^\uFEFF/, ""), {
    preview: 1,
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", "\t", ";"],
  });
  return (parsed.data[0] || []).map(cleanHeader);
}
export function autoMap(headers) {
  const lookup = new Map(headers.map((h) => [h.toLowerCase(), h]));
  const find = (names) => names.map((k) => lookup.get(k)).find(Boolean) || "";
  const time = find([
    "t_s",
    "time_s",
    "timestamp_s",
    "t_ms",
    "time_ms",
    "timestamp_ms",
  ]);
  const map = {
    time,
    timeUnit: time.toLowerCase().endsWith("_ms") ? "ms" : "s",
    event: find(["event", "marker"]),
  };
  for (const side of sides) {
    const prefixes = side === "right" ? ["right_", "tip_", ""] : ["left_"];
    map[side + "Tip"] = ["", "", ""];
    map[side + "Unit"] = "m";
    for (const prefix of prefixes) {
      for (const unit of ["m", "mm"]) {
        const triple = ["x", "y", "z"].map((axis) =>
          find([prefix + axis + "_" + unit]),
        );
        if (triple.every(Boolean) && !map[side + "Tip"][0]) {
          map[side + "Tip"] = triple;
          map[side + "Unit"] = unit;
        }
      }
    }
    map[side + "Jaw"] = find([side + "_jaw", side + "_jaw_open"]);
  }
  return map;
}
export function validateMapping(map, headers) {
  if (!map.time || !headers.includes(map.time))
    fail("请选择时间列和单位。", "Select a time column and its unit.");
  let signals = 0;
  const assigned = [map.time];
  for (const side of sides) {
    const cols = map[side + "Tip"] || [];
    if (cols.some(Boolean)) {
      if (cols.length !== 3 || cols.some((v) => !v || !headers.includes(v)))
        fail(
          "末端位置需要完整的 X、Y、Z 三列。",
          "Choose all three X, Y and Z columns for a tool tip.",
        );
      assigned.push(...cols);
      signals++;
    }
    if (map[side + "Jaw"]) {
      assigned.push(map[side + "Jaw"]);
      signals++;
    }
  }
  if (map.event) assigned.push(map.event);
  if (
    assigned.some((k) => !headers.includes(k)) ||
    new Set(assigned).size !== assigned.length
  )
    fail(
      "请为每项选择独立且存在的列。",
      "Each selected field needs its own existing column.",
    );
  if (!signals)
    fail(
      "请选择一组三维坐标或一个夹爪开度列。",
      "Choose an XYZ triplet or a gripper-opening column.",
    );
}
export function makeBuilder(definitions) {
  const data = Object.fromEntries(definitions.map((k) => [k, []]));
  const times = [],
    breaks = [],
    events = [];
  let origin = 0;
  function append(time, values, labels, discontinuity, row) {
    if (times.length >= MAX_ROWS)
      fail(
        "每段最多支持 200,000 个采样点。",
        "Each recording supports up to 200,000 samples.",
      );
    if (
      !Number.isFinite(time) ||
      (times.length && time - origin <= times.at(-1))
    )
      fail(
        "第 " + row + " 行的时间须为有限且严格递增的数值。",
        "Time must be finite and strictly increasing at row " + row + ".",
      );
    if (!times.length) origin = time;
    const t = time - origin;
    times.push(t);
    breaks.push(discontinuity ? 1 : 0);
    for (const key of definitions) {
      const width = channelSpec(key).width;
      const fields = values[key] || [];
      for (let i = 0; i < width; i++) {
        const v = fields[i] ?? NaN;
        if (key.endsWith("Jaw") && Number.isFinite(v) && (v < 0 || v > 1))
          fail(
            "第 " + row + " 行的夹爪开度应在 0 到 1 之间。",
            "Gripper opening must be between 0 and 1 at row " + row + ".",
          );
        data[key].push(v);
      }
    }
    for (const label of labels.filter(Boolean)) {
      const name = String(label).trim();
      if (name.length > 128)
        fail(
          "动作名最多 128 个字符。",
          "Use at most 128 characters per event name.",
        );
      if (name) events.push({ name, t });
    }
  }
  function finish() {
    if (times.length < 2)
      fail("至少需要两个采样点。", "A recording needs at least two samples.");
    const intervals = times
      .slice(1)
      .map((t, i) => t - times[i])
      .sort((a, b) => a - b);
    const mid = Math.floor(intervals.length / 2);
    const median =
      intervals.length % 2
        ? intervals[mid]
        : (intervals[mid - 1] + intervals[mid]) / 2;
    for (let i = 1; i < times.length; i++)
      if (times[i] - times[i - 1] > median * 3 + 1e-9) breaks[i] = 1;
    const series = {};
    for (const k of definitions) {
      const width = channelSpec(k).width,
        values = data[k];
      let usable = false;
      for (let i = 0; i < times.length && !usable; i++) {
        usable =
          Number.isFinite(values[i * width]) &&
          (width === 1 ||
            (Number.isFinite(values[i * width + 1]) &&
              Number.isFinite(values[i * width + 2])));
      }
      if (usable) series[k] = Float64Array.from(values);
    }
    if (!Object.keys(series).length)
      fail("轨迹里没有可分析的数值。", "No complete numeric signal was found.");
    return {
      times: Float64Array.from(times),
      breaks: Uint8Array.from(breaks),
      series,
      events,
      duration: times.at(-1),
      count: times.length,
      origin,
      gaps: breaks.reduce((a, b) => a + b, 0),
    };
  }
  return { append, finish };
}

export function parseCSV(text, custom) {
  const headers = csvHeaders(text);
  if (headers.some((h) => !h) || new Set(headers).size !== headers.length)
    fail(
      "CSV 表头有空列名或重名。",
      "CSV headers must be unique and nonempty.",
    );
  const map = custom || autoMap(headers);
  validateMapping(map, headers);
  const defs = Object.keys(fieldLabels).filter((k) =>
    k.endsWith("Tip") ? map[k]?.every(Boolean) : !!map[k],
  );
  const builder = makeBuilder(defs);
  let row = 1;
  Papa.parse(text.replace(/^\uFEFF/, ""), {
    header: true,
    transformHeader: cleanHeader,
    skipEmptyLines: "greedy",
    delimitersToGuess: [",", "\t", ";"],
    step({ data, errors }) {
      row++;
      if (errors.some((e) => e.code !== "UndetectableDelimiter"))
        fail(
          "第 " + row + " 行的列数或引号有误。",
          "Check the column count or quotation marks at row " + row + ".",
        );
      const v = {};
      for (const key of defs) {
        if (key.endsWith("Jaw"))
          v[key] = [numeric(data[map[key]], row, map[key])];
        else {
          const scale =
            map[key.startsWith("left") ? "leftUnit" : "rightUnit"] === "mm"
              ? 0.001
              : 1;
          v[key] = map[key].map((k) => numeric(data[k], row, k) * scale);
        }
      }
      builder.append(
        numeric(data[map.time], row, map.time) /
          (map.timeUnit === "ms" ? 1000 : 1),
        v,
        [data[map.event]],
        false,
        row,
      );
    },
  });
  return builder.finish();
}
export function parseMira(text, meta = {}) {
  if (
    meta.schema &&
    !["mira.episode.v1", "mira.episode.v2"].includes(meta.schema)
  )
    fail(
      "此版本的 MIRA 格式尚不支持。",
      "This MIRA schema version is not supported.",
    );
  if (meta.status === "recording")
    fail(
      "这段录制仍在写入，请先在 MIRA 中结束保存。",
      "Finish saving this recording in MIRA before importing it.",
    );
  const defs = Object.keys(fieldLabels);
  for (const side of sides)
    for (let j = 0; j < 7; j++) defs.push(side + "Q" + j);
  const builder = makeBuilder(defs);
  let lineNo = 0,
    previous = null;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    lineNo++;
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
    } catch {
      fail(
        "JSONL 第 " + lineNo + " 行无法解析。",
        "Invalid JSON at line " + lineNo + ".",
      );
    }
    if (!row || typeof row !== "object" || Array.isArray(row))
      fail(
        "JSONL 每行需要一个对象。",
        "Each JSONL line must contain an object.",
      );
    const v = {},
      labels = [];
    for (const side of sides) {
      const arm = row[side] || {};
      v[side + "Tip"] = [0, 1, 2].map((i) =>
        numeric(arm.tip_m?.[i], lineNo, "tip_m"),
      );
      v[side + "Jaw"] = [numeric(arm.jaw_open, lineNo, "jaw_open")];
      for (let j = 0; j < 7; j++)
        v[side + "Q" + j] = [numeric(arm.q_rad?.[j], lineNo, "q_rad")];
    }
    const jump =
      !!previous &&
      (row.segment !== previous.segment ||
        row.case_id !== previous.case_id ||
        (Number.isFinite(row.slot) &&
          Number.isFinite(previous.slot) &&
          row.slot !== previous.slot + 1) ||
        (Number.isFinite(row.sim_s) && row.sim_s < previous.sim_s));
    if (previous && !jump) {
      if (!previous.grasp && row.grasp) labels.push("grasp");
      if (previous.grasp && !row.grasp) labels.push("release");
      if (!previous.collision_blocked && row.collision_blocked)
        labels.push("collision");
      if (row.removed_mm3 > previous.removed_mm3 && !previous._cutting)
        labels.push("cut");
    }
    row._cutting =
      !!previous && !jump && row.removed_mm3 > previous.removed_mm3;
    builder.append(
      numeric(row.t_ms, lineNo, "t_ms") / 1000,
      v,
      labels,
      jump,
      lineNo,
    );
    previous = row;
  }
  const result = builder.finish();
  if (meta.samples != null && meta.samples !== result.count)
    fail(
      "清单中的帧数与轨迹行数不一致。",
      "The manifest sample count does not match the trajectory.",
    );
  return result;
}
