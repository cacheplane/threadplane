"""The two graphs `langgraph dev` serves for the captures."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from graphs import load  # noqa: E402

streaming = load("langgraph", "streaming")
interrupts = load("langgraph", "interrupts")
