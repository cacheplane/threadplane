"""The production tool loop has no planner or automatic control receiver."""

from hashlib import sha256
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from langchain_core.messages import AIMessage, HumanMessage

import src.generative_ui as ui
import src.graph as chat

pytestmark = pytest.mark.smoke


def test_static_fallback_matches_the_reviewed_version_one_core():
    # This example also runs with middleware 0.2.0, which ships no catalog.
    core = ui._static_core()
    assert sha256(core.encode()).hexdigest() == "fdb2de69cfabea4a2a61c705844e16ff087147e9c9be6730b2438748ee67df47"
    assert ui.answer_ui_instructions() == core
    examples = Path(__file__).resolve().parents[3]
    ag_ui = examples / "ag-ui/python/src/prompts/answer_ui_core.txt"
    assert ag_ui.read_bytes() == (examples / "chat/python/src/prompts/answer_ui_core.txt").read_bytes()


@pytest.mark.parametrize("available", [True, False])
async def test_production_generation_uses_only_core(monkeypatch, available):
    factory = Mock()
    factory.return_value.prepare.return_value = SimpleNamespace(instructions="Prepared neutral core")
    monkeypatch.setattr(ui.middleware, "create_answer_ui", factory if available else None, raising=False)
    model = Mock()
    model.bind_tools.return_value = model
    model.ainvoke = AsyncMock(return_value=AIMessage("3", id="a"))
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **_: model)
    private = {"answer_ui_settings": [{"message": "a1", "shows": ["must not travel"]}],
               "threadplane_answer_ui": {"version": 1}, "answer_ui_rendered": {"message": "a1"},
               "answerUi": {"capabilities": ["geometry"]}}
    for policy, text in [("rules", "Draw a cube"), ("model", "SQL query"), ("agent", "Just one digit")]:
        monkeypatch.setenv("ANSWER_UI_INTENT", policy)
        messages = [
            HumanMessage("Initial"), AIMessage("Example", id="a1", additional_kwargs={"generative_ui_format": "answer-ui"}),
            HumanMessage(text),
        ]
        state = {"messages": messages, "gen_ui_mode": "answer-ui", **private}
        response = await chat.generate(state, {"metadata": private})
        assert response["messages"][0].id == "a"
        assert model.ainvoke.call_args.args[0][1:] == messages
        assert "must not travel" not in repr(model.ainvoke.call_args)
    systems = [call.args[0][0].text for call in model.ainvoke.await_args_list]
    assert len(systems) == 3 and len(set(systems)) == 1
    assert "slice:" not in systems[0] and "lineage:" not in systems[0]
    if available:
        assert systems[0] == chat._SHARED_PROMPT + "\n\nPrepared neutral core"
        factory.return_value.prepare.assert_called_with()
        assert factory.return_value.prepare.call_count == 3
    else:
        assert "```answer-ui-v1" in systems[0] and "Honor literal output limits" in systems[0]


def test_an_installed_broken_catalog_is_not_silently_replaced(monkeypatch):
    def broken():
        raise ValueError("Incompatible catalog")
    monkeypatch.setattr(ui.middleware, "create_answer_ui", broken, raising=False)
    with pytest.raises(ValueError, match="Incompatible catalog"):
        ui.answer_ui_instructions()
    assert "answer-ui-v1" not in chat.build_system_prompt("markdown", [], [])
