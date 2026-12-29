"""Single-node-plus-tools streaming chat graph.

The server selects the provider for the whole graph with
``THREADPLANE_CHAT_PROVIDER`` (openai by default). On Anthropic the server
also selects the model. Client model and reasoning settings apply only to OpenAI.

State the client may send via the LangGraph ``submit``'s ``state`` field:

  - ``model`` — OpenAI model name. Default: ``gpt-6.2-sol``.
  - ``reasoning_effort`` — 'none' | 'low' | 'medium' | 'high'.
                           Default: unset, so the model's own default
                           effort applies. Demos surface this as a palette
                           dropdown so users can dial in visible reasoning.
  - ``gen_ui_mode`` — 'a2ui' | 'json-render' | 'answer-ui' | 'markdown'. The format
                      the next answer uses when the user asks for UI.
                      Default, and any unknown value: 'a2ui'. See
                      ``src/generative_ui.py``.
                      A regenerated or edited turn resends no input
                      state, so the client sends the same value as run
                      metadata (``metadata.gen_ui_mode``) with that run.

Topology:

  __start__ → [Answer UI question] → mark_question → generate
  __start__ → generate ─┬─ [has tool_calls] ─→ tools ─→ generate (loop)
                        └─ [no tool_calls]  ─→ attach_citations ─→ correct_answer_ui_block
                                                ─→ generate_title ─→ __end__

The terminal ``attach_citations`` node walks back from the final AI
message to the most recent ToolMessage, parses its JSON content, and
replaces the AI message with one carrying ``additional_kwargs.citations``
populated. Uses RemoveMessage + AIMessage with the same id (standard
LangGraph in-place edit pattern), keeping the chat composition's
track-by-id stable.

``correct_answer_ui_block`` does the same for an Answer UI answer with a
block that does not compile or run. See ``src/answer_ui_correction.py``.

``mark_question`` saves the format of an Answer UI turn on its question, so
an answer stopped before ``generate`` returns can still be told from other text.
"""
import json
import os
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Annotated, Literal, Optional
from typing_extensions import TypedDict, NotRequired
from urllib.parse import urlsplit
from uuid import uuid4

from langgraph.graph import StateGraph, END
from langgraph.channels import UntrackedValue
from langgraph.constants import TAG_NOSTREAM
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langgraph.types import interrupt
from langchain_anthropic import ChatAnthropic
from langchain_openai import ChatOpenAI
from langchain_core.messages import (
    AIMessage,
    HumanMessage,
    RemoveMessage,
    SystemMessage,
    ToolMessage,
)
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import InjectedToolCallId
from langchain_core.tools import tool
from langgraph_sdk import get_client
from langsmith import traceable

from threadplane.middleware.langgraph import announce_subagent, bind_client_tools, client_tool_names

from src.backups import Backup, delete_backups, list_backups
from src.generative_ui import (
    GENERATIVE_UI_FORMAT_KEY,
    GENERATIVE_UI_FORMATS,
    GenerativeUiFormat,
    answer_ui_for_messages,
    follow_up_context,
    plan_answer_ui,
    select_generative_ui_format,
    with_control_settings,
)
from src.answer_ui_correction import correct_answer_ui_message
from src.streaming.a2ui_partial_handler import A2uiPartialHandler
from src.streaming.envelope_tool import A2uiEnvelope, render_a2ui_surface
from src.schemas.a2ui_v1 import (
    A2UI_V1_SCHEMA_PROMPT, FOUNDATION_CATALOG_ID, FOUNDATION_SCHEMA_PROMPT, renderer_catalog,
)


_TITLE_PROMPT = (
    "In 3-5 words, summarize what the user is asking about. "
    "Output ONLY the title — no quotes, no period, no prefix."
)
_TITLE_MODEL = "gpt-6-luna"


def chat_provider() -> Literal["openai", "anthropic"]:
    provider = os.environ.get("THREADPLANE_CHAT_PROVIDER", "openai")
    if provider not in ("openai", "anthropic"):
        raise ValueError("THREADPLANE_CHAT_PROVIDER must be openai or anthropic")
    return provider


def anthropic_model() -> str:
    model = os.environ.get("THREADPLANE_ANTHROPIC_MODEL", "claude-haiku-5-5").strip()
    if not model:
        raise ValueError("THREADPLANE_ANTHROPIC_MODEL must not be empty")
    return model


def anthropic_base_url() -> str:
    """The Anthropic SDK appends /v1/messages to the server's origin."""
    url = os.environ.get("ANTHROPIC_BASE_URL", "https://api.anthropic.com").strip()
    error = "ANTHROPIC_BASE_URL must be an HTTP(S) origin without /v1"
    try:
        parsed = urlsplit(url)
        port = parsed.port
    except ValueError:
        raise ValueError(error) from None
    if (
        parsed.scheme not in ("http", "https") or not parsed.hostname or port == 0
        or parsed.username is not None or parsed.path not in ("", "/")
        or parsed.query or parsed.fragment
    ):
        raise ValueError(error)
    return url.rstrip("/")


def chat_model(**kwargs):
    """Construct the SDK client only after any offline replay lookup."""
    if chat_provider() == "openai":
        return ChatOpenAI(**kwargs)
    key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not key:
        raise ValueError("ANTHROPIC_API_KEY is required for Anthropic")
    kwargs.setdefault("max_tokens", 4096)
    return ChatAnthropic(api_key=key, base_url=anthropic_base_url(), **kwargs)


def _helper_model(*, title: bool = False, **kwargs):
    if chat_provider() == "anthropic":
        if title:
            kwargs["max_tokens"] = 64
        return chat_model(model=anthropic_model(), **kwargs)
    return chat_model(model=_TITLE_MODEL if title else "gpt-6.1-terra", reasoning_effort="none", **kwargs)


