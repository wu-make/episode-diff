import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { ZipReader, BlobReader, TextWriter } from "@zip.js/zip.js/lib/zip.js";
import Papa from "papaparse";

test("workbench links preserve local recordings and notes, and cancelling the demo keeps them", async ({
  page,
}) => {
  await page.goto("./en/");
  await expect(page.locator("#open-export")).toBeEnabled();
  await page.locator("#replace-a").click();
  await page.locator("#file-input").setInputFiles({
    name: "local-grasp.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("t_s,right_jaw\n0,0\n1,1"),
  });
  await page.locator("#use-run").click();
  await expect(page.locator("#name-a")).toHaveText("local-grasp");
  await page.locator("#analyze").click();
  await page.locator("#open-export").click();
  await page.locator("#notes").fill("Lab observation from this recording");
  await page.keyboard.press("Escape");
  for (const target of ['nav a[aria-current="page"]', "a.brand"]) {
    await page.locator(target).click();
    await expect(page.locator("#name-a")).toHaveText("local-grasp");
    await page.locator("#open-export").click();
    await expect(page.locator("#notes")).toHaveValue(
      "Lab observation from this recording",
    );
    await page.keyboard.press("Escape");
  }
  page.once("dialog", (prompt) => prompt.dismiss());
  await page.locator("#load-demo").click();
  await expect(page.locator("#name-a")).toHaveText("local-grasp");
  page.once("dialog", (prompt) => prompt.accept());
  await page.locator("#load-demo").click();
  await expect(page.locator("#name-a")).toHaveText("Direct handoff");
  await expect(page.locator("#metric-peak")).toHaveText("65.08mm");
});

test("a queued close preserves the file dropped into a reopened importer", async ({
  page,
}) => {
  await page.goto("./en/");
  await expect(page.locator("#open-export")).toBeEnabled();
  await page.locator("#replace-a").click();
  await page.evaluate(async () => {
    const dialog = document.getElementById("import-dialog");
    const closed = new Promise((resolve) =>
      dialog.addEventListener("close", resolve, { once: true }),
    );
    dialog.querySelector(".dismiss").click();
    document.getElementById("replace-a").click();
    const files = new DataTransfer();
    files.items.add(new File(["t_s,right_jaw\n0,0\n1,1"], "second-run.csv"));
    document.getElementById("drop").dispatchEvent(
      new DragEvent("drop", { dataTransfer: files, bubbles: true }),
    );
    await closed;
  });
  await expect(page.locator("#files")).toContainText("second-run.csv");
  await page.locator("#use-run").click();
  await expect(page.locator("#name-a")).toHaveText("second-run");
});

test("importing while the startup demo is loading leaves the other slot visibly empty", async ({
  page,
}) => {
  let finish;
  const paused = new Promise((resolve) => {
    finish = resolve;
  });
  await page.route(/\/examples\/[ab]\.csv$/, async (route) => {
    await paused;
    await route.continue();
  });
  try {
    await page.goto("./en/");
    await page.locator("#replace-a").click();
    await page.locator("#file-input").setInputFiles({
      name: "first-local.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("t_s,right_jaw\n0,0\n1,1"),
    });
    await page.locator("#use-run").click();
    await expect(page.locator("#name-a")).toHaveText("first-local");
  } finally {
    finish();
  }
  await expect(page.locator("#load-demo")).toBeEnabled();
  await expect(page.locator("#name-b")).toHaveText("No recording");
  await expect(page.locator("#video-b")).not.toHaveAttribute("poster", /./);
  await expect(page.locator("#open-export")).toBeDisabled();
});

test("Load example recovers from an interrupted first worker download without reloading the tab", async ({
  page,
  context,
}) => {
  await context.route(
    /\/assets\/data\.worker-[^/]+\.js$/,
    (route) => route.abort(),
    { times: 1 },
  );
  await page.goto("./en/?example=rosma");
  await expect(page.locator("#notice")).toContainText(/worker/i);
  await page.locator("#load-demo").click();
  await expect(page.locator("#metric-peak")).toHaveText("93.19mm", {
    timeout: 10000,
  });
  await expect(page.locator("#open-export")).toBeEnabled();
});

