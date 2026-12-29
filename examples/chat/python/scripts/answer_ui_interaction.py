"""Compare interaction guidance, specialist groups or presentation on frozen final calls. Open matrix only."""

import argparse
import asyncio
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from langchain_core.messages import HumanMessage

import src.graph as chat
from scripts.answer_ui_eval import (
    EFFORT, MODEL, _answer_call, _check_budget, _live_options, _questions, _turn, instruction_digest,
)
from scripts.answer_ui_plans import SemanticIntent, build_planner, semantic_search
from scripts.answer_ui_recordings import JournalError, error_name, evidence, publish, recording_session, transcript
from src.generative_ui import ANSWER_UI_CATALOG_PATH, answer_ui_rule, complete_answer

EVAL = Path(__file__).resolve().parents[4] / "libs/answer-ui/eval"
REPEATS = ("1", "2")


def open_questions():
    """Use the matrix's own split and question-only export before spending anything."""
    matrix = EVAL / "matrix.mts"
    with TemporaryDirectory() as directory:
        path = Path(directory) / "open.json"
        subprocess.run(["node", str(matrix), "questions", str(path), "--part", "open"],
                       stdout=subprocess.DEVNULL, check=True)
        return _questions(path)


def subjects_for(threads):
    """Only the subjects are eligible to affect the experimental group selection."""
    wanted = {(t["id"], i) for t in threads for i in range(1, len(t["turns"]) + 1)}
    known = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())["semantic"]["subjects"]
    labels = {}
    for name in ("semantic", "interaction", "capability"):
        path = EVAL / f"{name}-labels.json"
        for row in json.loads(path.read_bytes()):
            key = row["id"], row["turn"]
            if key not in wanted:
                continue
            topics = row.get("subjects")
            if (key in labels or not isinstance(topics, list) or len(topics) > 3
                    or not all(isinstance(t, str) and t in known for t in topics)
                    or len(set(topics)) != len(topics)):
                raise ValueError("Duplicate or invalid subject label.")
            labels[key] = topics
    if labels.keys() != wanted:
        raise ValueError("Every turn must have an independent subject label.")
    return labels


def _digest(*parts):
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()


async def _sample(state, turn_id, facts, groups, rule_mode=None, *, origin=None):
    preference = SemanticIntent.model_validate(facts) if facts else None
    trace = dict(plans=[], rounds=1)
    start = time.monotonic()
    try:
        # A missing proposal has no semantic guidance. Supply only the selected
        # groups in that case, preserving the absence of an observation.
        policy = "semantic-routed" if rule_mode else "semantic"
        message = await _answer_call(state, policy, semantic_search, preference, turn_id, trace,
                                     capabilities=None if facts else groups, origin=origin)
    except JournalError:
        raise
    except Exception as exc:
        return {**trace, "error": error_name(exc)}
    plan, = trace["plans"]
    if (plan.get("semantic") != facts or plan["capabilities"] != groups or plan["decision"] != "defer"
            or plan.get("ruleMode") != rule_mode):
        raise ValueError("Unexpected change to the replay conditions.")
    if message.tool_calls or message.invalid_tool_calls:
        return {**trace, "error": "tool requested"}
    if not complete_answer(message):
        return {**trace, "error": "incomplete reply"}
    return dict(**trace, text=message.text, ms=round(1000 * (time.monotonic() - start)))


