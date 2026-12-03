import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { ZipReader, BlobReader, TextWriter } from "@zip.js/zip.js/lib/zip.js";

async function open(page) {
  await page.goto("./");
  await expect(page.locator("#open-export")).toBeEnabled();
}
async function clip(page, name) {
  const mp4 = await page.evaluate(() =>
    document
      .createElement("video")
      .canPlayType('video/mp4; codecs="avc1.42E01E"'),
  );
  const ext = mp4 ? "mp4" : "webm";
  return {
    name: name + "." + ext,
    mimeType: "video/" + ext,
    buffer: await readFile(
      new URL("../fixtures/" + name + "." + ext, import.meta.url),
    ),
  };
}
const track = (name, rows) => ({
  name: name + ".csv",
  mimeType: "text/csv",
  buffer: Buffer.from(rows),
});
async function replace(page, side, files) {
  await page.locator("#replace-" + side).click();
  await page.locator("#file-input").setInputFiles(files);
  await page.locator("#use-run").click();
  await expect(page.locator("#import-dialog")).toBeHidden();
}
async function run(page) {
  await page.locator("#analyze").click();
  await expect(page.locator("#analyze")).toBeEnabled({ timeout: 25000 });
  await expect(
    page.locator("#open-export"),
    await page.locator("#settings-status").textContent(),
  ).toBeEnabled();
}
async function exported(page, format, note) {
  await page.locator("#open-export").click();
  await page.locator('input[value="' + format + '"]').check();
  if (note) await page.locator("#notes").fill(note);
  const saved = page.waitForEvent("download");
  await page.locator("#save").click();
  const file = await saved;
  expect(file.suggestedFilename()).toMatch(new RegExp("\\." + format + "$"));
  return readFile(await file.path());
}

test("two standalone videos reveal a known change in time and space, and all three reports reproduce it", async ({
  page,
  browserName,
}) => {
  test.skip(
    process.platform === "win32" && browserName === "webkit",
    "The Windows test port cannot load Blob video. This case runs on macOS WebKit in CI.",
  );
  await open(page);
  await replace(page, "a", await clip(page, "black"));
  await replace(page, "b", await clip(page, "right-half"));
  await expect(page.locator("#signal")).toHaveValue("frameRGB");
  await expect(page.locator("#signal option")).toHaveCount(1);
  await page.locator("#threshold").fill("40");
  await run(page);
  const peak = parseFloat(await page.locator("#metric-peak").textContent());
  await expect(page.locator("#metric-coverage")).toContainText("2.00");
  await expect(page.locator("#metric-first")).toContainText("1.000");
  await expect(page.locator("#quality-note")).toContainText("64 × 48");
  const sides = () =>
    page.locator("#frame-map").evaluate((c) => {
      const ctx = c.getContext("2d");
      return [
        ctx.getImageData(5, 20, 1, 1).data[0],
        ctx.getImageData(55, 20, 1, 1).data[0],
      ];
    });
  const [left, right] = await sides();
  expect(left).toBeLessThan(3);
  expect(right).toBeGreaterThan(251);
  await page.locator("#go-zero").click();
  expect(Math.max(...(await sides()))).toBeLessThan(3);
  await page.locator("#next").click();
  await expect(page.locator("#clock")).toHaveText("00:00.250");
  await page.locator("#go-peak").click();

  const csv = (await exported(page, "csv")).toString().trim().split(/\r?\n/);
  expect(csv[0]).toContain("frame_rgb_mae_percent");
  expect(csv).toHaveLength(10);
  const rows = csv.slice(1).map((r) => r.split(",").map(Number));
  for (const [i, [t, a, b, , threshold, w, h]] of rows.entries()) {
    expect([t, a, b, threshold, w, h]).toEqual([
      i / 4,
      i / 4,
      i / 4,
      40,
      64,
      48,
    ]);
  }
  const mean =
    rows
      .slice(1)
      .reduce(
        (n, row, i) => n + ((row[0] - rows[i][0]) * (row[3] + rows[i][3])) / 2,
        0,
      ) / 2;
  expect(
    parseFloat(await page.locator("#metric-mean").textContent()),
  ).toBeCloseTo(mean, 2);
  const html = (await exported(page, "html", "半幅变白")).toString();
  expect(html).toContain("半幅变白");
  expect(html).toContain("8 位 sRGB");
  expect(html).toContain("x=16.00");
  expect(html).not.toContain("线性插值");
  const figure = html.match(/src="(data:image\/png;base64,[^"]+)"/)[1];
  const swatches = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return [170, 330, 620, 800, 1020, 1340].map((x) =>
      [...ctx.getImageData(x, 460, 1, 1).data].slice(0, 3),
    );
  }, figure);
  const [aLeft, aRight, bLeft, bRight, mapLeft, mapRight] = swatches;
  expect(Math.max(...aLeft, ...aRight, ...bLeft, ...mapLeft)).toBeLessThan(3);
  expect(Math.min(...bRight, ...mapRight)).toBeGreaterThan(250);
  // Limited-range YUV decoders can produce 253 or 255 for the white field.
  // Recompute the score from the two actual RGB plateaus in the exported source frames.
  const rgbError = (a, b) =>
    (a.reduce((total, v, i) => total + Math.abs(v - b[i]), 0) * 100) /
    (3 * 255);
  const baseline = rgbError(aLeft, bLeft);
  const halfChanged = (baseline + rgbError(aRight, bRight)) / 2;
  expect(peak).toBeCloseTo(halfChanged, 2);
  for (const [i, row] of rows.entries())
    expect(row[3]).toBeCloseTo(i < 4 ? baseline : halfChanged, 2);
  const docx = await exported(page, "docx", "半幅变白");
  const zip = new ZipReader(new BlobReader(new Blob([docx])), {
    useWebWorkers: false,
  });
  try {
    const entries = await zip.getEntries();
    const xml = await entries
      .find((e) => e.filename === "word/document.xml")
      .getData(new TextWriter());
    expect(xml).toContain("8 位 sRGB");
    expect(xml).toContain("x=16.00");
    expect(xml).toContain("半幅变白");
    expect(entries.some((e) => /^word\/media\/.+\.png$/.test(e.filename))).toBe(
      true,
    );
  } finally {
    await zip.close();
  }
  await replace(page, "a", await clip(page, "right-half"));
  await run(page);
  await expect(page.locator("#metric-mean")).toContainText("0.00");
  await expect(page.locator("#metric-peak")).toContainText("0.00");
  await expect(page.locator("#go-first")).toBeDisabled();
});

