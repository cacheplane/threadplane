"""Evaluation-only adapter for the shared request journal. Never import it from the application."""

import asyncio
import hashlib
import json
import os
import subprocess
import time
from contextlib import contextmanager
from contextvars import ContextVar
from pathlib import Path
from tempfile import NamedTemporaryFile

from langchain_anthropic import convert_to_anthropic_tool
from langchain_core.messages import AIMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

import src.graph as chat

JOURNAL = Path(__file__).resolve().parents[4] / "libs/answer-ui/eval/journal.mts"
_session = ContextVar("evaluation_recordings", default=None)
_turn = ContextVar("evaluation_turn")


class JournalError(ValueError):
    """A missing recording or exhausted budget must stop the batch."""


class RecordedError(Exception):
    """Expose only the exception name originally recorded."""


_QUOTA_CODES = {"insufficient_quota", "billing_hard_limit_reached", "usage_limit_reached", "credit_balance_too_low"}


def _quota_denied(exc):
    if getattr(exc, "status_code", None) == 402 or getattr(exc, "status", None) == 402:
        return True
    body = getattr(exc, "body", None)
    fields = [vars(exc), getattr(exc, "error", None), body, body.get("error") if isinstance(body, dict) else None]
    return any(isinstance(code, str) and code in _QUOTA_CODES for item in fields if isinstance(item, dict)
               for code in (item.get("code"), item.get("type")))


def error_name(exc):
    return str(exc) if isinstance(exc, RecordedError) else type(exc).__name__


def _journal(process, action, **fields):
    # Use exactly the same SQLite transactions, rate calculations and stage
    # checks as the TypeScript collectors. No prompts appear in process args.
    try:
        process.stdin.write(json.dumps(dict(action=action, **fields)) + "\n")
        process.stdin.flush()
        response = json.loads(process.stdout.readline())
    except (ValueError, OSError) as exc:
        raise JournalError("Could not read the evaluation journal. Use Node 24.") from exc
    if "error" in response:
        raise JournalError(response.get("error", "Evaluation journal unavailable."))
    return response["data"]


def _request_origin():
    # Unqualified entries are the original OpenAI recordings. Keep their
    # exact keys, even when both providers use the same local proxy.
    if chat.chat_provider() == "anthropic":
        base = chat.anthropic_base_url()
        return dict(provider="anthropic", endpoint=hashlib.sha256(base.encode()).hexdigest())
    base = os.environ.get("OPENAI_API_BASE") or os.environ.get("OPENAI_BASE_URL") or "openai"
    return dict(endpoint=hashlib.sha256(base.encode()).hexdigest())


@contextmanager
def recording_session(args, threads):
    origin = _request_origin()
    options = dict(recordings=args.recordings, budget=args.budget, live=args.live, stage=args.stage,
                   approveRelease=args.approve_release, captureInstructions=args.capture_instructions,
                   retryInterrupted=args.retry_interrupted, retryErrors=args.retry_errors, sample=args.sample)
    with subprocess.Popen(["node", str(JOURNAL)], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True) as process:
        limits = _journal(process, "open", options=options, ids=[t["id"] for t in threads])
        token = _session.set((process, options, limits, {}, origin))
        try:
            yield
        finally:
            _session.reset(token)
            print("Shared ledger including failed and interrupted attempts", _journal(process, "totals"))


def transcript(messages):
    # LangChain generates a fresh local ID even for an identical system
    # message. Keep actual tool call IDs and the rest of the model input.
    return [m.model_dump(mode="json", exclude={"id"}) for m in messages]


@contextmanager
def evidence(sample=None):
    result = {}
    token = _turn.set((result, sample))
    try:
        yield result
    finally:
        _turn.reset(token)


def recording_factory():
    return _RecordedModel if _session.get() else None


def tool_schema(tool):
    if chat.chat_provider() == "anthropic":
        return convert_to_anthropic_tool(tool)
    return convert_to_openai_tool(tool)


