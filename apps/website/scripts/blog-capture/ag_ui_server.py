"""Serve one cockpit AG-UI example with the scripted model.

    python ag_ui_server.py streaming 8301
    python ag_ui_server.py interrupts 8302

The app is the example's own `src/server.py`; only its graph module is swapped
for the same graph with a scripted model.
"""

import importlib
import sys
from pathlib import Path
from types import ModuleType

import uvicorn

sys.path.insert(0, str(Path(__file__).parent))

from graphs import REPO, load  # noqa: E402

if __name__ == "__main__":
    topic, port = sys.argv[1], int(sys.argv[2])
    sys.path.insert(0, str(REPO / "cockpit/ag-ui" / topic / "python"))
    module = ModuleType("src.graph")
    module.graph = load("ag-ui", topic)  # type: ignore[attr-defined]
    sys.modules["src.graph"] = module
    uvicorn.run(importlib.import_module("src.server").app, port=port, log_level="warning")
