import {
  $,
  t,
  message,
  esc,
  option,
  icon,
  rootPath,
  savedIn,
  download,
} from "./ui.js";
import { autoMap, csvHeaders, validateMapping } from "./telemetry.js";
import { saveInDirectory } from "./save.js";

export function createDialog(id, title, body, actions) {
  const dialog = document.createElement("dialog");
  dialog.className = "dialog";
  dialog.id = id;
  dialog.setAttribute("aria-labelledby", id + "-title");
  dialog.innerHTML = `<header><h2 id="${id}-title">${title}</h2><button class="icon-button dismiss" aria-label="${t("关闭", "Close")}">${icon("close")}</button></header><div class="dialog-body">${body}<p class="dialog-error" id="${id}-error" role="alert"></p></div><div class="dialog-actions"><button class="button dismiss">${t("取消", "Cancel")}</button>${actions}</div>`;
  document.body.append(dialog);
  for (const b of dialog.querySelectorAll(".dismiss"))
    b.onclick = () => dialog.close();
  return dialog;
}
export function createImporter({ apply, discard, load, openLeRobot }) {
  const dialog = createDialog(
    "import-dialog",
    t("导入录制", "Import a recording"),
    `
  <div class="seg" role="group" aria-label="${t("目标录制", "Destination run")}"><button id="pick-a">A · ${t("参考录制", "Reference")}</button><button id="pick-b">B · ${t("对照录制", "Comparison")}</button></div>
  <div class="drop" id="drop"><strong>${t("把这一段的文件拖到这里", "Drop the files for one recording here")}</strong><p class="small">${t("一段视频、一份轨迹，或同一次实验的轨迹和视频。也可选 MIRA ZIP。", "A video, a trajectory, or both from this run. MIRA ZIP is also supported.")}</p><div class="drop-actions"><button class="button" id="choose-files">${icon("file", 15)}${t("选择文件", "Choose files")}</button><button class="button" id="choose-folder">${icon("folder", 15)}${t("选择文件夹", "Choose folder")}</button></div></div>
  <input type="file" id="file-input" accept=".zip,.csv,.tsv,.jsonl,.json,.mp4,.webm,.m4v,.mov" multiple hidden><input type="file" id="folder-input" webkitdirectory multiple hidden>
  <div class="dataset-entry"><button class="button" id="open-lerobot">${icon("folder", 15)}LeRobot v3</button><p class="small">${t("从数据集文件夹选同一任务的两条 episode 和相机视角。", "Choose two episodes of one task and a camera from a dataset folder.")}</p></div>
  <ul class="file-list" id="files"></ul><label class="field-label" for="run-name">${t("录制名称（可选）", "Run name (optional)")}</label><input class="field-input" id="run-name" maxlength="120" placeholder="${t("例如，交接实验第二次", "For example, handoff trial 2")}"><details class="mapping" id="mapping" hidden><summary>${t("CSV 列与单位", "CSV columns and units")}</summary><div id="mapping-controls"></div></details>
  <p class="small" style="margin-top:12px">${t("文件仅在本机读取。", "Files are read on this device.")} <a target="_blank" rel="noopener" href="./guide/">${t("查看格式", "File formats")}</a> · <a href="${rootPath}examples/a.csv" download>${t("示例 CSV", "Sample CSV")}</a></p>`,
    `<button class="button primary" id="use-run" disabled>${t("使用这段录制", "Use this run")}</button>`,
  );
  let files = [],
    side = "a",
    headers = [],
    mappingFile = null,
    readingHeaders = false,
    version = 0,
    operation = 0,
    busy = false;
  const error = $("import-dialog-error"),
    panel = $("mapping-controls");
  $("open-lerobot").onclick = () => {
    dialog.close();
    openLeRobot();
  };
  function buttons() {
    $("pick-a").setAttribute("aria-pressed", side === "a");
    $("pick-b").setAttribute("aria-pressed", side === "b");
    $("use-run").disabled = !files.length || busy || readingHeaders;
    for (const id of [
      "pick-a",
      "pick-b",
      "choose-folder",
      "choose-files",
      "open-lerobot",
      "run-name",
    ])
      $(id).disabled = busy;
    $("use-run").textContent = busy
      ? t("正在读取…", "Reading…")
      : t("使用这段录制", "Use this run");
  }
  const select = (key, label, values, current) => {
    const node = document.createElement("label");
    node.textContent = label;
    const field = document.createElement("select");
    field.id = "map-" + key;
    for (const [value, name] of values)
      field.add(option(value, name, current === value));
    node.append(field);
    return node;
  };
  function renderMapping() {
    if (!headers.length) {
      $("mapping").hidden = true;
      return;
    }
    const auto = autoMap(headers),
      fields = [["", t("未指定", "Unassigned")], ...headers.map((h) => [h, h])];
    const grid = (items, parent) => {
      const g = document.createElement("div");
      g.className = "mapping-grid";
      g.append(...items);
      parent.append(g);
    };
    const label = (id, title) => select(id, title, fields, auto[id]);
    panel.replaceChildren();
    grid(
      [
        label("time", t("时间", "Time")),
        select(
          "timeUnit",
          t("时间单位", "Time unit"),
          [
            ["s", "s"],
            ["ms", "ms"],
          ],
          auto.timeUnit,
        ),
        label("event", t("动作标记", "Event")),
      ],
      panel,
    );
    for (const s of ["right", "left"]) {
      const group = document.createElement("fieldset"),
        legend = document.createElement("legend");
      legend.textContent =
        s === "right"
          ? t("右侧 / 单臂", "Right / single arm")
          : t("左侧", "Left arm");
      group.append(legend);
      grid(
        ["X", "Y", "Z"].map((axis, i) =>
          select(s + axis, axis, fields, auto[s + "Tip"][i]),
        ),
        group,
      );
      grid(
        [
          select(
            s + "Unit",
            t("坐标单位", "Position unit"),
            [
              ["m", "m"],
              ["mm", "mm"],
            ],
            auto[s + "Unit"],
          ),
          label(s + "Jaw", t("夹爪开度", "Gripper opening")),
        ],
        group,
      );
      panel.append(group);
    }
    $("mapping").hidden = false;
    try {
      validateMapping(auto, headers);
      $("mapping").open = false;
    } catch {
      $("mapping").open = true;
    }
  }
  function readMapping() {
    if (!headers.length) return;
    const val = (id) => $("map-" + id).value;
    const m = {
      time: val("time"),
      timeUnit: val("timeUnit"),
      event: val("event"),
    };
    for (const s of ["right", "left"]) {
      m[s + "Tip"] = ["X", "Y", "Z"].map((a) => val(s + a));
      m[s + "Unit"] = val(s + "Unit");
      m[s + "Jaw"] = val(s + "Jaw");
    }
    validateMapping(m, headers);
    return m;
  }
  async function list() {
    error.textContent = "";
    $("files").replaceChildren(
      ...files.map((file, i) => {
        const row = document.createElement("li");
        row.innerHTML = icon("file", 15);
        const name = document.createElement("span");
        name.textContent =
          file.name + "  ·  " + (file.size / 1024 / 1024).toFixed(2) + " MiB";
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "icon-button";
        remove.innerHTML = icon("close", 14);
        remove.setAttribute("aria-label", t("移除 ", "Remove ") + file.name);
        remove.onclick = () => {
          if (busy) return;
          files.splice(i, 1);
          list();
        };
        row.append(name, remove);
        return row;
      }),
    );
    const csv = files.filter((f) => /\.(csv|tsv)$/i.test(f.name));
    const selected = csv.length === 1 ? csv[0] : null;
    if (selected === mappingFile) {
      buttons();
      return;
    }
    const turn = ++version;
    mappingFile = selected;
    headers = [];
    renderMapping();
    readingHeaders = !!selected;
    buttons();
    if (selected) {
      try {
        const head = await selected.slice(0, 65536).text();
        if (turn !== version) return;
        headers = csvHeaders(head);
        renderMapping();
      } catch (e) {
        if (turn === version) error.textContent = message(e);
      } finally {
        if (turn === version) {
          readingHeaders = false;
          buttons();
        }
      }
    }
  }
  function add(incoming) {
    if (busy) return;
    if (incoming.length === 1 && /\.zip$/i.test(incoming[0].name)) files = [];
    for (const file of incoming) {
      if (
        !/^(manifest\.json|.+\.(csv|tsv|jsonl|mp4|m4v|mov|webm|zip))$/i.test(
          file.name,
        )
      )
        continue;
      if (
        !files.some(
          (f) =>
            (f.webkitRelativePath || f.name) ===
              (file.webkitRelativePath || file.name) &&
            f.size === file.size &&
            f.lastModified === file.lastModified,
        )
      )
        files.push(file);
    }
    list();
    if (!files.length)
      error.textContent = t(
        "没有找到录制文件。文件夹请用「选择文件夹」打开。",
        "No recording files found. Use Choose folder for directories.",
      );
  }
  $("file-input").onchange = (e) => {
    add([...e.target.files]);
    e.target.value = "";
  };
  $("folder-input").onchange = (e) => {
    const selected = Array.from(e.target.files);
    e.target.value = "";
    if (
      selected.some((file) =>
        /(?:^|\/)meta\/info\.json$/.test(file.webkitRelativePath),
      ) &&
      selected.some((file) =>
        /(?:^|\/)meta\/episodes\/chunk-\d+\/file-\d+\.parquet$/.test(
          file.webkitRelativePath,
        ),
      )
    ) {
      dialog.close();
      openLeRobot(selected);
    } else add(selected);
  };
  $("choose-files").onclick = () => $("file-input").click();
  $("choose-folder").onclick = () => $("folder-input").click();
  if (!("webkitdirectory" in $("folder-input")))
    $("choose-folder").hidden = true;
  const drop = $("drop");
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("drag");
  };
  drop.ondragleave = () => drop.classList.remove("drag");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("drag");
    add([...e.dataTransfer.files]);
  };
  for (const s of ["a", "b"])
    $("pick-" + s).onclick = () => {
      side = s;
      buttons();
    };
  function clearSelection() {
    operation++;
    busy = false;
    files = [];
    mappingFile = null;
    readingHeaders = false;
    headers = [];
    renderMapping();
    version++;
  }
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearSelection();
    buttons();
  });
  $("use-run").onclick = async () => {
    const turn = ++operation;
    try {
      error.textContent = "";
      const mapping = readMapping();
      busy = true;
      buttons();
      const info = await load(files, { mapping, name: $("run-name").value });
      if (turn !== operation || !dialog.open) {
        discard(info);
        return;
      }
      apply(side, info);
      dialog.close();
    } catch (e) {
      if (turn === operation) error.textContent = message(e);
    } finally {
      if (turn === operation) {
        busy = false;
        buttons();
      }
    }
  };
  return (target) => {
    clearSelection();
    side = target;
    $("run-name").value = "";
    list();
    dialog.showModal();
  };
}
export function createExporter(build) {
  const choices = [
    [
      "html",
      t("网页报告", "HTML report"),
      t("单文件离线阅读，可打印为 PDF", "One offline file, printable to PDF"),
    ],
    [
      "docx",
      t("Word 文档", "Word document"),
      t(
        "可编辑的表格和备注，附差异曲线",
        "Editable text and tables, with the difference plot",
      ),
    ],
    [
      "csv",
      t("逐点差异 CSV", "Aligned differences CSV"),
      t(
        "两段时间、差值和有效区间标志",
        "Both timelines, differences and continuity flags",
      ),
    ],
  ];
  const dialog = createDialog(
    "export-dialog",
    t("导出差异分析", "Export comparison"),
    `<div class="format-options">${choices.map(([key, name, detail], i) => '<label class="format-option"><input type="radio" name="format" value="' + key + '" ' + (i ? "" : "checked") + "><span>" + name + " <small>" + detail + "</small></span></label>").join("")}</div><div id="notes-wrap"><label class="field-label" for="notes">${t("实验备注（可选）", "Observations (optional)")}</label><textarea id="notes" rows="3" maxlength="2400" placeholder="${t("例如，右夹爪在交接后向外绕了一圈。", "For example, the right gripper swung out after the handoff.")}"></textarea></div>
    <section class="destination" aria-labelledby="destination-title"><h3 id="destination-title">${t("保存位置", "Save location")}</h3><div class="destination-row">${icon("folder")}<span id="destination-name" aria-live="polite"></span><button class="manual-link" id="pick-destination"></button></div><p class="field-note" id="destination-hint"></p><button class="text-button" id="use-download" hidden>${t("改用浏览器下载", "Use browser download")}</button></section>`,
    '<button class="button primary" id="save"></button>',
  );
  const selected = () =>
    dialog.querySelector("input[name=format]:checked").value;
  const canPick = typeof window.showDirectoryPicker === "function";
  const error = $("export-dialog-error");
  let directory = null,
    busy = false;
  function destination() {
    $("destination-name").textContent = directory
      ? directory.name
      : t("浏览器下载", "Browser download");
    $("pick-destination").hidden = !canPick;
    $("pick-destination").textContent = directory
      ? t("更换文件夹", "Change folder")
      : t("选择文件夹", "Choose folder");
    $("use-download").hidden = !directory;
    $("destination-hint").textContent = directory
      ? t(
          "本页后续导出沿用此文件夹。同名报告会自动编号。",
          "Further exports in this tab use this folder. Duplicate names are numbered.",
        )
      : canPick
        ? t(
            "可沿用浏览器下载位置，也可指定实验文件夹。",
            "Use your usual download location or choose a project folder.",
          )
        : t(
            "想自己选位置，可在浏览器下载设置中开启「每次询问保存位置」，或在导出后右键文件链接另存。",
            "To choose a folder, enable “Ask where to save each file” in your browser’s download settings, or use Save link as on the exported file.",
          );
    $("save").innerHTML =
      icon(directory ? "folder" : "download") +
      (directory
        ? t("保存到文件夹", "Save to folder")
        : t("下载文件", "Download file"));
  }
  function lock(value) {
    busy = value;
    dialog.setAttribute("aria-busy", String(value));
    for (const node of dialog.querySelectorAll("button,input,textarea"))
      node.disabled = value;
  }
  dialog.addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  $("pick-destination").onclick = async () => {
    error.textContent = "";
    lock(true);
    try {
      directory = await window.showDirectoryPicker({
        id: "episode-diff-reports",
        mode: "readwrite",
        startIn: directory || "documents",
      });
    } catch (e) {
      if (e.name !== "AbortError")
        error.textContent = t(
          "无法打开这个文件夹。可以重新选择，或使用浏览器下载。",
          "Could not open that folder. Choose another one or use browser download.",
        );
    } finally {
      lock(false);
      destination();
      $("pick-destination").focus();
    }
  };
  $("use-download").onclick = () => {
    directory = null;
    error.textContent = "";
    destination();
    $("save").focus();
  };
  dialog.onchange = () => {
    $("notes-wrap").hidden = selected() === "csv";
  };
  $("save").onclick = async () => {
    if (busy) return;
    error.textContent = "";
    lock(true);
    $("save").textContent = t("正在保存…", "Saving…");
    try {
      if (
        directory?.requestPermission &&
        (await directory.requestPermission({ mode: "readwrite" })) !== "granted"
      )
        throw new DOMException("", "NotAllowedError");
      const report = await build(selected(), $("notes").value);
      if (directory) {
        const name = await saveInDirectory(directory, report);
        savedIn(directory.name, name);
      } else download(report.blob, report.name);
      dialog.close();
    } catch (e) {
      if (directory && e instanceof DOMException)
        error.textContent = t(
          "文件未保存。请检查文件夹权限和剩余空间，或改用浏览器下载再试。",
          "File could not be saved. Check folder access and free space, or switch to browser download and retry.",
        );
      else error.textContent = message(e);
    } finally {
      lock(false);
      destination();
      if (dialog.open) $("save").focus();
    }
  };
  return {
    open: () => {
      error.textContent = "";
      destination();
      dialog.showModal();
    },
    clear: () => {
      $("notes").value = "";
    },
  };
}
