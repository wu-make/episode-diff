import { lowerBound } from "./analysis.js";
import { $, t } from "./ui.js";

const axes = { XY: [0, 1], XZ: [0, 2], YZ: [1, 2] };
const colors = ["#176954", "#a75d1d"];
function tickStep(span) {
  const base = 10 ** Math.floor(Math.log10(span));
  return ([1, 2, 5, 10].find((n) => base * n >= span) || 10) * base;
}
function label(n) {
  return Number(n.toPrecision(4)).toString();
}
export function drawPaths(canvas, path, plane, width, height, dpr = 1) {
  if (width < 60 || height < 50) return null;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, width, height);
  const [u, v] = axes[plane],
    top = 19,
    bottom = height - 28,
    left = 55,
    right = width - 22;
  let xMin = Infinity,
    xMax = -Infinity,
    yMin = Infinity,
    yMax = -Infinity;
  const count = path.time.length,
    pixels = new Float64Array(count * 4);
  for (let i = 0; i < count; i++)
    for (let arm = 0; arm < 2; arm++) {
      const at = i * 6 + arm * 3,
        x = path.xyz[at + u] * 1000,
        y = path.xyz[at + v] * 1000;
      xMin = Math.min(xMin, x);
      xMax = Math.max(xMax, x);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
  const scale =
    Math.min(
      (right - left) / Math.max(xMax - xMin, 1),
      (bottom - top) / Math.max(yMax - yMin, 1),
    ) * 0.82;
  const cx = (left + right) / 2,
    cy = (top + bottom) / 2,
    midX = (xMin + xMax) / 2,
    midY = (yMin + yMax) / 2;
  const toX = (x) => cx + (x - midX) * scale,
    toY = (y) => cy - (y - midY) * scale;
  ctx.font = '12px "Segoe UI",sans-serif';
  ctx.lineWidth = 1;
  ctx.fillStyle = "#58695d";
  ctx.strokeStyle = "#e2e8e2";
  const drawAxis = (lo, hi, vertical) => {
    const spacing = vertical
      ? Math.max(60, (right - left) / 8)
      : Math.max(22, (bottom - top) / 6);
    const step = tickStep(spacing / scale);
    const first = Math.ceil(lo / step) * step;
    for (let i = 0; i < 50; i++) {
      const coord = first + i * step;
      if (coord > hi) break;
      ctx.beginPath();
      if (vertical) {
        const x = toX(coord);
        ctx.moveTo(x, top);
        ctx.lineTo(x, bottom);
        ctx.textAlign = "center";
        ctx.fillText(label(coord), x, bottom + 17);
      } else {
        const y = toY(coord);
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.textAlign = "right";
        ctx.fillText(label(coord), left - 7, y + 4);
      }
      ctx.stroke();
    }
  };
  drawAxis(midX + (left - cx) / scale, midX + (right - cx) / scale, true);
  drawAxis(midY - (bottom - cy) / scale, midY - (top - cy) / scale, false);
  ctx.fillStyle = "#3c5143";
  ctx.textAlign = "left";
  ctx.fillText(plane[1] + " (mm)", 2, 13);
  ctx.textAlign = "right";
  ctx.fillText(plane[0] + " (mm)", width - 2, height - 2);
  for (let arm = 0; arm < 2; arm++) {
    ctx.strokeStyle = colors[arm];
    ctx.lineWidth = arm ? 2 : 2.8;
    ctx.setLineDash(arm ? [6, 4] : []);
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const at = i * 6 + arm * 3,
        j = i * 4 + arm * 2,
        px = toX(path.xyz[at + u] * 1000),
        py = toY(path.xyz[at + v] * 1000);
      pixels[j] = px;
      pixels[j + 1] = py;
      if (!path.links[i]) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = colors[arm];
    for (let i = 0; i < count; i++)
      if (i === count - 1 || (!path.links[i] && !path.links[i + 1])) {
        const j = i * 4 + arm * 2;
        ctx.beginPath();
        ctx.arc(pixels[j], pixels[j + 1], 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
  }
  return pixels;
}
export function createPathView(seek) {
  const view = document.createElement("details");
  view.className = "trajectory";
  view.hidden = true;
  view.innerHTML =
    "<summary>" +
    t("末端轨迹叠加", "Tool-tip path overlay") +
    '</summary><div class="trajectory-inner"><div class="chart-head"><label>' +
    t("投影平面 ", "Plane ") +
    '<select id="path-plane"><option>XZ</option><option>XY</option><option>YZ</option></select></label><span><i class="swatch"></i>A <i class="dash"></i>B</span></div><div class="canvas-wrap"><canvas id="path-plot"></canvas><i class="pose-dot a" hidden></i><i class="pose-dot b" hidden></i></div><p class="path-caption"></p></div>';
  $("quality-note").before(view);
  const canvas = $("path-plot"),
    select = $("path-plane"),
    dots = [...view.querySelectorAll(".pose-dot")],
    caption = view.querySelector(".path-caption");
  canvas.setAttribute(
    "aria-label",
    t(
      "两条末端轨迹在所选平面上的投影。用同步回放可逐点查看。",
      "Projected tool-tip paths. Use synchronized replay to step through samples.",
    ),
  );
  let data = null,
    pixels = null,
    current = 0;
  function cursor(time) {
    current = time;
    if (!data || !pixels || !view.open) return;
    const times = data.time,
      j = lowerBound(times, time - 1e-9);
    const exact = j < times.length && Math.abs(times[j] - time) < 1e-8;
    const valid = exact || (j > 0 && j < times.length && data.links[j]);
    const i = exact ? j : j - 1,
      ratio = valid && !exact ? (time - times[i]) / (times[j] - times[i]) : 0;
    dots.forEach((dot, side) => {
      dot.hidden = !valid;
      if (!valid) return;
      const p = i * 4 + side * 2,
        q = j * 4 + side * 2;
      dot.style.left = pixels[p] + ratio * (pixels[q] - pixels[p]) + "px";
      dot.style.top =
        pixels[p + 1] + ratio * (pixels[q + 1] - pixels[p + 1]) + "px";
    });
  }
  function paint() {
    if (!view.open || view.hidden || !data) return;
    const rect = canvas.getBoundingClientRect();
    pixels = drawPaths(
      canvas,
      data,
      select.value,
      rect.width,
      rect.height,
      Math.min(devicePixelRatio || 1, 2),
    );
    cursor(current);
  }
  view.ontoggle = paint;
  select.onchange = paint;
  if (window.ResizeObserver) new ResizeObserver(paint).observe(canvas);
  else window.addEventListener("resize", paint);
  canvas.onclick = (e) => {
    if (!pixels || !data) return;
    const rect = canvas.getBoundingClientRect(),
      x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    let best = -1,
      distance = 24 ** 2;
    for (let i = 0; i < data.time.length; i++)
      for (let s = 0; s < 2; s++) {
        const j = 4 * i + 2 * s,
          d = (pixels[j] - x) ** 2 + (pixels[j + 1] - y) ** 2;
        if (
          d < distance - 1e-8 ||
          (Math.abs(d - distance) < 1e-8 &&
            best >= 0 &&
            Math.abs(data.time[i] - current) <
              Math.abs(data.time[best] - current))
        ) {
          best = i;
          distance = d;
        }
      }
    if (best >= 0) seek(data.time[best]);
  };
  return {
    cursor,
    set(r, autoOpen) {
      data = r?.path || null;
      pixels = null;
      view.hidden = !data;
      if (!data) return;
      caption.textContent =
        t(
          "点击路径上的点可定位回放。",
          "Click a point on a path to seek the recordings.",
        ) +
        (data.time.length < r.valid
          ? t(
              " 大轨迹显示抽样点，指标使用全部有效数据。",
              " Large paths are sampled for display. Metrics use all valid data.",
            )
          : "");
      if (autoOpen) view.open = true;
      paint();
    },
    plane: () => (view.open && data ? select.value : null),
  };
}