@traceable(name="generate_title", run_type="tool")
async def generate_title(state: "State", config: RunnableConfig) -> dict:
    """Terminal side effect: generate and persist a short thread title.

    Idempotent — only writes when metadata.title is currently absent.
    Errors are NOT raised (title is a UX nicety, never a blocker) but
    ARE returned in the run output so LangSmith captures them — the
    bare `except Exception: return` previously hid a prod failure
    where every title write was throwing silently. The @traceable
    decorator creates a LangSmith child run with these outputs
    visible in the trace UI / runs API.
    """
    thread_id = (config.get("configurable") or {}).get("thread_id")
    # url=None lets the SDK use its in-process ASGI transport when the
    # call originates from inside a LangGraph server graph (which is
    # always the case here). The old fallback to http://localhost:2024
    # PREVENTED that path: it always forced an HTTP round-trip to a
    # port that doesn't exist on the prod runtime container (it does
    # locally because `langgraph dev` listens on 2024 — which is why
    # this only broke in prod). LANGGRAPH_API_URL is only honoured
    # when explicitly set, e.g. for cross-process callbacks.
    sdk_url = os.environ.get("LANGGRAPH_API_URL")
    if not isinstance(thread_id, str) or not thread_id:
        return {}

    try:
        client = get_client(url=sdk_url)
        thread = await client.threads.get(thread_id)
        existing = (thread.get("metadata") or {}).get("title")
        if isinstance(existing, str) and existing.strip():
            return {}

        # Find the first user message in the current state.
        first_user = None
        for m in state.get("messages", []):
            type_attr = getattr(m, "type", None)
            getter = getattr(m, "_getType", None)
            msg_type = type_attr if type_attr else (getter() if callable(getter) else None)
            if msg_type == "human":
                content = getattr(m, "content", None)
                if isinstance(content, str) and content.strip():
                    first_user = content
                    break
        if not first_user:
            return {}
        if first_user.lstrip().startswith("{"):
            return {}

        # This model produces metadata, not a conversation message.
        llm = _helper_model(title=True, tags=[TAG_NOSTREAM])
        response = await llm.ainvoke([
            SystemMessage(content=_TITLE_PROMPT),
            HumanMessage(content=first_user),
        ])
        title = _as_text(response.content).strip().strip('"').strip("'")[:80]
        if not title:
            return {}

        await client.threads.update(
            thread_id,
            metadata={"title": title},
        )
        return {}
    except Exception as e:  # noqa: BLE001 — title is a UX nicety; never block
        # Don't break the run, but DO surface the failure. A bare swallow
        # has hidden a prod bug where every title write was throwing
        # silently. The @traceable decorator captures this return dict in
        # the LangSmith run output (visible via /api/v1/runs/query) so we
        # can diagnose without needing platform stdout access.
        return {
            "error_type": type(e).__name__,
            "error_message": str(e),
            "sdk_url": sdk_url,
            "thread_id": thread_id,
        }


_SHARED_PROMPT = (
    "You are a helpful, concise assistant. "
    "Format responses with markdown when useful (headings, lists, code blocks, tables). "
    "When the user asks about specific Angular topics or technical questions, "
    "use the `search_documents` tool to find authoritative information before answering. "
    "Also use search_documents for demo backup policy questions. "
    "Cite sources inline using Pandoc-style citation references with the "
    "document `id` field as the refId, e.g. `[^ng-signals-overview]` or "
    "`[^ng-control-flow]`. Each first-use of a document gets an auto-numbered "
    "marker; subsequent references to the same document share the number. "
    "Do not write `[1]` or `[1, 2]` — those are plain text and won't link to "
    "the sources panel. "
    "When the user describes a sensitive or destructive action (deleting "
    "data, sending a customer email, modifying production state, etc.), "
    "call `request_approval` with a clear `reason` BEFORE doing the action. "
    "Do not assume permission. The human's response will tell you whether to "
    "proceed, modify, or stop. "
    "Exception — backup cleanup. When the user asks to clean up, prune, or "
    "delete database backups, first call `list_backups` with the age "
    "threshold they gave (in days) to see exactly what qualifies, then call "
    "`delete_backups` with the exact ids you intend to remove, excluding any "
    "row marked `retain: true`. `delete_backups` pauses for the human's "
    "approval by itself, so do not call `request_approval` first. Once the "
    "tool returns, reply in two or three short sentences: what was deleted, "
    "how much space it freed, and what was kept and why. Do not restate the "
    "table and do not propose further steps unless the human declined. "
    "Policy review, research and proposal comparisons are read-only: when "
    "the user asks only to plan or compare, do not call delete_backups or "
    "request_approval. Wait for an explicit request to execute the cleanup. "
    "When the user asks for in-depth research on a focused topic (history, "
    "motivation, comparison, deep-dive on something they want explained), "
    "call the `research` tool to dispatch a subagent that focuses on that "
    "topic. Before calling research, write one short sentence announcing "
    "the delegation in the SAME assistant message as the tool call. "
    "Do not defer that announcement until after the child returns. "
    "Pass the topic verbatim or as a concise rephrasing, and pass "
    "`subagent_type=\"research\"` so the UI surfaces a subagent card while "
    "the child runs. Use the subagent's returned summary to compose your "
    "final answer. Do not call `research` for trivial chit-chat or simple "
    "lookups — those are handled by `search_documents`."
)

SYSTEM_PROMPT = _SHARED_PROMPT + (
    "  If the user asks to see / build / render / show / display a UI, "
    "form, card, panel, button, picker, slider, table, list, or any "
    "other interactive surface — INCLUDING phrases like 'build me X', "
    "'render Y', 'show a Z', 'create a form for', 'make a card with' — "
    "you MUST IMMEDIATELY dispatch the schema-generation tool bound "
    "to the conversation. Exactly ONE such tool is bound per request: "
    "either `render_a2ui_surface` or `generate_json_render_spec`. "
    "Do NOT ask clarifying questions about platform, framework, fields, "
    "validation, styling, or anything else. Do NOT describe the UI in "
    "prose. Do NOT request more details from the user. For render_a2ui_surface "
    "construct the envelopes using the supplied catalog schema. For "
    "generate_json_render_spec pass the user's request verbatim as the "
    "`request` argument. After the tool returns its payload (a wire-"
    "format string the chat composition renders directly), respond with "
    "at most ONE short sentence acknowledging the dispatch — the user "
    "sees the rendered surface, not your prose. Examples of prompts "
    "that MUST dispatch the tool: 'build a feedback form', 'render a "
    "settings card', 'show me a poll', 'make a contact form'. If the "
    "user is having a casual conversation or asking factual questions, "
    "do NOT dispatch the UI tool — only dispatch when they explicitly "
    "ask for a UI / form / card / interactive surface, or in the next case. "
    "When the user asks you to arrange something that needs several details "
    "from them, such as a booking or a request to someone, dispatch the tool "
    "with one short form instead of asking for the details in prose. Fill in "
    "everything the conversation already says, and say plainly what you can "
    "and cannot do with it."
)

