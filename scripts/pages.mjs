import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
const base = "https://wu-make.github.io/episode-diff/";
const repo = "https://github.com/wu-make/episode-diff";
function write(file, body) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, body.trim() + "\n");
}
for (const en of [false, true]) {
  const l = (zh, english) => (en ? english : zh);
  const prefix = en ? "en/" : "",
    lang = en ? "en" : "zh-CN";
  const desc = l(
    "在浏览器对齐两段机器人示范，逐帧核对视频和轨迹，定位末端位置、夹爪开度及关节角的差异。支持本地 CSV 和 MIRA 录制包，可下载 Word、HTML 和 CSV。",
    "Compare two robot demonstrations at the same event. Inspect synchronized video, tool-tip, gripper and joint differences. Import local CSV or MIRA recordings and download Word, HTML and CSV reports.",
  );
  for (const guide of [false, true]) {
    const path = prefix + (guide ? "guide/" : "");
    const root = "../".repeat(path.split("/").filter(Boolean).length) || "./";
    const guideHref = root + prefix + "guide/",
      home = root + prefix;
    const title =
      (guide
        ? l("使用指南", "User guide")
        : l("机器人操作对照", "Robot run comparison")) + " · Episode Diff";
    const opposite = root + (en ? "" : "en/") + (guide ? "guide/" : "");
    const meta = {
      "@context": "https://schema.org",
      "@type": guide
        ? "TechArticle"
        : ["SoftwareApplication", "SoftwareSourceCode"],
      name: guide ? title : "Episode Diff",
      description: desc,
      url: base + path,
      inLanguage: lang,
      ...(guide
        ? {}
        : {
            applicationCategory: "DeveloperApplication",
            operatingSystem: "Web browser",
            isAccessibleForFree: true,
            codeRepository: repo,
            license: repo + "/blob/main/LICENSE",
            offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          }),
    };
    const icon = (key) =>
      `<span class="ico" data-icon="${key}" aria-hidden="true"></span>`;
    const mediaPanel = (id) => `<article class="media-panel" data-side="${id}">
      <header><div class="run-id ${id}">${id.toUpperCase()}</div><div class="run-label"><small>${id === "a" ? l("参考录制", "REFERENCE RUN") : l("对照录制", "COMPARISON RUN")}</small><h3 id="name-${id}">${id === "a" ? l("直接交接", "Direct handoff") : l("交接后绕行", "Handoff with detour")}</h3></div>
      <button class="icon-button replace" id="replace-${id}" title="${l("替换录制", "Replace run")} ${id.toUpperCase()}" aria-label="${l("替换录制", "Replace run")} ${id.toUpperCase()}">${icon("swap")}</button></header>
      <div class="screen" id="screen-${id}"><video id="video-${id}" muted playsinline preload="none" poster="${root}examples/${id}-peak.webp" aria-label="${l("录制画面", "Video for run")} ${id.toUpperCase()}"></video><div class="screen-message" id="media-note-${id}" hidden></div><span class="time-bug" id="time-${id}">${id === "a" ? "00:07.458" : "00:08.208"}</span></div>
      <div class="media-meta"><span id="source-${id}">${l("交接台模拟示例", "Simulated workbench")}</span><span id="info-${id}">—</span></div></article>`;
    const workbench = `<section class="intro"><div><h1>${l("机器人操作对照", "Compare robot runs")}</h1><p>${l("把两次操作对齐到同一个动作，看看它们从哪里开始不同。", "Line up two recordings at the same action. See where their paths diverge.")}</p></div><div class="intro-actions"><button class="button" id="open-import">${icon("upload")}${l("导入录制", "Import run")}</button><button class="button primary" id="open-export" disabled>${icon("download")}${l("导出报告", "Export report")}</button></div></section>
      <noscript><p>${l("请启用 JavaScript 以在本机打开和比较录制。数据格式与计算方法见使用指南。", "Enable JavaScript to open and compare local recordings. The guide documents formats and calculations.")}</p></noscript>
      <div id="notice" role="status" hidden></div>
      <div class="upper-grid"><section class="card replay"><div class="card-title"><h2>${icon("film")}${l("同步回放", "Synchronized replay")}</h2><button class="text-button" id="load-demo">${icon("reset")}${l("载入示例", "Load example")}</button></div>
      <div class="media-pair">${mediaPanel("a")}${mediaPanel("b")}</div>
      <div class="transport"><div class="transport-row"><div class="transport-buttons"><button class="play" id="play" disabled aria-label="${l("播放", "Play")}">${icon("play")}</button><button class="icon-button" id="prev" title="${l("上一采样点", "Previous sample")}" aria-label="${l("上一采样点", "Previous sample")}">${icon("prev")}</button><button class="icon-button" id="next" title="${l("下一采样点", "Next sample")}" aria-label="${l("下一采样点", "Next sample")}">${icon("next")}</button><output id="clock">00:00.000</output></div>
<label class="speed"><span class="sr">${l("播放速度", "Playback speed")}</span><select id="speed"><option value=".25">0.25×</option><option value=".5">0.5×</option><option selected value="1">1×</option><option value="2">2×</option></select></label></div><div class="timeline-track"><input id="seek" type="range" min="0" max="1" step="any" value="0" disabled aria-label="${l("对齐时间轴", "Aligned timeline")}"><span class="tick-track" aria-hidden="true"><i id="zero-tick" hidden></i></span></div><div class="timeline-labels"><span id="t-start">—</span><button id="go-zero" disabled title="${l("两段都跳到对齐动作", "Go to the aligned event in both runs")}">${icon("link")}<span id="zero-label">${l("对齐时刻", "Alignment")} · 0 s</span></button><span id="t-end">—</span></div></div></section>
      <aside class="card settings"><div class="card-title"><h2>${icon("sliders")}${l("对照设置", "Comparison setup")}</h2><button class="manual-link" id="open-manual" aria-haspopup="dialog" aria-controls="quick-manual">${icon("book")}${l("说明书", "Quick guide")}</button></div><div class="settings-body">
      <div class="setting"><label for="anchor">${l("按哪个动作对齐", "Align the runs at")}</label><select id="anchor" aria-describedby="anchor-note"></select><div id="manual" hidden><div class="manual-row"><label>A <input id="manual-a" type="number" min="0" step="any" value="0"> s</label><label>B <input id="manual-b" type="number" min="0" step="any" value="0"> s</label></div></div>
      <p class="field-note" id="anchor-note"></p></div><div class="setting"><label for="signal">${l("比较哪项数据", "What to compare")}</label><select id="signal" aria-describedby="signal-note"></select><p class="field-note" id="signal-note"></p></div>
      <div class="setting"><label for="threshold">${l("差多少时提醒", "Flag differences from")}</label><div class="unit-field"><input id="threshold" type="number" min="0" step="any" value="10" aria-describedby="threshold-unit threshold-note"><span id="threshold-unit">mm</span></div><p class="field-note" id="threshold-note">${l("标出第一次达到这个差值的采样点。", "Marks the first sample that reaches this value.")}</p></div>
      <div class="run-analysis"><button class="button analyze" id="analyze" disabled>${icon("chart")}${l("运行分析", "Run analysis")}</button><p class="setting-status" id="settings-status" role="status"></p></div></div></aside></div>
      <dialog class="dialog quick-manual" id="quick-manual" aria-labelledby="quick-title"><header><h2 id="quick-title">${l("工作台说明书", "Workbench quick guide")}</h2><form method="dialog"><button class="icon-button" aria-label="${l("关闭说明书", "Close guide")}">${icon("close")}</button></form></header>
      <div class="manual-content"><section><h3>${l("从两段录制开始", "Bring in two recordings")}</h3><p>${l("点「导入录制」，把第一次的轨迹放进 A，第二次的放进 B。有同步视频就一起选。也可以直接用工作台上的圆环交接示例。", "Choose Import run. Put the first trajectory in A and the second in B. Add their videos if you have them, or try the ring handoff already on the workbench.")}</p></section>
<section><h3>${l("找同一个动作，当作零秒", "Pick the moment that both runs call zero")}</h3><p>${l("这就是「对齐锚点」。示例里，A 在 5.50 秒交接，B 在 6.25 秒交接。点时间轴下的「交接 · 0 s」，两段都会停在交接时刻。+1 秒就是各自交接后一秒。没有动作标记时，选「手动指定时间」，分别找到那一帧。", "This is the alignment anchor. A hands off the ring at 5.50 s and B at 6.25 s. Click Handoff · 0 s below the timeline to see both handoffs. At +1 s you are one second past each one. With unlabelled recordings, choose Manual timestamps and find the same action in each run.")}</p></section>
      <section><h3>${l("选一项数据，看它差多少", "Choose the measurement you care about")}</h3><p>${l("「比较通道」就是选哪一路数据。想看末端偏了多远，选末端位置。想看夹爪张开多少，选夹爪开度。两段都记录了的项目才会出现。填好阈值，点「运行分析」，再点「最大偏差」回到对应画面。", "A signal is one measurement from both runs. Choose a tool tip to compare positions, or gripper opening to compare how far the jaws opened. Set a threshold, run the analysis, then click Peak difference to inspect both frames.")}</p></section>
      <section><h3>${l("把这次对照带走", "Save the comparison")}</h3><p>${l("点「导出报告」。Word 和网页报告能带上图和实验备注，CSV 保留每个对齐时刻的数值。保存位置在导出窗口里选。", "Choose Export report. Word and HTML include the plot and your notes. CSV keeps individual samples. Pick the destination in the export window.")}</p></section></div>
      <div class="dialog-actions manual-footer"><a href="${guideHref}" target="_blank" rel="noopener">${l("文件格式与计算方法", "File formats and methods")}</a><form method="dialog"><button class="button primary">${l("回到工作台", "Back to workbench")}</button></form></div></dialog>
      <section class="card result" id="results"><div class="card-title"><h2>${icon("chart")}${l("差异分析", "Difference analysis")}</h2><span class="signal-label" id="result-signal">—</span></div>
      <div id="result-empty" class="empty-result">${l("正在打开示例…", "Opening the example…")}</div><div id="result-body" hidden><div class="metrics">
      <div><span>${l("平均偏差", "Mean difference")}</span><strong id="metric-mean">—</strong></div><div><span>${l("最大偏差", "Peak difference")}</span><button class="metric-jump" id="go-peak" title="${l("定位最大偏差", "Jump to peak")}"><strong id="metric-peak">—</strong>${icon("target")}</button></div><div><span>${l("首次达到阈值", "First at threshold")}</span><button class="metric-jump" id="go-first" title="${l("定位首次达到阈值的采样点", "Jump to first sample at threshold")}"><strong id="metric-first">—</strong>${icon("target")}</button></div><div><span>${l("有效对比时长", "Compared time")}</span><strong id="metric-coverage">—</strong></div></div>
      <figure class="chart-wrap"><div class="chart-head"><strong id="chart-label"></strong><span><i class="swatch"></i>${l("偏差", "Difference")}<i class="dash"></i>${l("阈值", "Threshold")}</span></div><div class="canvas-wrap"><canvas id="plot" aria-label="${l("随对齐时间变化的差异曲线。可用时间滑块逐点查看。", "Difference over aligned time. Use the timeline to read individual values.")}"></canvas><div class="playhead" id="plot-cursor"></div></div><figcaption><span>${l("点击曲线可定位两段画面。", "Click the plot to seek both recordings.")}</span><output id="point-value">—</output></figcaption></figure>
      <p class="analysis-note" id="quality-note"></p></div></section>`;
    const help = `<article class="guide card"><a class="back" href="${home}">${l("回到工作台", "Open the workbench")}</a><h1>${l("怎样对照自己的录制", "Compare your own recordings")}</h1><p class="lead">${l("准备同一个任务的两次录制。每段需要一份带时间的轨迹，可以加一份同步视频。", "Start with two recordings of the same task. Each needs a timed trajectory. Add its synchronized video if you have one.")}</p>
      <h2>${l("先看示例里的交接动作", "Try the handoff example")}</h2><p>${l("A 把圆环直接交给右夹爪。B 晚些开始夹持，交接后又绕了一段路。选「交接」后，A 的第 5.50 秒和 B 的第 6.25 秒都记作零秒。这两个时刻就是对齐锚点。在「比较哪项数据」中选右侧末端位置，再点「最大偏差」，就能看到交接后两只右夹爪相距最远的那一刻。两段均为本站制作的仿真录制。", "In A the grippers pass a ring directly. B starts later and takes a detour after the handoff. A hands off at 5.50 s and B at 6.25 s. Choose Handoff to treat both moments as zero. Under What to compare, choose Right tool tip, run the analysis and click the peak to inspect the two frames. Both examples are original simulated recordings.")}</p>
      <h2>${l("导入 CSV 和视频", "Import a CSV and video")}</h2><p>${l("点「导入录制」，选 A 或 B，把一份 UTF-8 编码的 CSV（也支持 TSV）和对应的视频一起拖进去。可分次添加，再点「使用这段录制」。没有视频也可以分析。自定义列名可在导入窗口映射。", "Choose Import run, pick A or B, then add a UTF-8 CSV (or TSV) and its video. Files can be added separately before selecting Use this run. A trajectory also works on its own. Map custom column names in the import dialog.")}</p>
      <pre>t_s,right_x_m,right_y_m,right_z_m,event
0.00,0.100,0.200,0.300,
0.05,0.102,0.198,0.300,grasp
0.10,0.105,0.198,0.301,</pre><p><a href="${root}examples/a.csv" download>${l("下载完整示例 CSV", "Download a complete sample CSV")}</a> · <a href="${root}examples/a.mp4" download>${l("下载对应 MP4", "Download the matching MP4")}</a></p>
      <ul><li>${l("时间列可用 t_s 或 t_ms，须严格递增。第一条轨迹对应视频起点。", "Use t_s or t_ms for strictly increasing times. The first trajectory sample corresponds to the start of the video.")}</li><li>${l("末端位置需要同侧的 X、Y、Z 三列。支持米和毫米，左右两侧均可导入。夹爪开度列 left_jaw / right_jaw 的范围为 0 到 1。至少提供一个完整通道。", "For a tip, supply X, Y and Z in metres or millimetres for the same arm. Either arm is supported. left_jaw and right_jaw use values from 0 to 1. Include at least one complete signal.")}</li><li>${l("可选 event 列在动作发生的那一行填写。两段使用相同名称即可对齐，同名动作可选择第几次。", "Write optional event labels on the rows where they occur. Use matching names across runs. Repeated events are numbered separately.")}</li><li>${l("MP4 和 WebM 由浏览器解码。每段最多 20 万个采样点，轨迹 64 MiB，视频 512 MiB。视频编码不兼容时仍能查看轨迹。", "The browser decodes MP4 or WebM. Each run supports 200,000 samples, a 64 MiB trajectory and a 512 MiB video. Telemetry stays available when the video codec is unsupported.")}</li></ul>
      <h2>${l("打开 MIRA 录制", "Open a MIRA recording")}</h2><p>${l("直接选择 MIRA v1 或 v2 的 ZIP，也可以选择已解压的录制文件夹。轨迹包含末端、夹爪、关节角。工作台会从抓持状态识别夹持和释放，并保留已记录的间断。", "Select a MIRA v1 or v2 ZIP, or its extracted recording folder. MIRA provides tool-tip poses, gripper opening and joint angles. The workbench identifies grasp and release from state transitions and respects recording discontinuities.")}</p>
      <h2>${l("曲线和时间怎样计算", "How timing and differences work")}</h2><p>${l("两个锚点都记作 0 秒。只比较两段同时有数据的时间范围，在两条轨迹采样时刻的并集上做线性插值。位置偏差是同一坐标系下两个末端之间的三维距离。夹爪开度取绝对差，以百分点表示。关节角对数值直接取绝对差，单位为度，使用前须统一角度展开方式。", "Both anchors become time zero. Inside the overlap, values are linearly interpolated on the union of sample timestamps. Tool-tip difference is the 3D distance in a shared coordinate frame. Gripper openings are compared in percentage points. Joint differences are absolute differences in degrees. Use matching angle unwrapping for both runs.")}</p><p>${l("跨越缺值、MIRA 跳帧或场景切换，以及超过本段中位采样间隔三倍的间隙时，曲线断开。平均偏差以有效时长做梯形积分。阈值定位到第一个达到设定值的有效采样时刻。", "The plot breaks across missing values, skipped MIRA slots, scene changes and gaps longer than three median sample intervals. The mean uses a trapezoidal integral over valid time. The threshold marker identifies the first paired sample meeting the limit.")}</p>
      <p>${l("比较末端时可展开轨迹叠加，在 XY、XZ、YZ 三个平面切换。绿色实线为 A，棕色虚线为 B。点击路径上的采样点即可定位，展开时导出的文档也会带上这幅图。", "Open the tool-tip path overlay to switch between XY, XZ and YZ. A is solid green and B is dashed brown. Click a path point to seek. Word and HTML exports include the projection when the overlay is open.")}</p>
      <h2>${l("保存结果", "Save the comparison")}</h2><p>${l("点「导出报告」选择格式。Word 和独立 HTML 都保留对齐动作、阈值、结果、曲线和你写的实验备注。HTML 可以离线打开、打印成 PDF。CSV 逐行列出两段各自的时间、差值和间断标志。", "Choose Export report. Word and standalone HTML include the anchor, threshold, results, plot and your notes. Open HTML offline or print it to PDF. CSV lists the aligned time, both recording times, differences and gap flags.")}</p><p>${l("想把报告放进实验文件夹，在「保存位置」旁点「选择文件夹」，再点「保存到文件夹」。同一标签页会沿用这个位置，重名文件会自动编号。若窗口显示「浏览器下载」，可以在浏览器下载设置里开启每次询问保存位置，也可以在导出后右键文件链接另存。原始录制只在本机处理，刷新后需重新导入。", "To keep reports together, choose a folder under Save location, then select Save to folder. This tab reuses your folder and numbers duplicate names. When using browser download, enable the browser’s option to ask where to save each file, or use Save link as on the result. Imported recordings stay on this device. Reloading clears them from the workbench.")}</p></article>`;
    const product = "Episode Diff";
    write(
      path + "index.html",
      `<!doctype html>
<html lang="${lang}" data-root="${root}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="description" content="${desc}"><meta name="theme-color" content="#f6f7f5"><link rel="canonical" href="${base + path}"><link rel="alternate" hreflang="zh-CN" href="${base + (guide ? "guide/" : "")}"><link rel="alternate" hreflang="en" href="${base + "en/" + (guide ? "guide/" : "")}"><meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:url" content="${base + path}"><meta property="og:image" content="${base}${en ? "preview-en.jpg" : "preview.jpg"}"><meta name="twitter:card" content="summary_large_image"><link rel="icon" href="${root}favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${root}src/style.css"><script type="application/ld+json">${JSON.stringify(meta)}</script></head>
<body><a class="skip" href="#main">${l("跳到主要内容", "Skip to main content")}</a><header class="mast"><div class="nav-wrap"><a class="brand" href="${home}"><span class="brandmark" aria-hidden="true"><i></i><i></i></span>Episode <b>Diff</b></a><nav aria-label="${l("主导航", "Main navigation")}"><a href="${home}" ${guide ? "" : 'aria-current="page"'}>${l("工作台", "Workbench")}</a><a href="${guideHref}" ${guide ? 'aria-current="page"' : 'target="_blank" rel="noopener"'}>${l("使用指南", "Guide")}</a></nav><div class="nav-right"><a class="lang" id="lang-link" href="${opposite}" lang="${en ? "zh-CN" : "en"}" hreflang="${en ? "zh-CN" : "en"}">${en ? "中文" : "English"}</a><a class="github" href="${repo}" target="_blank" rel="noopener"><span aria-hidden="true">☆</span> GitHub</a></div></div></header>
<main id="main" class="page ${guide ? "guide-page" : ""}">${guide ? help : workbench}</main><footer><div><span class="footer-brand">${product}</span><span>${l("本地处理 · 开源工具", "Local processing · Open source")}</span></div><a href="${guide ? home : guideHref}" ${guide ? "" : 'target="_blank" rel="noopener"'}>${guide ? l("工作台", "Workbench") : l("数据格式与计算方法", "Formats and methods")}</a></footer>${guide ? "" : '<script type="module" src="' + root + 'src/app.js"></script>'}</body></html>`,
    );
  }
}
write(
  "public/sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    ["", "en/", "guide/", "en/guide/"]
      .map((p) => "<url><loc>" + base + p + "</loc></url>")
      .join("") +
    "</urlset>",
);
const runtimePackages = [
  "@zip.js/zip.js",
  "docx",
  "fflate",
  "nanoid",
  "papaparse",
];
const notices = runtimePackages.map((name) => {
  const folder = resolve("node_modules", name);
  const { version } = JSON.parse(
    readFileSync(resolve(folder, "package.json"), "utf8"),
  );
  return (
    name +
    " " +
    version +
    "\n\n" +
    readFileSync(resolve(folder, "LICENSE"), "utf8").trim()
  );
});
write(
  "public/third-party-notices.txt",
  notices.join("\n\n----------------------------------------\n\n"),
);