test("two trajectories without cameras produce a 13 mm path report and aligned CSV", async ({
  page,
}) => {
  await open(page);
  const csv = "t_s,right_x_mm,right_y_mm,right_z_mm,event\n";
  await replace(
    page,
    "a",
    track("direct", csv + "0,0,0,0,\n1,0,0,0,pick\n2,0,0,0,"),
  );
  await replace(
    page,
    "b",
    track("offset", csv + "0,3,4,12,\n1,3,4,12,pick\n2,3,4,12,"),
  );
  await page.locator("#anchor").selectOption({ label: "pick" });
  await run(page);
  await expect(page.locator("#metric-mean")).toContainText("13.00");
  await expect(page.locator("details.trajectory")).toHaveAttribute("open", "");
  await expect(page.locator("#frame-panel")).toBeHidden();
  const report = (await exported(page, "html", "路径复核")).toString();
  expect(report).toContain("三维欧氏距离");
  expect(report).toContain("XZ");
  const rows = (await exported(page, "csv")).toString().trim().split(/\r?\n/);
  expect(rows.slice(1).map((r) => Number(r.split(",")[5]))).toEqual([
    13, 13, 13,
  ]);
});

test("mixed recordings use the correct clocks and cannot produce a cross-modal score", async ({
  page,
  browserName,
}) => {
  test.skip(
    process.platform === "win32" && browserName === "webkit",
    "The Windows test port cannot load Blob video. This case runs on macOS WebKit in CI.",
  );
  await open(page);
  const a = await clip(page, "black"),
    b = await clip(page, "right-half");
  const csv = track("jaw", "t_s,right_jaw\n25,0.25\n26,0.25");
  await replace(page, "a", csv);
  await replace(page, "b", b);
  await expect(page.locator("#analyze")).toBeDisabled();
  await expect(page.locator("#settings-status")).toContainText(
    "同一项轨迹数据",
  );
  await replace(page, "a", [a, csv]);
  await expect(page.locator("#signal")).toHaveValue("frameRGB");
  await replace(page, "b", [b, csv]);
  await page.locator("#signal").selectOption("rightJaw");
  await run(page);
  await expect(page.locator("#metric-coverage")).toContainText("1.00");
  await page.locator("#signal").selectOption("frameRGB");
  await page.locator("#anchor").selectOption("manual");
  await page.locator("#manual-a").fill("0.25");
  await page.locator("#manual-b").fill("0.75");
  await run(page);
  await expect(page.locator("#metric-coverage")).toContainText("1.50");
  const rows = (await exported(page, "csv")).toString().trim().split(/\r?\n/);
  for (const row of rows.slice(1)) {
    const [time, ta, tb] = row.split(",").map(Number);
    expect(ta - time).toBeCloseTo(0.25, 8);
    expect(tb - time).toBeCloseTo(0.75, 8);
  }
});

test("a playback-only media backend cannot export a spurious perfect match", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
      if (source instanceof HTMLVideoElement) return;
      return draw.call(this, source, ...rest);
    };
  });
  await open(page);
  await page.locator("#signal").selectOption("frameRGB");
  await page.locator("#analyze").click();
  await expect(page.locator("#result-empty")).toContainText(
    "无法读取画面像素",
    { timeout: 20000 },
  );
  await expect(page.locator("#open-export")).toBeDisabled();
});

test("cancelled sampling and a broken standalone clip preserve usable runs", async ({
  page,
}) => {
  await open(page);
  await page.locator("#signal").selectOption("frameRGB");
  await page.locator("#frame-rate").selectOption("12");
  await page.locator("#analyze").click();
  await page.locator("#cancel-frames").click();
  await expect(page.locator("#settings-status")).toContainText("已取消");
  await expect(page.locator("#open-export")).toBeDisabled();
  const name = await page.locator("#name-a").textContent();
  await page.locator("#replace-a").click();
  await page.locator("#file-input").setInputFiles({
    name: "bad.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("bad"),
  });
  await page.locator("#use-run").click();
  await expect(page.locator("#import-dialog-error")).not.toBeEmpty({
    timeout: 20000,
  });
  await page.keyboard.press("Escape");
  await expect(page.locator("#name-a")).toHaveText(name);
  await page.locator("#signal").selectOption("rightTip");
  await run(page);
  await expect(page.locator("#metric-peak")).toContainText("65.08");
});
