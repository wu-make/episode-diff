import { test, expect } from "@playwright/test";

async function enter(page) {
  await page.goto("./");
  await expect(page.locator("#open-export")).toBeEnabled();
}

test("the guide preserves the comparison and the first screen needs no video download", async ({
  page,
}) => {
  const videos = [];
  page.on("request", (request) => {
    if (/\/examples\/[ab]\.(mp4|webm)(\?|$)/.test(request.url()))
      videos.push(request.url());
  });
  await enter(page);
  await expect(page.locator("#time-a")).toHaveText("00:07.458");
  await expect(page.locator("#time-b")).toHaveText("00:08.208");
  await expect(page.locator("#video-a")).toHaveAttribute(
    "poster",
    /a-peak\.webp$/,
  );
  await expect(page.locator("#anchor-note")).toContainText("5.500 s");
  await page.locator("#open-manual").click();
  await expect(
    page.getByRole("dialog", { name: "工作台说明书" }),
  ).toBeVisible();
  await expect(page.locator("#quick-manual")).toContainText("B 在 6.25 秒交接");
  await page.keyboard.press("Escape");
  await expect(page.locator("#open-manual")).toBeFocused();
  await expect(page.locator("#metric-peak")).toContainText("65.08");
  await page.locator("#signal").selectOption("rightJaw");
  await expect(page.locator("#signal-note")).toContainText("15 个百分点");
  await page.locator("#analyze").click();
  await expect(page.locator("#open-export")).toBeEnabled();
  expect(videos).toEqual([]);
  for (const side of ["a", "b"])
    expect(await page.locator("#video-" + side).getAttribute("src")).toBeNull();
  await page.locator("#play").click();
  // Fetching two hosted media files and seeking to the displayed frame can take
  // longer than starting playback on the already decoded frames.
  await page.waitForFunction(
    () =>
      ["video-a", "video-b"].every((id) => {
        const video = document.getElementById(id);
        return video.readyState >= 2 && !video.paused;
      }),
    null,
    { timeout: 20000 },
  );
  for (const side of ["a", "b"]) {
    await expect(page.locator("#video-" + side)).toHaveAttribute(
      "src",
      new RegExp("examples/" + side + "\\."),
    );
  }
  await page.locator("#go-zero").click();
  await expect(page.locator("#time-a")).toHaveText("00:05.500");
  await expect(page.locator("#time-b")).toHaveText("00:06.250");
  await expect(page.locator("#clock")).toHaveText("00:00.000");
});

test("directory exports preserve prior files, reuse the destination and recover after denied access", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Tests the write API used by directory-picker browsers.",
  );
  await page.addInitScript(() => {
    window.showDirectoryPicker = async (options) => {
      if (options.mode !== "readwrite")
        throw Error("A writable directory is required");
      if (window.cancelNextPick)
        throw new DOMException("cancelled", "AbortError");
      const root = await navigator.storage.getDirectory();
      return root.getDirectoryHandle("experiment-07", { create: true });
    };
  });
  await enter(page);
  const open = page.locator("#open-export"),
    save = page.locator("#save");
  await open.click();
  await page.locator("#pick-destination").click();
  await expect(page.locator("#destination-name")).toHaveText("experiment-07");
  await page.locator("#notes").fill("first observation");
  await save.click();
  await expect(page.locator("#last-report")).toContainText("experiment-07");
  await open.click();
  await page.evaluate(() => {
    window.cancelNextPick = true;
  });
  await page.locator("#pick-destination").click();
  await expect(page.locator("#destination-name")).toHaveText("experiment-07");
  await page.locator("#notes").fill("second observation");
  await save.click();
  await expect(page.locator("#last-report")).toContainText("(2).html");
  for (const format of ["docx", "csv"]) {
    await open.click();
    await page.locator('input[value="' + format + '"]').check();
    await save.click();
    await expect(page.locator("#last-report")).toContainText("." + format);
  }
  const files = await page.evaluate(async () => {
    const folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("experiment-07");
    const results = {};
    for await (const [name, handle] of folder.entries()) {
      const file = await handle.getFile();
      results[name] = name.endsWith(".docx")
        ? [...new Uint8Array(await file.slice(0, 2).arrayBuffer())]
        : await file.text();
    }
    return results;
  });
  const entries = Object.entries(files);
  expect(entries).toHaveLength(4);
  expect(
    entries.find(([n]) => n.endsWith(".html") && !n.includes("(2)"))[1],
  ).toContain("first observation");
  expect(entries.find(([n]) => n.includes("(2)"))[1]).toContain(
    "second observation",
  );
  expect(entries.find(([n]) => n.endsWith(".docx"))[1]).toEqual([80, 75]);
  expect(entries.find(([n]) => n.endsWith(".csv"))[1]).toContain("run_b_s");

  await open.click();
  await page.evaluate(() => {
    const original = FileSystemWritableFileStream.prototype.write;
    FileSystemWritableFileStream.prototype.write = async function () {
      FileSystemWritableFileStream.prototype.write = original;
      throw new DOMException("Full test volume", "QuotaExceededError");
    };
  });
  await save.click();
  await expect(page.locator("#export-dialog-error")).toContainText(
    "文件未保存",
  );
  const remaining = await page.evaluate(async () => {
    const folder = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle("experiment-07");
    const names = [];
    for await (const name of folder.keys()) names.push(name);
    return names.sort();
  });
  expect(remaining).toEqual(Object.keys(files).sort());
  await page.evaluate(() => {
    FileSystemDirectoryHandle.prototype.requestPermission = async () =>
      "denied";
  });
  await save.click();
  await expect(page.locator("#export-dialog-error")).toContainText(
    "文件未保存",
  );
  await page.locator("#use-download").click();
  const downloaded = page.waitForEvent("download");
  await save.click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.csv$/);
});

