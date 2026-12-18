"""The bridge wraps v0.9 operations in a single tool result."""

import json

from ag_ui_a2ui_toolkit import (
    assemble_ops,
    resolve_a2ui_catalog,
    wrap_as_operations_envelope,
)


def test_configured_catalog_and_envelope():
    catalog = "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json"
    state = {"ag-ui": {"a2ui_schema": json.dumps({"catalogId": catalog})}}
    operations = assemble_ops(
        intent="create",
        surface_id="scheduler",
        catalog_id=resolve_a2ui_catalog(state)[1],
        components=[{"id": "root", "component": "Text", "text": "Meeting"}],
        data={"topic": "Planning"},
    )
    messages = json.loads(wrap_as_operations_envelope(operations))["a2ui_operations"]
    assert [set(message) for message in messages] == [
        {"version", "createSurface"},
        {"version", "updateComponents"},
        {"version", "updateDataModel"},
    ]
    assert all(message["version"] == "v0.9" for message in messages)
    assert messages[0]["createSurface"]["catalogId"] == catalog
