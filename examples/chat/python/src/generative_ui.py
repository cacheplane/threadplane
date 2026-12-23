"""Which generative UI format the next answer uses, and the Intelligent UI prompt.

The palette sends its choice as ``gen_ui_mode`` in the run's input state:
``'a2ui'``, ``'json-render'`` or ``'intelligent-ui'``. That value is a
preference and is untrusted. ``GENERATIVE_UI_FORMATS`` is what this deployment
may produce, and it is server configuration.
"""

from collections.abc import Collection, Mapping
from functools import cache
from pathlib import Path
from typing import Literal

GenerativeUiFormat = Literal["a2ui", "json-render", "intelligent-ui", "markdown"]

# What this deployment may produce. Never read from client input.
GENERATIVE_UI_FORMATS: tuple[GenerativeUiFormat, ...] = ("a2ui", "json-render", "intelligent-ui")

# The generate node writes this key into ``additional_kwargs`` of an assistant
# message it produced in Intelligent UI mode. The client reads it back from a
# restored thread to tell which answers this graph asked for interactive
# blocks. Model text, tool results and user messages cannot set it.
GENERATIVE_UI_FORMAT_KEY = "generative_ui_format"

# Generated, never edited by hand:
#   npx nx run examples-chat-python:intelligent-ui-instructions
# It is the output of the engine's `threadplane-ui instructions --message`,
# which is `messageInstructions()` of `@threadplane/intelligent-ui/compiler`
# plus a final newline.
INTELLIGENT_UI_INSTRUCTIONS_PATH = Path(__file__).parent / "prompts" / "intelligent_ui_message_instructions.txt"

_KNOWN: tuple[GenerativeUiFormat, ...] = ("a2ui", "json-render", "intelligent-ui", "markdown")


@cache
def intelligent_ui_instructions() -> str:
    """The system instructions for an answer that may hold interactive blocks."""
    return INTELLIGENT_UI_INSTRUCTIONS_PATH.read_text(encoding="utf-8").rstrip("\n")


def _known(value: object) -> GenerativeUiFormat | None:
    if isinstance(value, str) and value in _KNOWN:
        return _KNOWN[_KNOWN.index(value)]
    return None


def _lists(value: object, name: str) -> bool:
    # Text and mappings are collections too, but of characters and of keys.
    if not isinstance(value, Collection) or isinstance(value, (str, bytes, bytearray, Mapping)):
        return False
    return any(isinstance(member, str) and member == name for member in value)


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
    given ``supported`` leaves out, except ``"markdown"``.
    """
    preferred = _known(preference)
    if preferred == "markdown":
        return "markdown"

    def usable(value: GenerativeUiFormat | None) -> bool:
        return (
            value is not None
            and _lists(allowed, value)
            and (supported is None or _lists(supported, value))
        )

    if preferred is not None and usable(preferred):
        return preferred
    default = _known(fallback)
    if default is not None and usable(default):
        return default
    return "markdown"
