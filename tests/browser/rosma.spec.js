import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

test("a failed ROSMA download can be retried without switching experiments", async ({
  page,
}) => {
  await page.route(
    "**/examples/rosma/05.csv",
    (route) => route.fulfill({ status: 503, body: "Unavailable" }),
    { times: 1 },
  );
  await page.goto("./en/?example=rosma");
  await expect(page.locator("#notice")).toContainText(
    "Could not load the example",
  );
  await expect(page.locator("#open-export")).toBeDisabled();
  await page.locator("#load-demo").click();
  await expect(page.locator("#name-b")).toHaveText("Wire Chaser I · 05");
  await expect(page.locator("#metric-peak")).toHaveText("93.19mm");
  await expect(page.locator("#open-export")).toBeEnabled();
});

test("ROSMA trial exports reproduce the independent result on every paired sample", async ({
  page,
}) => {
  const fetched = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/examples/"))
      fetched.push(new URL(request.url()).pathname.split("/examples/")[1]);
  });
  await page.goto("./en/?example=rosma");
  await expect(page.locator("#open-export")).toBeEnabled();
  expect(fetched.sort()).toEqual(["rosma/04.csv", "rosma/05.csv"]);
  await expect(page.locator("#name-a")).toHaveText("Wire Chaser I · 04");
  await expect(page.locator("#info-a")).toContainText("1230");
  await expect(page.locator("#info-b")).toContainText("790");
  await expect(page.locator("#signal")).toHaveValue("leftTip");
  await expect(page.locator("#anchor")).toHaveValue("start");
  await expect(page.locator("#threshold")).toHaveValue("10");
  await expect(page.locator("#metric-mean")).toHaveText("61.11mm");
  await expect(page.locator("#metric-peak")).toHaveText("93.19mm");
  await expect(page.locator("#metric-coverage")).toHaveText("15.78s");
  await expect(page.locator("#clock")).toHaveText("00:14.078");
  await expect(page.locator("details.trajectory")).toHaveAttribute("open", "");
  await expect(page.locator("#source-b a")).toHaveAttribute(
    "href",
    /en\/guide\/#rosma$/,
  );
  for (const format of ["csv", "html"]) {
    await page.locator("#open-export").click();
    await page.locator('input[value="' + format + '"]').check();
    const saving = page.waitForEvent("download");
    await page.locator("#save").click();
    const path = await (await saving).path();
    if (format === "csv") {
      const script = fileURLToPath(
        new URL("../../public/examples/rosma/reproduce.py", import.meta.url),
      );
      const result = execFileSync(
        process.platform === "win32" ? "python" : "python3",
        [script, "--export", path],
        { encoding: "utf8" },
      );
      expect(result).toContain("1579 exported rows");
    } else {
      const report = await readFile(path, "utf8");
      for (const field of [
        "ROSMA",
        "Irene Rivas-Blanco",
        "CC BY 4.0",
        "7100542",
        "93.19 mm",
        "1579 paired times",
        "data:image/png",
      ])
        expect(report).toContain(field);
    }
  }
  await page.locator("#lang-link").click();
  await expect(page.locator("#name-b")).toHaveText("Wire Chaser I · 05");
  await expect(page.locator("#metric-peak")).toHaveText("93.19mm");
  await expect(page.locator("#source-a a")).toHaveAttribute(
    "href",
    /guide\/#rosma$/,
  );
  await page.locator("#load-demo").click();
  await expect(page.locator("#metric-peak")).toHaveText("65.08mm");
});
