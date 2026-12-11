# Edit a sent message and switch between versions: design

Status: draft for review, 2026-12-10.
Research: a git-ignored deep-research report (local `.superpowers/reports/`); the findings that drive decisions are summarized below with their sources named.

## Intent

A chat user who sends a prompt and gets a poor answer wants to fix the prompt, not retype the conversation. Every major chat product lets them edit a sent message in place and resend it, and most keep the earlier exchange as a version they can return to with a `‹ 2 of 3 ›` control. Threadplane's chat UIs (Angular `@threadplane/angular/chat`, React `@threadplane/react`) offer Regenerate but no Edit and no way to see an earlier version. The LangGraph session already holds most of the machinery (`fork`, a checkpoint tree, `regenerate`), so the gap is mostly contract and UI.

Success: an app built on either chat UI with a LangGraph session gets Edit on user messages and a version switcher with no app code; an app on AG-UI gets Edit with honest semantics and no switcher; an app on a hand-written session gets neither until it implements the optional commands.

## Goals

- Edit a sent user message in place and resend it, in both chat UIs.
- Switch between versions of a turn where the backend keeps them (LangGraph).
- Keep the earlier versions reachable: an edit never looks like data loss.
- Same capability rule as `regenerate`: a session that cannot do it leaves the command undefined, and the UI shows no control.
- Accessible from the first release (keyboard, screen reader announcements, focus return).

## Non-goals