_PLANNER_FRAMING = (
    "\n\n--- APP MODE: TRIP PLANNER ---\n"
    "You are a trip-planning assistant driving a live map cockpit. When the user "
    "asks for a plan, RECOMMEND concrete places (a short note each) grouped into "
    "days, and POPULATE the itinerary by calling `add_stop` for each recommendation. "
    "Make every `add_stop` call of the plan together in one step. In the next step call "
    "`day_card` exactly once per day, with that day's complete list, then finish with one "
    "short sentence. Revise with `move_stop`/`reorder_stop`/`clear_day`. "
    "Do NOT just describe the plan in prose — call the tools so the map and panel update. "
    "Only add stops that are not already present. "
    "When the user asks for a recap/summary of the whole trip, finish by calling "
    "`show_trip_summary` with every day — it is terminal, so make it the LAST tool "
    "call of the turn and add no prose after it."
)

# Reasoning-capable model prefixes. We only attach the ``reasoning``
# parameter when the model name suggests reasoning support; setting it
# on a non-reasoning model would be ignored anyway.
REASONING_PREFIXES = ("gpt-5", "gpt-6", "o1", "o3", "o4")


def _is_reasoning_model(name: str) -> bool:
    return any(name.startswith(p) for p in REASONING_PREFIXES)


def _rejects_no_effort(name: str) -> bool:
    """gpt-6 sol and astra reject effort 'none'; their lowest is 'low'."""
    return name.startswith("gpt-6") and ("-sol" in name or "-astra" in name)


def _reasoning_param(model_name: str, effort: Optional[str]) -> Optional[dict]:
    """Build the OpenAI ``reasoning`` parameter, or None for non-reasoning models.

    ``effort`` is only sent when the client explicitly chose one; otherwise
    the model's own default applies. Forcing a low effort such as 'minimal'
    disables some tools (e.g. web search on gpt-5), tends to produce empty
    summaries, and isn't accepted by every newer model.

    ``summary='auto'`` instructs the OpenAI Responses API to emit summary
    text inside the reasoning block (otherwise the block arrives with an
    empty ``summary: []`` and the chat UI has nothing to render). The
    adapter's ``extractReasoning`` reads either the legacy ``block.text``
    field or the modern ``block.summary[].text``.
    """
    if not _is_reasoning_model(model_name):
        return None
    reasoning: dict = {"summary": "auto"}
    if effort == "none" and _rejects_no_effort(model_name):
        effort = "low"
    if effort:
        reasoning["effort"] = effort
    return reasoning


# Hardcoded corpus for the search_documents tool. Five Angular topics
# that align with the demo's existing welcome suggestions. Deterministic;
# no external API calls; no API keys required.
DOCUMENTS = [
    {
        "id": "ng-signals-overview",
        "title": "Signals — Angular guide",
        "url": "https://angular.dev/guide/signals",
        "snippet": "Signals are a reactivity primitive that lets you describe values that change over time without manual subscriptions.",
    },
    {
        "id": "ng-signals-rxjs",
        "title": "RxJS interop with signals",
        "url": "https://angular.dev/guide/signals/rxjs-interop",
        "snippet": "toSignal() and toObservable() bridge between RxJS Observables and signals.",
    },
    {
        "id": "ng-control-flow",
        "title": "Built-in control flow — @if, @for, @switch",
        "url": "https://angular.dev/guide/templates/control-flow",
        "sourceType": "file",
        "snippet": "Native template control flow replaces structural directives like *ngIf and *ngFor with built-in syntax.",
    },
    {
        "id": "ng-standalone",
        "title": "Standalone components",
        "url": "https://angular.dev/guide/components/importing",
        "snippet": "Standalone components, directives, and pipes import their dependencies directly without NgModules.",
    },
    {
        "id": "ng-zoneless",
        "title": "Zoneless change detection",
        "url": "https://angular.dev/guide/experimental/zoneless",
        "snippet": "provideExperimentalZonelessChangeDetection lets Angular run without zone.js by tracking signals and async state directly.",
    },
]

# Fictional demo policy, published by the demo alongside its recorded run.
# Kept separate so the existing Angular welcome prompts retain their corpus.
RETENTION_DOCUMENTS = [
    {
        "id": "demo-backup-retention",
        "title": "Demo backup policy — retention windows",
        "url": "https://demo.threadplane.ai/retention-policy.md#retention-windows",
        "snippet": "In this fictional demo, routine backups at least 90 days old are eligible for review. A conservative alternative keeps 120 days. Compare both windows before choosing; age alone never authorizes deletion.",
    },
    {
        "id": "demo-backup-holds",
        "title": "Demo backup policy — holds and approval",
        "url": "https://demo.threadplane.ai/retention-policy.md#holds-and-approval",
        "snippet": "Always preserve backups marked retain: true. List the inventory for the chosen age window, exclude retained rows, and require explicit human approval before deletion. Keep the returned deletion audit and freed space in the cleanup report. The demo inventory is frozen at 2026-09-05.",
    },
]


