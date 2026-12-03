# ROSMA Wire Chaser I

Two dry-lab repetitions on the da Vinci Research Kit, recorded under X07. Trial 04 contains 1,230 samples over 24.576 s. Trial 05 contains 790 over 15.778 s. Each row is a measured pose at its original sampling instant. [Open the comparison](https://wu-make.github.io/episode-diff/en/?example=rosma) · [Read the exported report](https://wu-make.github.io/episode-diff/examples/rosma/report.html)

## Source and attribution

Irene Rivas-Blanco, Carlos Pérez-del-Pulgar, Andrea Mariani and Giuseppe Tortora published *Training dataset from the Da Vinci Research Kit* under CC BY 4.0. The same license covers the two derived CSVs here. Please credit the data authors and identify any further changes when reusing them. The software is distributed under the repository’s MIT license. [Fixed Zenodo record](https://doi.org/10.5281/zenodo.7100542) · [ROSMA methods and channel definitions](https://arxiv.org/abs/2102.03643) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

| Extract | Original file |
| --- | --- |
| [04.csv](04.csv) | [X07_Wire_Chaser_I_04.csv](https://zenodo.org/api/records/7100542/files/X07_Wire_Chaser_I_04.csv/content) |
| [05.csv](05.csv) | [X07_Wire_Chaser_I_05.csv](https://zenodo.org/api/records/7100542/files/X07_Wire_Chaser_I_05.csv/content) |

The first column is the original `Date` in elapsed integer milliseconds since that run’s first row. `right_{x,y,z}_m` copies `PSM1_position_{x,y,z}` and `left_{x,y,z}_m` copies `PSM2_position_{x,y,z}`. The recorded coordinates remain in metres. We omitted other channels and the terminal date footer filled with NaNs. All timed poses are present. The extracts contain no video or gesture annotations.

## Reproduce the result

At the repository root, run the reference calculation with Python 3.8 or newer. It uses the standard library and works offline with the bundled CSVs.

```sh
python public/examples/rosma/reproduce.py
```

The workbench opens on the left instrument (PSM2), aligned at the two recording starts. At time zero the tips are already 30.84 mm apart. The comparison spans 15.778 s. Across 1,579 paired times the trapezoidal time-weighted mean is **61.114360853 mm**. The maximum sampled distance is **93.193478045 mm at 14.078 s**. Differences include starting position, path and timing. Evaluating gesture execution or skill would require additional annotations and a validated outcome.

For a full check, download the two originals above to a directory. In the workbench, choose **Export report → CSV** with the default ROSMA settings. Pass the paths to the script. It checks the source files’ SHA-256 digests, compares every extracted column with the originals, then checks all five time columns, each distance and both validity flags in the exported CSV. Distance tolerance is 0.0000001 mm to allow for the CSV’s decimal rounding.

```sh
python public/examples/rosma/reproduce.py --originals path/to/originals --export path/to/report.csv
```
