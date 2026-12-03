import { importFiles } from "./import.js";
import { compare } from "./analysis.js";
const runs = new Map();
self.onmessage = async ({ data: { id, type, payload } }) => {
  try {
    let output = null,
      transfer = [];
    if (type === "import") {
      const { run, info, blob } = await importFiles(
        payload.files,
        payload.options,
      );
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