@tool
def search_documents(query: str) -> str:
    """Search the corpus for documents relevant to the query.

    Returns a JSON list of hits, each with id, title, url, snippet.
    Up to 4 hits are returned. If the query has no matches, returns
    the first 3 documents as a fallback so the demo always has
    something to cite.
    """
    q = (query or "").lower()
    if "backup" in q or "retention" in q:
        return json.dumps(RETENTION_DOCUMENTS)
    hits = [
        d
        for d in DOCUMENTS
        if q in (d["title"] + " " + d["snippet"]).lower()
    ]
    if not hits:
        hits = DOCUMENTS[:3]
    return json.dumps(hits[:4])


@tool
def request_approval(reason: str) -> str:
    """Pause and request the human's approval before performing a sensitive
    or destructive action. Provide a clear reason — the human will see it.
    Returns the human's decision verbatim; incorporate it into your next
    step.
    """
    response = interrupt({"type": "approval_request", "reason": reason})
    return f"Human response: {response}"


# Research subagent — a small compiled child graph the parent dispatches
# via the `research` @tool. Running it as an actual subgraph (vs. inline
# logic) is what causes LangGraph to emit stream events under namespace
# prefix `tools:<id>` for the child run, which is what the @threadplane/langgraph
# SubagentTracker keys on to populate `agent.subagents()`.
class ResearchState(TypedDict):
    messages: Annotated[list, add_messages]
    topic: Optional[str]


async def research_node(state: ResearchState) -> dict:
    """Return a short brief using the server's helper model."""
    topic = state.get("topic") or ""
    llm = _helper_model(streaming=True)
    system = SystemMessage(content=(
        "You are a focused research subagent. Given a topic, return a "
        "concise factual summary (3-6 bullets). Do not ask the user "
        "questions; the parent agent already gathered the topic."
    ))
    user = HumanMessage(content=f"Topic: {topic}")
    response = await llm.ainvoke([system, user])
    return {"messages": [response]}


_research_builder = StateGraph(ResearchState)
_research_builder.add_node("research_node", research_node)
_research_builder.set_entry_point("research_node")
_research_builder.add_edge("research_node", END)
research_subgraph = _research_builder.compile()


@tool
async def research(
    topic: str,
    subagent_type: str = "research",
    tool_call_id: Annotated[str, InjectedToolCallId] = None,
    config: RunnableConfig = None,
) -> str:
    """Dispatch a research subagent to gather facts on a focused topic.
    The subagent returns a concise summary; pass that summary back to
    the user, citing it with the inline citation syntax if appropriate.

    `subagent_type` is a free-form label the parent uses to identify the
    subagent in the UI (the @threadplane/langgraph SubagentTracker keys on it
    to populate `agent.subagents()` for the chat-subagents primitive).
    Always pass a stable identifier like "research".
    """
    # subagent_type is intentionally accepted but unused server-side —
    # it travels in the tool call args so the SubagentTracker can
    # register the dispatch and surface a card while the child graph runs.
    del subagent_type
    # Bind the child's `tools:<uuid>` stream namespace to this tool-call id.
    # The namespace is a checkpoint id with no wire-level link to `call_*`;
    # announcing the pair lets the frontend attribute the stream exactly —
    # including under parallel fan-out, where guessing is unsound.
    announce_subagent(config, tool_call_id)
    result = await research_subgraph.ainvoke({"topic": topic, "messages": []})
    msgs = result.get("messages") if isinstance(result, dict) else None
    if not msgs:
        return "(no research returned)"
    last = msgs[-1]
    content = getattr(last, "content", None) if not isinstance(last, dict) else last.get("content")
    return _as_text(content) or "(no research returned)"


# Server-side tools bound on every turn. generate() appends the GenUI tool of
# the current format, if it has one; ToolNode below is bound to both GenUI
# tools so either resolves at execution time.
SERVER_TOOLS = [search_documents, request_approval, research, list_backups, delete_backups]

# Used by emit_generated_surface to prepend the chat composition's
# content-classifier sentinel for A2UI mode. The classifier triggers
# rendering when an AI message content begins with this prefix.
A2UI_PREFIX = "---a2ui_JSON---"

@tool
async def generate_json_render_spec(request: str) -> str:
    """Dispatch the json-render schema sub-agent to render a UI surface
    as a json-render Spec ({root, elements, state}). Use this when the
    user asks for UI/forms/cards and state.gen_ui_mode is 'json-render'.
    Pass the user's request verbatim as the `request` argument."""
    from src.schemas.json_render import JSON_RENDER_SCHEMA_PROMPT
    llm = _helper_model()
    response = await llm.ainvoke([
        SystemMessage(content=JSON_RENDER_SCHEMA_PROMPT),
        HumanMessage(content=request),
    ])
    return _as_text(response.content).strip()


