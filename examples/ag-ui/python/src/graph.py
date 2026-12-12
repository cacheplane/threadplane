"""Single-node-plus-tools streaming chat graph.

State the client may send via the LangGraph ``submit``'s ``state`` field:

  - ``model`` — OpenAI model name. Default: ``gpt-6.1-terra``.
  - ``reasoning_effort`` — 'none' | 'low' | 'medium' | 'high'.
                           Default: unset, so the model's own default
                           effort applies. Demos surface this as a palette
                           dropdown so users can dial in visible reasoning.

Topology:

  __start__ → generate ─┬─ [has tool_calls] ─→ tools ─→ generate (loop)
                        └─ [no tool_calls]  ─→ attach_citations ─→ generate_title ─→ __end__

The terminal ``attach_citations`` node walks back from the final AI
message to the most recent ToolMessage, parses its JSON content, and
replaces the AI message with one carrying ``additional_kwargs.citations``
populated. Uses RemoveMessage + AIMessage with the same id (standard
LangGraph in-place edit pattern), keeping the chat composition's
track-by-id stable.
"""
import json
import os
from typing import Annotated, Literal, Optional
from typing_extensions import TypedDict

from langgraph.graph import StateGraph, END
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode
from langgraph.types import interrupt
from langchain_openai import ChatOpenAI
from langchain_core.messages import (
    AIMessage,
    HumanMessage,
    RemoveMessage,
    SystemMessage,
    ToolMessage,
)
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool, InjectedToolCallId
from langchain_core.callbacks import adispatch_custom_event
from langgraph_sdk import get_client
from langsmith import traceable

from threadplane.middleware.langgraph import bind_client_tools, client_tool_names

from src.streaming.a2ui_partial_handler import A2uiPartialHandler
from src.streaming.subagent_stream_handler import (
    SubagentStreamHandler,
    SubagentRunState,
)
from src.streaming.envelope_tool import render_a2ui_surface
from src.streaming.envelope_normalizer import normalize_envelope_args
from src.schemas.a2ui_v09 import A2UI_V09_SCHEMA_PROMPT


_TITLE_PROMPT = (
    "In 3-5 words, summarize what the user is asking about. "
    "Output ONLY the title — no quotes, no period, no prefix."
)
_TITLE_MODEL = "gpt-6-luna"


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

        llm = ChatOpenAI(model=_TITLE_MODEL, reasoning_effort="none")
        response = await llm.ainvoke([
            SystemMessage(content=_TITLE_PROMPT),
            HumanMessage(content=first_user),
        ])
        title = (response.content or "").strip().strip('"').strip("'")[:80]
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


