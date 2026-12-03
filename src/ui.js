export const en = document.documentElement.lang === "en";
export const t = (zh, english) => (en ? english : zh);
export const $ = (id) => document.getElementById(id);
export const rootPath = document.documentElement.dataset.root || "./";
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function message(error) {
  const parts = String(error.message || error).split("\n");
  return en ? parts[1] || parts[0] : parts[0];
}
export function eventName(name) {
  const labels = {
    grasp: t("夹持", "Grasp"),
    handoff: t("交接", "Handoff"),
    release: t("释放", "Release"),
    cut: t("切割", "Cut"),
    collision: t("碰撞阻挡", "Collision blocked"),
  };
  return Object.hasOwn(labels, name) ? labels[name] : name;
}
export const signalName = (k, signal) =>
  signal?.label ||
  {
    frameRGB: t("视频画面差异", "Video frame difference"),
    rightTip: t("右侧末端位置", "Right tool tip"),
    leftTip: t("左侧末端位置", "Left tool tip"),
    rightJaw: t("右夹爪开度", "Right gripper opening"),
    leftJaw: t("左夹爪开度", "Left gripper opening"),
  }[k] ||
  (k.startsWith("left")
    ? t("左关节 ", "Left joint ")
    : t("右关节 ", "Right joint ")) +
    (Number(k.split("Q")[1]) + 1);
export const unitName = (unit) =>
  unit === "native"
    ? t("原单位", "native units")
    : unit === "pp"
      ? t("百分点", "pp")
      : unit;
export function f(n, digits = 2) {
  if (!Number.isFinite(n)) return "—";
  const rounded = n.toFixed(digits);
  return n !== 0 && Number(rounded) === 0
    ? String(Number(n.toPrecision(3)))
    : rounded;
}
export const seconds = (n) => f(n, 3) + " s";
export function timecode(seconds) {
  const total = Math.round(Math.abs(seconds) * 1000);
  return (
    (seconds < -0.0005 ? "−" : "") +
    String(Math.floor(total / 60000)).padStart(2, "0") +
    ":" +
    String(Math.floor(total / 1000) % 60).padStart(2, "0") +
    "." +
    String(total % 1000).padStart(3, "0")
  );
}
export function option(value, label, selected = false) {
  return new Option(label, value, false, selected);
}
function exportReceipt() {
  let record = $("last-report");
  if (!record) {
    record = document.createElement("p");
    record.id = "last-report";
    record.setAttribute("role", "status");
    $("notice").after(record);
  }
  const previous = record.querySelector("a")?.href;
  if (previous) setTimeout(() => URL.revokeObjectURL(previous), 60000);
  return record;
}
export function savedIn(folder, name) {
  exportReceipt().textContent =
    t("已保存到 ", "Saved to ") + folder + " / " + name;
}
export function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.textContent = name;
  exportReceipt().replaceChildren(t("上次下载　", "Last download  "), a);
  a.click();
}
const paths = {
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5",
  download: "M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4",
  play: "M7 4l13 8-13 8z",
  pause: "M8 5v14m8-14v14",
  prev: "M5 5v14m13-14L7 12l11 7z",
  next: "M19 5v14M6 5l11 7-11 7z",
  link: "M10 14l4-4m-6 8-1 1a4 4 0 01-6-6l5-5a4 4 0 016 0m0 8a4 4 0 006 0l5-5a4 4 0 00-6-6l-1 1",
  chart: "M3 3v17h18M5 14l4-4 4 2 6-7",
  target: "M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 11-14 0 7 7 0 0114 0z",
  file: "M6 2h8l5 5v15H6zM14 2v6h5M9 13h7m-7 4h7",
  swap: "M3 8h16m-4-4 4 4-4 4M21 16H5m4-4-4 4 4 4",
  reset: "M3 11a9 9 0 119 10M3 4v7h7",
  close: "M5 5l14 14M19 5 5 19",
  book: "M3 4c4-1 6-1 9 1 3-2 5-2 9-1v15c-4-1-6-1-9 1-3-2-5-2-9-1zM12 5v15",
  clock: "M21 12a9 9 0 11-18 0 9 9 0 0118 0zM12 6v6l4 2",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 118 0v3",
  star: "M12 2.5l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z",
  folder: "M2 6h8l2 2h10l-3 12H3zM3 6V4h7l2 2",
  chevron: "m6 9 6 6 6-6",
  check: "m4 12 5 5L20 6",
  film: "M3 4h18v16H3zM7 4v16m10-16v16M3 8h4M3 16h4m10-8h4m-4 8h4",
  cursor: "M5 3l14 9-6 2-3 6z",
  expand: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  sliders: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 3v6m6 0v6M6 15v6",
  globe:
    "M21 12a9 9 0 11-18 0 9 9 0 0118 0zM3 12h18m-9-9c-5 5-5 13 0 18 5-5 5-13 0-18z",
};
export const icon = (name, size = 18) =>
  '<svg viewBox="0 0 24 24" width="' +
  size +
  '" height="' +
  size +
  '" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  (paths[name] || "") +
  '"/></svg>';