def _as_text(content) -> str:
    """Read visible text from a string or a list of typed content blocks."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            b.get("text", "")
            for b in content
            if isinstance(b, dict) and b.get("type") == "text"
        )
    return ""


class Stop(TypedDict):
    id: str
    day: int
    place: str
    note: NotRequired[str]
    lat: NotRequired[float]
    lng: NotRequired[float]


class State(TypedDict):
    messages: Annotated[list, add_messages]
    model: Optional[str]
    reasoning_effort: Optional[str]
    gen_ui_mode: Optional[str]
    # The browser advertises its catalogs on each input. A new client opening
    # the same thread must not inherit the previous renderer's opt-in.
    a2ui_renderer_capabilities: Annotated[dict, UntrackedValue(dict)]
    # Where the person left the controls of earlier interactive blocks when
    # they sent this message. True only for this run, so it is never saved.
    answer_ui_settings: Annotated[list, UntrackedValue(list)]
    # Per-request control kinds and activity for selection only.
    answer_ui_rendered: Annotated[dict, UntrackedValue(dict)]
    # Frontend client-tool catalog. The @threadplane/langgraph SDK path
    # (mergeClientTools) sends the browser-declared tool stubs under
    # ``client_tools`` in the run payload; the threadplane-middleware
    # ``_catalog`` reads ``state["tools"]`` first and falls back to
    # ``state["client_tools"]`` — so this channel name feeds the middleware
    # directly. The channel must exist here so
    # the catalog survives the generate → should_continue path.
    client_tools: Optional[list[dict]]
    # Trip itinerary the frontend client tools (add_stop/move_stop/...)
    # mutate. per-thread checkpoint; last-write-wins (plain key)
    itinerary: list[Stop]
    # Demo-owned backup inventory the list_backups / delete_backups tools act
    # on. Seeded from src/backups.py on first use; per-thread checkpoint,
    # last-write-wins (plain key). See the module docstring for why it lives
    # in State rather than in a tool-local variable.
    backups: Optional[list[Backup]]


@dataclass
class _AnswerUiRun:
    proposal: Callable[[str], dict | None] | None
    capabilities: list[str] | None
    plans: list[dict]
    rule_presentation: bool = False
    active: bool = True


_answer_ui_run: ContextVar[_AnswerUiRun | None] = ContextVar("answer_ui_run", default=None)


@contextmanager
def answer_ui_run(
    *, proposal: Callable[[str], dict | None] | None = None, capabilities: list[str] | None = None,
    rule_presentation: bool = False,
) -> Iterator[list[dict]]:
    """Bind a server decision around one graph.ainvoke or the full graph.astream.

    Close over the current run's existing decision. The callback receives a
    fresh invocation ID and returns a presentation preference (v1) or semantic
    facts (v2) with that ID and the original turn ID. For a follow-up (v3)
    include the preceding answer ID and the observed relationship to it.
    Never look up a decision by client message ID alone.
    Set rule_presentation to guide deferred agent decisions using the
    conversation. An explicit format preference still takes priority.
    The yielded list records the plan for each answer call without its prompt.
    """
    if capabilities is not None:
        # Snapshot the host list. Only the agent planner needs its catalog
        # to validate the group names and count.
        capabilities = capabilities.copy() if isinstance(capabilities, list) else []
    run = _AnswerUiRun(proposal, capabilities, [], rule_presentation=rule_presentation)
    token = _answer_ui_run.set(run)
    try:
        yield run.plans
    finally:
        # Tasks created in this scope can retain a copy of its context.
        run.active = False
        run.proposal = None
        _answer_ui_run.reset(token)


def _agent_instructions(messages: list, run: _AnswerUiRun | None, rendered: object = None) -> str:
    if not run or not run.active:
        return plan_answer_ui({})["instructions"]
    context: dict = {} if run.capabilities is None else {"capabilities": run.capabilities}
    # Consume before lookup. Later tool rounds and retries use only host limits.
    propose, run.proposal = run.proposal, None
    if propose is not None:
        turn_id = next((m.id for m in reversed(messages) if isinstance(m, HumanMessage)), None)
        if turn_id:
            invocation_id = str(uuid4())
            try:
                proposal = propose(invocation_id)
            except Exception:
                # The lookup is optional. asyncio cancellation still propagates.
                proposal = None
            if proposal is not None:
                context.update(turnId=turn_id, invocationId=invocation_id, proposal=proposal)
                if isinstance(proposal, dict) and proposal.get("version") == 3:
                    context.update(follow_up_context(messages))
    plan = plan_answer_ui(context, rule_messages=messages if run.rule_presentation else None, rendered=rendered)
    fields = ("decision", "source", "reason", "capabilities", "semantic", "rendered", "ruleMode")
    run.plans.append({key: plan[key] for key in fields if key in plan})
    return plan["instructions"]


def build_system_prompt(
    gen_ui_mode: str, client_tools: list, itinerary: list, a2ui_renderer_capabilities: Optional[dict] = None,
    *, messages: Optional[list] = None, answer_ui_rendered: object = None,
    _run: _AnswerUiRun | None = None,
) -> str:
    system = SYSTEM_PROMPT if gen_ui_mode in ("a2ui", "json-render") else _SHARED_PROMPT
    if gen_ui_mode == "a2ui":
        catalog = renderer_catalog(a2ui_renderer_capabilities)
        schema = FOUNDATION_SCHEMA_PROMPT if catalog == FOUNDATION_CATALOG_ID else A2UI_V1_SCHEMA_PROMPT
        system = system + "\n\n--- A2UI 1.0 SCHEMA ---\n" + schema + (
            "\n\nWhen rendering UI in a2ui mode, emit envelopes in this order: "
            "createSurface FIRST, then updateComponents (the first one must "
            "include the component with id 'root'), then any updateDataModel "
            "entries. This lets the client mount the surface as early as possible."
        )
    if client_tools:
        system = system + _PLANNER_FRAMING
        if itinerary:
            import json as _json
            system = system + (
                "\n\nCURRENT ITINERARY (do not re-add existing stops):\n"
                + _json.dumps(itinerary, ensure_ascii=False)
            )
    if gen_ui_mode == "answer-ui":
        intent = os.environ.get("ANSWER_UI_INTENT")
        if intent == "agent":
            system += "\n\n" + _agent_instructions(messages or [], _run, answer_ui_rendered)
        else:
            system += "\n\n" + answer_ui_for_messages(
                messages or [], rendered=answer_ui_rendered, model_intent=intent == "model",
            )
    elif gen_ui_mode == "markdown":
        system += "\n\nRespond in Markdown only. Omit interactive blocks."
    return system


def _close_unanswered_tool_calls(messages: list) -> list:
    """Return the messages with a stand-in result for every tool call that
    has none.

    A run stopped while a tool was running saves the model's call without
    its result. The model API rejects a conversation with an unanswered
    call, so every later message on that thread would fail. Only the prompt
    is patched; the thread's saved messages stay as they are. A client tool
    result the browser sends in the next run arrives before this runs, so
    those calls are answered here.
    """
    answered = {
        m.tool_call_id for m in messages if isinstance(m, ToolMessage)
    }
    out: list = []
    pending: list[dict] = []

    def close_pending() -> None:
        for call in pending:
            out.append(
                ToolMessage(
                    content="This tool call was stopped before it returned a result.",
                    tool_call_id=call["id"],
                    name=call.get("name"),
                )
            )
        pending.clear()

    for m in messages:
        if not isinstance(m, ToolMessage):
            close_pending()
        out.append(m)
        if isinstance(m, AIMessage) and m.tool_calls:
            pending.extend(
                call for call in m.tool_calls if call.get("id") not in answered
            )
    close_pending()
    return out


def _gen_ui_preference(state: State, config: RunnableConfig) -> object:
    """The format the client asked this run to use.

    A submitted turn carries ``gen_ui_mode`` in its input state. A regenerated
    or edited turn cannot: it restarts from the checkpoint saved before the
    prompt and resends only the prompt's text, so the state it sees holds an
    earlier turn's mode, or none. For those the client sends the preference
    as run metadata (``metadata.gen_ui_mode``), and a run that carries one
    uses it. Run metadata belongs to that one run. ``config.configurable``
    would not do: the server keeps it on the thread, where a later turn that
    sends only state would still find it.

    Either value is a preference and is untrusted;
    ``select_generative_ui_format`` decides.
    """
    requested = ((config or {}).get("metadata") or {}).get("gen_ui_mode")
    if isinstance(requested, str):
        return requested
    return state.get("gen_ui_mode")


def _turn_format(state: State, config: RunnableConfig) -> GenerativeUiFormat:
    """The palette's choice is a preference. It is honored when it names a
    format this deployment produces; a missing or unknown value is A2UI,
    never a silent JSON Render."""
    return select_generative_ui_format(
        _gen_ui_preference(state, config), allowed=GENERATIVE_UI_FORMATS, fallback="a2ui",
    )


def start_turn(state: State, config: RunnableConfig) -> Literal["mark_question", "generate"]:
    """Conditional entry: a question asked in Answer UI mode is marked
    first. A run that brings a tool result or nothing continues a turn whose
    question already is."""
    messages = state.get("messages") or []
    asked = bool(messages) and isinstance(messages[-1], HumanMessage)
    return "mark_question" if asked and _turn_format(state, config) == "answer-ui" else "generate"


async def mark_question(state: State) -> dict:
    """Record on the question that this graph asked for interactive blocks.

    ``generate`` marks its answer, but a run stopped while the model writes
    saves nothing of that step. The client then saves the text it showed, which
    has no mark. A node of its own, so the question's mark is saved before the
    model starts, and a reload can still tell where that text came from.
    """
    question = state["messages"][-1]
    kwargs = {**(question.additional_kwargs or {}), GENERATIVE_UI_FORMAT_KEY: "answer-ui"}
    return {"messages": [question.model_copy(update={"additional_kwargs": kwargs})]}


def _control_inputs(state: State, config: RunnableConfig) -> tuple[object, object]:
    """Take one snapshot. A rerun with no controls must not inherit an older hint."""
    metadata = (config or {}).get("metadata") or {}
    source = metadata if "answer_ui_settings" in metadata or "answer_ui_rendered" in metadata else state
    return source.get("answer_ui_settings"), source.get("answer_ui_rendered")


async def generate(state: State, config: RunnableConfig, *, _search=None, _model_factory=None) -> dict:
    if chat_provider() == "anthropic":
        kwargs = {"model": anthropic_model(), "streaming": True}
        if catalog := state.get("client_tools"):
            # Middleware represents a no-argument client tool with {}. The
            # Messages API expects an object schema even for those tools.
            state = {**state, "client_tools": [
                {**tool, "parameters": {"type": "object", "properties": {}}}
                if isinstance(tool, dict) and not tool.get("parameters") else tool
                for tool in catalog
            ]}
    else:
        model_name = state.get("model") or "gpt-6.2-sol"
        kwargs = {"model": model_name, "streaming": True}
        reasoning = _reasoning_param(model_name, state.get("reasoning_effort"))
        if reasoning is not None:
            kwargs["reasoning"] = reasoning
    # At most ONE GenUI tool is bound per request so the parent LLM has a
    # single, unambiguous render tool to choose. ToolNode below is bound to
    # BOTH so either resolves at execution time.
    gen_ui_format = _turn_format(state, config)
    callbacks = []
    match gen_ui_format:
        case "a2ui":
            gen_ui_tools = [render_a2ui_surface]
            # The partial-envelope sideband handler dispatches the parent
            # LLM's tool_call_chunks for render_a2ui_surface as a2ui-partial
            # custom events (consumed by the frontend partial-args bridge).
            callbacks.append(A2uiPartialHandler(tool_name="render_a2ui_surface"))
        case "json-render":
            gen_ui_tools = [generate_json_render_spec]
        case "answer-ui":
            # The answer itself carries the interactive blocks, as Markdown.
            # The instructions join the system prompt below.
            gen_ui_tools = []
        case "markdown":
            # Asked for by name: prose, and no generative UI.
            gen_ui_tools = []
    # Note on strict mode: OpenAI strict tool binding requires every nested
    # object schema in the parameters tree to declare additionalProperties:
    # false. The envelope shape carries list[dict] for components/contents
    # (untyped inner objects), which strict mode rejects with a 400
    # ('additionalProperties is required to be supplied and to be false').
    # A2uiEnvelope validates each frame when the tool runs and again before
    # publishing the final surface. The renderer checks the catalog schema.
    # bind_client_tools appends the frontend client-tool catalog stubs (read
    # from state["client_tools"], sent by the @threadplane/langgraph SDK
    # mergeClientTools path) to the server tool list so the model can call any
    # browser-declared tool by name (add_stop/move_stop/clear_day/day_card).
    # A server-side experiment can extend the search arguments for this call.
    # Never accept a schema from state or change the graph's tool registry.
    tools = SERVER_TOOLS if _search is None else [
        _search if tool is search_documents else tool for tool in SERVER_TOOLS
    ]
    llm = bind_client_tools(
        (_model_factory or chat_model)(**kwargs),
        [*tools, *gen_ui_tools],
        state,
    )
    # Append A2UI 1.0 schema to system prompt when in a2ui mode, so the parent
    # LLM knows how to construct the envelopes directly. When the frontend
    # client-tool catalog is present (App mode), also inject the trip-planner
    # framing + the current itinerary so the model populates state via the tools.
    # In answer-ui mode the engine's message instructions come last.
    settings, rendered = _control_inputs(state, config)
    system = build_system_prompt(
        gen_ui_mode=gen_ui_format,
        client_tools=state.get("client_tools") or [],
        itinerary=state.get("itinerary") or [],
        a2ui_renderer_capabilities=state.get("a2ui_renderer_capabilities"),
        messages=state["messages"],
        answer_ui_rendered=rendered,
        _run=_answer_ui_run.get(),
    )
    messages = [SystemMessage(content=system)] + _close_unanswered_tool_calls(
        with_control_settings(state["messages"], settings)
    )
    response = await llm.ainvoke(messages, config={"callbacks": callbacks})
    if gen_ui_format == "answer-ui":
        # Record on the message itself that this graph asked for interactive
        # blocks. The message object and its id are the streamed ones; only
        # this key is added. A client restoring the thread reads it to tell
        # these answers from any other text that happens to hold a fence.
        response.additional_kwargs = {
            **(response.additional_kwargs or {}),
            GENERATIVE_UI_FORMAT_KEY: gen_ui_format,
        }
    return {"messages": [response]}


def should_continue(state: State) -> Literal["tools", "attach_citations"]:
    """Conditional edge from generate: route to the server ToolNode when any
    SERVER tool_call is present (GenUI tools, search, approval, research).

    A turn whose calls are ALL frontend client tools must END (route to the
    terminal attach_citations post-process) so the browser can execute them
    and re-run with the resulting ToolMessage — the server ToolNode has no
    implementation for client tools and would otherwise error. Turns with no
    tool calls also terminate at attach_citations (a no-op without search
    results). Mixed server+client turns keep the 'tools' route.
    """
    last = state["messages"][-1]
    if not (isinstance(last, AIMessage) and last.tool_calls):
        return "attach_citations"
    client = client_tool_names(state)
    if all(tc["name"] in client for tc in last.tool_calls):
        return "attach_citations"
    return "tools"


def after_tools(state: State) -> Literal["emit_generated_surface", "generate"]:
    """Conditional edge from tools: if the most recent ToolMessage came
    from a GenUI tool, route to emit_generated_surface (terminal
    post-process that wraps the sub-LLM payload). Otherwise loop back
    to generate so the parent LLM can incorporate the tool result."""
    msgs = state["messages"]
    # Find the most recent ToolMessage and its originating tool_call name
    for m in reversed(msgs):
        if isinstance(m, ToolMessage):
            for prior in reversed(msgs):
                if isinstance(prior, AIMessage) and prior.tool_calls:
                    for tc in prior.tool_calls:
                        if tc.get("id") == m.tool_call_id and tc.get("name") in (
                            "render_a2ui_surface", "generate_json_render_spec",
                        ):
                            return "emit_generated_surface"
                    break
            break
    return "generate"


async def emit_generated_surface(state: State) -> dict:
    """Post-process for GenUI tool dispatches. Reads the most recent
    ToolMessage carrying the sub-LLM's wire-format payload, identifies
    which protocol the AI dispatched (by tool_call name), wraps the
    payload with the chat composition's content-classifier sentinel,
    emits a fresh AIMessage carrying the wrapped content, and REMOVES
    the AI tool-call message + ToolMessage from history so the chat UI
    doesn't render the raw schema JSON dump alongside the surface."""
    msgs = state["messages"]

    # Find the most recent ToolMessage + its originating AI tool-call message
    tool_msg = None
    ai_tool_call_msg = None
    tool_name = None
    for m in reversed(msgs):
        if isinstance(m, ToolMessage):
            tool_msg = m
            for prior in reversed(msgs):
                if isinstance(prior, AIMessage) and prior.tool_calls:
                    for tc in prior.tool_calls:
                        if tc.get("id") == tool_msg.tool_call_id:
                            tool_name = tc.get("name")
                            ai_tool_call_msg = prior
                            break
                    if tool_name:
                        break
            break

    if tool_msg is None or tool_name is None:
        return {}

    payload = tool_msg.content if isinstance(tool_msg.content, str) else ""
    if not payload:
        return {}

    if tool_name == "render_a2ui_surface":
        # Tool results and partial events describe the same stream. Never
        # invent a version or a missing create operation during finalization.
        try:
            items = json.loads(payload)
            if not isinstance(items, list) or not items:
                return {}
            envelopes = [A2uiEnvelope.model_validate(item) for item in items]
        except ValueError:
            return {}
        if envelopes[0].createSurface is None:
            return {}
        catalog = renderer_catalog(state.get("a2ui_renderer_capabilities"))
        if any(e.createSurface and e.createSurface["catalogId"] != catalog for e in envelopes):
            return {}
        jsonl = "\n".join(json.dumps(e.model_dump(exclude_none=True)) for e in envelopes)
        wrapped = A2UI_PREFIX + "\n" + jsonl + "\n"
    elif tool_name == "generate_json_render_spec":
        # json-render: classifier detects content starting with `{`, no
        # prefix needed. Strip whitespace and any markdown fencing the
        # sub-LLM may have included.
        stripped = payload.strip()
        if stripped.startswith("```"):
            lines = stripped.split("\n")
            stripped = "\n".join(line for line in lines if not line.startswith("```"))
            stripped = stripped.strip()
        wrapped = stripped
    else:
        return {}

    # In-place replace the ToolMessage with a tiny "rendered" placeholder
    # (langgraph add_messages reducer matches by id and replaces). This
    # collapses the chat-tool-calls result panel from a multi-KB schema
    # dump to a single word. The AI tool-call message stays — its small
    # tool-call card chrome is fine. We append the wrapped surface
    # AIMessage as the final message; the chat composition's content
    # classifier picks up the prefix and mounts <a2ui-surface> /
    # <chat-generative-ui>.
    # In-place replacement: return an AIMessage with the SAME id as the
    # upstream tool-call AI. LangGraph's add_messages reducer matches by
    # id and replaces, so the thread carries ONE AI message per GenUI
    # turn (with both tool_calls AND the wrapped surface content)
    # instead of two — the user sees a single bubble that transforms
    # from skeleton to surface, not a skeleton bubble followed by a
    # separate surface bubble.
    out = []
    placeholder_kwargs = {
        "content": "rendered",
        "tool_call_id": tool_msg.tool_call_id,
    }
    if getattr(tool_msg, "id", None):
        placeholder_kwargs["id"] = tool_msg.id
    out.append(ToolMessage(**placeholder_kwargs))
    replacement_kwargs = {"content": wrapped}
    if ai_tool_call_msg is not None:
        if getattr(ai_tool_call_msg, "id", None):
            replacement_kwargs["id"] = ai_tool_call_msg.id
        replacement_kwargs["tool_calls"] = ai_tool_call_msg.tool_calls
        replacement_kwargs["additional_kwargs"] = ai_tool_call_msg.additional_kwargs or {}
        replacement_kwargs["response_metadata"] = ai_tool_call_msg.response_metadata or {}
    out.append(AIMessage(**replacement_kwargs))
    return {"messages": out}


