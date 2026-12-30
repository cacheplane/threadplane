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

## Native queue with a separate worker

```python
# Ingress, before submitting the run
async with queue_controls(packet, store=store, prefix=prefix,
                          mode=allowed_mode, enabled=sync_enabled):
    await forward_and_stream(packet)

# Worker, using its authenticated identity and the actual parent at dequeue
async with worker_controls(reference, store=authenticated_broker_client,
                           prefix=worker_prefix, mode=allowed_mode,
                           enabled=sync_enabled) as controls:
    await run_writer(private_controls=controls)
```

The proxy pins the checkpoint and places only a random one-use `input.tp_ref` in the queued request. Keep this reference out of public streams and responses. The queue or initial checkpoint may retain the spent reference. The proxy must keep the context open through redemption and revoke it on failed dispatch. The store must atomically match all six binding fields, expire within 60 seconds, bound memory, and never persist or log payloads. Authenticate the redeeming worker at the broker and derive its scope there. Enforce short timeouts on remote store calls. A missing reference, timeout or outage yields an ordinary answer.

`MemoryControlStore` is a bounded implementation for a single broker event loop. Separate worker processes require an authenticated client implementing `WorkerStore` against that broker. Independent local dictionaries cannot share tickets. The loopback example uses a TypeScript broker and Python clients.

## Private provider boundary

Inside the provider adapter, after model callbacks and trace capture, call `controls.provider_messages(messages)` if controls are present. It copies the latest matching human message and appends a JSON text part under `untrusted_controls`. Pass this private copy only to the provider. Keep it out of graph inputs, state, config, event payloads and framework callbacks. A closed scope returns the original messages. A model can repeat the value, and provider retention still follows the application's provider policy.

See the [offline probe](../../examples/answer-ui-integration/README.md) for the synthetic HTTP clients, worker adapters, seeded leaks and limitations. The probe demonstrates the local fixtures only. It does not certify any deployment.
