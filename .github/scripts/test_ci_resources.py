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
                        run_attempt=1, head_branch="gh-readonly-queue/main/pr-123-" + "a" * 40)

    def test_parallel_waits_peak_and_step_deduplication(self):
        records = ci.measurements(archive(7, self.names), 7)
        metrics = ci.summarize(self.run, self.jobs, ci.job_metrics(self.jobs, records))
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
            ci.job_metrics(self.jobs, {})

    def test_match_both_layouts_and_reject_partial_suites(self):
        split = [j for j in self.jobs if j["name"] != ci.ANSWER]
        split.extend([job(ci.BUILD), job(ci.ANSWER + " (interactions)")])
        self.assertIsNone(ci.scope(split))
        split.append(job(ci.ANSWER + " (playground)"))
        self.assertEqual(ci.scope(split), ci.scope(self.jobs))
        self.assertIsNone(ci.scope(self.jobs[1:]))

    def test_chat_history_requires_the_complete_old_or_new_browser_group(self):
        old = [job(f"examples/chat — e2e ({browser})") for browser in ("chromium", "firefox", "webkit")]
        new = [job("examples/chat — e2e (history)")]
        self.assertEqual(ci.scope(self.jobs + old), ci.scope(self.jobs + new))
        self.assertIsNone(ci.scope(self.jobs + old[:-1]))
        self.assertIsNone(ci.scope(self.jobs + old + new))
        self.assertNotEqual(ci.scope(self.jobs), ci.scope(self.jobs + new))

    def test_window_skips_retries_scope_drift_and_unmerged_candidates(self):
        runs = [dict(self.run, id=i, head_sha=str(i) * 40) for i in range(8)]
        runs[0]["run_attempt"] = 2
        runs[1]["head_branch"] = "gh-readonly-queue/main/pr-456-" + "a" * 40

        def api(args, **kwargs):
            path = args[-1]
            if "/commits?" in path:
                return json.dumps([{"sha": str(i) * 40} for i in (0, 2, 3, 5, 6, 7)])
            if "workflows" in path:
                return json.dumps({"workflow_runs": runs})
            rid = int(path.split("runs/")[1].split("/")[0])
            if "jobs?" in path:
                jobs = self.jobs + ([job("extra")] if rid == 3 else [])
                if rid == 2:
                    # A skipped matrix can push required checks onto page two.
                    page = jobs if "&page=2" in path else [{"conclusion": "skipped"}] * 100
                    return json.dumps(dict(jobs=page, total_count=100 + len(jobs)))
                return json.dumps(dict(jobs=jobs, total_count=len(jobs)))
            return archive(rid, self.names + (["extra"] if rid == 3 else []))

        with patch("ci_resources.subprocess.check_output", side_effect=api), patch("ci_resources.WINDOW", 2):
            samples, replaced, shared = ci.collect("a/b")
            self.assertEqual([r[0] for r in samples], [2, 5, 6])
            self.assertEqual(replaced, [(4, 60)])
            self.assertEqual([r[0] for r in shared[ci.AG]], [2, 3, 5])
            self.assertEqual([r[0] for r in shared["extra"]], [3])
            self.assertNotIn("CI — required", shared)

    def test_shared_job_without_full_scope_and_zero_wait(self):
        name = "Library — native"
        jobs = [job(name), job("CI — required")]
        self.assertIsNone(ci.scope(jobs))
        rows = ci.job_metrics(jobs, {name: (21, 450)})
        self.assertEqual(rows[name], (21, 450, 10, 4))
        self.assertEqual(rows["CI — required"], (None, None, 10, 4))
        shared = {name: [(7, rows[name]), (6, (10, 300, 11, 0)), (5, (20, 500, 13, 0))]}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            ci.report("a/b", [], shared=shared)
        self.assertIn("| 2 | 21.0 / 15.0 (+6.0) | 450.0 / 400.0 (+50.0) | "
                      "10.0 / 12.0 (-2.0) | 4.0 / 0.0 (+4.0) |", out.getvalue())
        self.assertNotIn("Workflow elapsed", out.getvalue())

    def test_shared_job_rejects_colliding_paths_and_invalid_duration(self):
        with self.assertRaises(ValueError):
            ci.job_metrics([job("a/b"), job("a_b")], {"a_b": (1, 2)})
        with self.assertRaises(ValueError):
            ci.job_metrics([dict(job("a"), completed_at=self.run["created_at"])], {"a": (1, 2)})

    def test_latest_is_excluded_from_baseline(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            ci.report("a/b", [(i, {"s": v}, 3, 4) for i, v in enumerate([99, 1, 3, 5])])
        self.assertIn("| 99.0 | 3.0 | 5.0 | +3200.0% |", out.getvalue())


if __name__ == "__main__":
    unittest.main()