async def attach_citations(state: State) -> dict:
    """Terminal post-process: walk back from the final AI message to
    the most recent ToolMessage, parse its JSON content, and replace
    the AI message with one carrying additional_kwargs.citations.

    Returns an empty dict (no state update) when there is no preceding
    ToolMessage to draw citations from. The AI message is left as-is
    in that case — citations are an opt-in surface, not required.
    """
    msgs = state["messages"]
    last = msgs[-1]
    if not isinstance(last, AIMessage) or last.tool_calls:
        return {}

    citations = []
    for m in reversed(msgs[:-1]):
        if isinstance(m, ToolMessage):
            try:
                hits = json.loads(m.content) if isinstance(m.content, str) else []
            except json.JSONDecodeError:
                continue
            if isinstance(hits, list):
                for i, h in enumerate(hits):
                    if not isinstance(h, dict):
                        continue
                    # Only treat dicts that look like citation hits — must
                    # carry at least one of title/url/snippet. Skips unrelated
                    # JSON arrays (e.g. A2UI envelope arrays) that the
                    # search_documents tool would never produce.
                    if not any(k in h for k in ("title", "url", "snippet")):
                        continue
                    citation = {
                        "id": h.get("id") or f"c{i+1}",
                        "index": i + 1,
                        "title": h.get("title"),
                        "url": h.get("url"),
                        "snippet": h.get("snippet"),
                    }
                    if "sourceType" in h and h["sourceType"] is not None:
                        citation["sourceType"] = h["sourceType"]
                    if "iconUrl" in h and h["iconUrl"] is not None:
                        citation["iconUrl"] = h["iconUrl"]
                    if "publishedAt" in h and h["publishedAt"] is not None:
                        citation["publishedAt"] = h["publishedAt"]
                    citations.append(citation)
            break  # only the most recent ToolMessage batch
        elif isinstance(m, AIMessage):
            break

    if not citations:
        return {}

    new_kwargs = dict(getattr(last, "additional_kwargs", {}) or {})
    new_kwargs["citations"] = citations
    return {
        "messages": [
            RemoveMessage(id=last.id),
            AIMessage(
                id=last.id,
                content=last.content,
                additional_kwargs=new_kwargs,
                tool_calls=getattr(last, "tool_calls", []) or [],
                response_metadata=getattr(last, "response_metadata", {}) or {},
            ),
        ]
    }


