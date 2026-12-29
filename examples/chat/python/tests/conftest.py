import json

import pytest


@pytest.fixture
def recording_flags(tmp_path):
    budget = tmp_path / "budget.json"
    budget.write_text(json.dumps(dict(maxCalls=25, maxTokens=10_000_000, maxCostMicros=100_000_000,
                                      maxOutputTokens=1500, extraInputTokens=2048,
                                      inputMicrosPerMillion=1_000_000, outputMicrosPerMillion=3_000_000)))
    return ["--stage", "dev", "--recordings", str(tmp_path / "recordings.db"), "--budget", str(budget)]
