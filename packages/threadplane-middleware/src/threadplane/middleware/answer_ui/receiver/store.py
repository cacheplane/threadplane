"""A bounded one-use store for one application-owned broker event loop."""

import asyncio
import json
import secrets
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Protocol

from .validation import MAX_BYTES, Binding


class WorkerStore(Protocol):
    """Redeem atomically. Authenticate the worker independently of its request."""

    async def redeem(self, binding: Binding, reference: str) -> object | None: ...


class ControlStore(WorkerStore, Protocol):
    """Private, non-persistent, bounded application store. Maximum TTL 60 seconds."""

    async def issue(self, binding: Binding, payload: str) -> str | None: ...
    async def revoke(self, binding: Binding, reference: str) -> None: ...


@dataclass(slots=True, repr=False)
class _Entry:
    binding: Binding
    payload: str
    deadline: float
    cleanup: asyncio.TimerHandle


class MemoryControlStore:
    """Run this inside one broker, never as independent copies in each process.

    All operations finish on the owning event loop before yielding. A worker
    in another process needs an authenticated client implementing WorkerStore.
    """

    def __init__(self, *, capacity: int = 128, clock: Callable[[], float] = time.monotonic):
        if type(capacity) is not int or capacity < 1:
            raise ValueError("Expected a positive store capacity.")
        self._capacity = capacity
        self._clock = clock
        self._entries: dict[str, _Entry] = {}

    def _remove(self, reference: str) -> None:
        entry = self._entries.pop(reference, None)
        if entry is not None:
            entry.cleanup.cancel()

    async def issue(self, binding: Binding, payload: str) -> str | None:
        if not binding.valid() or len(payload.encode("utf-8")) > MAX_BYTES:
            return None
        now = self._clock()
        if len(self._entries) >= self._capacity:
            for ref, item in list(self._entries.items()):
                if item.deadline <= now:
                    self._remove(ref)
            if len(self._entries) >= self._capacity:
                return None
        reference = secrets.token_hex(32)
        timer = asyncio.get_running_loop().call_later(60, self._remove, reference)
        self._entries[reference] = _Entry(binding, payload, now + 60, timer)
        return reference

    async def redeem(self, binding: Binding, reference: str) -> object | None:
        entry = self._entries.get(reference)
        if entry is None or entry.binding != binding:
            return None
        self._remove(reference)
        return json.loads(entry.payload) if self._clock() < entry.deadline else None

    async def revoke(self, binding: Binding, reference: str) -> None:
        entry = self._entries.get(reference)
        if entry is not None and entry.binding == binding:
            self._remove(reference)

    def close(self) -> None:
        for reference in list(self._entries):
            self._remove(reference)