test("Space opens the focused path disclosure without starting playback", async ({
  page,
}) => {
  await page.goto("./en/");
  await expect(page.locator("#open-export")).toBeEnabled();
  const view = page.locator("details.trajectory");
  await view.locator("summary").focus();
  await page.keyboard.press("Space");
  await expect(view).toHaveAttribute("open", "");
  await expect(page.locator("#play")).toHaveAttribute("aria-label", "Play");
  await page.keyboard.press("Space");
  await expect(page.locator("#path-plane")).toBeHidden();
});

async function importJaw(page, side, value, duration = 1) {
  await page.locator("#replace-" + side).click();
  await page.locator("#file-input").setInputFiles({
    name: side + ".csv",
    mimeType: "text/csv",
    buffer: Buffer.from(`t_s,right_jaw\n0,${value}\n${duration},${value}`),
  });
  await page.locator("#use-run").click();
  await expect(page.locator("#import-dialog")).toBeHidden();
}

test("small positive differences and the exact threshold survive CSV, HTML and Word export", async ({
  page,
}) => {
  await page.goto("./en/");
  await expect(page.locator("#open-export")).toBeEnabled();
  await importJaw(page, "a", 0);
  await importJaw(page, "b", 0.00002);
  await page.locator("#threshold").fill("0.00123456");
  await page.locator("#analyze").click();
  await expect(page.locator("#metric-mean")).toHaveText("0.002pp");
  await expect(page.locator("#go-first")).toBeEnabled();
  for (const format of ["csv", "html", "docx"]) {
    await page.locator("#open-export").click();
    await page.locator('input[value="' + format + '"]').check();
    const pending = page.waitForEvent("download");
    await page.locator("#save").click();
    const bytes = await readFile(await (await pending).path());
    if (format === "csv") {
      const rows = Papa.parse(bytes.toString("utf8"), {
        header: true,
        skipEmptyLines: true,
      }).data;
      expect(rows.map((row) => Number(row.rightJaw_diff_pp))).toEqual([
        0.002, 0.002,
      ]);
      expect(rows.map((row) => Number(row.threshold_pp))).toEqual([
        0.00123456, 0.00123456,
      ]);
    } else {
      let text = bytes.toString("utf8");
      if (format === "docx") {
        const zip = new ZipReader(new BlobReader(new Blob([bytes])), {
          useWebWorkers: false,
        });
        try {
          const entries = await zip.getEntries();
          text = await entries
            .find((item) => item.filename === "word/document.xml")
            .getData(new TextWriter());
        } finally {
          await zip.close();
        }
      }
      expect(text).toContain("0.002 pp");
      expect(text).toContain("0.00123456 pp");
    }
  }
});

test("the plot scales to a short recording and small measurements on both axes", async ({
  page,
}) => {
  await page.goto("./en/");
  await expect(page.locator("#open-export")).toBeEnabled();
  await importJaw(page, "a", 0);
  await importJaw(page, "b", 2e-9, 0.00004);
  await page.locator("#threshold").fill("0.000000123456");
  await page.evaluate(() => {
    window.axisLabels = [];
    const drawLabel = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
      if (this.canvas.id === "plot") window.axisLabels.push(label);
      return drawLabel.call(this, label, ...args);
    };
  });
  await page.locator("#analyze").click();
  await expect(page.locator("#metric-peak")).toHaveText("2e-7pp");
  const labels = await page.evaluate(() => window.axisLabels);
  const maxY = Math.max(
    ...labels.filter((label) => !label.endsWith(" s")).map(Number),
  );
  expect(maxY).toBeGreaterThanOrEqual(2e-7);
  expect(maxY).toBeLessThan(1e-6);
  expect(
    new Set(labels.filter((label) => label.endsWith(" s"))).size,
  ).toBeGreaterThan(2);
});
