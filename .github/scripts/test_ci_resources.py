import contextlib
import io
import json
import unittest
import zipfile
from unittest.mock import patch

import ci_resources as ci


def job(name):
    return dict(name=name, conclusion="success", created_at="2026-12-01T00:00:01Z",
                started_at="2026-12-01T00:00:05Z", completed_at="2026-12-01T00:00:15Z")


def archive(rid, names, duplicate=False):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as logs:
        for i, name in enumerate(names):
            data = json.dumps(dict(run_id=str(rid), attempt="1", cpu_seconds=13.25, peak_ram_mib=400+i))
            line = f"2026-12-01T00:00:05Z RUNNER_RESOURCES {data}\n"
            logs.writestr(f"{i}_{name.replace('/', '_')}.txt", line * (2 if duplicate else 1))
            logs.writestr(f"{name}/1_step.txt", line)
    return buf.getvalue()


class Resources(unittest.TestCase):
    def setUp(self):
        self.names = [ci.AG, ci.ANSWER, *(ci.SITE + f"{i}/3)" for i in range(1, 4))]
        self.jobs = [job(n) for n in self.names + ["CI — required"]]
        self.run = dict(created_at="2026-12-01T00:00:00Z", updated_at="2026-12-01T00:00:16Z",
                        run_attempt=1, head_branch="gh-readonly-queue/main/pr-123-abc")

    def test_parallel_waits_peak_and_step_deduplication(self):
        records = ci.measurements(archive(7, self.names), 7)
        metrics = ci.summarize(self.run, self.jobs, records)
        self.assertEqual(metrics["Measured CPU (s)"], 66.25)
        self.assertEqual(metrics["Peak runner RAM (MiB)"], 404)
        self.assertEqual(metrics["Runner time (s)"], 60)
        self.assertEqual(metrics["Total job wait (s)"], 24)
        self.assertEqual(metrics["Longest job wait (s)"], 4)
        self.assertEqual(metrics["Workflow elapsed (s)"], 16)
        self.assertEqual(metrics["Site build and shards elapsed (s)"], 14)

    def test_incomplete_or_misattributed_telemetry_cannot_lower_baseline(self):
        with self.assertRaises(ValueError):
            ci.measurements(archive(7, self.names), 8)
        with self.assertRaises(ValueError):
            ci.measurements(archive(7, self.names, duplicate=True), 7)
        with self.assertRaises(ValueError):
            ci.summarize(self.run, self.jobs, {})

    def test_match_both_layouts_and_reject_partial_suites(self):
        split = [j for j in self.jobs if j["name"] != ci.ANSWER]
        split.extend([job(ci.BUILD), job(ci.ANSWER + " (interactions)")])
        self.assertIsNone(ci.scope(split))
        split.append(job(ci.ANSWER + " (playground)"))
        self.assertEqual(ci.scope(split), ci.scope(self.jobs))
        self.assertIsNone(ci.scope(self.jobs[1:]))

    def test_window_skips_retries_and_scope_drift(self):
        runs = [dict(self.run, id=i) for i in range(6)]
        runs[0]["run_attempt"] = 2

        def api(args, **kwargs):
            path = args[-1]
            if "workflows" in path:
                return json.dumps({"workflow_runs": runs})
            rid = int(path.split("runs/")[1].split("/")[0])
            if "jobs?" in path:
                jobs = self.jobs + ([job("extra")] if rid == 2 else [])
                if rid == 1:
                    # A skipped matrix can push required checks onto page two.
                    page = jobs if "&page=2" in path else [{"conclusion": "skipped"}] * 100
                    return json.dumps(dict(jobs=page, total_count=100 + len(jobs)))
                return json.dumps(dict(jobs=jobs, total_count=len(jobs)))
            return archive(rid, self.names)

        with patch("ci_resources.subprocess.check_output", side_effect=api), patch("ci_resources.WINDOW", 2):
            self.assertEqual([r[0] for r in ci.collect("a/b")], [1, 3, 4])

    def test_latest_is_excluded_from_baseline(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            ci.report("a/b", [(i, {"s": v}, 3, 4) for i, v in enumerate([99, 1, 3, 5])])
        self.assertIn("| 99.0 | 3.0 | 5.0 | +3200.0% |", out.getvalue())


if __name__ == "__main__":
    unittest.main()
