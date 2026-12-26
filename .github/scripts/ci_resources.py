"""Read-only rolling CI comparison. Run with gh authenticated from the repo root."""

import io
import json
import math
import os
import re
import statistics
import subprocess
import sys
import zipfile
from datetime import datetime

WINDOW = 10
SEARCH = 20
AG = "Website — e2e (ag-ui)"
SITE = "Website — e2e (site "
BUILD = "Website — build local browser assets"
ANSWER = "Answer UI engine — browsers"
UNMETERED = {"CI — required", "Growth Research — Node 24", "PostHog — dashboards-as-code drift check"}


def seconds(start, end):
    return int((datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds())


def scope(jobs):
    # Compare the same checks across the browser split and asset extraction.
    names = {j["name"] for j in jobs}
    lanes = {n for n in names if n.startswith(ANSWER)}
    if lanes not in ({ANSWER}, {ANSWER + " (interactions)", ANSWER + " (playground)"}):
        return None
    if not {AG, "CI — required", *(SITE + f"{i}/3)" for i in range(1, 4))} <= names:
        return None
    return names - lanes - {BUILD}


def measurements(archive, run_id):
    # Read complete job logs only. Step logs would count the same samples twice.
    records = {}
    with zipfile.ZipFile(io.BytesIO(archive)) as logs:
        for path in logs.namelist():
            match = re.fullmatch(r"\d+_([^/]+)\.txt", path)
            if not match:
                continue
            with logs.open(path) as log:
                for line in log:
                    if b"RUNNER_RESOURCES {" not in line:
                        continue
                    record = json.loads(line.split(b"RUNNER_RESOURCES ", 1)[1])
                    if str(record["run_id"]) != str(run_id) or str(record["attempt"]) != "1":
                        raise ValueError("wrong run or attempt")
                    name = match[1]
                    if name in records:
                        raise ValueError("duplicate measurement")
                    cpu, ram = record["cpu_seconds"], record["peak_ram_mib"]
                    if not (math.isfinite(cpu) and cpu >= 0 and ram > 0 and math.isfinite(ram)):
                        raise ValueError("invalid resource counters")
                    records[name] = (cpu, ram)
    return records


def summarize(run, jobs, records):
    expected = {j["name"].replace("/", "_") for j in jobs if j["name"] not in UNMETERED}
    if expected != records.keys():
        raise ValueError(f"unmatched telemetry ({len(records)}/{len(expected)})")
    waits = [seconds(j["created_at"], j["started_at"]) for j in jobs]
    durations = [seconds(j["started_at"], j["completed_at"]) for j in jobs]
    if min(waits + durations) < 0:
        raise ValueError("invalid timestamps")
    site = [j for j in jobs if j["name"].startswith(SITE) or j["name"] == BUILD]
    return {
        "Measured CPU (s)": sum(cpu for cpu, _ in records.values()),
        "Peak runner RAM (MiB)": max(ram for _, ram in records.values()),
        "Runner time (s)": sum(durations),
        "Total job wait (s)": sum(waits),
        "Longest job wait (s)": max(waits),
        "Workflow elapsed (s)": seconds(run["created_at"], run["updated_at"]),
        "Site build and shards elapsed (s)": seconds(min(j["created_at"] for j in site),
                                                     max(j["completed_at"] for j in site)),
        "AG-UI CPU (s)": records[AG][0],
        "AG-UI peak RAM (MiB)": records[AG][1],
    }


def collect(repo):
    def api(path):
        return subprocess.check_output(["gh", "api", f"repos/{repo}/actions/{path}"], timeout=60)

    runs = json.loads(api(f"workflows/ci.yml/runs?event=merge_group&status=success&per_page={SEARCH}"))
    reference = None
    samples = []
    for run in runs["workflow_runs"]:
        if run["run_attempt"] != 1 or not (run["head_branch"] or "").startswith("gh-readonly-queue/main/"):
            continue
        rid = run["id"]
        endpoint = f"runs/{rid}/attempts/1/jobs?per_page=100"
        data = json.loads(api(endpoint))
        jobs = data["jobs"]
        for page in range(2, math.ceil(data["total_count"] / 100) + 1):
            jobs.extend(json.loads(api(f"{endpoint}&page={page}"))["jobs"])
        if data["total_count"] != len(jobs):
            raise ValueError("incomplete job list")
        jobs = [j for j in jobs if j["conclusion"] != "skipped"]
        if any(j["conclusion"] != "success" for j in jobs):
            continue
        selected = scope(jobs)
        if not selected or (reference is not None and selected != reference):
            continue
        try:
            metrics = measurements(api(f"runs/{rid}/logs"), rid)
            values = summarize(run, jobs, metrics)
        except (ValueError, KeyError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
            if not samples:
                raise
            print(f"Excluded run {rid} ({error})", file=sys.stderr)
            continue
        reference = selected
        samples.append((rid, values, len(metrics), len(jobs)))
        if len(samples) == WINDOW + 1:
            break
    return samples


def report(repo, samples):
    if not samples:
        raise ValueError("no eligible merge group runs")
    rid, latest, measured, total = samples[0]
    previous = samples[1:]
    print("## Rolling CI resources\n")
    print(f"Latest eligible run [{rid}](https://github.com/{repo}/actions/runs/{rid}) "
          f"recorded CPU and RAM for {measured} of {total} executed jobs.\n")
    print("Successful main merge groups on attempt one, matching check names across the "
          f"Answer UI split and shared site build. Search covers {SEARCH} recent successes. "
          "Wait runs from job creation to start. Parallel waits overlap. Lower is better.\n")
    if not previous:
        print("First sample for this scope. No prior baseline yet.\n")
    print("| Metric | Latest | Prior median | Prior p90 | Change vs median |")
    print("|---|---:|---:|---:|---:|")
    for key, value in latest.items():
        history = sorted(row[key] for _, row, _, _ in previous)
        cells = "— | — | —"
        if history:
            median = statistics.median(history)
            p90 = history[math.ceil(.9 * len(history)) - 1]
            delta = f"{value / median - 1:+.1%}" if median else "—"
            cells = f"{median:,.1f} | {p90:,.1f} | {delta}"
        print(f"| {key} | {value:,.1f} | {cells} |")
    print(f"\nPrior runs ({len(previous)} of up to {WINDOW})\n")
    for run_id, _, count, size in previous:
        print(f"- [{run_id}](https://github.com/{repo}/actions/runs/{run_id}) ({count}/{size} measured)")


if __name__ == "__main__":
    repository = os.environ.get("GITHUB_REPOSITORY", "cacheplane/threadplane")
    report(repository, collect(repository))
