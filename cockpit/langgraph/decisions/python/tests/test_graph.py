import importlib.util
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

HERE = Path(__file__).resolve().parent
CATALOG = json.loads((HERE / "client_tools.json").read_text())
NAMES = [tool["name"] for tool in CATALOG]


class FakeChat:
    """A chat model that records the tools it is bound to."""

    def __init__(self):
        self.bound = []
        self.bind_calls = 0

    def bind_tools(self, tools, *args, **kwargs):
        self.bind_calls += 1
        self.bound = tools
        return self

    async def ainvoke(self, messages, *args, **kwargs):
        return AIMessage(content="ok")


class FakeDecisionModel:
    def __init__(self, probabilities=None, error=None):
        self.probabilities = probabilities or {}
        self.error = error
        self.requests = []

    async def ainvoke(self, request, config=None):
        self.requests.append(request)
        if self.error is not None:
            raise self.error
        return {
            "model": "jev-1.16.0",
            "request_id": "req_test",
            "answers": {
                qid: {"type": "noul", "noul": self.probabilities.get(qid, 0.1)}
                for qid in request["questions"]
            },
        }


def load_graph_module():
    spec = importlib.util.spec_from_file_location(
        "decisions_test_graph", HERE.parent / "src/graph.py"
    )
    module = importlib.util.module_from_spec(spec)
    with patch("langchain_openai.ChatOpenAI", return_value=FakeChat()):
        spec.loader.exec_module(module)
    return module


graph = load_graph_module()


def human(text="Weather at KPDX?"):
    return HumanMessage(content=text, id="human-1")


def state(catalog=CATALOG, messages=None):
    return {"messages": messages or [human()], "client_tools": catalog}


