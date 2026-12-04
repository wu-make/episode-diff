# RoboRun Diff · Robot trajectory and video comparison

Both trials put the ring on the peg. In the second one, the right gripper took a detour. Did it happen before or after the handoff?

Line up the handoffs and scrub both runs together. With telemetry, you can measure how far apart the tool tips were. With just two clips, you can see which parts of the image changed. RoboRun Diff runs in your browser and keeps your recordings on your machine. Use it to review teleoperation demonstrations, imitation learning datasets or repeated surgical robotics bench trials.

[**▶ Open the workbench**](https://wu-make.github.io/episode-diff/en/)　 [**📂 Import LeRobot v3**](https://wu-make.github.io/episode-diff/en/?import=lerobot)　 [User guide](https://wu-make.github.io/episode-diff/en/guide/) · [简体中文](README.md)

[![Two synchronized ring handoffs and their pixel difference map. At 1.97 seconds after handoff, the right gripper and ring stand out.](docs/media/handoff-still.png)](docs/media/handoff.gif)

A and B are simulated recordings. The workbench computed the right-hand map at the same aligned time. Brighter pixels mark a larger colour change. [Watch the handoff (4-second GIF)](docs/media/handoff.gif) · [Scrub the camera demo](https://wu-make.github.io/episode-diff/en/?view=video)

## Three comparisons you can reproduce

| Recording | What to look for |
| --- | --- |
| Ring handoff · telemetry and video | A hands over the ring at 5.50 s and B at 6.25 s. With the handoffs at zero, the first sampled right-tip separation of at least 10 mm occurs at **+0.708 s**. Click **Peak difference** to see the detour, **65.08 mm at +1.958 s**. [Compare the handoffs](https://wu-make.github.io/episode-diff/en/) · [How the example was recorded](public/examples/provenance.txt) |
| ROSMA Wire Chaser I · measured tool paths | Repetitions 04 and 05 were recorded on the da Vinci Research Kit (dVRK). Aligned at their starts, the left instrument positions are **93.19 mm apart at 14.078 s**. The time-weighted mean over the 15.778 s overlap is **61.11 mm**. Starting position, path and pace all contribute to the distance. [Compare the trials](https://wu-make.github.io/episode-diff/en/?example=rosma) · [Read the exported report](https://wu-make.github.io/episode-diff/examples/rosma/report.html) |
| PushT · LeRobot v3 | Pick episodes **1** and **2** from the linked revision. Align at the starts and compare the first component of `observation.state`. The time-weighted mean absolute difference across 118 paired times is **97.79 in the dataset’s own units**. Switch to `observation.image` to see what the pusher and block were doing. [Get this PushT revision](https://huggingface.co/datasets/lerobot/pusht/tree/7628202a2180972f291ba1bc6723834921e72c19) |

<details>
<summary>See the full workbench</summary>

![The workbench with two recordings, a shared playback timeline, alignment controls and a clickable tool-tip distance plot.](public/preview-en.jpg)

</details>

## Bring your own recordings

For individual files, choose **Import run**, add A’s files, give the trial a name if you like, and select **Use this run**. Repeat for B. The LeRobot importer lets you pick both episodes in one go.

| What you have | How to open it |
| --- | --- |
| **Local LeRobot v3 dataset** | Select the root containing `meta/info.json`, a task and two different episodes. Pick a numeric feature, a shared camera, or both. The workbench reads the Parquet row ranges and the selected camera’s time windows from the episode index. Episodes can share an MP4. |
| **CSV / TSV telemetry** | Drop one UTF-8 table into A and one into B. Compare XYZ or gripper opening for one or both arms. Map your time, XYZ, opening and optional event headers under **CSV columns and units**. Times can be seconds or milliseconds, coordinates metres or millimetres. |
| **MIRA v1 / v2 recording** | Select a ZIP, its extracted folder or the trajectory JSONL. Align on events such as grasp or release. Compare tool-tip positions, gripper openings and up to seven recorded joint angles per arm. |
| **Two camera clips** | Select a video for each side, then locate the same action in both clips. MP4, WebM, M4V and MOV work with a codec your browser can decode. |
| **Telemetry and synchronized video** | Add the same trial’s trajectory and video to each side. You can also attach the video later. The first trajectory sample should correspond to the start of its video. Each comparison uses the overlap of its own inputs. |

For Hugging Face’s LeRobotDataset v3.0 format, scalar and one-dimensional numeric features such as `observation.state` and `action` are compared one component at a time in native units. Camera comparison reads external files declared as `video`. For an `image` column stored inside Parquet, export it as a clip first and use the two-video workflow. [Supported LeRobot layout](https://wu-make.github.io/episode-diff/en/guide/#lerobot)

<details>
<summary>Download the PushT example (about 7.7 MB)</summary>

With the Hugging Face CLI installed, run this command. In **Import run → LeRobot v3**, select the new `pusht` folder.

```sh
hf download lerobot/pusht --repo-type dataset --revision 7628202a2180972f291ba1bc6723834921e72c19 --local-dir pusht
```

</details>

<details>
<summary>See a minimal CSV or download a matched pair of practice files</summary>

Times must increase strictly. This example records one arm in metres, with an optional `event` on the row where the grasp occurred.

```csv
t_s,right_x_m,right_y_m,right_z_m,event
0.00,0.100,0.200,0.300,
0.05,0.102,0.198,0.300,grasp
0.10,0.105,0.198,0.301,
```

[A trajectory](https://wu-make.github.io/episode-diff/examples/a.csv) · [A video](https://wu-make.github.io/episode-diff/examples/a.mp4)　 [B trajectory](https://wu-make.github.io/episode-diff/examples/b.csv) · [B video](https://wu-make.github.io/episode-diff/examples/b.mp4)

</details>

## Align, replay and inspect

1. **Choose time zero.** An alignment anchor is the instant each run calls zero. Use the recording starts, a shared labelled event, or a separate manual timestamp in each clip. Repeated events are paired by occurrence. Negative times precede the anchor.
2. **Choose a signal.** A signal is the quantity you want to compare, such as right tool-tip position, gripper opening, a joint angle or video frame difference. Set a threshold in that signal’s units and select **Run analysis**. Click the plot, peak or first sample at threshold to seek both runs together.
3. **Follow the path.** For tip position, open **Tool-tip path overlay** and switch between XY, XZ and YZ. Clicking a point seeks to that time. The overlay opens automatically for two trajectory-only runs. Use the timeline to return to zero, Space to play or pause, and the arrow keys to step through samples when the workbench has focus. Playback speeds are 0.25×, 0.5×, 1× and 2×.

The **Quick guide** beside Comparison setup explains the controls in place. After changing a signal, anchor or threshold, run the analysis again to export the new results. You can cancel video sampling and restart at a lower rate. The handoff demo loads the trajectories and two peak stills first. Playing or seeking to another frame loads the videos.

### How the measurements work

- **Trajectories.** Over the shared interval, the workbench linearly interpolates on the union of both sets of sample times, including zero and both ends. Tool-tip separation is the 3D Euclidean distance in a shared coordinate frame, in mm. Gripper opening uses the absolute difference of the 0–1 openings, in percentage points. MIRA joint angles use the absolute difference of the supplied unwrapped angles in degrees. Both runs need the same angle convention.
- **Gaps.** Missing values, skipped MIRA slots, scene changes and gaps longer than three median sample intervals break the curve. The mean uses trapezoidal time weights over valid intervals. The peak and first sample at threshold refer to times actually compared.
- **Video.** The wider view is centre-cropped to the shared aspect ratio. Both frames are resized to one grid, at most 256 pixels on the long edge, with transparency composited on black. The mean absolute difference over pixels and three 8-bit sRGB channels (RGB MAE) is divided by 255 and expressed as a percentage. Black against white scores 100%, black against red 33.33%. Choose 1, 4 or 12 pairs per second, up to 241 pairs including zero and the endpoints. The mean is time-weighted. Short changes can fall between samples. Lighting, camera position and compression affect the score. [See the peak frames and difference map from an actual report](public/frame-comparison.png)

## Take the comparison back to your lab notes

| Export | What’s in the file |
| --- | --- |
| **Word (.docx)** | An editable report with the alignment, metrics, plot and your notes. Leave the path overlay open to include the chosen projection. Video reports include both original peak frames and their difference map. |
| **Standalone HTML** | The same text and figures in one file. Open it offline, share it with a colleague, or print to PDF from the browser. [Open a sample report](https://wu-make.github.io/episode-diff/examples/rosma/report.html) |
| **Aligned CSV** | Each row records the aligned time, both source clocks, difference and threshold. Trajectory rows include validity and continuity flags, with units in names such as `threshold_mm`. Video rows include the grid size and requested rate. LeRobot exports identify the task, episodes and feature or camera. Video rows also give the seek times in the shared MP4. |

Under **Export report → Save location**, choose a lab folder to reuse in the current tab. Repeated saves append `(2)`, `(3)` and so on. If your browser offers **Browser download**, its download settings can prompt for a destination, or you can use **Save link as** after export. Reloading clears the imported recordings. Export anything you want to keep first.

## Reproduce the numbers and run locally

The ROSMA example includes both extracted trajectories and an independent Python reference. Python 3.8+ and its standard library can reproduce all 1,579 paired times offline. If you exported a CSV with the default ROSMA settings, substitute its path in the second command to check the timestamps, distances and continuity flags row by row. [Data sources and reproduction notes](public/examples/rosma/)

```sh
python public/examples/rosma/reproduce.py
python public/examples/rosma/reproduce.py --export rosma.csv
```

Local development uses Node.js 22.12+. The built site can run on a static host.

```sh
git clone https://github.com/wu-make/episode-diff.git
cd episode-diff
npm ci
npm run dev
```

`npm test` covers parsers, units, interpolation, gaps and RGB arithmetic. `npm run build` writes the static site to `dist/`. After building, run `npx playwright install chromium` and `npm run test:browser` to check clips with known pixel values and files exported through the workbench. [![Main branch tests and publication](https://github.com/wu-make/episode-diff/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/wu-make/episode-diff/actions/workflows/pages.yml)

Individual recordings support up to 200,000 samples, 64 MiB of telemetry and 512 MiB of video per run. LeRobot reads the selected episode and feature, up to 200,000 rows and 4 million values per episode. The site runs without an account, backend or API key. Local video decoding depends on the browser and operating system.

## Citation and feedback

The code is MIT-licensed. Select **Cite this repository** on GitHub to copy the software citation. When using the two ROSMA trajectories, also credit the dataset authors under CC BY 4.0. [Software citation](CITATION.cff) · [ROSMA dataset](https://doi.org/10.5281/zenodo.7100542) · [MIT license](LICENSE)

If RoboRun Diff helped you track down a difference in a demonstration, a **Star** is welcome. For import issues, a header, a few shareable rows and the result you expected are a good starting point. The project was originally published as Episode Diff and keeps its original URLs. [Open an issue](https://github.com/wu-make/episode-diff/issues)
