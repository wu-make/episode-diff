import { $, t, message, option, icon } from "./ui.js";
import { createDialog } from "./dialogs.js";
import { request } from "./rpc.js";

export function createLeRobotImporter({ load, apply, discard }) {
  const select = (id, label) =>
    `<label>${label}<select id="${id}"></select></label>`;
  const dialog = createDialog(
    "lr-dialog",
    t("导入 LeRobot v3 数据集", "Import a LeRobot v3 dataset"),
    `
    <div class="drop"><strong>${t("选择含 meta 文件夹的数据集根目录", "Choose the dataset folder containing meta")}</strong>
    <p class="small">${t("本机读取 Parquet 和相机分片。视频可以单独比较。", "Read local Parquet and camera shards. Camera clips can also be compared on their own.")}</p>
    <button class="button" id="lr-pick">${icon("folder", 15)}${t("选择数据集文件夹", "Choose dataset folder")}</button><input type="file" id="lr-folder" webkitdirectory multiple hidden></div>
    <p id="lr-status" class="small" role="status"></p>
    <div class="lr-fields" id="lr-fields" hidden>
    ${select("lr-task", t("任务", "Task"))}<div class="mapping-grid">${select("lr-a", t("A · 参考示范", "A · Reference episode"))}${select("lr-b", t("B · 对照示范", "B · Comparison episode"))}</div>
    ${select("lr-field", t("数值字段", "Numeric feature"))}${select("lr-camera", t("共同相机视角", "Shared camera view"))}
    <p class="small">${t("两段都从各自的起点播放。导入后可切换数值分量、比较视频帧，或手动对齐同一个动作。", "Both episodes start at their own zero. In the workbench, choose a component or video frames, or align a shared event manually.")}</p></div>`,
    `<button class="button primary" id="lr-use" disabled>${t("比较这两条 episode", "Compare these episodes")}</button>`,
  );
  let dataset = null,
    revision = 0,
    busy = false,
    hint = "";
  const error = $("lr-dialog-error");
  const isCurrent = (turn) => turn === revision && dialog.open;
  const ids = ["lr-pick", "lr-task", "lr-a", "lr-b", "lr-field", "lr-camera"];
  function status() {
    for (const id of ids) $(id).disabled = busy;
    $("lr-use").disabled =
      busy ||
      !dataset ||
      !$("lr-b").value ||
      (!$("lr-camera").value && !$("lr-field").value);
    $("lr-status").textContent = busy
      ? t("正在读取本机文件…", "Reading local files…")
      : hint;
  }
  function fill(id, choices, preferred) {
    const field = $(id);
    field.replaceChildren(
      ...choices.map(([value, label]) => option(String(value), label)),
    );
    if (choices.some(([v]) => String(v) === preferred)) field.value = preferred;
  }
  function sources(fresh = false) {
    const a = dataset.episodes.find((e) => String(e.id) === $("lr-a").value);
    const b = dataset.episodes.find((e) => String(e.id) === $("lr-b").value);
    const fields =
      a?.data && b?.data
        ? dataset.fields.map((f) => [
            f.key,
            f.key +
              " · " +
              f.width +
              t(" 个分量", f.width === 1 ? " component" : " components"),
          ])
        : [];
    const cameras = dataset.cameras
      .filter((k) => a?.cameras.includes(k) && b?.cameras.includes(k))
      .map((k) => [k, k]);
    fields.push(["", t("不读取数值", "No numeric feature")]);
    cameras.push(["", t("不读取视频", "No video")]);
    const previous = (id) =>
      !fresh && $(id).options.length > 1 ? $(id).value : undefined;
    fill("lr-field", fields, previous("lr-field"));
    fill("lr-camera", cameras, previous("lr-camera"));
    hint =
      dataset.name +
      " · " +
      dataset.episodes.length +
      t(" 条 episode", " episodes");
    if (!b)
      hint +=
        " · " +
        t(
          "此任务至少需要两条不同的 episode。",
          "This task needs two different episodes.",
        );
    else if (fields.length === 1 && cameras.length === 1)
      hint +=
        " · " +
        t(
          "这两条录制没有共同的本地数据或视频分片。",
          "No shared data or camera shards are present for this pair.",
        );
    status();
  }
  function episodes(resetA, fresh = false) {
    const matches = dataset.episodes.filter((e) =>
      e.tasks.includes($("lr-task").value),
    );
    const label = (e) => [
      e.id,
      "#" + e.id + " · " + e.length + t(" 帧", " frames"),
    ];
    if (resetA)
      fill("lr-a", matches.map(label), fresh ? undefined : $("lr-a").value);
    fill(
      "lr-b",
      matches.filter((e) => String(e.id) !== $("lr-a").value).map(label),
      fresh ? undefined : $("lr-b").value,
    );
    sources(fresh);
  }
  $("lr-task").onchange = () => episodes(true);
  $("lr-a").onchange = () => episodes(false);
  $("lr-b").onchange = () => sources();
  for (const id of ["lr-field", "lr-camera"]) $(id).onchange = status;
  $("lr-pick").onclick = () => $("lr-folder").click();
  const release = (id) => request("dataset-close", { id }).catch(() => {});
  async function selectFolder(files) {
    const entries = Array.from(files, (file) => ({
      path: file.webkitRelativePath,
      file,
    }));
    if (!entries.length) return;
    const turn = ++revision;
    if (dataset) release(dataset.id);
    dataset = null;
    hint = "";
    $("lr-fields").hidden = true;
    error.textContent = "";
    busy = true;
    status();
    try {
      const next = await request("dataset-open", { entries });
      if (!isCurrent(turn)) {
        release(next.id);
        return;
      }
      dataset = next;
      const counts = new Map();
      for (const ep of next.episodes)
        for (const task of ep.tasks)
          counts.set(task, (counts.get(task) || 0) + 1);
      const tasks = [...counts.keys()].sort();
      fill(
        "lr-task",
        tasks.map((k) => [k, k + " (" + counts.get(k) + ")"]),
        tasks.find((k) => counts.get(k) >= 2),
      );
      $("lr-fields").hidden = false;
      episodes(true, true);
    } catch (e) {
      if (isCurrent(turn)) error.textContent = message(e);
    } finally {
      if (isCurrent(turn)) {
        busy = false;
        status();
      }
    }
  }
  $("lr-folder").onchange = (e) => {
    const files = Array.from(e.target.files);
    e.target.value = "";
    selectFolder(files);
  };
  $("lr-use").onclick = async () => {
    if (!dataset || busy || $("lr-use").disabled) return;
    const turn = ++revision,
      prepared = [];
    busy = true;
    error.textContent = "";
    status();
    const selection = {
      dataset: dataset.id,
      task: $("lr-task").value,
      feature: $("lr-field").value,
      camera: $("lr-camera").value,
    };
    try {
      for (const id of ["lr-a", "lr-b"]) {
        prepared.push(
          await load({ ...selection, episode: Number($(id).value) }),
        );
        if (!isCurrent(turn)) return;
      }
      if (
        !prepared[0].channels.some((k) => prepared[1].channels.includes(k)) &&
        !prepared.every((run) => run.videoInfo)
      )
        throw new Error(
          t(
            "这两条录制没有共同的有效数值分量或视频。",
            "These episodes have no shared valid component or video.",
          ),
        );
      apply(prepared[0], prepared[1]);
      prepared.length = 0;
      dialog.close();
    } catch (e) {
      if (isCurrent(turn)) error.textContent = message(e);
    } finally {
      for (const run of prepared) discard(run);
      if (isCurrent(turn)) {
        busy = false;
        status();
      }
    }
  };
  dialog.addEventListener("close", () => {
    // The browser may deliver a previous close after another import has opened.
    if (dialog.open) return;
    revision++;
    busy = false;
    status();
  });
  return (files) => {
    if (!dialog.open) {
      revision++;
      busy = false;
      error.textContent = "";
      status();
      dialog.showModal();
    }
    if (files) selectFolder(files);
  };
}
