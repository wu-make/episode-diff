import { importFiles } from "./import.js";
import { compare } from "./analysis.js";
const runs = new Map();
const datasets = new Map();
self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    let output = null,
      transfer = [];
    if (type === "dataset-open") {
      const { openDataset } = await import("./lerobot.js");
      const dataset = await openDataset(payload.entries);
      datasets.set(id, dataset);
      output = { ...dataset.summary, id };
    } else if (type === "dataset-close") {
      datasets.delete(payload.id);
    } else if (type === "import" || type === "dataset-read") {
      const { run, info, blob } =
        type === "import"
          ? await importFiles(payload.files, payload.options)
          : await (
              await import("./lerobot.js")
            ).readEpisode(datasets.get(payload.dataset), payload);
      if (run) runs.set(id, run);
      output = {
        ...info,
        id,
        blob,
        channels: Object.keys(run?.series || {}),
        events: run?.events || [],
        times: run?.times || [],
        duration: run?.duration ?? 0,
        count: run?.count ?? 0,
        gaps: run?.gaps ?? 0,
        origin: run?.origin ?? 0,
      };
    } else if (type === "compare") {
      output = compare(
        runs.get(payload.a),
        runs.get(payload.b),
        payload.config,
      );
      output.signal = runs.get(payload.a).signals?.[payload.config.key];
      transfer = [
        output.times.buffer,
        output.values.buffer,
        output.connected.buffer,
      ];
      if (output.path)
        transfer.push(
          output.path.time.buffer,
          output.path.xyz.buffer,
          output.path.links.buffer,
        );
    } else if (type === "forget") runs.delete(payload.id);
    self.postMessage({ id, output }, transfer);
  } catch (error) {
    self.postMessage({ id, error: String(error.message || error) });
  }
};
