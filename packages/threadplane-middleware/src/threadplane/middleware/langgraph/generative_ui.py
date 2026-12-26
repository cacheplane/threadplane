"""Experimental choice of the format for the next assistant answer."""

from collections.abc import Collection, Mapping
from typing import Literal

# ``"intelligent-ui"`` is the former name of ``"answer-ui"``: the same format,
# kept for saved values and existing graphs.
GenerativeUiFormat = Literal["a2ui", "json-render", "answer-ui", "markdown", "intelligent-ui"]

_FORMATS = ("a2ui", "json-render", "answer-ui", "markdown", "intelligent-ui")
_FORMER = {"answer-ui": "intelligent-ui", "intelligent-ui": "answer-ui"}


def _plain(value: object) -> GenerativeUiFormat | None:
    """The format ``value`` names, as a plain ``str``, or ``None``."""
    if isinstance(value, str) and value in _FORMATS:
        return _FORMATS[_FORMATS.index(value)]  # type: ignore[return-value]
    return None


def _listed(value: object, name: GenerativeUiFormat) -> GenerativeUiFormat | None:
    """``name`` as the collection of formats ``value`` spells it, or ``None``."""
    # Text and mappings are collections too, but of characters and of keys.
    if not isinstance(value, Collection) or isinstance(
        value, (str, bytes, bytearray, Mapping)
    ):
        return None
    # Compare the members themselves. The collection's own ``in`` may match by
    # substring, as ``collections.UserString`` does.
    for spelling in (name, _FORMER.get(name)):
        if any(isinstance(member, str) and member == spelling for member in value):
            return spelling  # type: ignore[return-value]
    return None


def select_generative_ui_format(
    preference: str | None = None,
    supported: Collection[str] | None = None,
    *,
    allowed: Collection[GenerativeUiFormat],
    fallback: GenerativeUiFormat = "markdown",
) -> GenerativeUiFormat:
    """Pick the format for the next answer.

    ``preference`` is what the next answer should use, for example a
    ``gen_ui_mode`` value from state. It is untrusted. ``supported`` is the
    formats the client says it can render; leave it ``None`` when the client
    did not advertise, and the preference and the fallback are trusted.
    ``allowed`` is the
    formats this deployment may produce: server configuration, never client
    input. Both take any sized collection, such as a list, tuple, set, deque
    or dict keys view. A string, bytes, mapping, iterator or other value is
    not a collection of formats: as ``supported`` it rules out every format
    but ``"markdown"``, and as ``allowed`` it allows nothing. Only members
    that are strings count, so a text-like collection such as
    ``collections.UserString`` never matches by substring.

    The result is the preference when it is a known format, is in ``allowed``,
    and ``supported`` is ``None`` or contains it. Otherwise it is ``fallback``,
    and ``"markdown"`` when the fallback is itself unknown, not allowed, or
    left out of a ``supported`` that was given. A missing or unknown
    preference is the fallback.

    Two rules keep the result readable. An explicit ``"markdown"`` preference
    is always honored, whatever ``allowed`` and ``supported`` say, because
    every client reads Markdown. And the result is never a format outside
    ``allowed`` or one the client ruled out through ``supported``, except
    ``"markdown"``.

    ``"intelligent-ui"`` and ``"answer-ui"`` name one format. Either matches the
    other, and the result is spelled as ``allowed`` spells it, so a graph that
    still uses the old name keeps working.

    Advertised support only stops the server producing something the client
    cannot read. It never authorizes execution on the client.
    """
    # The result is always a plain ``str``, never the caller's ``str`` subclass.
    preferred = _plain(preference)
    # Every client reads Markdown, so asking for it never depends on configuration.
    if preferred == "markdown":
        return "markdown"

    def usable(value: GenerativeUiFormat | None) -> GenerativeUiFormat | None:
        if value is None or (supported is not None and _listed(supported, value) is None):
            return None
        return _listed(allowed, value)

    return usable(preferred) or usable(_plain(fallback)) or "markdown"
