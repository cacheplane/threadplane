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
    # Compare the same three Playwright projects before and after consolidation.
    split = {f"examples/chat — e2e ({browser})" for browser in ("chromium", "firefox", "webkit")}
    shared = "examples/chat — e2e (history)"
    if names & split:
        if not split <= names or shared in names:
            return None
        names = (names - split) | {shared}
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
    # The queue fast-forwards main to the tested commit. Missing evidence
    # (including a candidate still waiting to merge) never sets the baseline.
    history = subprocess.check_output(
        ["gh", "api", f"repos/{repo}/commits?sha=main&per_page=100"], timeout=60)
    landed = {commit["sha"] for commit in json.loads(history)}
    merged_prs = set()
    replaced = []
    reference = None
    samples = []
    for run in runs["workflow_runs"]:
        match = re.fullmatch(r"gh-readonly-queue/main/pr-([1-9]\d*)-[0-9a-f]{40}", run["head_branch"] or "")
        if run["run_attempt"] != 1 or not match:
            continue
        number = match[1]
        merged = run["head_sha"] in landed
        if merged:
            merged_prs.add(number)
        elif number not in merged_prs:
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
        if not merged:
            replaced.append((rid, sum(seconds(j["started_at"], j["completed_at"]) for j in jobs)))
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
    return samples, replaced


def report(repo, samples, replaced=()):
    if not samples:
        raise ValueError("no eligible merge group runs")
    rid, latest, measured, total = samples[0]
    previous = samples[1:]
    print("## Rolling CI resources\n")
    print(f"Latest eligible run [{rid}](https://github.com/{repo}/actions/runs/{rid}) "
          f"recorded CPU and RAM for {measured} of {total} executed jobs.\n")
    print("Successful first-attempt merge groups present in the last 100 main commits, "
          f"matching equivalent job layouts. Search covers up to {SEARCH} recent successes. "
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
    if replaced:
        print("\n### Superseded successes excluded from this window\n")
        print("Full runner time for older candidates of the same PR. Only work after replacement could be saved.\n")
        for run_id, duration in replaced:
            print(f"- [{run_id}](https://github.com/{repo}/actions/runs/{run_id}) ({duration:,} runner seconds)")


if __name__ == "__main__":
    repository = os.environ.get("GITHUB_REPOSITORY", "cacheplane/threadplane")
    report(repository, *collect(repository))
