import { en, t, esc, f, seconds, unitName, signalName } from "./ui.js";
import { reportChart, chartLabel } from "./plot.js";
import { sourceVideoTime } from "./media-time.js";
import Papa from "papaparse";

function fields(r, a, b, anchor) {
  const unit = unitName(r.unit),
    val = (n) => (Number.isFinite(n) ? f(n) + " " + unit : "—");
  const roundedLimit = f(r.limit);
  const threshold =
    Number(roundedLimit) === r.limit ? roundedLimit : String(r.limit);
  const marker = (i) =>
    i < 0
      ? t("未达到", "Not reached")
      : seconds(r.times[i]) +
        "  (A " +
        seconds(r.times[i] + r.anchorA) +
        ", B " +
        seconds(r.times[i] + r.anchorB) +
        ")";
  const setup = [
    [t("参考录制 A", "Reference A"), a.name + "  /  " + a.source],
    [t("对照录制 B", "Comparison B"), b.name + "  /  " + b.source],
    [
      t("输入轨迹", "Input trajectories"),
      "A " +
        a.count +
        t(" 点", " samples") +
        " / " +
        seconds(a.duration) +
        "   ·   B " +
        b.count +
        t(" 点", " samples") +
        " / " +
        seconds(b.duration),
    ],
    [
      t("对齐锚点", "Alignment"),
      anchor + "  (A " + seconds(r.anchorA) + ", B " + seconds(r.anchorB) + ")",
    ],
    [t("比较通道", "Signal"), signalName(r.key, r.signal) + " (" + unit + ")"],
    [
      t("相对时间范围", "Aligned interval"),
      seconds(r.start) + " — " + seconds(r.end),
    ],
  ];
  for (const credit of new Set([a.credit, b.credit].filter(Boolean))) {
    setup.push([t("示例数据来源", "Example data credit"), credit]);
  }
  for (const [run, side] of [
    [a, "A"],
    [b, "B"],
  ]) {
    const meta = run.lerobot;
    if (meta)
      setup.push([
        "LeRobot " + side,
        [
          meta.dataset + " · #" + meta.episode,
          meta.task,
          meta.feature,
          t("数据行", "Data rows") + " [" + meta.from + ", " + meta.to + ")",
          meta.camera &&
            meta.camera +
              " [" +
              meta.videoStart +
              " s, " +
              meta.videoEnd +
              " s)",
        ]
          .filter(Boolean)
          .join(" · "),
      ]);
  }
  const results = [
    [t("时间加权平均偏差", "Time-weighted mean"), val(r.mean)],
    [
      t("最大偏差", "Peak difference"),
      val(r.values[r.peak]) + "  /  " + marker(r.peak),
    ],
    [
      t("首次达到阈值", "First sample at threshold"),
      threshold + " " + unit + "  /  " + marker(r.first),
    ],
    [
      t("有效对比时长", "Valid comparison time"),
      seconds(r.coverage) +
        " / " +
        seconds(r.end - r.start) +
        "  (" +
        r.valid +
        " " +
        t("个有效时刻", "paired times") +
        ")",
    ],
  ];
  if (r.frames) {
    const { inputs, width, height, crops, rate } = r.frames;
    const videoLabel = (input, i) =>
      (i ? "B " : "A ") +
      input.width +
      " × " +
      input.height +
      " px / " +
      seconds(input.duration);
    setup[2] = [
      t("输入视频", "Input videos"),
      inputs.map(videoLabel).join(" · "),
    ];
    setup.push([
      t("画面取样", "Frame sampling"),
      rate +
        " Hz " +
        t("目标频率", "requested") +
        " · " +
        r.valid +
        t(" 对画面", " frame pairs") +
        " · " +
        width +
        " × " +
        height +
        " px",
    ]);
    setup.push([
      t("取样范围（原图像素）", "Crop in source pixels"),
      crops
        .map(
          (c, i) =>
            (i ? "B" : "A") +
            " x=" +
            f(c.x, 2) +
            ", y=0, " +
            f(c.width, 2) +
            " × " +
            c.height,
        )
        .join(" · "),
    ]);
    return {
      setup,
      results,
      method: t(
        "两路画面按共同宽高比居中裁切并等比缩放。对 8 位 sRGB 三通道取逐像素绝对差，平均后除以 255，换算为百分比。均值按实际采样间隔作梯形加权，峰值和阈值在采到的画面中查找。画面变化也可能来自光照、相机或背景。采样间隔内的短暂变化可能漏掉。",
        "Centre-crop to a shared aspect ratio and resize both frames. Average absolute differences across pixels and 8-bit sRGB channels, divide by 255 and convert to percent. The mean uses trapezoidal time weights. Peaks and thresholds refer to sampled frames. Lighting, camera and background changes also affect the score. Brief changes between samples may be missed.",
      ),
    };
  }
  const method = t(
    "在共同时间范围内线性插值，以有效时长对偏差做梯形积分。缺值、已记录的跳帧和超过三倍中位采样间隔的区间从积分中排除。",
    "Linear interpolation on the union of timestamps in the overlap. The mean uses trapezoidal integration over valid time. Missing values, recorded discontinuities and gaps above three median sample intervals are excluded.",
  );
  const signalMethod = r.signal
    ? t(
        "按所选数值分量的原始单位计算绝对差。",
        "Absolute difference of the selected feature component in its native units.",
      )
    : r.key.endsWith("Tip")
      ? t(
          "末端偏差为共同坐标系下的三维欧氏距离。",
          "Tip difference is 3D Euclidean distance in a shared coordinate frame.",
        )
      : r.key.endsWith("Jaw")
        ? t(
            "夹爪开度偏差以百分点表示。",
            "Gripper-opening difference is expressed in percentage points.",
          )
        : t(
            "关节角按原始展开方式直接取绝对差，转换为度。",
            "Joint differences are absolute differences of the supplied, unwrapped angles, converted to degrees.",
          );
  const warnings = [a, b].flatMap((run, i) =>
    run.interrupted
      ? [(i ? "B" : "A") + " " + t("为中断录制。", "was interrupted.")]
      : [],
  );
  if (r.key.endsWith("Tip") && a.frame && b.frame && a.frame !== b.frame)
    warnings.push(
      t(
        "两段录制的坐标系说明不同，请核对参考系。",
        "The coordinate-frame descriptions differ. Verify the reference frames.",
      ),
    );
  if (a.caseId && b.caseId && a.caseId !== b.caseId)
    warnings.push(
      t("两段录制来自不同的 MIRA 场景。", "The runs use different MIRA cases."),
    );
  return {
    setup,
    results,
    method: signalMethod + " " + method + " " + warnings.join(" "),
  };
}
function csv(r, a, b) {
  const episodePair = a.lerobot || b.lerobot;
  const ids = episodePair
    ? [a.lerobot?.episode ?? "", b.lerobot?.episode ?? ""]
    : [];
  const provenanceKeys = r.frames
    ? ["dataset", "task", "camera"]
    : ["dataset", "task"];
  const provenanceHeader = episodePair
    ? "," + provenanceKeys.flatMap((k) => [k + "_a", k + "_b"]).join(",")
    : "";
  const provenance = episodePair
    ? "," +
      Papa.unparse(
        [
          provenanceKeys.flatMap((k) => [
            a.lerobot?.[k] ?? "",
            b.lerobot?.[k] ?? "",
          ]),
        ],
        { escapeFormulae: true },
      )
    : "";
  if (r.frames) {
    const { width, height, rate } = r.frames;
    const lines = [
      "aligned_s,video_a_s,video_b_s,frame_rgb_mae_percent,threshold_percent,grid_width_px,grid_height_px,requested_hz" +
        (episodePair
          ? ",episode_a,episode_b,shard_video_a_s,shard_video_b_s"
          : "") +
        provenanceHeader,
    ];
    for (let i = 0; i < r.times.length; i++) {
      const at = r.times[i];
      lines.push(
        [
          at.toFixed(9),
          (at + r.anchorA).toFixed(9),
          (at + r.anchorB).toFixed(9),
          r.values[i].toPrecision(12),
          r.limit,
          width,
          height,
          rate,
          ...ids,
          ...(episodePair
            ? [
                a.videoWindow
                  ? sourceVideoTime(at + r.anchorA, a.videoWindow).toFixed(9)
                  : "",
                b.videoWindow
                  ? sourceVideoTime(at + r.anchorB, b.videoWindow).toFixed(9)
                  : "",
              ]
            : []),
        ].join(",") + provenance,
      );
    }
    return new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {
      type: "text/csv;charset=utf-8",
    });
  }
  const unit = r.unit === "°" ? "deg" : r.unit;
  const feature = r.signal
    ? '"' +
      (r.signal.feature + "[" + r.signal.index + "]_diff_native").replaceAll(
        '"',
        '""',
      ) +
      '"'
    : r.key + "_diff_" + unit;
  const lines = [
    "aligned_s,run_a_s,run_b_s,source_a_s,source_b_s," +
      feature +
      ",valid,connected_to_previous" +
      (episodePair ? ",episode_a,episode_b" : "") +
      provenanceHeader +
      ",threshold_" +
      unit,
  ];
  for (let i = 0; i < r.times.length; i++) {
    const at = r.times[i],
      valid = Number.isFinite(r.values[i]);
    const ta = at + r.anchorA,
      tb = at + r.anchorB;
    lines.push(
      [
        at.toFixed(9),
        ta.toFixed(9),
        tb.toFixed(9),
        (ta + a.origin).toFixed(9),
        (tb + b.origin).toFixed(9),
        valid ? r.values[i].toPrecision(12) : "",
        valid ? 1 : 0,
        r.connected[i],
        ...ids,
      ].join(",") +
        provenance +
        "," +
        r.limit,
    );
  }
  return new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {
    type: "text/csv;charset=utf-8",
  });
}
function html(doc) {
  const rows = (list) =>
    "<table>" +
    list
      .map(
        ([k, v]) =>
          '<tr><th scope="row">' + esc(k) + "</th><td>" + esc(v) + "</td></tr>",
      )
      .join("") +
    "</table>";
  return new Blob(
    [
      `<!doctype html><html lang="${en ? "en" : "zh-CN"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.title)}</title><style>
*{box-sizing:border-box}body{max-width:850px;margin:32px auto;padding:0 24px 28px;color:#172d24;font:16px/1.5 system-ui,sans-serif}h1{font-size:30px}h2{font-size:19px;margin:22px 0 6px}p{margin:8px 0}.date,figcaption{color:#51635a;font-size:14px}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{padding:6px 9px;text-align:left;border-bottom:1px solid #d9e1db;overflow-wrap:anywhere}th{width:34%;background:#f0f4f0}figure{margin:10px 0;break-inside:avoid}img{width:100%;height:auto}.notes{white-space:pre-wrap;overflow-wrap:anywhere}@media print{body{max-width:none;margin:0;font-size:11pt}h1{font-size:19pt}h2{font-size:13pt}tr{break-inside:avoid}@page{margin:18mm}}
</style></head><body><h1>${esc(doc.title)}</h1><p class="date">RoboRun Diff · ${esc(doc.date)}</p><h2>${t("录制与设置", "Recordings and settings")}</h2>${rows(doc.setup)}<h2>${t("比较结果", "Comparison results")}</h2>${rows(doc.results)}<figure><img src="${doc.image}" alt="${esc(doc.caption)}"><figcaption>${esc(doc.caption)}</figcaption></figure><p>${esc(doc.method)}</p>${doc.notes ? "<h2>" + t("实验备注", "Observations") + '</h2><p class="notes">' + esc(doc.notes) + "</p>" : ""}</body></html>`,
    ],
    { type: "text/html;charset=utf-8" },
  );
}
async function word(doc) {
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    ImageRun,
    HeadingLevel,
    BorderStyle,
  } = await import("docx");
  const p = (text, style) =>
    new Paragraph({ text, style, spacing: { after: 60 } });
  const h = (text) =>
    new Paragraph({
      text,
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 160, after: 70 },
      keepNext: true,
    });
  const table = (rows) =>
    new Table({
      width: { size: 9360, type: WidthType.DXA },
      columnWidths: [2810, 6550],
      borders: Object.fromEntries(
        [
          "top",
          "bottom",
          "left",
          "right",
          "insideHorizontal",
          "insideVertical",
        ].map((k) => [
          k,
          { style: BorderStyle.SINGLE, size: 3, color: "D7DED8" },
        ]),
      ),
      rows: rows.map(
        ([key, value]) =>
          new TableRow({
            cantSplit: true,
            children: [key, value].map(
              (text, i) =>
                new TableCell({
                  width: { size: i ? 6550 : 2810, type: WidthType.DXA },
                  margins: { top: 32, bottom: 32, left: 100, right: 100 },
                  shading: i ? undefined : { fill: "EDF2EE" },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text, bold: !i })],
                      spacing: { after: 0 },
                    }),
                  ],
                }),
            ),
          }),
      ),
    });
  const buf = Uint8Array.from(atob(doc.image.split(",")[1]), (c) =>
    c.charCodeAt(0),
  );
  const children = [
    new Paragraph({
      text: doc.title,
      heading: HeadingLevel.TITLE,
      spacing: { after: 60 },
    }),
    p("RoboRun Diff · " + doc.date),
    h(t("录制与设置", "Recordings and settings")),
    table(doc.setup),
    h(t("比较结果", "Comparison results")),
    table(doc.results),
    new Paragraph({
      children: [
        new ImageRun({
          type: "png",
          data: buf,
          transformation: { width: 600, height: doc.imageHeight },
          altText: {
            title: doc.caption,
            description: doc.caption,
            name: "Difference plot",
          },
        }),
      ],
      spacing: { before: 80, after: 0 },
    }),
    p(doc.caption),
    p(doc.method),
  ];
  if (doc.notes)
    children.push(
      h(t("实验备注", "Observations")),
      ...doc.notes.split(/\r?\n/).map((x) => p(x)),
    );
  const font = {
    ascii: "Times New Roman",
    hAnsi: "Times New Roman",
    eastAsia: "宋体",
    cs: "Times New Roman",
  };
  const file = new Document({
    creator: "RoboRun Diff",
    title: doc.title,
    styles: {
      default: {
        document: {
          run: { font, size: 24, color: "16241E" },
          paragraph: { spacing: { line: 252, after: 60 } },
        },
        title: { run: { font, size: 36, bold: true, color: "172A20" } },
        heading1: { run: { font, size: 29, bold: true, color: "172A20" } },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1200, bottom: 1200, left: 1440, right: 1440 },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBlob(file);
}
export async function buildReport(format, r, a, b, anchor, notes, plane) {
  const now = new Date(),
    date = [
      now.getFullYear(),
      ...[now.getMonth() + 1, now.getDate()].map((n) =>
        String(n).padStart(2, "0"),
      ),
    ].join("-"),
    name = "roborun-diff-" + r.key + "-" + date + "." + format;
  if (format === "csv") return { blob: csv(r, a, b), name };
  const doc = {
    ...fields(r, a, b, anchor),
    title: t("机器人操作差异报告", "Robot run comparison report"),
    date: now.toLocaleString(en ? "en-GB" : "zh-CN"),
    notes: notes.trim(),
    image: reportChart(r, plane),
    imageHeight: r.frames ? 274 : plane ? 150 : 135,
    caption:
      chartLabel(r) +
      " · " +
      t(
        "横轴为相对锚点的秒数。",
        "Horizontal axis is time in seconds relative to the anchor.",
      ),
  };
  if (r.frames)
    doc.caption += t(
      " 下排依次是峰值时刻的 A、B 和像素绝对差图，亮处差异更大。",
      " The lower row shows peak frames A and B and their absolute-difference map. Brighter means a larger difference.",
    );
  if (plane)
    doc.caption +=
      t(" 右图为 ", " The right panel shows the ") +
      plane +
      t(
        " 平面的轨迹，A 为绿色实线，B 为棕色虚线，坐标单位为毫米。",
        " paths in millimetres. A is solid green and B is dashed brown.",
      );
  return { blob: format === "docx" ? await word(doc) : html(doc), name };
}
