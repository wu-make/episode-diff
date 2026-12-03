import {
  parquetMetadataAsync,
  parquetReadObjects,
  parquetSchema,
} from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { fail, makeBuilder, MAX_ROWS } from "./telemetry.js";

const parquetFiles = new WeakMap();
function table(blob) {
  if (!parquetFiles.has(blob)) {
    const file = {
      byteLength: blob.size,
      slice: (start, end) => blob.slice(start, end).arrayBuffer(),
    };
    parquetFiles.set(
      blob,
      parquetMetadataAsync(file).then((metadata) => ({
        file,
        metadata,
        compressors,
        names: parquetSchema(metadata).children.map(
          (node) => node.element.name,
        ),
      })),
    );
  }
  return parquetFiles.get(blob);
}
function integer(value, key) {
  const n = Number(value);
  if (
    (typeof value !== "number" && typeof value !== "bigint") ||
    !Number.isSafeInteger(n) ||
    n < 0
  )
    fail("缺少或无效的索引：" + key, "Missing or invalid index: " + key);
  return n;
}
function pathFor(template, chunk, index, camera = "") {
  return template.replace(
    /\{(chunk_index|file_index)(?::0?(\d{1,2})d)?\}|\{video_key\}/g,
    (match, key, width) =>
      match === "{video_key}"
        ? camera
        : String(key === "chunk_index" ? chunk : index).padStart(
            Number(width) || 0,
            "0",
          ),
  );
}
function chooseFields(features) {
  return Object.entries(features)
    .flatMap(([key, f]) => {
      if (
        !/^(observation\.|action(?:\.|$))/.test(key) ||
        !/^(?:u?int(?:8|16|32|64)|float(?:16|32|64)|double)$/.test(f?.dtype) ||
        !Array.isArray(f.shape) ||
        f.shape.length > 1
      )
        return [];
      const width = f.shape[0] ?? 1;
      if (!Number.isSafeInteger(width) || width < 1) return [];
      const names = Array.isArray(f.names)
        ? f.names
        : f.names && Object.values(f.names).find(Array.isArray);
      return [{ key, width, names: names?.length === width ? names : [] }];
    })
    .sort(
      (a, b) =>
        Number(b.key === "observation.state") -
        Number(a.key === "observation.state"),
    );
}
function cameraWindow(row, key, template, files) {
  const p = "videos/" + key + "/";
  if (row[p + "chunk_index"] == null || row[p + "file_index"] == null) return;
  const path = pathFor(
    template,
    integer(row[p + "chunk_index"], p),
    integer(row[p + "file_index"], p),
    key,
  );
  if (!files.has(path)) return;
  const start = row[p + "from_timestamp"],
    end = row[p + "to_timestamp"];
  if (
    !Number.isFinite(start) ||
    start < 0 ||
    !Number.isFinite(end) ||
    end <= start
  )
    fail("相机片段的时间范围无效：" + key, "Invalid camera interval: " + key);
  return { path, start, end };
}
async function taskNames(files) {
  const result = new Map();
  if (!files.has("meta/tasks.parquet")) return result;
  const options = await table(files.get("meta/tasks.parquet"));
  const name = ["__index_level_0__", "task", "task_name"].find((k) =>
    options.names.includes(k),
  );
  if (name && options.names.includes("task_index"))
    for (const row of await parquetReadObjects({
      ...options,
      columns: ["task_index", name],
    }))
      result.set(Number(row.task_index), row[name]);
  return result;
}
export async function openDataset(entries) {
  const roots = entries.filter(({ path }) =>
    /(?:^|\/)meta\/info\.json$/.test(path),
  );
  if (roots.length !== 1)
    fail(
      "请选择一个含 meta/info.json 的 LeRobot 数据集根目录。",
      "Choose one LeRobot dataset folder containing meta/info.json.",
    );
  const prefix = roots[0].path.slice(0, -"meta/info.json".length);
  const files = new Map(
    entries
      .filter((e) => e.path.startsWith(prefix))
      .map((e) => [e.path.slice(prefix.length), e.file]),
  );
  const info = JSON.parse(await roots[0].file.text());
  if (!/^v?3(?:\.\d+)*$/.test(info.codebase_version))
    fail(
      "此入口需要 LeRobot v3 数据集。",
      "This importer requires a LeRobot v3 dataset.",
    );
  if (
    !info.features ||
    typeof info.features !== "object" ||
    typeof info.data_path !== "string"
  )
    fail(
      "meta/info.json 缺少特征或数据路径。",
      "meta/info.json is missing the feature schema or data path.",
    );
  const shards = [...files.keys()]
    .filter((p) => /^meta\/episodes\/chunk-\d+\/file-\d+\.parquet$/.test(p))
    .sort();
  if (!shards.length)
    fail(
      "未找到 episode 索引文件。",
      "No meta/episodes Parquet shards were found.",
    );
  const cameras = Object.keys(info.features).filter(
    (k) =>
      info.features[k]?.dtype === "video" &&
      typeof info.video_path === "string",
  );
  const fields = chooseFields(info.features);
  let indexedTasks;
  const episodes = new Map();
  for (const path of shards) {
    const options = await table(files.get(path));
    const wanted = [
      "episode_index",
      "length",
      "tasks",
      "task_index",
      "dataset_from_index",
      "dataset_to_index",
      "data/chunk_index",
      "data/file_index",
      ...cameras.flatMap((k) =>
        ["chunk_index", "file_index", "from_timestamp", "to_timestamp"].map(
          (n) => "videos/" + k + "/" + n,
        ),
      ),
    ];
    const rows = await parquetReadObjects({
      ...options,
      columns: wanted.filter((k) => options.names.includes(k)),
    });
    for (const row of rows) {
      const id = integer(row.episode_index, "episode_index");
      const from = integer(row.dataset_from_index, "dataset_from_index"),
        to = integer(row.dataset_to_index, "dataset_to_index");
      const length = integer(row.length, "length");
      if (episodes.has(id) || to - from !== length || length < 1)
        fail(
          "episode 行范围或编号不一致。",
          "Inconsistent or duplicate episode row range or identifier.",
        );
      const tags = Array.isArray(row.tasks)
        ? row.tasks
        : [row.tasks ?? row.task_index];
      if (!indexedTasks && tags.some((v) => v != null && typeof v !== "string"))
        indexedTasks = await taskNames(files);
      const labels = [
        ...new Set(
          tags
            .map((v) =>
              typeof v === "string"
                ? v
                : v == null
                  ? null
                  : indexedTasks?.get(Number(v)),
            )
            .filter((v) => typeof v === "string" && v.trim()),
        ),
      ];
      if (!labels.length)
        fail(
          "episode 缺少任务标签。",
          "An episode has no readable task label.",
        );
      const dataPath = pathFor(
        info.data_path,
        integer(row["data/chunk_index"], "data/chunk_index"),
        integer(row["data/file_index"], "data/file_index"),
      );
      const views = new Map();
      for (const k of cameras) {
        const window = cameraWindow(row, k, info.video_path, files);
        if (window) views.set(k, window);
      }
      episodes.set(id, {
        id,
        length,
        from,
        to,
        tasks: labels,
        dataPath,
        views,
      });
    }
  }
  if (!episodes.size)
    fail("索引里没有 episode。", "The index contains no episodes.");
  const name =
    prefix.split("/").filter(Boolean).at(-1) || info.robot_type || "LeRobot";
  const summary = {
    name,
    fields: fields.map(({ key, width }) => ({ key, width })),
    cameras,
    episodes: [...episodes.values()]
      .sort((a, b) => a.id - b.id)
      .map((e) => ({
        id: e.id,
        length: e.length,
        tasks: e.tasks,
        data: files.has(e.dataPath),
        cameras: [...e.views.keys()],
      })),
  };
  return { files, fields, episodes, summary };
}
async function readSignals(dataset, ep, field) {
  const blob = dataset.files.get(ep.dataPath);
  if (!blob)
    fail(
      "找不到轨迹分片：" + ep.dataPath,
      "Missing data shard: " + ep.dataPath,
    );
  if (ep.length > MAX_ROWS || ep.length * field.width > 4000000)
    fail(
      "数值较多，请选择较短的 episode、较小的字段或仅比较视频。",
      "Choose a shorter episode, a smaller field or video only for this recording.",
    );
  const options = await table(blob);
  const columns = [
    "index",
    "episode_index",
    "frame_index",
    "timestamp",
    field.key,
  ];
  if (!columns.every((k) => options.names.includes(k)))
    fail(
      "轨迹缺少时间、索引或所选数值列。",
      "The shard is missing a timestamp, index or the selected feature.",
    );
  // Episode offsets are global, even when the selected shard begins at a later index.
  const [first] = await parquetReadObjects({
    ...options,
    columns: ["index"],
    rowEnd: 1,
  });
  const rowStart = ep.from - integer(first?.index, "index");
  if (rowStart < 0 || rowStart + ep.length > Number(options.metadata.num_rows))
    fail(
      "episode 超出对应分片的行范围。",
      "The episode points outside its data shard.",
    );
  const rows = await parquetReadObjects({
    ...options,
    columns,
    rowStart,
    rowEnd: rowStart + ep.length,
  });
  if (rows.length !== ep.length)
    fail("轨迹分片不完整。", "The data shard is incomplete.");
  const keys = Array.from({ length: field.width }, (_, i) => "lr_" + i);
  const builder = makeBuilder(keys);
  let lastFrame = -1;
  for (const [i, row] of rows.entries()) {
    const frame = integer(row.frame_index, "frame_index");
    if (
      integer(row.index, "index") !== ep.from + i ||
      integer(row.episode_index, "episode_index") !== ep.id ||
      frame <= lastFrame
    )
      fail(
        "轨迹索引与所选 episode 不符。",
        "Data rows do not match the selected episode.",
      );
    const value = row[field.key];
    const vector =
      Array.isArray(value) || ArrayBuffer.isView(value)
        ? value
        : value == null
          ? Array(field.width).fill(null)
          : [value];
    if (vector.length !== field.width)
      fail(
        "字段长度与元数据不符。",
        "Feature width does not match its metadata.",
      );
    const values = {};
    for (let j = 0; j < keys.length; j++) {
      const n = vector[j];
      if (
        n != null &&
        ((typeof n !== "number" && typeof n !== "bigint") ||
          (typeof n === "number" && Math.abs(n) === Infinity))
      )
        fail(
          "所选列包含非数值。",
          "The selected feature contains a nonnumeric value.",
        );
      if (typeof n === "bigint" && !Number.isSafeInteger(Number(n)))
        fail(
          "数值超过可精确表示的整数范围。",
          "A feature value exceeds the exact integer range.",
        );
      values[keys[j]] = [n == null ? NaN : Number(n)];
    }
    builder.append(
      row.timestamp,
      values,
      [],
      i > 0 && frame !== lastFrame + 1,
      i + 1,
    );
    lastFrame = frame;
  }
  const run = builder.finish();
  run.signals = Object.fromEntries(
    keys.map((k, i) => [
      k,
      {
        feature: field.key,
        index: i,
        label:
          field.key +
          "[" +
          i +
          "]" +
          (field.names[i] ? " · " + field.names[i] : ""),
      },
    ]),
  );
  return run;
}
export async function readEpisode(dataset, { episode, task, feature, camera }) {
  const ep = dataset.episodes.get(episode);
  if (!ep || !ep.tasks.includes(task))
    fail(
      "请在同一任务下选择录制。",
      "Choose an episode belonging to the selected task.",
    );
  const field = dataset.fields.find((f) => f.key === feature),
    view = ep.views.get(camera);
  if ((feature && !field) || (camera && !view) || (!field && !view))
    fail(
      "请选择可读取的数值字段或相机。",
      "Select an available numeric feature or camera.",
    );
  const run = field ? await readSignals(dataset, ep, field) : null;
  const window = view && {
    start: view.start + (run?.origin || 0),
    end: view.end,
  };
  if (window && (window.start < view.start || window.end <= window.start))
    fail(
      "轨迹时间与相机片段不重合。",
      "The trajectory clock does not overlap the camera segment.",
    );
  const info = {
    name: dataset.summary.name + " · #" + ep.id,
    format: "LeRobot v3",
    source:
      (field ? ep.dataPath : "") +
      (field && view ? " + " : "") +
      (view?.path || ""),
    jointNames: {},
    signals: run?.signals,
    videoWindow: window,
    lerobot: {
      dataset: dataset.summary.name,
      episode: ep.id,
      task,
      feature,
      camera,
      from: ep.from,
      to: ep.to,
      videoStart: view?.start,
      videoEnd: view?.end,
    },
  };
  const file = view && dataset.files.get(view.path);
  const blob = file
    ? file.slice(
        0,
        file.size,
        /\.webm$/i.test(view.path) ? "video/webm" : "video/mp4",
      )
    : null;
  return { run, info, blob };
}
