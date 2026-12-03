import { t, unitName } from "./ui.js";
import { drawPaths } from "./path-view.js";
export const edges = (width, height) => ({
  left: 48,
  right: width - 18,
  top: 15,
  bottom: height - 26,
});
export const mapX = (r, t, box) =>
  box.left + ((t - r.start) / (r.end - r.start)) * (box.right - box.left);
function niceStep(target) {
  const base = Math.max(Number.MIN_VALUE, 10 ** Math.floor(Math.log10(target)));
  return ([1, 2, 2.5, 5, 10].find((n) => n * base >= target) || 10) * base;
}
export function drawPlot(canvas, r, width, height, scale = 1) {
  if (width < 80 || height < 60) return;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d"),
    box = edges(width, height);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  const top = r.values[r.peak];
  const high = !top || r.limit <= top * 1.65 ? Math.max(r.limit, top) : top;
  const range = Math.min(Number.MAX_VALUE, high * 1.08);
  const step = niceStep(range / 3 || range);
  const yMax = Math.min(Number.MAX_VALUE, Math.ceil(range / step) * step);
  const y = (v) => box.bottom - (v / yMax) * (box.bottom - box.top),
    x = (t) => mapX(r, t, box);
  ctx.font = '12px "Segoe UI",sans-serif';
  ctx.textAlign = "right";
  ctx.fillStyle = "#54645b";
  ctx.lineWidth = 1;
  for (let i = 0; i <= Math.round(yMax / step); i++) {
    const v = i * step;
    if (v > yMax) break;
    ctx.strokeStyle = "#dfe6e1";
    ctx.beginPath();
    ctx.moveTo(box.left, y(v));
    ctx.lineTo(box.right, y(v));
    ctx.stroke();
    ctx.fillText(Number(v.toPrecision(4)).toString(), box.left - 7, y(v) + 4);
  }
  const n = width < 450 ? 3 : 6,
    containsAnchor = r.start < 0 && r.end > 0;
  const timeDigits = Math.max(
    2,
    Math.min(9, Math.ceil(-Math.log10((r.end - r.start) / n))),
  );
  for (let i = 0; i <= n; i++) {
    const value = r.start + ((r.end - r.start) * i) / n;
    if (containsAnchor && Math.abs(x(value) - x(0)) < 42) continue;
    ctx.textAlign = i === 0 ? "left" : i === n ? "right" : "center";
    ctx.fillText(
      Number(value.toFixed(timeDigits)) + " s",
      x(value),
      height - 7,
    );
  }
  if (containsAnchor) {
    ctx.fillStyle = "#315d4c";
    ctx.textAlign = "center";
    ctx.fillText("0 s", x(0), height - 7);
    ctx.strokeStyle = "#a2b0a6";
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(x(0), box.top);
    ctx.lineTo(x(0), box.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const line = new Path2D(),
    fill = new Path2D();
  let startX = null,
    lastX = 0,
    bucket = -1,
    items = [];
  const flush = () => {
    if (!items.length) return;
    const samples = [items[0], items[1], items[2], items[3]]
      .filter(Boolean)
      .sort((a, b) => a.i - b.i);
    let previous = -1;
    for (const p of samples) {
      if (p.i === previous) continue;
      previous = p.i;
      if (startX === null) {
        startX = p.x;
        line.moveTo(p.x, p.y);
        fill.moveTo(p.x, box.bottom);
        fill.lineTo(p.x, p.y);
      } else {
        line.lineTo(p.x, p.y);
        fill.lineTo(p.x, p.y);
      }
      lastX = p.x;
    }
    items = [];
  };
  const close = () => {
    flush();
    if (startX !== null) {
      fill.lineTo(lastX, box.bottom);
      fill.closePath();
    }
    startX = null;
    bucket = -1;
  };
  for (let i = 0; i < r.times.length; i++) {
    if (!r.connected[i]) close();
    if (!Number.isFinite(r.values[i])) continue;
    const p = { i, x: x(r.times[i]), y: y(r.values[i]) },
      b = Math.floor(p.x);
    if (b !== bucket) {
      flush();
      bucket = b;
      items = [p, p, p, p];
    } else {
      if (p.y < items[1].y) items[1] = p;
      if (p.y > items[2].y) items[2] = p;
      items[3] = p;
    }
  }
  close();
  const gradient = ctx.createLinearGradient(0, box.top, 0, box.bottom);
  gradient.addColorStop(0, "#6aaf8b48");
  gradient.addColorStop(1, "#6aaf8b0a");
  ctx.fillStyle = gradient;
  ctx.fill(fill);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "#22715a";
  ctx.lineJoin = "round";
  ctx.stroke(line);
  if (r.limit <= yMax) {
    ctx.strokeStyle = "#a96924";
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(box.left, y(r.limit));
    ctx.lineTo(box.right, y(r.limit));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const px = x(r.times[r.peak]),
    py = y(top);
  ctx.beginPath();
  ctx.arc(px, py, 3.7, 0, 2 * Math.PI);
  ctx.fillStyle = "#1a6450";
  ctx.fill();
  ctx.strokeStyle = "white";
  ctx.lineWidth = 1.4;
  ctx.stroke();
}
export function reportChart(result, plane) {
  const canvas = document.createElement("canvas");
  if (result.frames) {
    const timeline = document.createElement("canvas");
    drawPlot(timeline, result, 710, 160, 2);
    canvas.width = 1420;
    canvas.height = 648;
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 710, 324);
    ctx.drawImage(timeline, 0, 0, 710, 160);
    const labels = ["A", "B", t("像素差异", "Pixel difference")];
    result.frames.peakImages.forEach((img, i) => {
      const x = 6 + i * 234,
        scale = Math.min(230 / img.width, 132 / img.height);
      ctx.fillStyle = "#253b31";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.fillText(labels[i], x, 180);
      ctx.fillStyle = "#141a17";
      ctx.fillRect(x, 186, 230, 132);
      const w = img.width * scale,
        h = img.height * scale;
      ctx.drawImage(img, x + (230 - w) / 2, 186 + (132 - h) / 2, w, h);
    });
    return canvas.toDataURL("image/png");
  }
  if (plane && result.path) {
    const timeline = document.createElement("canvas"),
      path = document.createElement("canvas");
    drawPlot(timeline, result, 420, 178, 2);
    drawPaths(path, result.path, plane, 290, 178, 2);
    canvas.width = 1420;
    canvas.height = 356;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(timeline, 0, 0);
    ctx.drawImage(path, 840, 0);
    return canvas.toDataURL("image/png");
  }
  drawPlot(canvas, result, 710, 160, 2);
  return canvas.toDataURL("image/png");
}
export function chartLabel(result) {
  if (result.frames)
    return t("画面平均 RGB 差（%）", "Mean RGB frame difference (%)");
  return (
    (result.key.endsWith("Tip")
      ? t("末端距离", "Tool-tip distance")
      : t("绝对差值", "Absolute difference")) +
    " (" +
    unitName(result.unit) +
    ")"
  );
}
