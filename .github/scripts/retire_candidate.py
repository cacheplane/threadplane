"""Retire older CI runs only when GitHub confirms the replacement queue head."""

import json
import os
import re
import subprocess

BRANCH = re.compile(r"gh-readonly-queue/main/pr-([1-9][0-9]*)-[0-9a-f]{40}")


def candidate(repo, run):
    branch = BRANCH.fullmatch(run.get("head_branch") or "")
    if (branch and run.get("event") == "merge_group"
            and run.get("path") == ".github/workflows/ci.yml"
            and run.get("run_attempt") == 1
            and run.get("status") in ("queued", "in_progress")
            and (run.get("repository") or {}).get("full_name") == repo
            and (run.get("head_repository") or {}).get("full_name") == repo
            and re.fullmatch("[0-9a-f]{40}", run.get("head_sha") or "")):
        return branch[1]
    return None


def retire(repo, new, runs, queue_head, cancel):
    number = candidate(repo, new)
    if not number:
        return
    for old in runs:
        if (candidate(repo, old) != number or old["workflow_id"] != new["workflow_id"]
                or old["id"] >= new["id"] or old["run_number"] >= new["run_number"]
                or old["created_at"] >= new["created_at"]
                or old["head_branch"] == new["head_branch"] or old["head_sha"] == new["head_sha"]):
            continue
        # Check immediately before each request. A late notification for a
        # previous candidate must never displace the current queue entry.
        if queue_head(number) != new["head_sha"]:
            return
        cancel(old["id"])


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    owner, name = repo.split("/")
    with open(os.environ["GITHUB_EVENT_PATH"]) as event:
        trigger = json.load(event)["workflow_run"]
    base = f"repos/{repo}/actions"

    def api(*args):
        return json.loads(subprocess.check_output(["gh", "api", *args], timeout=20))

    def queue_head(number):
        query = """query($owner:String!, $name:String!, $number:Int!) {
          repository(owner:$owner, name:$name) {
            pullRequest(number:$number) { baseRefName mergeQueueEntry { headCommit { oid } } }
          }
        }"""
        result = api("graphql", "-f", f"query={query}", "-f", f"owner={owner}",
                     "-f", f"name={name}", "-F", f"number={number}")
        pr = result["data"]["repository"]["pullRequest"]
        if pr and pr["baseRefName"] == "main" and pr["mergeQueueEntry"]:
            return (pr["mergeQueueEntry"]["headCommit"] or {}).get("oid")
        return None

    def cancel(run_id):
        print(f"Requesting cancellation of obsolete CI run {run_id} in favor of {trigger['id']}")
        subprocess.run(["gh", "api", "--method", "POST", f"{base}/runs/{run_id}/cancel"],
                       check=True, timeout=20)

    current = api(f"{base}/runs/{trigger['id']}")
    if not candidate(repo, current) or current["head_sha"] != trigger["head_sha"]:
        return
    recent = api(f"{base}/workflows/ci.yml/runs?event=merge_group&per_page=30")
    retire(repo, current, recent["workflow_runs"], queue_head, cancel)


if __name__ == "__main__":
    main()