test("two tabs saving simultaneously keep both reports and an existing entry", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "This path uses directory picker file handles.",
  );
  await context.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle(
        "shared-reports",
        { create: true },
      );
  });
  const other = await context.newPage();
  const tabs = [page, other];
  await Promise.all(
    tabs.map(async (tab, i) => {
      await enter(tab);
      await tab.locator("#open-export").click();
      await tab.locator("#pick-destination").click();
      await expect(tab.locator("#destination-name")).toHaveText(
        "shared-reports",
      );
      await tab.locator("#notes").fill("Concurrent lab note " + (i + 1));
    }),
  );
  await page.evaluate(async () => {
    const folder = await window.showDirectoryPicker();
    const d = new Date();
    const date = [
      d.getFullYear(),
      ...[d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")),
    ].join("-");
    await folder.getDirectoryHandle("roborun-diff-rightTip-" + date + ".html", {
      create: true,
    });
  });
  await Promise.all(tabs.map((tab) => tab.locator("#save").click()));
  for (const tab of tabs)
    await expect(tab.locator("#last-report")).toContainText("已保存到");
  const written = await page.evaluate(async () => {
    const folder = await window.showDirectoryPicker(),
      reports = [];
    for await (const entry of folder.values()) {
      const content =
        entry.kind === "file" ? await (await entry.getFile()).text() : "";
      reports.push([
        entry.name,
        entry.kind,
        content.match(/Concurrent lab note [12]/)?.[0] || "",
      ]);
    }
    return reports;
  });
  expect(written).toHaveLength(3);
  expect(written.filter(([, kind]) => kind === "directory")).toHaveLength(1);
  const reports = written.filter(([, kind]) => kind === "file");
  expect(
    reports.map(([name]) => name.replace(/^.* (?=\()/, "")).sort(),
  ).toEqual(["(2).html", "(3).html"]);
  expect(reports.map(([, , note]) => note).sort()).toEqual([
    "Concurrent lab note 1",
    "Concurrent lab note 2",
  ]);
});

test("browser download stays available without the directory picker", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = undefined;
  });
  await enter(page);
  await page.locator("#open-export").click();
  await expect(page.locator("#pick-destination")).toBeHidden();
  await expect(page.locator("#destination-hint")).toContainText(
    "每次询问保存位置",
  );
  const downloaded = page.waitForEvent("download");
  await page.locator("#save").click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.html$/);
});

test("unreadable local videos leave the aligned samples and playback usable", async ({
  page,
}) => {
  await enter(page);
  for (const side of ["a", "b"]) {
    await page.locator("#replace-" + side).click();
    await page.locator("#file-input").setInputFiles([
      {
        name: "track.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("t_s,right_jaw\n0,0.4\n4,0.6"),
      },
      {
        name: "broken.mp4",
        mimeType: "video/mp4",
        buffer: Buffer.from("incomplete frame"),
      },
    ]);
    await page.locator("#use-run").click();
    await expect(page.locator("#media-note-" + side)).toContainText(
      "轨迹仍可分析",
    );
  }
  await page.locator("#analyze").click();
  await expect(page.locator("#metric-mean")).toContainText("0.00");
  await page.locator("#play").click();
  await expect(page.locator("#clock")).not.toHaveText("00:00.000");
  await page.locator("#open-export").click();
  await expect(page.locator("#save")).toBeEnabled();
});
