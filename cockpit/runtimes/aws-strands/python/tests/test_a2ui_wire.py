"""Exercise the scheduler's registered tool without calling a model."""

import json
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from ag_ui_strands import StrandsAgent

from src.agent import agent


def preview(capabilities):
    request = SimpleNamespace(state={"a2ui_renderer_capabilities": capabilities})
    with patch.object(StrandsAgent, "run") as run:
        agent.run(request)
    context = SimpleNamespace(
        invocation_state=run.call_args.kwargs["invocation_state"],
        tool_use={"toolUseId": "meeting_1"},
    )
    tool = next(tool for tool in agent._tools if tool.tool_name == "generate_a2ui")
    return tool._tool_func("Planning", context)


def test_native_meeting_surface():
    catalog = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    result = preview({"1.0": {"supportedCatalogIds": [catalog]}})
    assert json.loads(result)["a2ui_operations"] == [{
        "version": "1.0",
        "createSurface": {
            "surfaceId": "meeting_1",
            "catalogId": catalog,
            "components": [{"id": "root", "component": "Text", "text": {"@path": "/topic"}}],
            "dataModel": {"topic": "Planning"},
        },
    }]


@pytest.mark.parametrize("capabilities", [
    None, {"supportedCatalogIds": []}, {"1.0": {"supportedCatalogIds": ["unknown"]}},
])
def test_no_surface_without_negotiated_catalog(capabilities):
    assert "a2ui_operations" not in preview(capabilities)