async def collect(threads, labels=None, *, presentation=False):
    limit = asyncio.Semaphore(6)
    planner = build_planner(intent_type=SemanticIntent)
    common = instruction_digest("semantic")
    catalog = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())
    if catalog["semantic"]["interaction"]["unspecified"] != "":
        raise ValueError("The unspecified interaction must emit no text.")
    if presentation:
        if labels is not None:
            raise ValueError("Compare only one condition at a time.")
        diagnostic, names = "presentation", ("free", "routed")
    elif labels is None:
        diagnostic, names = "interaction", ("kept", "omitted")
    else:
        diagnostic, names = "groups", ("inferred", "labeled")
    arms = {arm: _digest(common, arm) for arm in names}

    async def one(thread):
        samples = {
            arm + repeat: dict(**thread, replies=[], repeat=int(repeat), requestedModel=MODEL, requestedEffort=EFFORT,
                               instructionDigest=digest, diagnostic=diagnostic + "-" + arm)
            for arm, digest in arms.items() for repeat in REPEATS
        }
        state = dict(messages=[], gen_ui_mode="answer-ui", model=MODEL, reasoning_effort=EFFORT, answer_ui_settings=[])
        stopped = False
        for index, question in enumerate(thread["turns"], 1):
            turn_id = f"u{index}"
            base = dict(question=question, text="", ms=0, marks=[], interaction=None, capabilities=[],
                        contextDigest=_digest(common, thread["id"], index, "no context"))
            if labels is not None:
                base["subjects"] = None
            if presentation:
                base.update(ruleMode=None, previousBlock=None)
            if not stopped:
                state["messages"].append(HumanMessage(question, id=turn_id))
                async with limit:
                    anchor = await _turn(state, "semantic", planner)
                stopped = "error" in anchor
            if stopped:
                for sample in samples.values():
                    sample["replies"].append(dict(**base, error="no context"))
                continue

            # Only the anchor runs search or advances the transcript. Its final
            # call saw every message except the final answer we just received.
            plan = anchor["plans"][-1]
            prefix = state["messages"][:-1]
            base.update(interaction=plan.get("semantic", {}).get("interaction"), capabilities=plan["capabilities"],
                        contextDigest=_digest(common, thread["id"], index, plan, transcript(prefix)))
            facts = plan.get("semantic")
            conditions = {names[0]: (facts, plan["capabilities"])}
            if presentation:
                rule = answer_ui_rule(prefix)
                if rule is None:
                    raise ValueError("Missing presentation rule.")
                base.update(ruleMode=rule.name, previousBlock=rule.previous_block)
                conditions["routed"] = conditions["free"]
            elif labels is None:
                omitted = {**facts, "interaction": "unspecified"} if facts else None
                conditions["omitted"] = omitted, plan["capabilities"]
            else:
                base["subjects"] = facts["subjects"] if facts else None
                topics = labels[thread["id"], index]
                mapping = catalog["semantic"]["subjects"]
                selected = {name for topic in topics for name in mapping[topic]}
                groups = [g["name"] for g in catalog["groups"] if g["name"] in selected]
                # Subject keys select sections but are never part of the semantic phrase.
                conditions["labeled"] = ({**facts, "subjects": topics} if facts else None), groups
            order = list(names)
            if int(base["contextDigest"][0], 16) % 2:
                order.reverse()
            for repeat in REPEATS:
                for arm in order:
                    frozen = {**state, "messages": [m.model_copy(deep=True) for m in prefix]}
                    observation, offered = conditions[arm]
                    with evidence([diagnostic, arm, repeat]) as trace:
                        async with limit:
                            reply = await _sample(frozen, turn_id, observation, offered,
                                                  base["ruleMode"] if arm == "routed" else None,
                                                  origin=plan.get("origin"))
                    samples[arm + repeat]["replies"].append({**base, "capabilities": offered, **reply, **trace})
                order.reverse()
        return samples

    runs = await asyncio.gather(*(one(thread) for thread in threads))
    return {key: [run[key] for run in runs] for key in runs[0]}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("questions", type=Path)
    parser.add_argument("output", type=Path, help="New directory for the four replay files.")
    _live_options(parser)
    variants = parser.add_mutually_exclusive_group()
    variants.add_argument("--groups", action="store_true", help="Compare inferred and independently labeled subjects.")
    variants.add_argument("--presentation", action="store_true", help="Compare free and rules-guided presentation.")
    args = parser.parse_args(argv)
    try:
        threads = _questions(args.questions)
        allowed = {q["id"]: q for q in open_questions()}
        if any(allowed.get(q["id"]) != q for q in threads):
            parser.error("Only unchanged open questions are eligible.")
        labels = subjects_for(threads) if args.groups else None
        if args.output.exists():
            parser.error("Choose a new directory.")
        if not _check_budget(args, threads, "semantic", replays=2 * len(REPEATS)):
            return
        previous = os.environ.get("ANSWER_UI_INTENT")
        os.environ["ANSWER_UI_INTENT"] = "agent"
        try:
            with recording_session(args, threads):
                results = asyncio.run(collect(threads, labels, presentation=args.presentation))
        finally:
            if previous is None:
                del os.environ["ANSWER_UI_INTENT"]
            else:
                os.environ["ANSWER_UI_INTENT"] = previous
        args.output.mkdir(mode=0o700)
        for key, run in results.items():
            publish(args.output / f"{key}.json", run)
            errors = sum("error" in r for t in run for r in t["replies"])
            print(f"{key}: {errors} unavailable")
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