def publish(path, answers):
    """Publish only complete files, preserving any pre-existing export."""
    with NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as file:
        json.dump(answers, file)
    try:
        os.link(file.name, path)
    finally:
        os.unlink(file.name)


class _RecordedModel:
    """Capture the effective chat or planner request before constructing a client."""

    def __init__(self, **kwargs):
        self.kwargs = kwargs
        self.tools = []
        self.schema = None

    def bind_tools(self, tools):
        self.tools = tools
        return self

    def with_structured_output(self, schema):
        self.schema = schema
        return self

    async def ainvoke(self, messages, config=None):
        process, options, limits, locks, origin = _session.get()
        turn, sample = _turn.get()
        kwargs = {**self.kwargs, "max_tokens": limits["maxOutputTokens"], "max_retries": 0}
        request = dict(kind="planner" if self.schema else "chat", **origin, params=kwargs, sample=sample,
                       tools=[tool_schema(tool) for tool in self.tools],
                       schema=self.schema.model_json_schema() if self.schema else None,
                       messages=transcript(messages))
        if not self.schema and options["captureInstructions"]:
            turn["instructions"] = messages[0].text
        # Duplicate prefixes within one batch share the first completed request.
        key = hashlib.sha256(json.dumps(request, sort_keys=True).encode()).digest()
        async with locks.setdefault(key, asyncio.Lock()):
            if origin != _request_origin():
                raise JournalError("Provider or endpoint changed during collection.")
            entry = _journal(process, "begin", request=request)
            if "result" in entry:
                result, usage = entry["result"], entry["usage"]
            else:
                result = await self._send(kwargs, messages, config)
                usage = _journal(process, "finish", id=entry["id"], result=result)
        turn.setdefault("requestKeys", []).append(entry["key"])
        totals = turn.setdefault("usage", {})
        for field, amount in usage.items():
            if field == "estimated":
                totals[field] = totals.get(field, False) or amount
            else:
                totals[field] = totals.get(field, 0) + amount
        turn["ms"] = turn.get("ms", 0) + result["ms"]
        if self.schema:
            turn["plannerMs"] = result["ms"]
        if "error" in result:
            raise RecordedError(result["error"])
        if self.schema:
            return self.schema.model_validate(result["value"])
        message = AIMessage.model_validate(result["value"])
        # Older journals omitted message IDs. Bind those replies to the same
        # local identity on every replay without changing the provider input.
        if not message.id:
            message.id = entry["key"]
        return message

    async def _send(self, kwargs, messages, config):
        start = time.monotonic()
        result = {}
        try:
            client = chat.chat_model(**kwargs)
            if self.schema:
                decision = await client.with_structured_output(self.schema, include_raw=True).ainvoke(messages)
                raw = decision["raw"]
                if decision["parsing_error"]:
                    result["error"] = error_name(decision["parsing_error"])
                elif decision["parsed"] is None:
                    result["error"] = "MissingDecision"
                else:
                    result["value"] = decision["parsed"].model_dump(mode="json")
            else:
                raw = await client.bind_tools(self.tools).ainvoke(messages, config=config)
                # Keep the portable message and only metadata relevant to
                # completion. Never serialize headers or extra provider payloads.
                metadata = {"status", "incomplete_details", "finish_reason", "stop_reason",
                            "done_reason", "finishReason", "stopReason"}
                if chat.chat_provider() == "anthropic":
                    metadata.add("model_name")
                result["value"] = raw.model_dump(mode="json", include={
                    "id": True, "content": True, "name": True, "tool_calls": True, "invalid_tool_calls": True,
                    "usage_metadata": True, "response_metadata": metadata,
                })
            usage = raw.usage_metadata or {}
            result.update(inputTokens=usage.get("input_tokens"), outputTokens=usage.get("output_tokens"),
                          totalTokens=usage.get("total_tokens"))
        except Exception as exc:
            result = {"error": "ProviderQuotaExceeded" if _quota_denied(exc) else error_name(exc)}
        result["ms"] = round(1000 * (time.monotonic() - start))
        return result
