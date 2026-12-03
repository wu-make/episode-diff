import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { openDataset, readEpisode } from "../src/lerobot.js";
import { compare } from "../src/analysis.js";

const root = new URL("./fixtures/lerobot-v3/", import.meta.url);
const files = [];
for (const path of await readdir(root, {
  recursive: true,
  withFileTypes: true,
})) {
  if (!path.isFile()) continue;
  const absolute = path.parentPath + "/" + path.name;
  const relative = absolute.replaceAll("\\", "/").split("/lerobot-v3/").at(-1);
  files.push({
    path: "fixture/" + relative,
    file: new Blob([await readFile(absolute)]),
  });
}
const task = "Pick the block",
  feature = "observation.state",
  camera = "observation.images.top";
test("LeRobot v3 uses global row ranges, original components and per-camera offsets", async () => {
  const ds = await openDataset(files);
  assert.deepEqual(
    ds.summary.episodes.map((e) => [e.id, e.tasks]),
    [
      [0, ["Calibration"]],
      [1, [task]],
      [2, [task]],
    ],
  );
  const a = await readEpisode(ds, { episode: 1, task, feature, camera });
  const b = await readEpisode(ds, { episode: 2, task, feature, camera });
  assert.deepEqual([...a.run.series.lr_0], [10, 11, 12, 13]);
  assert.equal(b.run.signals.lr_0.label, "observation.state[0] · shoulder");
  const score = compare(a.run, b.run, {
    key: "lr_0",
    anchorA: 0,
    anchorB: 0,
    limit: 10,
  });
  assert.deepEqual([...score.values], [10, 10, 10, 10]);
  assert.equal(score.unit, "native");
  assert.equal(score.mean, 10);
  assert.equal(score.coverage, 0.75);
  assert.deepEqual(b.info.videoWindow, { start: 2, end: 3 });
  const wrist = await readEpisode(ds, {
    episode: 2,
    task,
    feature: "action",
    camera: "observation.images.wrist",
  });
  assert.deepEqual(wrist.info.videoWindow, { start: 1, end: 2 });
  assert.deepEqual([...wrist.run.series.lr_0], [4, 5, 6, 7]);
  await assert.rejects(
    readEpisode(ds, { episode: 0, task, feature }),
    /selected task/,
  );
});
test("a partial LeRobot download supports either camera or telemetry and rejects invalid replacements", async () => {
  const video = await openDataset(
    files.filter((f) => !f.path.includes("/data/")),
  );
  assert.equal(video.summary.episodes[1].data, false);
  const only = await readEpisode(video, { episode: 1, task, camera });
  assert.equal(only.run, null);
  assert.ok(only.blob.size > 0);
  await assert.rejects(
    readEpisode(video, { episode: 1, task, feature }),
    /Missing data shard/,
  );
  const numeric = await openDataset(
    files.filter((f) => !f.path.includes("/videos/")),
  );
  assert.deepEqual(numeric.summary.episodes[2].cameras, []);
  assert.equal(
    (await readEpisode(numeric, { episode: 2, task, feature })).blob,
    null,
  );
  await assert.rejects(
    readEpisode(numeric, { episode: 2, task, feature, camera }),
    /available numeric feature or camera/,
  );
  await assert.rejects(
    openDataset([
      {
        path: "meta/info.json",
        file: new Blob(['{"codebase_version":"v2.1"}']),
      },
    ]),
    /requires a LeRobot v3/,
  );
});
