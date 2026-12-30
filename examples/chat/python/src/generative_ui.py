"""Which generative UI format the next answer uses, and the Answer UI prompt.

The palette sends its choice as ``gen_ui_mode`` in the run's input state:
``'a2ui'``, ``'json-render'`` or ``'answer-ui'``. That value is a
preference and is untrusted. ``GENERATIVE_UI_FORMATS`` is what this deployment
may produce, and it is server configuration.
"""

from collections.abc import Collection, Mapping
from functools import cache
from pathlib import Path
from typing import Literal

from langchain_core.messages import BaseMessage
from threadplane.middleware import langgraph as middleware

GenerativeUiFormat = Literal["a2ui", "json-render", "answer-ui", "markdown", "intelligent-ui"]

# What this deployment may produce. Never read from client input.
GENERATIVE_UI_FORMATS: tuple[GenerativeUiFormat, ...] = ("a2ui", "json-render", "answer-ui")

# The generate node writes this key into ``additional_kwargs`` of an assistant
# message it produced in Answer UI mode. The client reads it back from a
# restored thread to tell which answers this graph asked for interactive
# blocks. Model text, tool results and the text of a user message cannot set it.
# The mark_question node writes it on the question too, before the model starts:
# it is all that is left of a turn stopped while the model wrote.
GENERATIVE_UI_FORMAT_KEY = "generative_ui_format"

_KNOWN: tuple[GenerativeUiFormat, ...] = (
    "a2ui", "json-render", "answer-ui", "markdown", "intelligent-ui",
)
# The same format. Threads and browsers saved the former name until 0.5.0.
_FORMER: dict[str, GenerativeUiFormat] = {
    "answer-ui": "intelligent-ui",
    "intelligent-ui": "answer-ui",
}


def marked_answer_ui(message: BaseMessage) -> bool:
    """Whether this graph marked ``message`` as Answer UI, under either name."""
    return (message.additional_kwargs or {}).get(GENERATIVE_UI_FORMAT_KEY) in ("answer-ui", "intelligent-ui")


@cache
def _static_core() -> str:
    """Compatibility for the example's pinned middleware 0.2.0."""
    path = Path(__file__).parent / "prompts" / "answer_ui_core.txt"
    return path.read_text(encoding="utf-8").rstrip("\n")


def answer_ui_instructions() -> str:
    """This tool loop has no planner. Prepare core only on each normal model call."""
    factory = getattr(middleware, "create_answer_ui", None)
    if factory is None:
        return _static_core()
    # A broken installed catalog must fail clearly rather than changing the policy.
    return factory().prepare().instructions


def _known(value: object) -> GenerativeUiFormat | None:
    if isinstance(value, str) and value in _KNOWN:
        return _KNOWN[_KNOWN.index(value)]
    return None


def _listed(value: object, name: GenerativeUiFormat) -> GenerativeUiFormat | None:
    # Text and mappings are collections too, but of characters and of keys.
    if not isinstance(value, Collection) or isinstance(value, (str, bytes, bytearray, Mapping)):
        return None
    for spelling in (name, _FORMER.get(name)):
        if any(isinstance(member, str) and member == spelling for member in value):
            return spelling  # type: ignore[return-value]
    return None


# A copy of `threadplane.middleware.langgraph.select_generative_ui_format`.
# This example resolves threadplane-middleware from PyPI, and the release it
# locks (0.2.0) does not have the helper yet. When a release that has it is
# published, raise the pin in pyproject.toml, delete this function and import
# the helper instead. tests/test_generative_ui_routing.py holds this copy to
# the same case table as the package.
def select_generative_ui_format(
    preference: object = None,
    supported: object = None,
    *,
    allowed: object,
    fallback: object = "markdown",
) -> GenerativeUiFormat:
    """The preference when it is allowed and the client can read it, else the fallback.

    A missing or unknown preference is the fallback. An explicit ``"markdown"``
    is always honored. The result is never outside ``allowed``, or a format a
    given ``supported`` leaves out, except ``"markdown"``. It is spelled as
    ``allowed`` spells it.
    """
    preferred = _known(preference)
    if preferred == "markdown":
        return "markdown"

    def usable(value: GenerativeUiFormat | None) -> GenerativeUiFormat | None:
        if value is None or (supported is not None and _listed(supported, value) is None):
            return None
        return _listed(allowed, value)

    return usable(preferred) or usable(_known(fallback)) or "markdown"