- Editing assistant messages, tool calls or tool results.
- "Branch into a new thread" / fork to a new chat.
- Exporting or sharing non-visible branches.
- A client-side version tree for AG-UI (possible follow-up; see Approaches).
- A protocol-level fork verb for AG-UI (waits on ag-ui issue #2154).
- Undoing tool side effects of the replaced turn.

## Anti-goals

- A switcher that shows a count the backend cannot back up ("2 of 3" where version 3 no longer resolves).
- An edit that silently drops the user's later turns with no way back on a backend that kept them.
- Making every LangGraph session pay for full checkpoint history because the switcher exists.

## What exists today

- Core `AgentSession` (`libs/core/src/contracts/agent-session.ts`) has optional `regenerate?(messageId, options)`. No edit, no versions.
- LangGraph session (`libs/langgraph/src/runtime/create-session.ts`):
  - `regenerate` reads one history page through `transport.getHistory`, finds the newest checkpoint that does not hold the prompt, and `forkFrom(checkpoint, prompt.content, options, pendingInput=true)`. So regenerate forks **before the user message**, and the new run carries a new copy of the prompt.
  - `fork(checkpoint, input, options)`, `setBranch(branch)` (view selection only; the transcript does not change), and with `historyState: true` the snapshot carries `checkpoints`, `messageCheckpoints` and `branchTree`; `selectBranch(tree, path)` in `checkpoint-tree.ts` returns a branch's checkpoints.
  - `FetchStreamTransport.getHistory` calls `client.threads.getHistory(threadId, { signal })` with the SDK default limit of 10 checkpoints. A prompt older than that page cannot be regenerated today.
- AG-UI session (`libs/ag-ui/src/runtime/create-session.ts`) has `regenerate` as truncate-and-resend: it keeps every record up to and including the prompt (server ids intact) and sends a run with that history. No checkpoint history.
- Chat UIs: Angular `chat-message-actions` has `canRegenerate` bound to `!!agent.regenerate`; React `Chat` fills `messageActions.onRegenerate` when `session.regenerate` exists. Neither has Edit or a switcher.

## Research findings that drive decisions

1. Edit forks the thread; the old continuation survives as a sibling. Products put the counter on the node that forked.
2. Frameworks expose edit, regenerate and branch switching as separate optional capabilities (assistant-ui, CopilotKit). Threadplane's `regenerate` already follows this rule.
3. LangGraph's own v1 SDKs dropped the eager branch tree (`setBranch`, `experimental_branchTree`) because loading every checkpoint up front was too expensive; they now fork from a per-message parent checkpoint (`submit(input, { forkFrom })`) and leave sibling listing to the app. One report has a ~1,500-message thread exhausting a 6 GiB container on one edit (server side, unconfirmed by LangChain).
4. LangGraph v1 forks edits and regenerates from before the human message. Threadplane's `regenerate` already does. Consequence: on LangGraph, **an edit and a regenerate of the same turn are siblings at the same fork point**.
5. AG-UI has no edit verb. Integrations infer intent from the resent message array: ag-ui-langgraph forks (and crashes on client-minted ids), ADK appears to drop same-id edits silently.
6. Nothing in any backend records which branch the user was viewing; LangGraph reloads to the most recently run branch.
7. No surveyed framework protects against re-running tools on edit or regenerate.

## Approaches

**A. Optional session commands plus a lazy versions read (recommended, picked as my call).**
Core gains optional `edit` and an optional versions capability. LangGraph implements both from checkpoints; AG-UI implements `edit` only, as truncate-and-resend; the UIs render Edit and the switcher from capability presence. Trade-off: more contract surface; LangGraph needs bounded history paging. Matches findings 2–4 and keeps the backend the source of truth.

**B. A client-side message tree inside the chat UIs, for every backend.**
The UI keeps `{parentId, children, head}` and sends only the active path. Works on AG-UI, but duplicates (and can disagree with) LangGraph's server tree, loses versions on reload unless the app persists the tree, and puts state in two places. Rejected as the default; a later AG-UI-only option could reuse its data model.

**C. Edit only, no versions (useChat style).**
Edit replaces the turn and everything after it. Cheapest, but on LangGraph it hides branches the server kept, which users read as lost work (finding 1, ChatGPT 2026 complaints). Rejected.

## Design

### 1. Core contract (`libs/core/src/contracts`)

```ts
/** On AgentSession, next to regenerate. */
edit?(
  messageId: string,
  content: string,
  options?: AgentSubmitOptions
): Promise<CompleteOutcome>;

/** Optional on AgentSnapshot. Present only for messages that have more than
 * one version; absent everywhere on a session that cannot list versions. */
readonly versions?: Readonly<Record<string, AgentMessageVersions>>;

export interface AgentMessageVersions {
  /** 0-based index of the version on screen. */
  readonly index: number;
  /** Versions known for this turn, >= 2. */
  readonly count: number;
}

/** On AgentSession. Shows another version of the turn that starts at
 * `messageId`: the transcript below it is replaced by that version's
 * continuation, and the next submit continues from it. Starts no run. */
selectVersion?(messageId: string, index: number): Promise<void>;
```

Rules shared by both commands:
- `edit` takes the id of a **root user message** in `snapshot.messages`, and text content. It rejects without sending: during a run, while a decision (interrupt) is waiting, after disposal, for an id that is not a root user message, or for empty content after trimming.
- `edit` resolves with the new run's outcome, like `regenerate`.
- `selectVersion` rejects during a run or decision, for an id with no `versions` entry, or an index outside `[0, count)`.
- `versions` and `selectVersion` come together: a session has both or neither.
- Attachments and non-text content parts of the original message are not carried into the edit in this version (my call; the editor edits text only and the UI hides Edit for a message with non-text parts).

Core testing fake (`libs/core/src/testing/fake-agent-session.ts`) gains scriptable `edit`, `versions` and `selectVersion`, so UI specs need no runtime.

### 2. LangGraph session

- **`edit`**: the same search as `regenerate` (newest checkpoint that does not hold the prompt), then `forkFrom(checkpoint, content, options, true)`. Extract the search so both commands share it. Same availability as `regenerate` (exact checkpoint read and exact run status).
- **History reach**: `regenerate` and `edit` page backwards with the SDK's `before` cursor until the checkpoint is found, up to a bound (builder's call on the bound; default should reach any message in the loaded transcript of an ordinary thread). Past the bound, reject with the existing "not in the loaded history" error. This also fixes regenerate on older turns.
- **Versions**: published only when the session is created with `historyState: true` (existing opt-in, which already keeps checkpoint states). Derived from `branchTree`: a fork whose alternatives each begin by adding a root user message is a turn with versions; the entry is keyed by the user message id on screen in the current branch, `count` is the number of alternatives in the loaded pages, `index` the one on screen. Siblings outside the loaded pages are not counted; an undercount is acceptable, an overcount is not.
- **`selectVersion`**: chooses the alternative at that fork (newest continuation below it, as `selectBranch` does), publishes `snapshot.messages` from the chosen leaf checkpoint's values, and records the leaf as the continuation point: the next `submit` forks from it instead of the thread head. `snapshot.branch` is updated to the matching path string so the existing `setBranch`/`branch` stay consistent.
- **Branch mode becomes resettable (new runtime work, not wiring).** Today `forkFrom` sets the session's internal `branch` (`create-session.ts:3010`) and nothing clears it. While it is set, `refreshHistoryPage` returns early (`:1644`), `readHistory` skips the checkpoint views (`:3593`), and a submit naming a checkpoint throws (`:3093`). So after the first edit the counter would never update. Ruling (my call): a run started from a fork, once it settles in success or a pause, has made its leaf the thread head, so the session leaves branch mode and re-reads the history page. `selectVersion` enters branch mode with the chosen version's leaf as the continuation point; selecting the newest version leaves it. The next submit from branch mode forks from that leaf, and when it settles the session leaves branch mode the same way. This is the riskiest part of the work and gets its own task and tests.
- **How far back versions reach (decided by Brian, 2026-12-10): recent turns, paged.** The versions view reads a bounded window of about 50 checkpoints (roughly the last 10–15 turns) through the page the session already keeps with `historyState: true`. Older turns that have versions show no switcher. `edit` and `regenerate` page further back with `before`, only when the checkpoint they need is outside the window. The exact window and the search bound are the builder's, within that intent; the window is a session option with that default.
- **Transport paging.** `LangGraphTransport.getHistory(threadId, signal)` (`transport.types.ts:170`) gains an optional third argument `{ limit?: number; before?: CheckpointReference }` (additive). `FetchStreamTransport` passes it to the SDK. A transport that ignores it returns one page; the session then searches and lists versions from that page only (no error).
- **One counter per turn**: because edit and regenerate fork from the same checkpoint (finding 4), every edit *and* every regenerate of a turn are versions of that turn's user message. The switcher sits under the user message and says "Version 2 of 3". Regenerate adds a version there, not under the answer. (Alternative considered: a separate counter under the answer, as ChatGPT does; it would need a different fork point for regenerate and two trees per turn. Rejected.)
- **Reload**: the session does not persist the selection. `snapshot.branch` is the token; `createSession` gains `branch?: string`, which behaves as `selectVersion` after the first `load`: it publishes that branch's messages and enters branch mode. When the path does not resolve in the loaded pages, the session shows the head and publishes no `branch`. Apps persist it (URL or storage); docs show a recipe. The chat UIs expose a change callback (below).

