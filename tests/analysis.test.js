import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseCSV, parseMira, autoMap } from "../src/telemetry.js";
import { compare } from "../src/analysis.js";
import { importFiles } from "../src/import.js";
const run = (rows) =>
  parseCSV(
    "t_s,right_x_mm,right_y_mm,right_z_mm,event\n" +
      rows.map(([t, x, e = ""]) => [t, x, 0, 0, e].join(",")).join("\n"),
  );
const cfg = { key: "rightTip", anchorA: 0, anchorB: 0, limit: 1 };
const near = (a, b, tol = 1e-7) =>
  assert.ok(Math.abs(a - b) < tol, a + " ≠ " + b);
test("decimal threshold equality is inclusive", () => {
  const a = parseCSV("t_s,right_jaw\n0,0.5\n1,0.5");
  const b = parseCSV("t_s,right_jaw\n0,0.6\n1,0.6");
  assert.equal(compare(a, b, { ...cfg, key: "rightJaw", limit: 10 }).first, 0);
});
test("spatial preview preserves paired coordinates and discontinuities", () => {
  const a = run([
    [0, 0],
    [1, 2],
    [2, ""],
    [3, 5],
    [4, 4],
  ]);
  const b = run([
    [0, 1],
    [1, 4],
    [2, 1],
    [3, 2],
    [4, 3],
  ]);
  const { path } = compare(a, b, cfg);
  assert.deepEqual([...path.time], [0, 1, 3, 4]);
  assert.deepEqual([...path.links], [0, 1, 0, 1]);
  near(path.xyz[6], 0.002);
  near(path.xyz[9], 0.004);
});
test("interpolates different sample rates and integrates in time", () => {
  const a = run([
      [0, 0],
      [1, 0],
      [3, 0],
    ]),
    b = run([
      [0, 0],
      [0.5, 1],
      [2, 4],
      [3, 6],
    ]);
  const r = compare(a, b, cfg);
  assert.deepEqual([...r.times], [0, 0.5, 1, 2, 3]);
  near(r.mean, 3);
  near(r.values[r.peak], 6);
  near(r.times[r.first], 0.5);
  near(r.coverage, 3);
});
test("an off-sample anchor aligns a known 3D separation across different units and recording lengths", () => {
  // After alignment, B − A is (3,4,12) mm times (t+1). Its norm is 13(t+1).
  const a = parseCSV(
    "t_s,right_x_m,right_y_m,right_z_m\n10,0,0,0\n11,0,0,0\n12,0,0,0\n13,0,0,0",
  );
  const b = parseCSV(
    "t_ms,right_x_mm,right_y_mm,right_z_mm\n200,1.5,2,6\n700,3,4,12\n1700,6,8,24\n2200,7.5,10,30",
  );
  const config = { ...cfg, anchorA: 1.25, anchorB: 0.5, limit: 24 };
  const r = compare(a, b, config);
  assert.deepEqual([...r.times], [-0.5, -0.25, 0, 0.75, 1, 1.5]);
  for (let i = 0; i < r.times.length; i++)
    near(r.values[i], 13 * (1 + r.times[i]));
  near(r.mean, 19.5);
  near(r.coverage, 2);
  near(r.times[r.first], 1);
  near(r.values[r.peak], 32.5);
  const raised = compare(a, b, { ...config, limit: 40 });
  assert.equal(raised.first, -1);
  near(raised.mean, r.mean);
  near(raised.values[raised.peak], r.values[r.peak]);
});
test("aligns event clocks with separate start times; no extrapolation", () => {
  const a = run([
      [10, 2],
      [11, 2, "pick"],
      [12, 2],
    ]),
    b = run([
      [102, 2],
      [104, 2, "pick"],
      [105, 2],
    ]);
  const r = compare(a, b, { ...cfg, anchorA: 1, anchorB: 2 });
  assert.equal(r.start, -1);
  assert.equal(r.end, 1);
  near(r.mean, 0);
  assert.equal(r.first, -1);
  assert.throws(
    () => compare(a, b, { ...cfg, anchorA: 0, anchorB: 3 }),
    /overlapping/,
  );
});
test("never integrates across a sampling gap or a missing coordinate", () => {
  const a = run([
    [0, 0],
    [1, 0],
    [2, ""],
    [3, 0],
    [9, 0],
    [10, 0],
    [11, 0],
  ]);
  const b = run([
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 1],
    [7, 1],
    [8, 1],
    [9, 1],
    [10, 1],
    [11, 1],
  ]);
  const r = compare(a, b, cfg);
  near(r.coverage, 3);
  assert.equal(r.connected[[...r.times].indexOf(9)], 0);
  assert.ok(Number.isNaN(r.values[[...r.times].indexOf(2)]));
  assert.ok(Number.isNaN(r.values[[...r.times].indexOf(8)]));
});
test("respects csv quoting, BOM, custom unit mappings and repeated events", () => {
  const m = autoMap(["clock", "x", "y", "z", "label"]);
  Object.assign(m, {
    time: "clock",
    timeUnit: "ms",
    rightTip: ["x", "y", "z"],
    rightUnit: "mm",
    event: "label",
  });
  const a = parseCSV(
    '\uFEFFclock;x;y;z;label\r\n100;1;2;3;"pick, left"\r\n200;2;2;3;"pick, left"',
    m,
  );
  near(a.duration, 0.1);
  near(a.series.rightTip[0], 0.001);
  assert.equal(a.events.length, 2);
  assert.equal(a.events[0].name, "pick, left");
});
test("rejects ambiguous or invalid input without manufacturing values", () => {
  for (const body of [
    "t_s,right_jaw\n0,0\n0,1",
    "t_s,right_jaw\n0,foo\n1,0",
    "t_s,right_jaw\n0,0\n1,2",
    "t_s,right_jaw\n,0\n1,0",
    "t_s,x_m,y_m\n0,1,1\n1,2,2",
    "t_s,right_jaw,right_jaw\n0,0,0\n1,0,0",
  ])
    assert.throws(() => parseCSV(body));
});
test("MIRA v1/v2 use position, jaw and joint units and skip known lost slots", () => {
  const row = (t, slot, grasp) =>
    JSON.stringify({
      t_ms: t,
      slot,
      grasp,
      left: { q_rad: [0.4], tip_m: [1, 2, 3], jaw_open: 0.5 },
    });
  const rows = [
    row(0, 0, null),
    row(100, 1, "attached"),
    row(300, 3, "attached"),
  ].join("\n");
  for (const schema of ["mira.episode.v1", "mira.episode.v2"]) {
    const a = parseMira(rows, { schema, samples: 3 });
    assert.equal(a.gaps, 1);
    assert.equal(a.events[0].name, "grasp");
    const b = parseMira(
      rows
        .replaceAll("0.4", "0.5")
        .replaceAll('"jaw_open":0.5', '"jaw_open":0.6'),
    );
    const j = compare(a, b, { ...cfg, key: "leftQ0" }),
      g = compare(a, b, { ...cfg, key: "leftJaw" });
    near(j.mean, (0.1 * 180) / Math.PI);
    near(g.mean, 10);
    near(j.coverage, 0.1);
  }
  assert.throws(() => parseMira(rows, { samples: 4 }));
  assert.throws(() => parseMira(rows, { status: "recording" }));
});
test("isolated paired points yield a peak but no time-weighted mean", () => {
  const r = compare(
    run([
      [0, 0],
      [1, ""],
      [2, 0],
    ]),
    run([
      [0, 4],
      [1, 4],
      [2, 4],
    ]),
    cfg,
  );
  assert.equal(r.coverage, 0);
  assert.equal(r.mean, null);
  near(r.values[r.peak], 4);
});
test("the bundled handoff matches its published timing and measured peak", () => {
  const read = (s) =>
    parseCSV(
      readFileSync(
        new URL("../public/examples/" + s + ".csv", import.meta.url),
        "utf8",
      ),
    );
  const a = read("a"),
    b = read("b");
  assert.equal(a.count, 253);
  assert.equal(b.count, 307);
  const r = compare(a, b, { ...cfg, anchorA: 5.5, anchorB: 6.25, limit: 10 });
  near(r.mean, 19.79543, 0.0001);
  near(r.values[r.peak], 65.07967, 0.0001);
  near(r.times[r.first], 0.708333333);
  near(r.times[r.peak], 1.958333333);
});
test("imports standard deflated ZIP, even inside a folder", async () => {
  const { ZipWriter, BlobWriter, TextReader } = await import(
    "@zip.js/zip.js/lib/zip.js"
  );
  const writer = new ZipWriter(new BlobWriter("application/zip"), {
    useWebWorkers: false,
  });
  await writer.add(
    "run/manifest.json",
    new TextReader(JSON.stringify({ schema: "mira.episode.v1", samples: 2 })),
  );
  await writer.add(
    "run/trajectory.jsonl",
    new TextReader(
      '{"t_ms":0,"left":{"jaw_open":0}}\n{"t_ms":50,"left":{"jaw_open":1}}',
    ),
  );
  const file = new File([await writer.close()], "run.zip");
  const { run, info } = await importFiles([file]);
  assert.equal(run.count, 2);
  assert.equal(info.format, "mira.episode.v1");
  await assert.rejects(
    () => importFiles([file, new File(["a"], "a.csv")]),
    /ZIP/,
  );
});
