# RoboRun Diff · Robot trajectory and video comparison

Two trials placed the ring on the same peg. On the second try the right gripper took a detour. With telemetry, RoboRun Diff measures the distance between the two tool tips. With just two camera clips, it shows which parts of the image changed. Open the workbench, line up the handoffs, then click the peak to inspect that moment.

[Try the trajectories](https://wu-make.github.io/episode-diff/en/) · [Try the camera clips](https://wu-make.github.io/episode-diff/en/?view=video) · [Formats and methods](https://wu-make.github.io/episode-diff/en/guide/) · [简体中文](README.md)

**Try two real dVRK trials.** Open repetitions 04 and 05 of the ROSMA wire-chasing task and click **Peak difference**. At 14.078 s the left instrument positions are 93.19 mm apart. The recordings are aligned at their starts, so the distance reflects both path and timing. Export the paired values and check every row independently in Python. [Compare the trials](https://wu-make.github.io/episode-diff/en/?example=rosma) · [Read the sample report](https://wu-make.github.io/episode-diff/examples/rosma/report.html) · [Source data and reproduction](public/examples/rosma/)

[![Two gripper recordings at their largest right-tip difference, with the aligned plot below the videos](public/preview-en.jpg)](https://wu-make.github.io/episode-diff/en/)

The example follows a ring across a simulated workbench. Both runs place it successfully. A hands it over at 5.50 s and B at 6.25 s. Align those events and the right tool tips reach a **65.08 mm** separation about **1.958 s after the handoff**. Click the value to inspect that moment. The videos and telemetry use the same deterministic kinematics. [Example provenance and renderer](public/examples/provenance.txt)

## Bring two recordings

### A LeRobot v3 dataset

Choose **Import run → LeRobot v3** and select the local folder containing `meta/info.json`. Pick a task, two different episodes, a numeric feature and a shared camera. The workbench reads each episode’s Parquet rows and the selected camera’s interval inside its video shard. You can compare one feature component, inspect frames, or use either input alone. [Open the importer](https://wu-make.github.io/episode-diff/en/?import=lerobot) · [Layout and methods](https://wu-make.github.io/episode-diff/en/guide/#lerobot)

For a reproducible example, open the PushT dataset and choose episodes **1** and **2**. Aligned at their starts, `observation.state[0]` has a time-weighted mean absolute difference of **97.79 native units** across 118 paired times. Switch to the camera to see the pusher and T-shaped block. [PushT revision used here](https://huggingface.co/datasets/lerobot/pusht/tree/7628202a2180972f291ba1bc6723834921e72c19)

### Individual trajectories or clips

1. Select **Import run**, choose A and add its trajectory, its camera clip, or both from that trial. Select **Use this run**, then repeat for B.
2. Under **Align the runs at**, choose a shared event, the recording start or two manual timestamps. Each anchor is the instant its recording calls time zero. A separate scrubber for each manual timestamp helps locate the same action in the videos.
3. Under **What to compare**, choose a signal, such as right tool-tip position, gripper opening or video frame difference. Set the threshold and select **Run analysis**. Click the plot, peak or first threshold sample to seek. Space toggles playback. The arrow keys step through actual samples when the workbench background has focus.

Click **Handoff · 0 s** under the timeline to inspect the two handoffs together. The **Quick guide** beside Comparison setup explains the controls in place. On first load, the workbench computes the example and displays two stills from the peak. Playing or moving to another frame loads the corresponding videos.

| Input | What you can compare |
| --- | --- |
| Local LeRobot v3 folder | Two episodes of the same task, using a numeric feature component, a shared camera, or both. |
| MIRA v1 / v2 ZIP or extracted folder | Left and right tool-tip positions, gripper opening and recorded joint angles. |
| UTF-8 CSV / TSV | One or two XYZ triplets in metres or millimetres, or gripper opening from 0 to 1. Map custom headers in the import dialog. |
| Two videos, no telemetry | Compare frames from MP4, WebM, M4V or MOV files with a codec supported by your browser. Use the recording start or choose a timestamp in each clip. |
| Telemetry and synchronized video | Switch between numerical and visual comparisons. Each mode uses its own overlapping interval. The first trajectory sample corresponds to the start of its video. |

A minimal single-arm trajectory looks like this. Put an event on the row where it occurs. Sample times must increase strictly.

```csv
t_s,right_x_m,right_y_m,right_z_m,event
0.00,0.100,0.200,0.300,
0.05,0.102,0.198,0.300,grasp
0.10,0.105,0.198,0.301,
```

Try the complete [reference CSV](https://wu-make.github.io/episode-diff/examples/a.csv) and its [matching MP4](https://wu-make.github.io/episode-diff/examples/a.mp4).

## When the camera is all you have

For an insertion task, align both clips at the moment of contact. Select **Video frame difference** and run the comparison. Click a peak to return to both camera views. Drag the timeline to see where the changed pixels lie at another sampled time.

![Actual video report showing the sampled difference curve, the two peak frames and a map highlighting the ring and right gripper](public/frame-comparison.png)

The wider view is centre-cropped to the narrower aspect ratio. Both frames are resized to the same grid, at most 256 pixels on the long edge, with transparency composited on black. The score is the mean absolute difference over pixels and the three 8-bit sRGB channels, divided by 255 and expressed as a percentage. Black against white scores 100%. Red against black scores 33.33%. [Definition of mean absolute error](https://scikit-learn.org/stable/modules/generated/sklearn.metrics.mean_absolute_error.html)

Request 1, 4 or 12 pairs per second. The grid covers the shared interval, includes zero and both ends, and uses at most 241 pairs. The time-weighted mean uses trapezoidal integration. A peak or a threshold crossing is a sampled observation. Brief changes between samples can be missed. Camera motion, exposure, backgrounds and compression all affect the score. Use the same browser and camera setup for repeat measurements.

## Reading the trajectory comparison

Position difference is the 3D Euclidean distance between corresponding tips in a shared coordinate frame. Opening difference is expressed in percentage points. Joint difference uses the absolute difference of the supplied angles in degrees. Both recordings need the same joint convention and angle unwrapping.

The workbench compares the overlapping interval on the union of sample times, including the anchors and endpoints. Values are linearly interpolated. The mean is a trapezoidal time-weighted average over valid intervals. Missing values, skipped MIRA slots, scene changes and gaps above three median sample intervals are excluded from that average. Threshold times identify the first valid sampled value meeting the limit.

Open **Tool-tip path overlay** to see both paths in the XY, XZ or YZ plane. Clicking a path point seeks both runs. The overlay opens automatically for a pair of trajectory-only runs. Leave it open to include the selected projection in a Word or HTML report.

**Export report** downloads an editable Word document, a standalone HTML report with an embedded plot, or a CSV of sampled differences. Video reports include the peak frames and their difference map. Video CSV records both clip times, the RGB score, threshold, grid size and requested sampling rate. Telemetry CSV includes source timestamps, validity flags and the chosen threshold with its unit in the column name, such as `threshold_mm`. The HTML file opens offline and prints to PDF from a browser.

For repeated exports, use **Choose folder** under **Save location**, then **Save to folder**. The tab reuses the chosen destination and adds `(2)`, `(3)` and so on to duplicate names. Browsers that offer **Browser download** alone can still prompt for a destination through their download settings. You can also use **Save link as** on the link that appears after export.

## Run it locally

Use Node.js 22.12 or newer.

```sh
git clone https://github.com/wu-make/episode-diff.git
cd episode-diff
npm ci
npm run dev
```

Run `npm test` for parser, trajectory, colour and sampling checks and `npm run build` for the static site in `dist/`. Browser checks use Python 3.8+ (standard library) to verify each exported ROSMA sample. Build first, install Chromium with `npx playwright install chromium` and run `npm run test:browser`.

All imported files stay in the current browser tab. No account or API key is required. Reloading clears the session. Individual recordings support up to 200,000 samples, 64 MiB of telemetry and 512 MiB of video. LeRobot reads the chosen episode and feature (up to 200,000 rows and 4 million values per episode) and seeks in the shared camera file. Local codec and frame access depend on the browser and operating system. Decoding failures are reported in the workbench.

## Cite the software and data

Select **Cite this repository** on GitHub to copy the software citation. If you use the wire-chasing trials, cite the ROSMA authors as well. The two trajectory extracts retain the dataset’s CC BY 4.0 license. [Software citation](CITATION.cff) · [ROSMA dataset](https://doi.org/10.5281/zenodo.7100542)

Originally published as Episode Diff, this project keeps its repository and workbench URLs. If RoboRun Diff helped you investigate a run, a GitHub star helps others find it. For a format issue, a header and a few shareable rows are usually enough to start. [Open an issue](https://github.com/wu-make/episode-diff/issues) · [MIT license](LICENSE)
