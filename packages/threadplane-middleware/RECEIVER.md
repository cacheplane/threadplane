# Experimental Answer UI receiver

A normal LangGraph API or AG-UI endpoint can stream interactive answers without any synchronization. Leave `answerUiControls` unset for those endpoints. The helpers below run **inside an application-owned ingress and worker**. Installing the wheel does not activate them.

Only declare `answerUiControls: { version: 1, verified: true }` on a client after testing both deployed processes with a synthetic marker. Verify request logging, traces, model callbacks, queue data, graph storage, errors, history, streaming and replies. Disable request-body logging **before** parsing. Do not send data to an endpoint that redirects or cannot authenticate callers, or where a managed worker prevents inspection. Keep stripping envelopes after disabling synchronization for cached clients.

## Bind controls to a completed reply

The server authenticates the principal, authorizes the thread and resolves the actual parent checkpoint under a lock or equivalent transaction. It owns the UI mode, the admitted human message ID, and the private record of completed, authorized root writer outputs. A client copy of a message is never evidence.

This example assumes a simple two-message history. The variables ending in `_id` and the Markdown below come from trusted host records. The block and control list must come from the server's validated public catalog. Omit private blocks, text fields, dynamic labels and dynamic options. Supply no prefix if the host cannot verify these details.

```python
from dataclasses import replace
from threadplane.middleware.answer_ui.receiver import (
    Binding, Control, Message, Source, VerifiedPrefix,
    queue_controls, receive_controls, revision, worker_controls,
)

binding = Binding(principal_id, deployment_id, worker_id, thread_id, parent_id, turn_id)
source = Source(
    replace(binding, branch=writer_checkpoint_id, turn=original_user_id),
    assistant_id,
    revision(writer_markdown),
    {0: (Control("Width", "number"), Control("Unit", "choice", ("cm", "in")))},
)
prefix = VerifiedPrefix(
    binding,
    (Message(original_user_id, "user", stored_question),
     Message(assistant_id, "assistant", stored_markdown)),
    tuple(checkpoint_ids_from_root_to_parent),
    (source,),
)
```

The receiver verifies the source against this exact committed history and the writer checkpoint against the ancestry. It drops a stale revision, a sibling checkpoint, an unknown block, an impossible recency or a malformed envelope. Values remain untrusted. An omitted setting or an empty list makes no claim about defaults.

## In-process AG-UI or native run

Call the receiver on parsed JSON before handing any packet to a bridge, logger or LangGraph. The context manager removes the reserved fields **in place**, even without an authenticated prefix or when disabled. Keep the lock through the entire response, including stream cancellation. The example's `run_bridge` is an app wrapper that privately binds the controls to this execution and awaits the full iterator.

```python
with receive_controls(packet, transport="agui", prefix=prefix,
                      mode=allowed_mode, enabled=sync_enabled) as controls:
    await run_bridge(packet, private_controls=controls)
```

Use `transport="native"` for a direct in-process graph. The native path expects one admitted user message. AG-UI expects the exact verified prefix followed by one user message. For edit or regenerate, establish the actual fork parent first. If the bridge cannot prove that parent, disable sync for the fork. Continue to send the ordinary mode independently.

## Private queue with a separate worker

Use a private, authenticated queue and a server-controlled transport. Install
`threadplane-middleware[sqlite]==0.4.0rc1` for the SQLite adapter. Each process opens
the same absolute database path and receives the same dedicated 32 random
key bytes from the host's secret manager. Pin the worker and deployment in
server configuration. Never derive them or the key from the packet.