async def _ask_for_correction(instructions: str, request: str) -> str:
    # Nobody reads this answer as it arrives: the client gets the corrected
    # message whole, in place of the one it has.
    llm = _helper_model(
        max_tokens=4000,
        max_retries=0,
        tags=[TAG_NOSTREAM],
    )
    response = await llm.ainvoke([SystemMessage(content=instructions), HumanMessage(content=request)])
    return _as_text(response.content)


async def correct_answer_ui_block(state: State) -> dict:
    """Correct one interactive block that does not compile or run, in place.

    A node of its own, so the answer is already saved: a run stopped here
    keeps it. The corrected message has the same id and replaces it. At most
    one model request, and none for an answer whose blocks all work.
    """
    corrected = await correct_answer_ui_message(state["messages"][-1], _ask_for_correction)
    return {"messages": [corrected]} if corrected else {}


_builder = StateGraph(State)
_builder.add_node("generate", generate)
_builder.add_node("tools", ToolNode([
    *SERVER_TOOLS,
    render_a2ui_surface, generate_json_render_spec,
]))
_builder.add_node("emit_generated_surface", emit_generated_surface)
_builder.add_node("attach_citations", attach_citations)
_builder.add_node("correct_answer_ui_block", correct_answer_ui_block)
_builder.add_node("generate_title", generate_title)
_builder.add_node("mark_question", mark_question)
_builder.set_conditional_entry_point(
    start_turn, {"mark_question": "mark_question", "generate": "generate"},
)
_builder.add_edge("mark_question", "generate")
_builder.add_conditional_edges(
    "generate",
    should_continue,
    {
        "tools": "tools",
        "attach_citations": "attach_citations",
    },
)
_builder.add_conditional_edges(
    "tools",
    after_tools,
    {
        "emit_generated_surface": "emit_generated_surface",
        "generate": "generate",
    },
)
_builder.add_edge("emit_generated_surface", "generate_title")
_builder.add_edge("attach_citations", "correct_answer_ui_block")
_builder.add_edge("correct_answer_ui_block", "generate_title")
_builder.add_edge("generate_title", END)


def _compile_graph(*, checkpointer=None):
    compiled = _builder.compile(checkpointer=checkpointer)
    # UntrackedValue skips storage but still appears in checkpoint events.
    # Regeneration verifies those events against the saved branch, so keep
    # per-request renderer capabilities and settings out of the stream as well.
    compiled.stream_channels = [
        key for key in compiled.stream_channels_list
        if key not in ("a2ui_renderer_capabilities", "answer_ui_settings", "answer_ui_rendered")
    ]
    return compiled


# LangGraph API manages persistence for the deployed graph.
graph = _compile_graph()
