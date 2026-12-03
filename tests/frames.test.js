import test from "node:test";
import assert from "node:assert/strict";
import {
  frameLayout,
  frameTimes,
  pixelDifference,
  frameSummary,
  MAX_FRAME_PAIRS,
} from "../src/frame-math.js";
import { importFiles } from "../src/import.js";

test("video import carries the original bytes without inventing trajectory samples", async () => {
  const file = new File(["video bytes"], "trial.mp4", { type: "video/mp4" });
  const { run, blob, info } = await importFiles([file]);
  assert.equal(run, null);
  assert.equal(await blob.text(), "video bytes");
  assert.equal(info.name, "trial");
  assert.equal(info.source, "trial.mp4");
  await assert.rejects(
    importFiles([file, new File(["second"], "second.webm")]),
    /Multiple/,
  );
  const manifest = new File(
    [
      JSON.stringify({
        schema: "mira.episode.v2",
        case_id: "handoff",
        video: { file: "trial.mp4" },
      }),
    ],
    "manifest.json",
  );
  const partial = await importFiles([manifest, file]);
  assert.equal(partial.run, null);
  assert.equal(partial.info.name, "handoff");
  assert.equal(partial.info.format, "MP4");
  await assert.rejects(
    importFiles([manifest, new File(["clip"], "other.mp4")]),
    /filename/,
  );
  await assert.rejects(
    importFiles([manifest, new File(["table"], "other.csv")]),
    /matching JSONL/,
  );
});

test("RGB mean absolute difference has known endpoints, symmetry and a pixel-local map", () => {
  const black = [0, 0, 0, 255, 0, 0, 0, 47];
  const half = [0, 0, 0, 0, 255, 255, 255, 255];
  assert.equal(pixelDifference(black, black).value, 0);
  assert.equal(pixelDifference(black, half).value, 50);
  assert.deepEqual([...pixelDifference(half, black).map], [0, 255]);
  assert.equal(pixelDifference([0, 0, 0, 0], [255, 255, 255, 0]).value, 100);
  assert.ok(
    Math.abs(
      pixelDifference([255, 0, 0, 255], [0, 0, 0, 255]).value - 100 / 3,
    ) < 1e-10,
  );
  assert.throws(() => pixelDifference(black, [1, 2, 3, 4]));
});

test("centre crops preserve aspect and long clips retain exact anchors and bounded storage", () => {
  const a = { width: 64, height: 48 },
    b = { width: 128, height: 72 };
  const { width, height, crops } = frameLayout(a, b);
  assert.deepEqual([width, height], [64, 48]);
  assert.deepEqual(
    crops.map((c) => [c.x, c.width, c.height]),
    [
      [0, 64, 48],
      [16, 96, 72],
    ],
  );
  assert.deepEqual(frameLayout(b, a).crops, crops.toReversed());
  const times = frameTimes(-73.2, 3600, 12);
  assert.ok(times.length <= MAX_FRAME_PAIRS);
  assert.equal(times[0], -73.2);
  assert.equal(times.at(-1), 3600);
  assert.ok(times.includes(0));
  assert.ok(times.every((v, i) => !i || times[i - 1] < v));
  assert.deepEqual([...frameTimes(0, 0.007, 1)], [0, 0.007]);
  assert.throws(() => frameTimes(0, 0, 4));
});

test("frame summaries weight irregular intervals by time and mark the first sample at threshold", () => {
  const r = frameSummary([-2, -0.5, 0, 2], [0, 20, 50, 50], 20);
  assert.equal(r.mean, (15 + 17.5 + 100) / 4);
  assert.equal(r.first, 1);
  assert.equal(r.peak, 2);
  assert.equal(r.coverage, 4);
  assert.deepEqual([...r.connected], [0, 1, 1, 1]);
});