### 3. AG-UI session

- **`edit`**: truncate-and-resend, mirroring `regenerate`: keep records up to (not including) the edited user message, append a user record with the new content and a **new** id, and send a run. Earlier records keep their server ids. Same rejections as `regenerate`, plus client-tool cleanup for dropped records.
- `edit` goes through the durability gate like `regenerate` (`create-session.ts:490`), and `retry` can resend a failed edit, as it does a failed regenerate (my call).
- **Default on**, like `regenerate`, which already sends truncated history today (my call; flagged for review). Docs state that what the server does with a shortened history depends on the integration.
- **No `versions` / `selectVersion`**. The UI shows no switcher. The replaced turn is gone from the transcript.

### 4. Chat UIs (Angular and React, same behavior)

- **Edit control**: an "Edit" action under finished root user messages, shown when `session.edit` exists and the message has text content only. Disabled during a run.
- **Inline editor**: replaces the bubble with a textarea holding the text, plus "Cancel" and "Send" buttons. Escape cancels; Ctrl/Cmd+Enter sends; plain Enter inserts a newline. Focus moves into the textarea on open and returns to the Edit button on cancel, or to the edited message on send. Only one editor open at a time.
- **Version switcher**: under a user message with a `versions` entry: `‹` button ("Previous version"), text "2 of 3", `›` button ("Next version"). Buttons are disabled (not hidden) at the ends and during a run. The text sits in a polite live region, and a polite announcement fires when a switch or edit replaces the messages below ("Showing version 2 of 3").
- **Confirm before losing turns on AG-UI**: when `edit` would drop later turns and the session has no `versions`, the editor's Send shows a one-line notice "Later messages will be removed" under the textarea (no modal).
- **Where it lands in Angular**: the chat binds to the Angular `Agent` wrapper (`libs/angular/src/agent.ts`, `agent-overrides.ts`, `testing/scripted-session.ts`), so `edit`, `versions` and `selectVersion` are added there the way `regenerate` was. `chat`, `chat-popup` and `chat-sidebar` all get Edit and the switcher, as they all have Regenerate (my call).
- **App hooks**: React `messageActions.onEdit?(messageId, content)` mirrors `onRegenerate` (filled in from the session when absent); `Chat` gets `onBranchChange?(branch: string | undefined)`. Angular: `chat-message-actions` gets `canEdit` + `edit` output; `chat` gets an `edit` output and `branchChange` output; new primitive `chat-message-versions` (Angular) / `MessageVersions` (React), both exported.
- Styling follows existing `tp-message-actions` tokens; no new theme tokens unless needed.

### 5. Docs and parity

- New docs guide in each UI's docs ("Edit and versions"), plus the session reference entries. Each states that edit and regenerate re-run tools and do not undo side effects, and gives the reload recipe.
- Parity dispositions rows for the new primitives and commands; agent context regenerated.

## Constraints

- Both UIs ship together with the same behavior (React parity rule).
- No contractions in docs prose (docs-content-rules gate).
- Core contract changes are additive and optional: no breaking change for hand-written sessions.
- Do not regenerate `package-lock.json` on macOS; no new dependencies expected.

## Left to the builder

- The exact window size (about 50 checkpoints) and the backward search bound for `edit`/`regenerate`.
- Exact component/file names inside each lib, following local patterns.
- Whether the LangGraph versions projection lives in `checkpoint-tree.ts` or a new module.
- Icons for the switcher buttons.
- Task split and PR boundaries (suggested: core + LangGraph + AG-UI runtime first, then both UIs, then docs).
