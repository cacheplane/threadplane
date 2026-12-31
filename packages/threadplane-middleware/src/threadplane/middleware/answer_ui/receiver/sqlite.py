"""Encrypted one-use tickets shared by trusted processes on one host."""

from __future__ import annotations

import asyncio
import hashlib
import json
import secrets
import sqlite3
import time
from collections.abc import Callable, Iterator
from contextlib import closing, contextmanager
from pathlib import Path

from .validation import MAX_BYTES, Binding, _text

_TTL = 60_000


def _lookup(b: Binding, reference: str) -> bytes:
    # Match the UTF-8 tuple and binary digest in the TypeScript adapter.
    fields = [
        "answer-ui-v1",
        b.principal,
        b.deployment,
        b.worker,
        b.thread,
        b.branch,
        b.turn,
        reference,
    ]
    return hashlib.sha256(
        json.dumps(fields, ensure_ascii=False, separators=(",", ":")).encode()
    ).digest()


def _now() -> int:
    return time.time_ns() // 1_000_000


class SqliteControlStore:
    """Use a private local directory and a distinct key per deployment and worker.

    The optional clock returns epoch milliseconds. Use the same capacity across
    processes. Schedule sweep() during idle intervals to remove expired rows.
    """

    def __init__(
        self,
        path: str | Path,
        *,
        key: bytes,
        worker: str,
        deployment: str,
        capacity: int = 128,
        clock: Callable[[], int] = _now,
    ):
        from cryptography.hazmat.primitives.ciphers.aead import AESGCM

        if (
            not Path(path).is_absolute()
            or type(key) is not bytes
            or len(key) != 32
            or not _text(worker, 256)
            or not _text(deployment, 256)
            or type(capacity) is not int
            or capacity < 1
        ):
            raise ValueError("Invalid private control store configuration")
        self._path = path
        self._cipher = AESGCM(key)
        self._worker = worker
        self._deployment = deployment
        self._capacity = capacity
        self._clock = clock

    def _accepts(self, binding: Binding) -> bool:
        return (
            binding.valid()
            and binding.worker == self._worker
            and binding.deployment == self._deployment
        )

    @contextmanager
    def _transaction(self) -> Iterator[tuple[sqlite3.Connection, int]]:
        # Serialize capacity checks and claims before reading. The connection
        # context commits before returning to the caller, or rolls back on error.
        with closing(sqlite3.connect(self._path, timeout=0.1)) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS answer_ui_controls_v1 (
                id BLOB PRIMARY KEY NOT NULL, expires INTEGER NOT NULL, sealed BLOB NOT NULL
            )""")
            now = self._clock()
            if type(now) is not int:
                raise ValueError("Invalid control store clock")
            db.execute("DELETE FROM answer_ui_controls_v1 WHERE expires <= ?", (now,))
            yield db, now

    @staticmethod
    def _count(db: sqlite3.Connection) -> int:
        return db.execute("SELECT count(*) FROM answer_ui_controls_v1").fetchone()[0]

    def _issue(self, binding: Binding, payload: str) -> str | None:
        if (
            not self._accepts(binding)
            or type(payload) is not str
            or len(payload.encode()) > MAX_BYTES
        ):
            return None
        reference = secrets.token_hex(32)
        row_id = _lookup(binding, reference)
        with self._transaction() as (db, now):
            if self._count(db) >= self._capacity:
                return None
            expires = now + _TTL
            nonce = secrets.token_bytes(12)
            aad = row_id + str(expires).encode()
            sealed = nonce + self._cipher.encrypt(nonce, payload.encode(), aad)
            db.execute(
                "INSERT INTO answer_ui_controls_v1 (id, expires, sealed) VALUES (?, ?, ?)",
                (row_id, expires, sealed),
            )
            return reference

    async def issue(self, binding: Binding, payload: str) -> str | None:
        pending = asyncio.create_task(asyncio.to_thread(self._issue, binding, payload))
        try:
            return await asyncio.shield(pending)
        except asyncio.CancelledError:
            # A cancelled thread-pool operation can still commit. Revoke the
            # orphan before propagating cancellation, with TTL as a fallback.
            try:
                reference = await pending
                if reference:
                    await self.revoke(binding, reference)
            except Exception:
                pass
            raise

    def _take(self, binding: Binding, reference: str) -> bytes | None:
        from cryptography.exceptions import InvalidTag

        if (
            not self._accepts(binding)
            or type(reference) is not str
            or len(reference) != 64
            or any(ch not in "0123456789abcdef" for ch in reference)
        ):
            return None
        row_id = _lookup(binding, reference)
        with self._transaction() as (db, now):
            row = db.execute(
                "SELECT expires, sealed FROM answer_ui_controls_v1 WHERE id = ?", (row_id,)
            ).fetchone()
            if row is None:
                return None
            expires, sealed = row
            if (
                type(expires) is not int
                or expires > now + _TTL
                or type(sealed) is not bytes
                or not 28 <= len(sealed) <= MAX_BYTES + 28
            ):
                return None
            try:
                payload = self._cipher.decrypt(
                    sealed[:12], sealed[12:], row_id + str(expires).encode()
                )
            except InvalidTag:
                # A bad key cannot consume or revoke another worker's ticket.
                return None
            db.execute("DELETE FROM answer_ui_controls_v1 WHERE id = ?", (row_id,))
            return payload

    async def redeem(self, binding: Binding, reference: str) -> object | None:
        payload = await asyncio.to_thread(self._take, binding, reference)
        if payload is None:
            return None
        try:
            return json.loads(payload)
        except (ValueError, RecursionError):
            return None

    async def revoke(self, binding: Binding, reference: str) -> None:
        await asyncio.to_thread(self._take, binding, reference)

    def _size(self) -> int:
        with self._transaction() as (db, _):
            return self._count(db)

    async def size(self) -> int:
        return await asyncio.to_thread(self._size)

    async def sweep(self) -> None:
        await self.size()
