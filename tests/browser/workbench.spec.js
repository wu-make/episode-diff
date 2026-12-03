import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import {
  ZipReader,
  BlobReader,
  TextWriter,
  ZipWriter,
  BlobWriter,
  TextReader,
} from "@zip.js/zip.js/lib/zip.js";
const ready = (page) => expect(page.locator("#open-export")).toBeEnabled();
test("opens a compressed MIRA trajectory using the browser worker", async ({
  page,
}) => {
  const archive = new ZipWriter(new BlobWriter("application/zip"), {
    useWebWorkers: false,
  });
  const track = [
    { t_ms: 0, slot: 0, left: { jaw_open: 0.6 } },
    { t_ms: 50, slot: 1, left: { jaw_open: 0.2 } },
    { t_ms: 100, slot: 2, left: { jaw_open: 0.2 } },
  ]
    .map((row) => JSON.stringify(row))
    .join("\n");
  await archive.add(
    "session/manifest.json",
    new TextReader(
      JSON.stringify({
        schema: "mira.episode.v2",
        samples: 3,
        status: "complete",
      }),
    ),
  );
  await archive.add("session/trajectory.jsonl", new TextReader(track), {
    level: 6,
  });
  const zip = await archive.close();
  await enter(page);
  const file = {
    name: "grippers.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(await zip.arrayBuffer()),
  };
  for (const side of ["a", "b"]) {
    await add(page, side, file);
    await expect(page.locator("#source-" + side)).toHaveText("mira.episode.v2");
  }
  await page.locator("#analyze").click();
  await ready(page);
  await expect(page.locator("#metric-peak")).toContainText("0.00");
  await expect(page.locator("#metric-coverage")).toContainText("0.10");
});
async function enter(page) {
  await page.goto("./");
  await ready(page);
}
async function add(page, side, file) {
  await page.locator("#replace-" + side).click();
  await page.locator("#file-input").setInputFiles(file);
  await page.locator("#use-run").click();
}
const input = (name, text) => ({
  name,
  mimeType: "text/csv",
  buffer: Buffer.from(text),
});
test("sample markers, transport, threshold and stale reports", async ({
  page,
}) => {
  await enter(page);
  await expect(page.locator("#metric-peak")).toContainText("65.08");
  await page.locator("#go-first").click();
  await expect(page.locator("#time-a")).toHaveText("00:06.208");
  await page.locator("#next").click();
  await expect(page.locator("#time-a")).toHaveText("00:06.250");
  await page.locator("#play").click();
  await page.waitForFunction(
    () =>
      ["video-a", "video-b"].every((id) => {
        const video = document.getElementById(id);
        return video.readyState >= 2 && !video.paused;
      }),
    null,
    { timeout: 20000 },
  );
  await expect
    .poll(() => page.locator("#video-a").evaluate((v) => v.currentTime), {
      timeout: 4000,
    })
    .toBeGreaterThan(6.4);
  await page.locator("#play").click();
  await page.locator("#threshold").fill("1000");
  await expect(page.locator("#open-export")).toBeDisabled();
  await page.locator("#analyze").click();
  await ready(page);
  await expect(page.locator("#go-first")).toBeDisabled();
  await page.locator("#anchor").selectOption("manual");
  await page.locator("#manual-a").fill("10.5");
  await page.locator("#manual-b").fill("0");
  await expect(page.locator("#analyze")).toBeDisabled();
  await page.locator("#manual-a").fill("2.5");
  await page.locator("#analyze").click();
  await ready(page);
});
test("custom CSV mapping, original events, invalid replacement and local-only requests", async ({
  page,
}) => {
  const posts = [];
  page.on("request", (r) => {
    if (!["GET", "HEAD"].includes(r.method())) posts.push(r.url());
  });
  await enter(page);
  await page.locator("#replace-a").click();
  await page
    .locator("#file-input")
    .setInputFiles(
      input(
        "lab.csv",
        "clock,X,Y,Z,event\n500,0,0,0,\n1000,10,0,0,handoff\n1500,5,0,0,",
      ),
    );
  await expect(page.locator("#mapping")).toHaveAttribute("open", "");
  await page.locator("#map-time").selectOption("clock");
  await page.locator("#map-timeUnit").selectOption("ms");
  for (const axis of ["X", "Y", "Z"])
    await page.locator("#map-right" + axis).selectOption(axis);
  await page.locator("#map-rightUnit").selectOption("mm");
  // A second file picker (or removing its attachment) must not reset the lab's units.
  await page.locator("#file-input").setInputFiles({
    name: "camera.webm",
    mimeType: "video/webm",
    buffer: Buffer.from("optional attachment"),
  });
  await expect(page.locator("#use-run")).toBeEnabled();
  await expect(page.locator("#map-time")).toHaveValue("clock");
  await expect(page.locator("#map-rightUnit")).toHaveValue("mm");
  await page.getByRole("button", { name: "移除 camera.webm" }).click();
  await expect(page.locator("#map-timeUnit")).toHaveValue("ms");
  await page.locator("#run-name").fill("Bench A");
  await page.locator("#use-run").click();
  await expect(page.locator("#name-a")).toHaveText("Bench A");
  await add(
    page,
    "b",
    input(
      "B.csv",
      "t_s,right_x_m,right_y_m,right_z_m,event\n0,0,0,0,\n0.5,0.01,0,0,handoff\n1,0.005,0,0,",
    ),
  );
  await expect(page.locator("#name-b")).toHaveText("B");
  await page.locator("#analyze").click();
  await ready(page);
  await expect(page.locator("#metric-peak")).toContainText("0.00");
  await expect(page.locator("details.trajectory")).toHaveAttribute("open", "");
  await page.locator("#path-plane").selectOption("XY");
  await expect(page.locator("#path-plot")).toBeVisible();
  await add(page, "a", input("broken.csv", "t_s,right_jaw\n0,0\n0,1"));
  await expect(page.locator("#import-dialog-error")).toContainText("递增");
  await page.locator("#import-dialog .dismiss").first().click();
  await expect(page.locator("#name-a")).toHaveText("Bench A");
  await ready(page);
  expect(posts).toEqual([]);
});
test("three actual downloads carry the displayed results and notes", async ({
  page,
}) => {
  await enter(page);
  for (const format of ["html", "docx", "csv"]) {
    await page.locator("#open-export").click();
    await page.locator('input[value="' + format + '"]').check();
    if (format !== "csv") await page.locator("#notes").fill("对照复核 A & B");
    const saving = page.waitForEvent("download");
    await page.locator("#save").click();
    const file = await saving;
    expect(file.suggestedFilename()).toMatch(new RegExp("\\." + format + "$"));
    const data = await readFile(await file.path());
    if (format === "html") {
      const content = data.toString();
      expect(content).toContain("65.08 mm");
      expect(content).toContain("对照复核 A &amp; B");
      expect(content).toContain("data:image/png;base64,");
    }
    if (format === "csv") {
      const lines = data.toString().trim().split(/\r?\n/);
      expect(lines).toHaveLength(254);
      expect(lines[0]).toContain("run_b_s");
    }
    if (format === "docx") {
      const zip = new ZipReader(new BlobReader(new Blob([data])), {
        useWebWorkers: false,
      });
      const entries = await zip.getEntries(),
        xml = await entries
          .find((e) => e.filename === "word/document.xml")
          .getData(new TextWriter());
      expect(xml).toContain("65.08 mm");
      expect(xml).toContain("对照复核 A &amp; B");
      expect(
        entries.some(
          (e) =>
            e.filename.startsWith("word/media/") && e.filename.endsWith(".png"),
        ),
      ).toBeTruthy();
      await zip.close();
    }
    await expect(page.locator("#export-dialog")).not.toBeVisible();
    await expect(page.locator("#last-report a")).toHaveAttribute(
      "download",
      file.suggestedFilename(),
    );
  }
});
test("English workbench and guides are usable at phone width", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./en/");
  await ready(page);
  await expect(
    page.getByRole("heading", { name: "Compare robot runs" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.locator("#open-import").click();
  await expect(
    page.getByRole("button", { name: "Choose files" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("./en/guide/");
  await expect(
    page.getByRole("heading", { name: "Compare your own recordings" }),
  ).toBeVisible();
});
