# Episode Diff

**Compare two robot runs at the same event.** Import a pair of demonstrations, line up the handoff and click the peak in the difference plot. Both videos jump to the frames you need to inspect.

[Open the workbench](https://wu-make.github.io/episode-diff/en/) · [Formats and methods](https://wu-make.github.io/episode-diff/en/guide/) · [简体中文](README.md)

[![Two gripper recordings at their largest right-tip difference, with the aligned plot below the videos](public/preview-en.jpg)](https://wu-make.github.io/episode-diff/en/)

The example follows a ring across a simulated workbench. Both runs place it successfully. A hands it over at 5.50 s and B at 6.25 s. Align those events and the right tool tips reach a **65.08 mm** separation about **1.958 s after the handoff**. Click the value to inspect that moment. The videos and telemetry use the same deterministic kinematics. [Example provenance and renderer](public/examples/provenance.txt)

## Bring two recordings

1. Select **Import run**, choose A and add its trajectory with an optional synchronized video. Select **Use this run**, then repeat for B.
2. Under **Align the runs at**, choose a shared event, the recording start or two manual timestamps. Each anchor is the instant its recording calls time zero. A separate scrubber for each manual timestamp helps locate the same action in the videos.
3. Under **What to compare**, choose a signal, such as right tool-tip position or gripper opening. Set the threshold and select **Run analysis**. Click the plot, peak or first threshold sample to seek. Space toggles playback. The arrow keys step through actual samples when the workbench background has focus.

Click **Handoff · 0 s** under the timeline to inspect the two handoffs together. The **Quick guide** beside Comparison setup explains the controls in place. On first load, the workbench computes the example and displays two stills from the peak. Playing or moving to another frame loads the corresponding videos.

| Input | What you can compare |
| --- | --- |
| MIRA v1 / v2 ZIP or extracted folder | Left and right tool-tip positions, gripper opening and recorded joint angles. |
| UTF-8 CSV / TSV | One or two XYZ triplets in metres or millimetres, or gripper opening from 0 to 1. Map custom headers in the import dialog. |
| Optional video | MP4 or WebM with a codec your browser can decode. The first telemetry sample corresponds to the start of the video. |

A minimal single-arm trajectory looks like this. Put an event on the row where it occurs. Sample times must increase strictly.

```csv
t_s,right_x_m,right_y_m,right_z_m,event
0.00,0.100,0.200,0.300,
0.05,0.102,0.198,0.300,grasp
0.10,0.105,0.198,0.301,
```

Try the complete [reference CSV](https://wu-make.github.io/episode-diff/examples/a.csv) and its [matching MP4](https://wu-make.github.io/episode-diff/examples/a.mp4).

## What the numbers mean

Position difference is the 3D Euclidean distance between corresponding tips in a shared coordinate frame. Opening difference is expressed in percentage points. Joint difference uses the absolute difference of the supplied angles in degrees. Both recordings need the same joint convention and angle unwrapping.

The workbench compares the overlapping interval on the union of sample times, including the anchors and endpoints. Values are linearly interpolated. The mean is a trapezoidal time-weighted average over valid intervals. Missing values, skipped MIRA slots, scene changes and gaps above three median sample intervals are excluded from that average. Threshold times identify the first valid sampled value meeting the limit.

Open **Tool-tip path overlay** to see both paths in the XY, XZ or YZ plane. Clicking a path point seeks both runs. The overlay opens automatically for a pair of trajectory-only runs. Leave it open to include the selected projection in a Word or HTML report.

**Export report** downloads an editable Word document, a standalone HTML report with an embedded plot, or a CSV with both clocks, source timestamps, signal differences and validity flags. The HTML file opens offline and prints to PDF from a browser.

For repeated exports, use **Choose folder** under **Save location**, then **Save to folder**. The tab reuses the chosen destination and adds `(2)`, `(3)` and so on to duplicate names. Browsers that offer **Browser download** alone can still prompt for a destination through their download settings. You can also use **Save link as** on the link that appears after export.

## Run it locally

Use Node.js 22.12 or newer.

```sh
git clone https://github.com/wu-make/episode-diff.git
cd episode-diff
npm ci
npm run dev
```

Run `npm test` for parser and numerical checks and `npm run build` for the static site in `dist/`. For browser checks, build first, install Chromium with `npx playwright install chromium` and run `npm run test:browser`.

All imported files stay in the current browser tab. No account or API key is required. Reloading clears the session. Each run supports up to 200,000 samples, 64 MiB of telemetry and 512 MiB of video.

If Episode Diff helped you investigate a run, a GitHub star helps others find it. For a format issue, a header and a few shareable rows are usually enough to start. [Open an issue](https://github.com/wu-make/episode-diff/issues) · [MIT license](LICENSE)