SYSTEM_PROMPT = (
    "You are a helpful, concise assistant. "
    "Format responses with markdown when useful (headings, lists, code blocks, tables). "
    "When the user asks about specific Angular topics or technical questions, "
    "use the `search_documents` tool to find authoritative information before answering. "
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
    "When the user asks for in-depth research on a focused topic (history, "
    "motivation, comparison, deep-dive on something they want explained), "
    "call the `research` tool to dispatch a subagent that focuses on that "
    "topic. Pass the topic verbatim or as a concise rephrasing, and pass "
    "`subagent_type=\"research\"` so the UI surfaces a subagent card while "
    "the child runs. Use the subagent's returned summary to compose your "
    "final answer. Do not call `research` for trivial chit-chat or simple "
    "lookups — those are handled by `search_documents`. "
    " "
    "If the user asks to see / build / render / show / display a UI, "
    "form, card, panel, button, picker, slider, table, list, or any "
    "other interactive surface — INCLUDING phrases like 'build me X', "
    "'render Y', 'show a Z', 'create a form for', 'make a card with' — "
    "you MUST IMMEDIATELY dispatch the schema-generation tool bound "
    "to the conversation. Exactly ONE such tool is bound per request: "
    "either `render_a2ui_surface` or `generate_json_render_spec`. "
    "Do NOT ask clarifying questions about platform, framework, fields, "
    "validation, styling, or anything else. Do NOT describe the UI in "
    "prose. Do NOT request more details from the user. The tool ITSELF "
    "is responsible for filling in reasonable defaults from the user's "
    "request. Pass the user's request VERBATIM as the `request` "
    "argument. Your only job for UI-rendering requests is to route "
    "them to the tool. After the tool returns its payload (a wire-"
    "format string the chat composition renders directly), respond with "
    "at most ONE short sentence acknowledging the dispatch — the user "
    "sees the rendered surface, not your prose. Examples of prompts "
    "that MUST dispatch the tool: 'build a feedback form', 'render a "
    "settings card', 'show me a poll', 'make a contact form'. If the "
    "user is having a casual conversation or asking factual questions, "
    "do NOT dispatch the UI tool — only dispatch when they explicitly "
    "ask for a UI / form / card / interactive surface."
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


@tool
def search_documents(query: str) -> str:
    """Search the corpus for documents relevant to the query.

    Returns a JSON list of hits, each with id, title, url, snippet.
    Up to 4 hits are returned. If the query has no matches, returns
    the first 3 documents as a fallback so the demo always has
    something to cite.
    """
    q = (query or "").lower()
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
#
# The child runs a genuine reason → tool → answer loop: an `agent` node
# (LLM bound to a single offline `lookup` tool) → conditional edge → a
# `tools` node when the AIMessage carries tool_calls, else END; the tools
# node loops back to `agent`. A per-run `iterations` counter caps the loop
# so it always terminates (the agent is told to answer after one lookup).
# Each node emits the structured transcript (`message_start` / `tool_call` /
# `tool_result`) as `subagent_activity` CUSTOM events that the server's
# SubagentEmittingAgent expands into the protocol's `subagentRunId`-attributed
# TEXT_MESSAGE_* / TOOL_CALL_* events; live token text is streamed
# separately by the SubagentStreamHandler as per-token `message` deltas
# tagged with the message id the subgraph opened the turn with.
class ResearchState(TypedDict):
    messages: Annotated[list, add_messages]
    topic: Optional[str]
    iterations: int


# Max reason→tool→answer round trips the subagent makes before it is forced
# to answer. One lookup then an answer is enough for a deterministic demo.
_RESEARCH_MAX_ITERATIONS = 1

_RESEARCH_FACTS = {
    "signals": (
        "Angular signals are a fine-grained reactivity primitive: a signal "
        "holds a value, computed() derives from signals, and effect() reacts "
        "to changes — all without manual subscriptions or zone.js."
    ),
    "control flow": (
        "Angular's built-in control flow (@if, @for, @switch) replaces the "
        "*ngIf / *ngFor structural directives with native template syntax that "
        "is faster to compile and ships less runtime."
    ),
    "zoneless": (
        "Zoneless change detection lets Angular run without zone.js by "
        "tracking signal reads and async state directly via "
        "provideExperimentalZonelessChangeDetection."
    ),
}
_RESEARCH_DEFAULT_FACT = (
    "Angular is a TypeScript-first web framework built around components, "
    "dependency injection, and (increasingly) signal-based reactivity."
)


@tool
def lookup(query: str) -> str:
    """Look up a short, authoritative fact about the given topic.

    Deterministic and fully offline — returns a canned fact keyed by the
    query so the demo (and its replay fixtures) stay reproducible.
    """
    q = (query or "").lower()
    for key, fact in _RESEARCH_FACTS.items():
        if key in q:
            return fact
    return _RESEARCH_DEFAULT_FACT


def _make_research_llm(force_answer: bool):
    """Build the subagent chat model for one turn. On the gathering turn it is
    bound to the `lookup` tool; on the forced-answer turn it is plain so the
    model can't keep calling tools. Isolated as a seam so tests can inject a
    fake tool-calling model."""
    base = ChatOpenAI(model="gpt-6.1-terra", streaming=True, reasoning_effort="none")
    return base if force_answer else base.bind_tools([lookup])


def _build_research_subgraph(emit, run_state, llm_factory=_make_research_llm):
    """Compile a research subgraph whose nodes emit the structured transcript
    through the captured `emit` closure and bump the shared `run_state`
    counters. Built per research-tool invocation so each run gets its own
    emission wiring + message/tool indices.

    `emit(payload)` dispatches a `subagent_activity` CUSTOM event already
    keyed by the parent tool_call_id. `run_state` is the SubagentRunState
    that derives the `<tool_call_id>-sub-m<n>` message ids; the
    SubagentStreamHandler reads the open id from it for live tokens.
    `llm_factory(force_answer)` returns the model for a turn — overridable
    in tests with a fake tool-calling chat model.
    """

    async def agent_node(state: ResearchState) -> dict:
        topic = state.get("topic") or ""
        iterations = state.get("iterations") or 0
        # Open a new assistant turn. The handler reads this id for the
        # live `message` deltas it streams during this LLM call.
        message_id = run_state.open_message()
        await emit({"phase": "message_start", "message_id": message_id})

        force_answer = iterations >= _RESEARCH_MAX_ITERATIONS
        system = SystemMessage(content=(
            "You are a focused research subagent. You have a `lookup` tool "
            "for retrieving authoritative facts. " + (
                "You have already gathered facts — now write the final "
                "answer: a concise factual summary (3-6 bullets). Do NOT call "
                "any more tools."
                if force_answer else
                "Call `lookup` exactly once to gather a fact about the topic, "
                "then on your next turn write the final summary. Do not ask "
                "the user questions; the parent agent already gathered the "
                "topic."
            )
        ))
        messages = [system, HumanMessage(content=f"Topic: {topic}")]
        # Carry prior assistant/tool messages so the model sees the lookup result.
        messages += list(state.get("messages") or [])

        call_llm = llm_factory(force_answer)
        response = await call_llm.ainvoke(messages)

        # Emit one tool_call event per call on the returned AIMessage. The
        # emitter anchors it to the turn that is open (this one).
        tool_calls = getattr(response, "tool_calls", None) or []
        for tc in tool_calls:
            await emit({
                "phase": "tool_call",
                "message_id": message_id,
                "tool_call_id": tc.get("id"),
                "name": tc.get("name"),
                "args": tc.get("args") or {},
            })

        return {"messages": [response], "iterations": iterations + 1}

    async def tools_node(state: ResearchState) -> dict:
        last = state["messages"][-1]
        tool_calls = getattr(last, "tool_calls", None) or []
        out = []
        for tc in tool_calls:
            name = tc.get("name")
            args = tc.get("args") or {}
            if name == "lookup":
                result = lookup.invoke(args)
            else:
                result = f"(unknown tool: {name})"
            out.append(ToolMessage(content=result, tool_call_id=tc.get("id")))
            await emit({
                "phase": "tool_result",
                "tool_call_id": tc.get("id"),
                "content": result,
            })
        return {"messages": out}

    def should_continue(state: ResearchState) -> Literal["tools", "__end__"]:
        last = state["messages"][-1]
        if isinstance(last, AIMessage) and last.tool_calls:
            return "tools"
        return "__end__"

    builder = StateGraph(ResearchState)
    builder.add_node("agent", agent_node)
    builder.add_node("tools", tools_node)
    builder.set_entry_point("agent")
    builder.add_conditional_edges(
        "agent",
        should_continue,
        {"tools": "tools", "__end__": END},
    )
    builder.add_edge("tools", "agent")
    return builder.compile()


@tool
async def research(
    topic: str,
    tool_call_id: Annotated[str, InjectedToolCallId],
    subagent_type: str = "research",
) -> str:
    """Dispatch a research subagent to gather facts on a focused topic.
    The subagent returns a concise summary; pass that summary back to
    the user, citing it with the inline citation syntax if appropriate.

    `subagent_type` is a free-form label the parent uses to identify the
    subagent in the UI (the @threadplane/langgraph SubagentTracker keys on it
    to populate `agent.subagents()` for the chat-subagents primitive).
    Always pass a stable identifier like "research".

    The subagent run is also surfaced to the UI as the protocol's standard
    subagent events (SUBAGENT_STARTED → attributed reason/tool/answer
    transcript → SUBAGENT_FINISHED / SUBAGENT_ERROR), keyed by this tool's
    own call id: the graph dispatches `subagent_activity` CUSTOM payloads
    and the server's SubagentEmittingAgent expands them on the wire.
    """

    async def _emit(payload: dict) -> None:
        try:
            await adispatch_custom_event(
                "subagent_activity", {"subagent_id": tool_call_id, **payload}
            )
        except Exception:
            pass

    run_state = SubagentRunState(tool_call_id)
    subgraph = _build_research_subgraph(_emit, run_state)

    await _emit({"phase": "started", "name": subagent_type})
    try:
        result = await subgraph.ainvoke(
            {"topic": topic, "messages": [], "iterations": 0},
            config={
                "callbacks": [SubagentStreamHandler(tool_call_id, run_state)],
                # ag-ui-langgraph streams this compiled subgraph by default and
                # would put the child's own LLM text and `lookup` tool call on
                # the wire as UNATTRIBUTED TEXT_MESSAGE_* / TOOL_CALL_* events
                # in the parent transcript. `emit-messages` / `emit-tool-calls`
                # is the bridge's declared opt-out (read from LangChain run
                # metadata, which inherits into the subgraph run): with them
                # False the child's raw events never reach the wire, while
                # callbacks (SubagentStreamHandler, adispatch_custom_event) and
                # the child's STEP_* still fire. The attributed copies come from
                # the `subagent_activity` payloads the SubagentEmittingAgent
                # expands.
                "metadata": {"emit-messages": False, "emit-tool-calls": False},
            },
        )
    except Exception as exc:
        await _emit({"phase": "error", "message": f"{type(exc).__name__}: {exc}"})
        raise
    await _emit({"phase": "finished", "status": "complete"})

    msgs = result.get("messages") if isinstance(result, dict) else None
    if not msgs:
        return "(no research returned)"
    last = msgs[-1]
    content = getattr(last, "content", None) if not isinstance(last, dict) else last.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        # ChatOpenAI may return content as list of blocks; collect text.
        parts = []
        for b in content:
            if isinstance(b, dict) and b.get("type") == "text":
                parts.append(b.get("text", ""))
        return "\n".join(parts) if parts else "(no research returned)"
    return "(no research returned)"


# Used by emit_generated_surface to prepend the chat composition's
# content-classifier sentinel for A2UI mode. The classifier triggers
# rendering when an AI message content begins with this prefix.
A2UI_PREFIX = "---a2ui_JSON---"

# Catalog id for the A2UI v0.9 basic catalog; used when synthesizing a
# createSurface envelope for a surface the model forgot to create.
A2UI_BASIC_CATALOG_ID = (
    "https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json"
)


@tool
async def generate_json_render_spec(request: str) -> str:
    """Dispatch the json-render schema sub-agent to render a UI surface
    as a json-render Spec ({root, elements, state}). Use this when the
    user asks for UI/forms/cards and state.gen_ui_mode is 'json-render'.
    Pass the user's request verbatim as the `request` argument."""
    from src.schemas.json_render import JSON_RENDER_SCHEMA_PROMPT
    llm = ChatOpenAI(model="gpt-6.1-terra", reasoning_effort="none")
    response = await llm.ainvoke([
        SystemMessage(content=JSON_RENDER_SCHEMA_PROMPT),
        HumanMessage(content=request),
    ])
    return _as_text(response.content).strip()


def _as_text(content) -> str:
    """Normalize a langchain message content to a plain string. ChatOpenAI
    may return content as either str or a list of typed blocks; this
    pulls the text out of either."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n".join(
            b.get("text", "")
            for b in content
            if isinstance(b, dict) and b.get("type") == "text"
        )
    return ""


class State(TypedDict):
    messages: Annotated[list, add_messages]
    model: Optional[str]
    reasoning_effort: Optional[str]
    gen_ui_mode: Optional[str]
    # ag-ui-langgraph merges RunAgentInput.tools into state["tools"]; the
    # channel must exist here so the graph retains the client catalog across
    # the generate → should_continue → attach_citations path.
    tools: Optional[list]
    # Per-message citations, keyed by AI message id. Unlike the LangGraph
    # transport (which reads AIMessage.additional_kwargs.citations directly),
    # the AG-UI protocol streams message TEXT without additional_kwargs, so
    # citations must travel as STATE. The ag-ui-langgraph adapter mirrors this
    # channel to the client, where bridgeCitationsState() reads
    # state.citations[messageId] onto Message.citations for rendering.
    citations: Optional[dict]


async def generate(state: State, config: RunnableConfig) -> dict:
    model_name = state.get("model") or "gpt-6.1-terra"
    kwargs = {"model": model_name, "streaming": True}
    reasoning = _reasoning_param(model_name, state.get("reasoning_effort"))
    if reasoning is not None:
        kwargs["reasoning"] = reasoning
    # Pick the GenUI tool matching the user's palette dropdown. Only ONE
    # is bound per request so the parent LLM has a single, unambiguous
    # render tool to choose. ToolNode below is bound to BOTH so either
    # side of the conditional resolves at execution time.
    gen_ui_mode = state.get("gen_ui_mode") or "a2ui"
    gen_ui_tool = (
        render_a2ui_surface if gen_ui_mode == "a2ui"
        else generate_json_render_spec
    )
    # Note on strict mode: OpenAI strict tool binding requires every nested
    # object schema in the parameters tree to declare additionalProperties:
    # false. The envelope shape carries list[dict] for components/contents
    # (untyped inner objects), which strict mode rejects with a 400
    # ('additionalProperties is required to be supplied and to be false').
    # Typing the inner shapes would over-couple this example to the A2UI v0.9
    # spec; instead we leave strict OFF and rely on the envelope-args
    # normalizer (Python: src/streaming/envelope_normalizer.py; TS:
    # libs/angular/chat/src/lib/a2ui/envelope-normalizer.ts) to canonicalize the
    # four observed argument shapes (envelopes / envelope / positional /
    # flat). The spike showed 80-93% canonical even without strict.
    #
    # bind_client_tools appends the client catalog stubs (from state["tools"],
    # populated by ag-ui-langgraph from RunAgentInput.tools) to the server
    # tool list so the model can call any frontend-declared tool by name.
    llm = bind_client_tools(
        ChatOpenAI(**kwargs),
        [search_documents, request_approval, research, gen_ui_tool],
        state,
    )
    # Append A2UI v0.9 schema to system prompt when in a2ui mode, so the parent
    # LLM knows how to construct the envelopes directly.
    system = SYSTEM_PROMPT
    if gen_ui_mode == "a2ui":
        system = SYSTEM_PROMPT + "\n\n--- A2UI v0.9 SCHEMA ---\n" + A2UI_V09_SCHEMA_PROMPT + (
            "\n\nWhen rendering UI in a2ui mode, emit envelopes in this order: "
            "createSurface FIRST, then updateComponents (the first one must "
            "include the component with id 'root'), then any updateDataModel "
            "entries. This lets the client mount the surface as early as possible."
        )
    messages = [SystemMessage(content=system)] + state["messages"]
    # When in a2ui mode, attach the partial-envelope sideband handler so
    # the parent LLM's tool_call_chunks for render_a2ui_surface are
    # dispatched as a2ui-partial custom events (consumed by the frontend
    # partial-args bridge).
    callbacks = []
    if gen_ui_mode == "a2ui":
        callbacks.append(A2uiPartialHandler(tool_name="render_a2ui_surface"))
    response = await llm.ainvoke(messages, config={"callbacks": callbacks})
    return {"messages": [response]}


def should_continue(state: State) -> Literal["tools", "attach_citations"]:
    """Route to tools when any SERVER tool_call is present. A turn whose
    calls are all client tools must END so the browser can execute them
    and re-run with the ToolMessage; attach_citations is the terminal
    post-process (a no-op without search results).

    Mixed server+client calls keep the 'tools' route — ToolNode emits an
    error ToolMessage for the unknown client tool name; accepted demo edge.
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
        # Sub-LLM returns a JSON array of v0.9 envelopes. Convert to JSONL
        # (one envelope per line) and prepend the classifier sentinel.
        try:
            arr = json.loads(payload)
            if isinstance(arr, list):
                jsonl = "\n".join(json.dumps(env) for env in arr)
            else:
                jsonl = payload
        except json.JSONDecodeError:
            # Sub-LLM may have leading/trailing whitespace or markdown
            # fencing despite the prompt instructions. Try to strip.
            stripped = payload.strip()
            if stripped.startswith("```"):
                lines = stripped.split("\n")
                stripped = "\n".join(line for line in lines if not line.startswith("```"))
            try:
                arr = json.loads(stripped)
                jsonl = "\n".join(json.dumps(env) for env in arr) if isinstance(arr, list) else stripped
            except json.JSONDecodeError:
                arr = None
                jsonl = payload  # let the parser deal with malformed lines

        # v0.9 ordering: createSurface MUST be the first envelope — the
        # surface store materializes the surface on createSurface and starts
        # rendering once a component with id "root" arrives. Stamp every
        # envelope with version "v0.9", move the (first) createSurface to
        # the front while leaving the rest in emission order, and synthesize
        # a basic-catalog createSurface when the model didn't emit one.
        try:
            if isinstance(arr, list):
                envelopes = [dict(e) for e in arr if isinstance(e, dict)]
                for env in envelopes:
                    env.setdefault("version", "v0.9")
                creates = [e for e in envelopes if "createSurface" in e]
                rest = [e for e in envelopes if "createSurface" not in e]
                if creates:
                    reordered = creates[:1] + rest + creates[1:]
                else:
                    surface_id = next(
                        (
                            body.get("surfaceId")
                            for e in rest
                            for body in e.values()
                            if isinstance(body, dict) and body.get("surfaceId")
                        ),
                        None,
                    )
                    synthesized = []
                    if surface_id:
                        synthesized = [{
                            "version": "v0.9",
                            "createSurface": {
                                "surfaceId": surface_id,
                                "catalogId": A2UI_BASIC_CATALOG_ID,
                            },
                        }]
                    reordered = synthesized + rest
                jsonl = "\n".join(json.dumps(env) for env in reordered)
        except (TypeError, AttributeError, NameError):
            # arr may be unbound or unexpected shape — fall back to existing jsonl.
            pass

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
        ],
        # Also surface citations as STATE, keyed by the AI message id. The
        # AG-UI protocol drops additional_kwargs when streaming message text,
        # so this STATE channel is the only path by which the AG-UI client
        # (via bridgeCitationsState) can render them.
        "citations": {last.id: citations},
    }


_builder = StateGraph(State)
_builder.add_node("generate", generate)
_builder.add_node("tools", ToolNode([
    search_documents, request_approval, research,
    render_a2ui_surface, generate_json_render_spec,
]))
_builder.add_node("emit_generated_surface", emit_generated_surface)
_builder.add_node("attach_citations", attach_citations)
_builder.add_node("generate_title", generate_title)
_builder.set_entry_point("generate")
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
_builder.add_edge("attach_citations", "generate_title")
_builder.add_edge("generate_title", END)

# LangGraph API manages persistence for the deployed graph; keep the
# exported graph free of a custom checkpointer.
graph = _builder.compile()
