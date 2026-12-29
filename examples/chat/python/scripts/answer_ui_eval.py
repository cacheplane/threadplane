"""Collect raw chat answers for eval/describe.mts. Preview the call count before paid generation."""

import argparse
import asyncio
import hashlib
import json
import os
import time
from pathlib import Path

from langchain_core.messages import HumanMessage

import src.graph as chat
from scripts.answer_ui_plans import (
    PLANNER_INSTRUCTIONS, ROUTER_PATH, SEMANTIC_INSTRUCTIONS, build_planner, explicit_search,
    planned_search, proposal_type, semantic_search, take_search_plan,
)
from scripts.answer_ui_recordings import (
    JournalError, error_name, evidence, publish, recording_factory, recording_session, tool_schema,
)
from src.generative_ui import ANSWER_UI_CATALOG_PATH, complete_answer, marked_answer_ui

MAX_ROUNDS = 5
RETRYABLE_ERRORS = {"APIError", "APIConnectionError", "APITimeoutError", "InternalServerError", "RateLimitError"}
SEARCH = {
    "planned": planned_search, "tool": planned_search,
    "semantic": semantic_search, "semantic-tool": semantic_search,
    "semantic-explicit": explicit_search,
    "semantic-routed": semantic_search,
}
PLANNING = {
    "planned": PLANNER_INSTRUCTIONS, "semantic": SEMANTIC_INSTRUCTIONS, "semantic-explicit": SEMANTIC_INSTRUCTIONS,
    "semantic-routed": SEMANTIC_INSTRUCTIONS,
}


def _model_settings():
    if chat.chat_provider() == "anthropic":
        return chat.anthropic_model(), "default"
    return "gpt-6.2-sol", "medium"


def _initial_state(model, effort):
    state = dict(messages=[], gen_ui_mode="answer-ui", model=model, answer_ui_settings=[])
    if effort != "default":
        state["reasoning_effort"] = effort
    return state


def _live_options(parser):
    parser.add_argument("--live", action="store_true", help="Send questions to the model and save answers.")
    parser.add_argument("--max-calls", type=int, metavar="N",
                        help="Required with --live. Bound model invocations per run. SDK retries are disabled.")
    parser.add_argument("--stage", choices=("local", "dev", "candidate", "release"))
    parser.add_argument("--recordings", help="Shared SQLite recording and spend ledger.")
    parser.add_argument("--budget", help="Shared budget and conservative rates, in JSON.")
    parser.add_argument("--sample", default="1", help="Reuse this ID to resume, change for an independent replicate.")
    parser.add_argument("--approve-release", action="store_true")
    parser.add_argument("--capture-instructions", action="store_true")
    parser.add_argument("--retry-errors", action="store_true")
    parser.add_argument("--retry-interrupted", action="store_true")


def _check_budget(args, threads, policy, *, replays=0):
    """Reserve every possible search round before starting concurrent conversations."""
    model, effort = _model_settings()
    turns = sum(len(thread["turns"]) for thread in threads)
    answers = MAX_ROUNDS * turns
    plans = turns if policy in PLANNING else 0
    total = answers + plans + replays * turns
    breakdown = f"{answers} answer, {plans} planner"
    if replays:
        breakdown += f", {replays * turns} replay"
    print(f"{policy}, {chat.chat_provider()}, {model}, {effort}, {len(threads)} threads, {turns} turns, "
          f"at most {total} model calls ({breakdown}), SDK retries disabled.")
    if args.max_calls is not None and args.max_calls < total:
        raise ValueError(f"Up to {total} model calls would exceed --max-calls {args.max_calls}.")
    if not args.live and args.stage == "local":
        return True
    if not args.live:
        print("Dry run. No requests sent or output written.")
        return False
    if args.max_calls is None or args.max_calls <= 0:
        raise ValueError("--live requires an explicit --max-calls N.")
    key = "ANTHROPIC_API_KEY" if chat.chat_provider() == "anthropic" else "OPENAI_API_KEY"
    if not os.environ.get(key, "").strip():
        raise ValueError(f"--live requires {key}.")
    return True


def _questions(path):
    """Accept only the question export, never a matrix with grading fields."""
    def nonempty(value):
        return isinstance(value, str) and bool(value.strip())

    threads = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(threads, list) or not threads:
        raise ValueError("Expected a nonempty array of threads.")
    ids = set()
    for i, thread in enumerate(threads, 1):
        if not isinstance(thread, dict) or set(thread) != {"id", "domain", "need", "turns"}:
            raise ValueError(f"Expected only id, domain, need and turns in thread {i}.")
        turns = thread["turns"]
        if (
            not isinstance(turns, list) or not turns or not all(map(nonempty, turns))
            or not all(nonempty(thread[k]) for k in ("id", "domain", "need")) or thread["id"] in ids
        ):
            raise ValueError(f"Invalid thread or duplicate ID at position {i}.")
        ids.add(thread["id"])
    return threads