class ChooseComponentsTests(unittest.IsolatedAsyncioTestCase):
    async def choose(self, model, st=None):
        with patch.object(graph, "decision_model", lambda: model):
            return await graph.choose_components(st or state(), {})

    async def test_keeps_confident_components(self):
        model = FakeDecisionModel({"weather_card": 0.9})
        update = await self.choose(model)
        self.assertEqual(update["offered"], ["weather_card"])
        (record,) = update["decisions"]
        self.assertEqual(record["name"], "choose-components")
        self.assertEqual(record["outcome"], {"status": "acted", "selected": ["weather_card"]})
        self.assertEqual(len(record["answers"]), 4)

    async def test_a_probability_exactly_on_keep_is_kept(self):
        update = await self.choose(FakeDecisionModel({"flight_status": 0.5}))
        self.assertEqual(update["offered"], ["flight_status"])

    async def test_nothing_kept_offers_everything(self):
        update = await self.choose(FakeDecisionModel({n: 0.2 for n in NAMES}))
        self.assertEqual(update["decisions"][0]["outcome"]["status"], "abstained")
        self.assertEqual(update["offered"], NAMES)

    async def test_model_error_fails_open(self):
        secret = "secret-provider-detail"
        with self.assertLogs(graph.__name__, level="WARNING") as logs:
            update = await self.choose(FakeDecisionModel(error=RuntimeError(secret)))
        self.assertEqual(update["decisions"][0]["outcome"], {"status": "failed", "reason": "error"})
        self.assertEqual(update["offered"], NAMES)
        self.assertNotIn(secret, json.dumps(update))
        self.assertEqual(len(logs.records), 1)
        self.assertNotIn("Weather at KPDX", logs.output[0])

    async def test_missing_key_fails_open(self):
        saved = os.environ.pop("TYPESAFE_API_KEY", None)
        graph._classifier = None
        try:
            with self.assertLogs(graph.__name__, level="WARNING"):
                update = await graph.choose_components(state(), {})
        finally:
            graph._classifier = None
            if saved is not None:
                os.environ["TYPESAFE_API_KEY"] = saved
        self.assertEqual(update["decisions"][0]["outcome"], {"status": "failed", "reason": "error"})
        self.assertEqual(update["offered"], NAMES)

    async def test_empty_catalog_asks_nothing(self):
        model = FakeDecisionModel()
        update = await self.choose(model, state(catalog=[]))
        self.assertEqual(update, {"offered": []})
        self.assertEqual(model.requests, [])

    async def test_tool_result_turn_asks_nothing(self):
        model = FakeDecisionModel()
        messages = [human(), AIMessage(content="", tool_calls=[{"id": "t", "name": "weather_card", "args": {}}]),
                    ToolMessage(content="done", tool_call_id="t")]
        update = await self.choose(model, state(messages=messages))
        self.assertEqual(update, {})
        self.assertEqual(model.requests, [])

    async def test_names_that_cannot_be_ids_are_always_offered(self):
        extra = [{"name": "12", "description": "numeric", "parameters": {}},
                 {"name": "a.b", "description": "dotted", "parameters": {}}]
        model = FakeDecisionModel({"weather_card": 0.9})
        update = await self.choose(model, state(catalog=CATALOG + extra))
        self.assertEqual(sorted(model.requests[0]["questions"]), sorted(NAMES))
        self.assertEqual(update["offered"], ["weather_card", "12", "a.b"])

    async def test_no_askable_entry_offers_everything_without_a_record(self):
        extra = [{"name": "12", "description": "numeric", "parameters": {}}]
        model = FakeDecisionModel()
        update = await self.choose(model, state(catalog=extra))
        self.assertEqual(update, {"offered": ["12"]})
        self.assertEqual(model.requests, [])

    async def test_duplicate_names_are_asked_once(self):
        model = FakeDecisionModel({"weather_card": 0.9})
        update = await self.choose(model, state(catalog=CATALOG + [CATALOG[0]]))
        self.assertEqual(list(model.requests[0]["questions"]), NAMES)
        self.assertEqual(update["offered"], ["weather_card"])

    async def test_malformed_entries_are_skipped(self):
        catalog = ["weather_card", {"description": "nameless", "parameters": {}},
                   {"name": "", "description": "empty", "parameters": {}}] + CATALOG + [CATALOG[0]]
        model = FakeDecisionModel({"weather_card": 0.2})
        update = await self.choose(model, state(catalog=catalog))
        self.assertEqual(list(model.requests[0]["questions"]), NAMES)
        self.assertEqual(update["offered"], NAMES)

    async def test_a_standard_catalog_request_is_unchanged(self):
        model = FakeDecisionModel()
        await self.choose(model)
        (request,) = model.requests
        self.assertEqual(list(request["questions"]), NAMES)
        for entry in CATALOG:
            self.assertEqual(
                request["questions"][entry["name"]].instructions,
                f'Would the "{entry["name"]}" component help answer the user\'s latest message? '
                f'It shows: {entry["description"]}',
            )

    def test_question_text(self):
        questions = graph.component_questions(CATALOG)
        self.assertEqual(
            questions["weather_card"]["ask"],
            'Would the "weather_card" component help answer the user\'s latest message? '
            "It shows: Current weather at one airport: temperature, conditions and wind.",
        )

    def test_question_text_without_a_description(self):
        expected = 'Would the "weather_card" component help answer the user\'s latest message?'
        for extra in ({}, {"description": None}, {"description": ""}, {"description": 3}):
            questions = graph.component_questions([{"name": "weather_card", "parameters": {}, **extra}])
            self.assertEqual(questions["weather_card"]["ask"], expected)

    async def test_the_message_id_correlates_the_record(self):
        update = await self.choose(FakeDecisionModel({"weather_card": 0.9}))
        self.assertEqual(update["decisions"][0]["messageId"], "human-1")


class GenerateTests(unittest.IsolatedAsyncioTestCase):
    async def run_generate(self, st):
        chat = FakeChat()
        with patch.object(graph, "_base_llm", chat):
            await graph.generate(st)
        return chat

    async def test_generate_binds_only_offered(self):
        chat = await self.run_generate({**state(), "offered": ["weather_card"]})
        self.assertEqual([t["function"]["name"] for t in chat.bound], ["weather_card"])

        chat = await self.run_generate({**state(), "offered": []})
        self.assertEqual(chat.bind_calls, 0)

        chat = await self.run_generate(state())
        self.assertEqual([t["function"]["name"] for t in chat.bound], NAMES)

    async def test_generate_skips_malformed_entries_and_binds_each_name_once(self):
        catalog = ["weather_card", {"description": "nameless"}] + CATALOG + [CATALOG[0]]
        chat = await self.run_generate(state(catalog=catalog))
        self.assertEqual([t["function"]["name"] for t in chat.bound], NAMES)


class CompiledGraphTests(unittest.IsolatedAsyncioTestCase):
    async def test_the_compiled_graph_writes_the_record(self):
        model = FakeDecisionModel({"airport_info": 0.8})
        with patch.object(graph, "decision_model", lambda: model), patch.object(
            graph, "_base_llm", FakeChat()
        ):
            final = await graph.graph.ainvoke(state())
        self.assertEqual(len(final["decisions"]), 1)
        self.assertEqual(final["offered"], ["airport_info"])
        self.assertEqual(final["messages"][-1].content, "ok")


if __name__ == "__main__":
    unittest.main()