```python
from threadplane.middleware.answer_ui.receiver import SqliteControlStore, dequeue_controls

store = SqliteControlStore(
    private_db_path, key=worker_key, deployment=deployment_id,
    worker=worker_id, capacity=128,
)

# Ingress. Serialize the packet inside the context. Raise on failed submission.
async with queue_controls(packet, transport=transport, store=store, prefix=prefix,
                          mode=allowed_mode, enabled=sync_enabled, deferred=True):
    await enqueue_and_wait_for_ack(packet)

# Worker. Authenticate again and resolve the actual parent under the thread lock.
async with dequeue_controls(queued_packet, transport=transport, store=store,
                            prefix=worker_prefix, mode=worker_mode,
                            enabled=worker_sync_enabled) as controls:
    await run_bridge(queued_packet, private_controls=controls)
```

For `transport="native"`, ingress pins the checkpoint and places a random
one-use reference in `input.tp_ref`. For `transport="agui"`, the reference
travels in `forwardedProps.tp_ref`. The worker checks the stored history,
actual parent, admitted turn and mode independently. Both calls remove
reserved fields in place. Dequeue before any public logger, graph or bridge.
Keep the reference out of public responses, history and streams. An invalid
request or unavailable store proceeds without controls.

Use the default `deferred=False` for streaming dispatch. Keep the context
open until the worker redeems the ticket. The proxy revokes any unspent
reference on exit. For a durable queue, `deferred=True` leaves the ticket
available after successful enqueue. Raise on cancellation or failed enqueue
to revoke it. If a job is cancelled after enqueue, call
`await store.revoke(binding, reference)` with the original private binding.
An acknowledged job may outlive the producer. A crash after redemption loses
the controls, so retries must work without them.

If the native runtime only passes a reference to a writer, use
`async with worker_controls(reference, store=store, prefix=worker_prefix, mode=worker_mode, enabled=worker_sync_enabled) as controls`.
The queue or initial checkpoint may then retain the spent reference. Filter
public output and verify the actual runtime's saved inputs before enabling.

### SQLite deployment boundary

Use a dedicated file inside a private directory on **one machine**. Restrict
the file, journal, queue and key to the trusted host processes. Keep the key
outside the database and stable across restarts. Use a separate key for each
worker identity and deployment. All processes sharing a file must agree on
the capacity and use a reliable system clock. Do not put the file on a
network share or restore old copies. Rotation invalidates outstanding tickets.

Python and Node use the same table. A transaction checks capacity or consumes
a matching entry before returning it. SQLite stores a digest of the binding
and random reference, an expiry time and an AES-256-GCM encrypted snapshot.
The digest and expiry are authenticated. Each snapshot is at most 8,192 UTF-8
bytes. The default limit is 128 live entries per database. Entries expire
after 60 seconds. Operations remove expired rows. Schedule
`await store.sweep()` periodically for idle periods. `await store.size()`
reports the live count. Expiry prevents redemption, and encrypted bytes can
remain in database pages or backups. Exclude these files from backups.

For several hosts, implement `WorkerStore` against a private authenticated
broker and bind the worker scope to its credentials. Use short client timeouts.
The [loopback example](../../examples/answer-ui-integration/README.md) exercises
a TypeScript broker with separate workers. Its local credentials and HTTP
routes are fixtures. `MemoryControlStore` only shares entries within a single
broker event loop.

With the root npm dependencies installed, run the following from
`packages/threadplane-middleware` to test both directions across processes.

```sh
TP_REQUIRE_SQLITE_INTEROP=1 uv run --locked --no-editable --extra test python -m pytest -q tests/test_sqlite_receiver.py
```

## Private provider boundary

Inside the provider adapter, after model callbacks and trace capture, call `controls.provider_messages(messages)` if controls are present. It copies the latest matching human message and appends a JSON text part under `untrusted_controls`. Pass this private copy only to the provider. Keep it out of graph inputs, state, config, event payloads and framework callbacks. A closed scope returns the original messages. A model can repeat the value, and provider retention still follows the application's provider policy.

See the [offline probe](../../examples/answer-ui-integration/README.md) for the synthetic HTTP clients, worker adapters, seeded leaks and limitations. The probe demonstrates the local fixtures only. It does not certify any deployment.