async def _answer_call(state, policy, search, preference, turn_id, reply, *, capabilities=None, origin=None):
    proposal = preference.bind(turn_id) if preference else None
    routed = policy == "semantic-routed"
    with chat.answer_ui_run(proposal=proposal, capabilities=capabilities, rule_presentation=routed) as plans:
        try:
            message, = (await chat.generate(state, {}, _search=search, _model_factory=recording_factory()))["messages"]
        finally:
            if preference and plans:
                plans[0]["origin"] = origin or ("planner" if reply["rounds"] == 1 else "tool")
            reply["plans"].extend(plans)
    if not marked_answer_ui(message) or len(plans) != int(policy != "rules"):
        raise RuntimeError("Unexpected answer policy")
    if routed and not plans[0].get("ruleMode"):
        raise RuntimeError("Missing presentation rule")
    return message


def _stop_reason(message, rounds):
    if message.invalid_tool_calls:
        return "invalid"
    if rounds == MAX_ROUNDS:
        return "limit"
    for call in message.tool_calls:
        name = call["name"]
        if name != "search_documents":
            return name if name in ("research", "request_approval") else "unsupported"
    return None


async def _turn(state, policy, planner=None):
    with evidence() as trace:
        return {**await _run_turn(state, policy, planner), **trace}


async def _run_turn(state, policy, planner):
    start = time.monotonic()
    turn = state["messages"][-1]
    reply = dict(question=turn.content, marks=[], text="", plans=[])
    search = SEARCH.get(policy)
    preference = None
    if planner:
        try:
            decision = await planner(list(state["messages"]))
            preference = decision.presentation if policy == "planned" else decision.intent
        except JournalError:
            raise
        except Exception as exc:
            reply["plannerError"] = error_name(exc)
        reply["plannerMs"] = round(1000 * (time.monotonic() - start))

    for n in range(1, MAX_ROUNDS + 1):
        reply["rounds"] = n
        try:
            message = await _answer_call(state, policy, search, preference, turn.id, reply)
        except JournalError:
            raise
        except Exception as exc:
            reply["error"] = error_name(exc)
            break
        state["messages"].append(message)
        if not message.tool_calls and not message.invalid_tool_calls:
            if not complete_answer(message):
                reply["error"] = "incomplete reply"
            reply.update(text=message.text, model=message.response_metadata.get("model_name") or state["model"],
                         effort=state.get("reasoning_effort", "default"),
                         tokens=(message.usage_metadata or {}).get("output_tokens"))
            break
        # A failed tool step has no final answer invocation to score.
        if reason := _stop_reason(message, n):
            reply.update(error="tool requested", toolStop=reason)
            break
        try:
            preference = take_search_plan(message, search) if search else None
            for call in message.tool_calls:
                result = await chat.search_documents.ainvoke(call)
                if result.status != "success" or result.tool_call_id != call["id"]:
                    raise RuntimeError("Unmatched or failed search")
                state["messages"].append(result)
        except Exception as exc:
            reply.update(error="tool requested", toolError=type(exc).__name__)
            break
    reply["ms"] = round(1000 * (time.monotonic() - start))
    return reply


def instruction_digest(policy):
    """Fingerprint shared prompts, tool arguments and the router's model configuration."""
    model, effort = _model_settings()
    snapshot = {
        "policy": policy, "model": model, "effort": effort, "shared": chat._SHARED_PROMPT,
        "catalog": ANSWER_UI_CATALOG_PATH.read_text(encoding="utf-8"),
        "search": tool_schema(SEARCH.get(policy, chat.search_documents)),
    }
    if chat.chat_provider() == "anthropic":
        snapshot["provider"] = "anthropic"
    if policy in PLANNING:
        snapshot.update(router=ROUTER_PATH.read_text(encoding="utf-8"), instructions=PLANNING[policy],
                        observation=proposal_type(SEARCH[policy]).model_json_schema())
    return hashlib.sha256(json.dumps(snapshot, sort_keys=True).encode()).hexdigest()


