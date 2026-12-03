import { test, expect } from "@playwright/test";
import { readFile, writeFile, cp } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dataset = fileURLToPath(
  new URL("../fixtures/lerobot-v3/", import.meta.url),
);
async function exported(page, format) {
  await page.locator("#open-export").click();
  await page.locator('input[value="' + format + '"]').check();
  const pending = page.waitForEvent("download");
  await page.locator("#save").click();
  return readFile(await (await pending).path(), "utf8");
}
test("an ordinary folder selection finds LeRobot tasks and exports source rows in native units", async ({
  page,
}) => {
  const uploads = [];
  page.on("request", (r) => {
    if (!["GET", "HEAD"].includes(r.method())) uploads.push(r.url());
  });
  await page.goto("./en/");
  await page.locator("#open-export:enabled").waitFor();
  await page.locator("#open-import").click();
  await page.locator("#folder-input").setInputFiles(dataset);
  await expect(page.locator("#lr-task")).toHaveValue("Pick the block");
  await page.locator("#lr-task").selectOption("Calibration");
  await expect(page.locator("#lr-use")).toBeDisabled();
  await page.locator("#lr-task").selectOption("Pick the block");
  await expect(page.locator("#lr-a")).toHaveValue("1");
  await expect(page.locator("#lr-b")).toHaveValue("2");
  await page.locator("#lr-camera").selectOption("");
  await page.locator("#lr-field").selectOption("action");
  await page.locator("#lr-a").selectOption("2");
  await expect(page.locator("#lr-b")).toHaveValue("1");
  await expect(page.locator("#lr-field")).toHaveValue("action");
  await expect(page.locator("#lr-camera")).toHaveValue("");
  await page.locator("#lr-a").selectOption("1");
  await page.locator("#lr-field").selectOption("observation.state");
  await page.locator("#lr-use").click();
  await expect(page.locator("#metric-mean")).toHaveText("10.00native units");
  await expect(page.locator("#result-signal")).toContainText("shoulder");
  await expect(page.locator("#media-note-a")).toContainText("No video");
  const csv = await exported(page, "csv");
  expect(csv).toContain("observation.state[0]_diff_native");
  const rows = csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((v) => v.split(",").map(Number));
  expect(rows.map((row) => [row[0], row[5], row[8], row[9]])).toEqual(
    [0, 0.25, 0.5, 0.75].map((t) => [t, 10, 1, 2]),
  );
  await page.locator("#signal").selectOption("lr_1");
  await page.locator("#analyze").click();
  await expect(page.locator("#metric-peak")).toHaveText("3.00native units");
  expect(await exported(page, "html")).toContain(
    "observation.state[1] · gripper",
  );
  expect(uploads).toEqual([]);
});
async function decodesFixture(page, extension) {
  const bytes = await readFile(
    join(
      dataset,
      "videos",
      "observation.images.top",
      "chunk-000",
      "file-000." + extension,
    ),
  );
  return page.evaluate(
    async ({ bytes, extension }) => {
      const video = document.createElement("video");
      video.muted = true;
      video.preload = "auto";
      document.body.append(video);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "video/" + extension }),
      );
      try {
        return await new Promise((resolve) => {
          const timer = setTimeout(() => resolve(false), 5000);
          video.onloadeddata = () => {
            clearTimeout(timer);
            resolve(true);
          };
          video.onerror = () => {
            clearTimeout(timer);
            resolve(false);
          };
          video.src = url;
          video.load();
        });
      } finally {
        video.removeAttribute("src");
        video.load();
        video.remove();
        URL.revokeObjectURL(url);
      }
    },
    { bytes: Array.from(bytes), extension },
  );
}
async function readSelection(page) {
  await page.locator("#lr-use").click();
  await expect(page.locator("#lr-status")).not.toHaveText(
    "Reading local files…",
    { timeout: 35000 },
  );
}
test("camera selection respects episode boundaries and reports unavailable decoders", async ({
  page,
}, testInfo) => {
  await page.goto("./en/?import=lerobot");
  let folder = dataset;
  const mp4 = await decodesFixture(page, "mp4");
  const webm = !mp4 && (await decodesFixture(page, "webm"));
  if (webm) {
    folder = testInfo.outputPath("lerobot-v3");
    await cp(dataset, folder, { recursive: true });
    const info = join(folder, "meta", "info.json");
    await writeFile(
      info,
      (await readFile(info, "utf8")).replace(".mp4", ".webm"),
    );
  }
  await page.locator("#lr-folder").setInputFiles(folder);
  await expect(page.locator("#lr-use")).toBeEnabled();
  await page.locator("#lr-field").selectOption("");
  await page.locator("#lr-camera").selectOption("observation.images.top");
  await readSelection(page);
  if (!mp4 && !webm) {
    await expect(page.locator("#lr-dialog-error")).toContainText(
      /decode|video|frame/i,
    );
    await expect(page.locator("#name-a")).toHaveText("Direct handoff");
    await page.locator("#lr-field").selectOption("observation.state");
    await page.locator("#lr-camera").selectOption("");
    await readSelection(page);
    await expect(page.locator("#metric-mean")).toHaveText("10.00native units");
    return;
  }
  await expect(page.locator("#lr-dialog-error")).toHaveText("");
  await expect(page.locator("#lr-dialog")).toBeHidden();
  await expect(page.locator("#metric-mean")).toContainText("100.00", {
    timeout: 25000,
  });
  await expect(page.locator("#metric-coverage")).toHaveText("1.00s");
  const csv = await exported(page, "csv");
  expect(csv).toContain("shard_video_a_s,shard_video_b_s");
  const rows = csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((row) => row.split(",").map(Number));
  for (const r of rows) {
    expect(r[3]).toBeCloseTo(100, 2);
    expect(r.slice(8, 10)).toEqual([1, 2]);
    expect(r[10]).toBeGreaterThanOrEqual(1);
    expect(r[10]).toBeLessThan(2);
    expect(r[11]).toBeGreaterThanOrEqual(2);
    expect(r[11]).toBeLessThan(3);
  }
  await page.locator("#go-zero").click();
  for (const [key, offset] of [
    ["a", 1],
    ["b", 2],
  ]) {
    await expect
      .poll(() => page.locator("#video-" + key).evaluate((v) => v.currentTime))
      .toBeCloseTo(offset, 2);
  }
  await page.locator("#open-import").click();
  await page.locator("#open-lerobot").click();
  await page.locator("#lr-camera").selectOption("observation.images.wrist");
  await readSelection(page);
  await expect(page.locator("#lr-dialog")).toBeHidden();
  await expect(page.locator("#metric-mean")).toHaveText("0.00%", {
    timeout: 25000,
  });
  const report = await exported(page, "html");
  expect(report).toContain("Pick the block");
  expect(report).toContain("observation.images.wrist [1 s, 2 s)");
});
