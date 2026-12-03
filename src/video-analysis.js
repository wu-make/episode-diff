import {
  frameLayout,
  frameTimes,
  pixelDifference,
  frameSummary,
} from "./frame-math.js";
import { t } from "./ui.js";

function waitForMedia(video, ready, action, signal) {
  return new Promise((resolve, reject) => {
    const events = [
      "loadedmetadata",
      "durationchange",
      "loadeddata",
      "canplay",
      "seeked",
      "timeupdate",
      "error",
    ];
    const done = (error) => {
      clearTimeout(timer);
      clearInterval(poll);
      for (const name of events) video.removeEventListener(name, check);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => done(new DOMException("Cancelled", "AbortError"));
    const check = () => {
      if (video.error)
        done(
          new Error(
            t(
              "浏览器无法解码这个视频。可换成 H.264 MP4 或 VP8 WebM。",
              "The browser could not decode this video. Try H.264 MP4 or VP8 WebM.",
            ),
          ),
        );
      else if (ready()) done();
    };
    const timer = setTimeout(
      () =>
        done(
          new Error(
            t(
              "读取画面超时，请检查视频是否能在本机正常播放。",
              "Timed out reading a frame. Check that the video plays on this device.",
            ),
          ),
        ),
      15000,
    );
    // Some paused media backends update readiness after their last seek event.
    const poll = setInterval(check, 100);
    for (const name of events) video.addEventListener(name, check);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) return abort();
    try {
      action();
      check();
    } catch (error) {
      done(error);
    }
  });
}
function closeVideo(video) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}
async function readVideo(src, signal) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  try {
    await waitForMedia(
      video,
      () => video.readyState >= 1,
      () => {
        video.src = src;
        video.load();
      },
      signal,
    );
    if (!video.videoWidth || !video.videoHeight)
      throw new Error(
        t(
          "这个文件没有可读取的视频轨。",
          "This file has no readable video track.",
        ),
      );
    if (!Number.isFinite(video.duration)) {
      // Some MediaRecorder WebM files omit the duration in their header.
      await waitForMedia(
        video,
        () => Number.isFinite(video.duration) && video.duration > 0,
        () => {
          video.currentTime = 1e10;
        },
        signal,
      );
    }
    if (!(video.duration > 0))
      throw new Error(
        t(
          "视频需要有明确的起止时间。",
          "The video must have a positive, finite duration.",
        ),
      );
    await seek(video, 0, signal);
    return video;
  } catch (error) {
    closeVideo(video);
    throw error;
  }
}
function seek(video, time, signal) {
  // At an exclusive end time, sample just inside the final displayed frame.
  const position = Math.max(
    0,
    Math.min(time, video.duration - Math.min(0.001, video.duration / 2)),
  );
  return waitForMedia(
    video,
    () => !video.seeking && video.readyState >= 2,
    () => {
      if (video.seeking || Math.abs(video.currentTime - position) > 1e-8)
        video.currentTime = position;
    },
    signal,
  );
}
export async function inspectVideo(blob) {
  const url = URL.createObjectURL(blob);
  let video;
  try {
    video = await readVideo(url);
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      duration: video.duration,
    };
  } finally {
    if (video) closeVideo(video);
    URL.revokeObjectURL(url);
  }
}
function canvasFor(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
function checkPixelAccess(video) {
  // A media backend may play video in a separate surface and leave the
  // canvas untouched. Two different backgrounds distinguish that from a real
  // black (or transparent) frame, which must give the same readback twice.
  const ctx = canvasFor(1, 1).getContext("2d", { willReadFrequently: true });
  ctx.globalCompositeOperation = "copy";
  const probe = (colour) => {
    ctx.fillStyle = colour;
    ctx.fillRect(0, 0, 1, 1);
    ctx.drawImage(video, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data;
  };
  const first = probe("#ff00ff"),
    second = probe("#00ff00");
  if (first.some((value, i) => value !== second[i]))
    throw new Error(
      t(
        "这个浏览器可以回放视频，但无法读取画面像素。请在支持本地视频取帧的浏览器中重新打开。",
        "This browser can play the video but cannot read its pixels. Open the workbench in a browser with local video frame access.",
      ),
    );
}
export function paintDifference(canvas, map, width, height) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d"),
    image = ctx.createImageData(width, height);
  for (let p = 0, i = 0; p < map.length; p++, i += 4) {
    image.data[i] = image.data[i + 1] = image.data[i + 2] = map[p];
    image.data[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}
export async function compareVideos(
  sources,
  { anchorA, anchorB, limit, rate },
  signal,
  progress,
) {
  const opened = [];
  try {
    // A second open can fail after the first decoder was acquired.
    for (const { src, alternative } of sources) {
      try {
        opened.push(await readVideo(src, signal));
      } catch (error) {
        if (!alternative || signal.aborted) throw error;
        opened.push(await readVideo(alternative, signal));
      }
    }
    const inputs = opened.map((v) => ({
      width: v.videoWidth,
      height: v.videoHeight,
      duration: v.duration,
    }));
    opened.forEach(checkPixelAccess);
    if (
      [anchorA, anchorB].some(
        (t, i) => !Number.isFinite(t) || t < 0 || t > inputs[i].duration,
      )
    )
      throw new Error(
        t("对齐时间超出了视频时长。", "An anchor lies outside its video."),
      );
    const start = Math.max(-anchorA, -anchorB) || 0;
    const end = Math.min(
      inputs[0].duration - anchorA,
      inputs[1].duration - anchorB,
    );
    if (end - start <= 1e-9)
      throw new Error(
        t(
          "这两个时刻没有留下可比较的视频时段。",
          "These anchors leave no overlapping video interval.",
        ),
      );
    const times = frameTimes(start, end, rate),
      values = new Float64Array(times.length);
    const layout = frameLayout(...inputs),
      { width, height, crops } = layout;
    const contexts = opened.map(() =>
      canvasFor(width, height).getContext("2d", {
        willReadFrequently: true,
        colorSpace: "srgb",
      }),
    );
    for (const ctx of contexts) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "low";
    }
    const peakImages = opened.map(() => canvasFor(width, height));
    const maps = [];
    let maximum = -1;
    for (let i = 0; i < times.length; i++) {
      await Promise.all(
        opened.map(async (video, side) => {
          const clipTime = times[i] + (side === 0 ? anchorA : anchorB);
          try {
            await seek(video, clipTime, signal);
          } catch (error) {
            if (signal.aborted) throw error;
            throw new Error(
              (side === 0 ? "A" : "B") +
                " · " +
                clipTime.toFixed(3) +
                " s — " +
                error.message,
            );
          }
        }),
      );
      if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
      const rgba = contexts.map((ctx, side) => {
        const c = crops[side];
        // Composite each frame on the same black background, including video
        // with alpha. Transparent regions must not retain the previous frame.
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(
          opened[side],
          c.x,
          c.y,
          c.width,
          c.height,
          0,
          0,
          width,
          height,
        );
        return ctx.getImageData(0, 0, width, height).data;
      });
      const { value, map } = pixelDifference(...rgba);
      values[i] = value;
      maps.push(map);
      if (value > maximum) {
        maximum = value;
        peakImages.forEach((canvas, side) =>
          canvas.getContext("2d").drawImage(contexts[side].canvas, 0, 0),
        );
      }
      progress(i + 1, times.length);
    }
    const summary = frameSummary(times, values, limit);
    const peakMap = canvasFor(width, height);
    paintDifference(peakMap, maps[summary.peak], width, height);
    peakImages.push(peakMap);
    return {
      ...summary,
      anchorA,
      anchorB,
      frames: { ...layout, inputs, rate, maps, peakImages },
    };
  } finally {
    for (const v of opened) closeVideo(v);
  }
}