def _retry_indices(path, threads, policy):
    """Validate a complete run and select only threads stopped by an answer API failure."""
    saved = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(saved, list) or len(saved) != len(threads):
        raise ValueError("Expected one saved conversation per exported thread.")
    model, effort = _model_settings()
    settings = dict(instructionDigest=instruction_digest(policy), requestedModel=model, requestedEffort=effort)
    indices = []
    for i, (row, thread) in enumerate(zip(saved, threads)):
        if not isinstance(row, dict) or {k: v for k, v in row.items() if k != "replies"} != {**thread, **settings}:
            raise ValueError(f"Saved thread {i + 1} does not match the question export or policy.")
        replies, turns = row.get("replies"), thread["turns"]
        if not isinstance(replies, list) or not 1 <= len(replies) <= len(turns):
            raise ValueError(f"Invalid saved reply count in thread {i + 1}.")
        for j, reply in enumerate(replies):
            if (not isinstance(reply, dict) or reply.get("question") != turns[j]
                    or not isinstance(reply.get("text"), str)):
                raise ValueError(f"Invalid saved reply in thread {i + 1}, turn {j + 1}.")
            if "error" in reply:
                error = reply["error"]
                if j + 1 != len(replies) or not isinstance(error, str) or not error.strip():
                    raise ValueError(f"Invalid error in thread {i + 1}, turn {j + 1}.")
        last = replies[-1]
        error = last.get("error")
        if not error and len(replies) < len(turns):
            raise ValueError(f"Missing replies without a recorded error in thread {i + 1}.")
        if error in RETRYABLE_ERRORS:
            if last["text"] or "toolStop" in last or "toolError" in last:
                raise ValueError(f"Conflicting API failure in thread {i + 1}.")
            indices.append(i)
    return saved, indices


async def _collect(threads, policy):
    model, effort = _model_settings()
    limit = asyncio.Semaphore(6)
    planner = None
    if policy in PLANNING:
        planner = build_planner() if policy == "planned" else build_planner(intent_type=proposal_type(SEARCH[policy]))
    digest = instruction_digest(policy)

    async def collect(thread):
        state = _initial_state(model, effort)
        replies = []
        for n, question in enumerate(thread["turns"], 1):
            state["messages"].append(HumanMessage(question, id=f"u{n}"))
            async with limit:
                reply = await _turn(state, policy, planner)
            replies.append(reply)
            if "error" in reply:
                break
        return dict(**thread, replies=replies, instructionDigest=digest, requestedModel=model, requestedEffort=effort)

    return await asyncio.gather(*(collect(thread) for thread in threads))


def _verify_retry(args, panel, saved):
    """Rebuild the entire prior export read-only before allowing any new request."""
    replay = argparse.Namespace(**{**vars(args), "live": False, "stage": "local"})
    with recording_session(replay, panel):
        original = asyncio.run(_collect(panel, args.policy))
    if original != saved:
        raise ValueError("Saved answers differ from replay. Check the journal, sample, endpoint and instruction capture.")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("questions", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--policy", choices=("rules", "agent", *SEARCH), required=True)
    parser.add_argument("--retry-api-errors-from", type=Path, metavar="PATH",
                        help="Resume conversations stopped by an API error in a matching run.")
    _live_options(parser)
    args = parser.parse_args(argv)
    try:
        threads = _questions(args.questions)
        panel = threads
        if args.out.exists():
            parser.error("Choose a new output path.")
        if args.retry_api_errors_from:
            saved, indices = _retry_indices(args.retry_api_errors_from, threads, args.policy)
            # Saved exports select failures. Only exact request recordings rebuild state.
            threads = [threads[i] for i in indices]
            args.retry_errors = True
        if not _check_budget(args, threads, args.policy):
            return
        previous = os.environ.get("ANSWER_UI_INTENT")
        os.environ["ANSWER_UI_INTENT"] = "rules" if args.policy == "rules" else "agent"
        try:
            if args.retry_api_errors_from:
                _verify_retry(args, panel, saved)
            with recording_session(args, panel):
                answers = asyncio.run(_collect(threads, args.policy)) if threads else []
                if args.retry_api_errors_from:
                    for i, answer in zip(indices, answers, strict=True):
                        saved[i] = answer
                    answers = saved
                publish(args.out, answers)
        finally:
            if previous is None:
                del os.environ["ANSWER_UI_INTENT"]
            else:
                os.environ["ANSWER_UI_INTENT"] = previous
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    replies = [r for thread in answers for r in thread["replies"]]
    print(f"{len(replies)} replies, {sum('error' in r for r in replies)} errors")


if __name__ == "__main__":
    main()
