import { parseCSV, parseMira, fail } from "./telemetry.js";

const MiB = 1024 * 1024;
const trackLimit = 64 * MiB,
  videoLimit = 512 * MiB;
const basename = (name) => name.split(/[\\/]/).at(-1);
const isTrack = (name) => /\.(csv|tsv|jsonl)$/i.test(name);
const isVideo = (name) => /\.(mp4|webm|m4v|mov)$/i.test(name);
const isManifest = (name) => name.toLowerCase() === "manifest.json";
function checkSize(size, limit, label) {
  if (size > limit)
    fail(
      label + " 超过 " + limit / MiB + " MiB，请截取较短的录制。",
      label + " exceeds " + limit / MiB + " MiB. Import a shorter excerpt.",
    );
}
function unique(entries, test, label) {
  const matches = entries.filter((e) => test(e.name));
  if (matches.length > 1)
    fail(
      "一次只导入一段录制。找到多个 " + label + "。",
      "Select one recording at a time. Multiple " +
        label +
        " files were found.",
    );
  return matches[0];
}
function videoType(name) {
  if (/\.webm$/i.test(name)) return "video/webm";
  if (/\.mov$/i.test(name)) return "video/quicktime";
  return "video/mp4";
}
async function openEntries(entries, { mapping, name, source }) {
  const manifest = unique(entries, isManifest, "manifest");
  let meta = {};
  if (manifest) {
    checkSize(manifest.size, MiB, "manifest.json");
    try {
      meta = JSON.parse(await (await manifest.read("application/json")).text());
    } catch {
      fail(
        "无法读取 manifest.json，请检查文件。",
        "Unable to read manifest.json. Check the file.",
      );
    }
    if (!meta || Array.isArray(meta) || typeof meta !== "object")
      fail("清单需要是 JSON 对象。", "The manifest must be a JSON object.");
  }
  const trajectory = unique(entries, isTrack, "CSV / JSONL");
  const video = unique(entries, isVideo, "video");
  if (!trajectory && !video)
    fail("请选择轨迹文件或一段视频。", "Choose a trajectory or a video.");
  if (trajectory) checkSize(trajectory.size, trackLimit, trajectory.name);
  if (video) checkSize(video.size, videoLimit, video.name);
  const mira = trajectory && /\.jsonl$/i.test(trajectory.name);
  if (meta.schema && trajectory && !mira)
    fail(
      "MIRA 清单需与对应的 JSONL 一起导入。",
      "Pair a MIRA manifest with its matching JSONL trajectory.",
    );
  if (meta.video?.file && video && basename(meta.video.file) !== video.name)
    fail(
      "视频文件名与清单不一致。",
      "The video filename does not match the manifest.",
    );
  for (const item of [trajectory, video].filter(Boolean)) {
    if (
      meta.file_bytes?.[item.name] != null &&
      meta.file_bytes[item.name] !== item.size
    )
      fail(
        item.name + " 的大小与清单不符。",
        "File size does not match the manifest for " + item.name + ".",
      );
  }
  let run = null;
  if (trajectory) {
    const text = await (await trajectory.read("text/plain")).text();
    run = mira ? parseMira(text, meta) : parseCSV(text, mapping);
  }
  const blob = video ? await video.read(videoType(video.name)) : null;
  const primary = trajectory || video;
  return {
    run,
    blob,
    info: {
      name:
        name?.trim().slice(0, 120) ||
        meta.case_id ||
        primary.name.replace(/\.[^.]+$/, ""),
      source: [
        source || primary.name,
        trajectory && video && !source ? video.name : "",
      ]
        .filter(Boolean)
        .join(" + "),
      format: mira
        ? meta.schema || "MIRA JSONL"
        : trajectory
          ? /\.tsv$/i.test(trajectory.name)
            ? "TSV"
            : "CSV"
          : video.name.split(".").at(-1).toUpperCase(),
      videoName: video?.name || "",
      missingVideo: !!meta.video?.file && !video,
      interrupted: meta.status === "interrupted",
      frame: typeof meta.frame === "string" ? meta.frame : "",
      jointNames: meta.joint_names || {},
      caseId: typeof meta.case_id === "string" ? meta.case_id : "",
    },
  };
}
export async function importFiles(files, options = {}) {
  const archives = files.filter((f) => /\.zip$/i.test(f.name));
  if (!archives.length)
    return openEntries(
      files.map((f) => ({
        name: f.name,
        size: f.size,
        read: async (type) => f.slice(0, f.size, type),
      })),
      options,
    );
  if (files.length !== 1)
    fail("ZIP 单独导入即可。", "Select the ZIP by itself.");
  const file = archives[0];
  checkSize(file.size, 576 * MiB, file.name);
  const { ZipReader, BlobReader, BlobWriter } = await import(
    "@zip.js/zip.js/lib/zip.js"
  );
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    const entries = [];
    for await (const e of reader.getEntriesGenerator()) {
      if (
        e.directory ||
        e.filename.startsWith("__MACOSX/") ||
        basename(e.filename).startsWith(".")
      )
        continue;
      const name = basename(e.filename);
      if (!isManifest(name) && !isTrack(name) && !isVideo(name)) continue;
      if (e.encrypted)
        fail(
          "请先解密 ZIP 后再导入。",
          "Extract the encrypted ZIP before import.",
        );
      if (entries.length > 12)
        fail("请每次只选一段录制。", "Choose one recording per import.");
      const limit = isTrack(name)
        ? trackLimit
        : isVideo(name)
          ? videoLimit
          : MiB;
      checkSize(e.uncompressedSize, limit, name);
      entries.push({
        name,
        size: e.uncompressedSize,
        read: (type) =>
          e.getData(new BlobWriter(type), {
            useWebWorkers: false,
            checkSignature: true,
            onprogress: (bytes) =>
              checkSize(bytes, Math.min(limit, e.uncompressedSize), name),
          }),
      });
    }
    return await openEntries(entries, { ...options, source: file.name });
  } catch (error) {
    if (String(error.message).includes("\n")) throw error;
    fail(
      "无法完整读取这个 ZIP。请重新保存录制，或导入已解压的文件。",
      "This ZIP could not be read completely. Save it again or select its extracted files.",
    );
  } finally {
    await reader.close();
  }
}
