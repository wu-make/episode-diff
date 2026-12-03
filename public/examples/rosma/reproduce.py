"""Independently check the two ROSMA Wire Chaser I extracts and their browser export."""

import argparse
import csv
import hashlib
import math
from bisect import bisect_left
from datetime import datetime
from pathlib import Path
from statistics import median


HERE = Path(__file__).resolve().parent
SHA256 = {
    "04": "6c588c608d77a7a8ccb08c320ff1c3af3dbcb2ccb4b5f2f9134391948ef69aa7",
    "05": "ad5865e2d620d257d9cc6865803414dfa3483b01c26e1b6013f1999daa67552a",
}
FIELDS = ["t_ms"] + [
    f"{side}_{axis}_m" for side in ("right", "left") for axis in "xyz"
]


def extract(directory, trial):
    path = directory / f"X07_Wire_Chaser_I_{trial}.csv"
    if hashlib.sha256(path.read_bytes()).hexdigest() != SHA256[trial]:
        raise ValueError(f"Original file checksum differs: {path}")
    rows = []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["Date"].startswith("Date:"):
                if not all(v == "NaN" for k, v in row.items() if k != "Date"):
                    raise ValueError("Unexpected timestamp footer")
                continue
            stamp = datetime.strptime(row["Date"], "%Y-%m-%d.%H:%M:%S.%f")
            if not rows:
                origin = stamp
            delta = stamp - origin
            ms = (delta.days * 86400 + delta.seconds) * 1000 + delta.microseconds // 1000
            xyz = [
                row[f"{arm}_position_{axis}"]
                for arm in ("PSM1", "PSM2") for axis in "xyz"
            ]
            rows.append([str(ms), *xyz])
    return rows


def read_trial(trial, originals):
    with (HERE / f"{trial}.csv").open(encoding="utf-8", newline="") as stream:
        reader = csv.reader(stream)
        if next(reader) != FIELDS:
            raise ValueError(f"Unexpected columns in trial {trial}")
        rows = list(reader)
    if len(rows) < 2 or any(len(row) != len(FIELDS) for row in rows):
        raise ValueError(f"Incomplete trajectory in trial {trial}")
    if originals and rows != extract(originals, trial):
        raise ValueError(f"Trial {trial} differs from the Zenodo original")
    times = [int(row[0]) for row in rows]
    poses = [tuple(map(float, row[4:7])) for row in rows]  # PSM2, metres
    intervals = [b - a for a, b in zip(times, times[1:])]
    if (
        times[0] != 0
        or min(intervals) <= 0
        or max(intervals) > 3 * median(intervals)
        or any(not math.isfinite(float(v)) for row in rows for v in row[1:])
    ):
        raise ValueError(f"Expected a continuous, finite recording in trial {trial}")
    return times, poses


def position(times, poses, t):
    i = bisect_left(times, t)
    if times[i] == t:
        return poses[i]
    fraction = (t - times[i - 1]) / (times[i] - times[i - 1])
    return tuple(a + fraction * (b - a) for a, b in zip(poses[i - 1], poses[i]))


def verify_export(path, grid, distances):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    if len(rows) != len(grid):
        raise ValueError(f"Expected {len(grid)} exported rows, found {len(rows)}")
    for i, (row, t, distance) in enumerate(zip(rows, grid, distances)):
        for key in ("aligned_s", "run_a_s", "run_b_s", "source_a_s", "source_b_s"):
            if not math.isclose(float(row[key]), t / 1000, rel_tol=0, abs_tol=1e-9):
                raise ValueError(f"Row {i + 1} has a different {key}")
        measured = float(row["leftTip_diff_mm"])
        if (
            not math.isclose(measured, distance, rel_tol=0, abs_tol=1e-7)
            or row["valid"] != "1"
            or row["connected_to_previous"] != str(int(i > 0))
        ):
            raise ValueError(f"Row {i + 1} has a different distance or validity flag")
    print(f"Verified every time, distance and validity flag in {len(rows)} exported rows.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--originals", type=Path, help="directory containing both original Zenodo CSVs")
    parser.add_argument("--export", type=Path, help="CSV downloaded from the default ROSMA comparison")
    args = parser.parse_args()
    a, b = (read_trial(trial, args.originals) for trial in SHA256)
    end = min(a[0][-1], b[0][-1])
    grid = sorted(t for t in set(a[0]).union(b[0]) if t <= end)
    distances = [1000 * math.dist(position(*a, t), position(*b, t)) for t in grid]
    area = math.fsum(
        (end_ms - start_ms) * (left + right) / 2
        for start_ms, end_ms, left, right in zip(grid, grid[1:], distances, distances[1:])
    )
    peak = max(range(len(grid)), key=distances.__getitem__)
    first = next(t for t, d in zip(grid, distances) if d >= 10)
    print(f"A: {len(a[0])} samples, {a[0][-1]/1000:.3f} s. B: {len(b[0])} samples, {b[0][-1]/1000:.3f} s.")
    print(f"Left tip (PSM2), {len(grid)} paired times, {end/1000:.3f} s overlap.")
    print(f"Time-weighted mean {area/end:.9f} mm. Peak {distances[peak]:.9f} mm at {grid[peak]/1000:.3f} s.")
    print(f"First sampled distance at or above 10 mm: {first/1000:.3f} s.")
    if args.export:
        verify_export(args.export, grid, distances)


if __name__ == "__main__":
    main()
