"""Model-boundary repair for the state-context message that bridge 1.8.2
strands between an approved tool call and its result (src/tool_adjacency_compat.py)."""
import pytest
from agent_framework import ChatContext, Content, Message

from src.tool_adjacency_compat import ToolAdjacencyMiddleware, restore_tool_adjacency


def system(text="rules"):
    return Message(role="system", contents=[Content.from_text(text=text)])


def user(text):
    return Message(role="user", contents=[Content.from_text(text=text)])


def call(*ids):
    return Message(
        role="assistant",
        contents=[Content.from_function_call(call_id=i, name="submit_expense", arguments="{}") for i in ids],
    )


def result(call_id):
    return Message(role="tool", contents=[Content.from_function_result(call_id=call_id, result="ok")])


def assistant(text):
    return Message(role="assistant", contents=[Content.from_text(text=text)])


def assert_valid_for_chat_completions(messages):
    """Every tool result directly follows its assistant tool_calls message
    (or a sibling result) and answers one of that message's calls."""
    open_calls: set[str] = set()
    for message in messages:
        if message.role == "tool":
            ids = {c.call_id for c in message.contents if c.type == "function_result"}
            assert ids <= open_calls, f"tool result {ids} does not follow its call"
            continue
        open_calls = {c.call_id for c in message.contents if c.type == "function_call"} if message.role == "assistant" else set()


def test_measured_resume_request_is_repaired():
    # The exact order bridge 1.8.2 hands the model after an approval:
    # the state context sits between the approved call and its result.
    ask, lookup, policy, submit, state, recorded = (
        user("File a team dinner expense"), call("lookup"), result("lookup"), call("submit"),
        user("Application state supplied by the AG-UI client follows."), result("submit"),
    )
    broken = [system(), ask, lookup, policy, submit, state, recorded]
    with pytest.raises(AssertionError):
        assert_valid_for_chat_completions(broken)
    repaired = restore_tool_adjacency(broken)
    # Same placement the bridge uses on every other turn: before the user
    # message that opened the turn. Same objects, nothing dropped.
    assert [id(m) for m in repaired] == [id(m) for m in (broken[0], state, ask, lookup, policy, submit, recorded)]
    assert_valid_for_chat_completions(repaired)
    assert len(broken) == 7 and broken[5] is state  # input not mutated


def test_only_the_current_turn_is_touched():
    first, answer, second, submit, state, recorded = (
        user("What is the meals limit?"), assistant("$300."), user("File it"), call("submit"),
        user("state"), result("submit"),
    )
    repaired = restore_tool_adjacency([system(), first, answer, second, submit, state, recorded])
    assert [id(m) for m in repaired] == [id(m) for m in (repaired[0], first, answer, state, second, submit, recorded)]
    assert_valid_for_chat_completions(repaired)


def test_stranded_between_sibling_results_of_one_batch():
    ask, batch, a, state, b = user("[batch]"), call("a", "b"), result("a"), user("state"), result("b")
    repaired = restore_tool_adjacency([ask, batch, a, state, b])
    assert [id(m) for m in repaired] == [id(m) for m in (state, ask, batch, a, b)]
    assert_valid_for_chat_completions(repaired)


def test_no_opening_user_message_falls_back_to_after_system():
    rules, submit, state, recorded = system(), call("submit"), user("state"), result("submit")
    repaired = restore_tool_adjacency([rules, submit, state, recorded])
    assert [id(m) for m in repaired] == [id(m) for m in (rules, state, submit, recorded)]


@pytest.mark.parametrize("build", [
    # A normal first turn: state context before the user message.
    lambda: [system(), user("state"), user("File a team dinner expense")],
    # A normal continuation after a server-side tool.
    lambda: [system(), user("state"), user("ask"), call("lookup"), result("lookup")],
    # A user turn that follows a finished exchange is a new turn, not stranded.
    lambda: [user("ask"), call("lookup"), result("lookup"), user("thanks")],
    # A rejected call resumes with no state context at all.
    lambda: [user("ask"), call("submit"), result("submit")],
    lambda: [],
])
def test_valid_requests_pass_through_untouched(build):
    messages = build()
    repaired = restore_tool_adjacency(messages)
    assert len(repaired) == len(messages)
    assert all(a is b for a, b in zip(repaired, messages))


def test_non_text_user_content_is_never_moved():
    # An approval decision still in flight is user-role but not text: leave it.
    decision = Message(role="user", contents=[Content.from_function_call(call_id="x", name="n", arguments="{}")])
    messages = [user("ask"), call("submit"), decision, result("submit")]
    assert all(a is b for a, b in zip(restore_tool_adjacency(messages), messages))


@pytest.mark.asyncio
async def test_middleware_repairs_the_request_before_the_model_call():
    ask, submit, state, recorded = user("ask"), call("submit"), user("state"), result("submit")
    original = [ask, submit, state, recorded]
    context = ChatContext(client=object(), messages=original, options=None)
    seen = []

    async def call_next():
        seen.append(list(context.messages))

    await ToolAdjacencyMiddleware().process(context, call_next)
    assert [id(m) for m in seen[0]] == [id(m) for m in (state, ask, submit, recorded)]
    assert original == [ask, submit, state, recorded]


@pytest.mark.asyncio
async def test_middleware_leaves_a_valid_request_object_alone():
    original = [user("state"), user("ask")]
    context = ChatContext(client=object(), messages=original, options=None)

    async def call_next():
        return None

    await ToolAdjacencyMiddleware().process(context, call_next)
    assert context.messages is original


def test_orchestrator_registers_the_middleware():
    from src.agent import agent, policy_researcher

    def chat_middleware(a):
        return [m for m in (getattr(a, "middleware", None) or []) if isinstance(m, ToolAdjacencyMiddleware)]

    assert len(chat_middleware(agent.agent)) == 1
    # The tool-less specialist never pauses for approval.
    assert chat_middleware(policy_researcher) == []
