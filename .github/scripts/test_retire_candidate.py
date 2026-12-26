import json
import unittest
from unittest.mock import Mock, mock_open, patch

import retire_candidate as ci


class Retirement(unittest.TestCase):
    def setUp(self):
        self.new = dict(id=55, workflow_id=10, run_number=44, run_attempt=1,
                        event="merge_group", path=".github/workflows/ci.yml", status="in_progress",
                        head_branch="gh-readonly-queue/main/pr-1975-" + "a" * 40,
                        head_sha="b" * 40, created_at="2026-12-26T21:54:31Z",
                        head_repository={"full_name": "org/repo"}, repository={"full_name": "org/repo"})
        self.old = dict(self.new, id=53, run_number=42, head_sha="c" * 40,
                        created_at="2026-12-26T21:50:36Z",
                        head_branch="gh-readonly-queue/main/pr-1975-" + "d" * 40)

    def run_check(self, old, new=None, current=None):
        active = Mock(return_value=current or self.new["head_sha"])
        cancel = Mock()
        ci.retire("org/repo", new or self.new, [old], active, cancel)
        return active, cancel

    def test_only_the_older_candidate_is_cancelled(self):
        for status in ("in_progress", "queued"):
            active, cancel = self.run_check(dict(self.old, status=status))
            active.assert_called_once_with("1975")
            cancel.assert_called_once_with(53)

    def test_other_runs_never_qualify(self):
        for change in [
            dict(event="pull_request"), dict(event="push"), dict(event="workflow_dispatch"),
            dict(head_repository={"full_name": "elsewhere/repo"}),
            dict(repository={"full_name": "elsewhere/repo"}), dict(workflow_id=11),
            dict(path=".github/workflows/other.yml"), dict(run_attempt=2),
            dict(status="completed"), dict(id=55), dict(run_number=45),
            dict(head_sha=self.new["head_sha"]), dict(head_branch=self.new["head_branch"]),
            dict(head_branch=self.old["head_branch"].replace("1975", "19750")),
            dict(head_branch=self.old["head_branch"].replace("main", "release")),
            dict(head_branch="gh-readonly-queue/main/pr-1975-invalid"), dict(head_sha=None),
            dict(created_at=self.new["created_at"]),
        ]:
            with self.subTest(change=change):
                active, cancel = self.run_check(dict(self.old, **change))
                active.assert_not_called()
                cancel.assert_not_called()

    def test_ignore_stale_untrusted_or_unconfirmed_requests(self):
        for change in [dict(event="pull_request"), dict(status="completed"), dict(run_attempt=2),
                       dict(head_branch="main"), dict(head_repository=None), dict(head_sha=None)]:
            _, cancel = self.run_check(self.old, new=dict(self.new, **change))
            cancel.assert_not_called()
        for sha in ("missing", "e" * 40, self.old["head_sha"]):
            _, cancel = self.run_check(self.old, current=sha)
            cancel.assert_not_called()

    def test_api_failure_leaves_ci_running(self):
        cancel = Mock()
        with self.assertRaises(RuntimeError):
            ci.retire("org/repo", self.new, [self.old], Mock(side_effect=RuntimeError), cancel)
        cancel.assert_not_called()

    def test_only_normal_cancel_after_live_queue_confirmation(self):
        event = json.dumps({"workflow_run": self.new})
        env = {"GITHUB_REPOSITORY": "org/repo", "GITHUB_EVENT_PATH": "event"}
        for ref, head in [("release", self.new["head_sha"]), ("main", None),
                          ("main", self.old["head_sha"]), ("main", self.new["head_sha"])]:
            pr = {"baseRefName": ref, "mergeQueueEntry": {"headCommit": {"oid": head}} if head else None}
            replies = [self.new, {"workflow_runs": [self.new, self.old]},
                       {"data": {"repository": {"pullRequest": pr}}}]
            with patch.dict(ci.os.environ, env), patch("builtins.open", mock_open(read_data=event)), \
                    patch.object(ci.subprocess, "check_output", side_effect=map(json.dumps, replies)) as read, \
                    patch.object(ci.subprocess, "run") as write:
                ci.main()
                self.assertEqual(read.call_count, 3)
                self.assertIn("number=1975", read.call_args.args[0])
                if ref == "main" and head == self.new["head_sha"]:
                    write.assert_called_once_with(
                        ["gh", "api", "--method", "POST", "repos/org/repo/actions/runs/53/cancel"],
                        check=True, timeout=20)
                else:
                    write.assert_not_called()


if __name__ == "__main__":
    unittest.main()
