# Edit a Sent Message and Switch Versions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users of both chat UIs can edit a sent message and resend it, and on LangGraph can switch between versions of a turn with an accessible `‹ 2 of 3 ›` control.

**Architecture:** Core `AgentSession` gains optional `edit`, `selectVersion` and an optional `snapshot.versions`. The LangGraph session implements all three from checkpoints (shared prompt-checkpoint search with backward paging, a resettable branch mode, a bounded versions window). The AG-UI session implements `edit` as truncate-and-resend. Both chat UIs show Edit and the switcher only when the session has them.

**Tech Stack:** TypeScript, Vitest, Angular signals components, React, LangGraph SDK, AG-UI client. Nx (`npx nx <target> <project>`).

**Spec:** `docs/superpowers/specs/2026-12-10-message-edit-and-versions-design.md`

## Global Constraints

- Core contract changes are additive and optional: no breaking change for hand-written sessions.
- Capability rule: a session that cannot do it leaves the command undefined, and the UI shows no control.
- `versions` and `selectVersion` come together: a session has both or neither.
- `edit` takes a root user message id and text; rejects without sending during a run, while a decision is waiting, after disposal, for an id that is not a root user message, or for content empty after trimming.
- `selectVersion` rejects during a run or decision, for an id with no `versions` entry, or an index outside `[0, count)`. Starts no run.
- `AgentMessageVersions.index` is 0-based; `count` >= 2. An undercount is acceptable, an overcount is not.
- LangGraph versions window: about 50 checkpoints by default, a session option. Edit/regenerate page further back with `before` only when needed.
- LangGraph versions are published only with `historyState: true`.
- One counter per turn, under the user message; a regenerate adds a version there.
- Edit is text only; hidden on a message with non-text content parts.
- AG-UI `edit` is on by default, keeps earlier records' server ids, gives the new user record a new id, goes through the durability gate, and `retry` can resend a failed edit.
- UI copy, exact: Edit button "Edit" (accessible name "Edit message"); editor buttons "Cancel" and "Send"; switcher buttons named "Previous version" and "Next version"; switcher text "{n} of {N}"; announcement "Showing version {n} of {N}"; AG-UI notice "Later messages will be removed".
- Keyboard: Escape cancels; Ctrl/Cmd+Enter sends; plain Enter inserts a newline. Focus enters the textarea on open, returns to the Edit button on cancel and to the edited message on send. One editor open at a time.
- Switcher buttons are disabled, not hidden, at the ends and during a run.
- Docs prose has no contractions (docs-content-rules gate). Docs state that edit and regenerate re-run tools and do not undo side effects.
- Both UIs ship the same behavior. Do not regenerate `package-lock.json` on macOS. No new dependencies.
- Never commit `scripts/react-parity/baseline.json` or `apps/website/content/api` changes.

## Review Focus

1. Submitting a new message while an older version is selected must continue from that version, not the thread head (Task 5 test `submit after selectVersion forks from the selected leaf`).
2. A restored or selected branch path that no longer resolves must show the head and publish no `branch`, never an empty transcript (Task 5 test `unresolvable branch falls back to head`).
3. Editing while an interrupt is pending must reject without sending, on both backends (Tasks 3 and 6 rejection tables include `decision waiting`).
4. A whitespace-only edit must not send: Send disabled in the UI and `edit` rejects (Tasks 1, 8, 9).
5. The edited message disappearing from the transcript while its editor is open (a switch, a reload, a run started elsewhere) must close the editor without sending (Tasks 8 and 9 test `editor closes when its message leaves the transcript`).

---

### Task 1: Core contract and fake session

**Files:**
- Modify: `libs/core/src/contracts/agent-session.ts` (next to `regenerate`, ~line 92)
- Modify: `libs/core/src/contracts/agent-snapshot.ts` (add field after `messageCheckpoints`)
- Modify: `libs/core/src/index.ts` (export `AgentMessageVersions`)
- Modify: `libs/core/src/testing/fake-agent-session.ts`
- Test: `libs/core/src/testing/fake-agent-session.spec.ts`, a core type-test file next to the existing session type tests

**Interfaces:**
- Produces:
  - `AgentSession.edit?(messageId: string, content: string, options?: AgentSubmitOptions): Promise<CompleteOutcome>`
  - `AgentSession.selectVersion?(messageId: string, index: number): Promise<void>`
  - `AgentSnapshot.versions?: Readonly<Record<string, AgentMessageVersions>>`
  - `export interface AgentMessageVersions { readonly index: number; readonly count: number }`
  - Fake init: `onEdit?` (same shape as `onRegenerate`), `versions?: Record<string, AgentMessageVersions>`, `onSelectVersion?`; fake records `edits: readonly { messageId: string; content: string; rejected?: Error }[]` and `versionSelections: readonly { messageId: string; index: number }[]`; a fake helper to publish new `versions`.

- [ ] **Step 1: Write failing fake tests** — `edit` absent unless `onEdit` given; with it, `edit('u1', 'new')` removes `u1` and everything after, appends a user message with content `'new'` and a new id, runs `onEdit`, records the call; rejects for `'   '`, for an assistant id, and while running. `selectVersion`/`versions` absent unless `versions` given; `selectVersion('u1', 5)` rejects when `count` is 2; valid call records and runs `onSelectVersion`.
- [ ] **Step 2: Run** `npx nx test core -- fake-agent-session` — expect FAIL.
- [ ] **Step 3: Add the contract members with doc comments carrying the spec's rules; implement the fake.**
- [ ] **Step 4: Type test** — a hand-written session with neither member still satisfies `AgentSession`; `snapshot.versions?.['x']?.count` is `number | undefined`.
- [ ] **Step 5: Run** `npx nx test core && npx nx run core:type-tests && npx nx lint core` — PASS.
- [ ] **Step 6: Commit** `feat(core): optional edit, selectVersion and snapshot.versions`

### Task 2: LangGraph transport history paging

**Files:**
- Modify: `libs/langgraph/src/runtime/transport.types.ts:170`
- Modify: `libs/langgraph/src/runtime/fetch-stream.transport.ts:220`
- Modify: `libs/langgraph/src/runtime/fake-stream.transport.ts:140` and the mock transport if it implements `getHistory`
- Test: `libs/langgraph/src/runtime/fetch-stream.transport.spec.ts`

**Interfaces:**
- Produces: `export interface LangGraphHistoryOptions { readonly limit?: number; readonly before?: CheckpointReference }` (exported from the runtime barrel); `getHistory?(threadId: string, signal: AbortSignal, options?: LangGraphHistoryOptions): Promise<ThreadState[]>`.

- [ ] **Step 1: Failing test** — `getHistory('t', signal, { limit: 50, before: { checkpoint_id: 'c9' } })` calls `client.threads.getHistory('t', { signal, limit: 50, before: { checkpoint_id: 'c9' } })` (match the SDK's `before` shape; check `node_modules/@langchain/langgraph-sdk` types); without options the call is unchanged.
- [ ] **Step 2: Run** `npx nx test langgraph -- fetch-stream.transport` — FAIL.
- [ ] **Step 3: Implement**; fake transport honors `limit` and `before` over its stored history so later tasks can test paging.
- [ ] **Step 4: Run** `npx nx test langgraph -- transport && npx nx run langgraph:runtime-type-tests` — PASS.
- [ ] **Step 5: Commit** `feat(langgraph): page checkpoint history with limit and before`

### Task 3: LangGraph `edit` on a shared prompt-checkpoint search

**Files:**
- Modify: `libs/langgraph/src/runtime/create-session.ts` (`regenerate` ~4011, session type ~399–420, assembly ~4206)
- Test: create `libs/langgraph/src/runtime/edit.spec.ts`; extend `regenerate.spec.ts`

**Interfaces:**
- Consumes: `LangGraphHistoryOptions` (Task 2); `forkFrom(checkpoint, input, options, pendingInput)`.
- Produces: `LangGraphSession.edit?(messageId: string, content: string, options?: LangGraphRunOptions): Promise<CompleteOutcome>`; a private `findPromptCheckpoint(promptId, signal): Promise<CheckpointReference>` used by both commands. Search: read pages of `versionWindow` (Task 5 option; use 50 until it exists) newest first, following `before` from the oldest checkpoint of each page, up to `EDIT_SEARCH_PAGES = 5` pages; then reject with the existing message 'The checkpoint before that prompt is not in the loaded history.'

- [ ] **Step 1: Failing tests (`edit.spec.ts`)** — `edit(userId, 'changed')` forks from the newest checkpoint not holding the prompt and the run's input is a user message `'changed'`; `edit` exists exactly when `regenerate` does; rejection table: running, decision waiting (`snapshot.interrupts` non-empty), disposed, assistant id, unknown id, `'  '`, no thread — each rejects without a transport run. Paging test: prompt checkpoint on the second page → found with one `before` read; beyond 5 pages → rejects with the message above.
- [ ] **Step 2: Failing test (`regenerate.spec.ts`)** — regenerate of a prompt on the second page now succeeds.
- [ ] **Step 3: Run** `npx nx test langgraph -- edit regenerate` — FAIL.
- [ ] **Step 4: Implement** `findPromptCheckpoint`, rewrite `regenerate` on it, add `edit` (prompt is the message itself, must be `role === 'user'` and not a subagent record). Note: `regenerate` currently rejects only on `status === 'running'`; add the decision-waiting rejection to both and keep regenerate's existing messages.
- [ ] **Step 5: Run** `npx nx test langgraph && npx nx run langgraph:runtime-type-tests && npx nx lint langgraph` — PASS.
- [ ] **Step 6: Commit** `feat(langgraph): edit a user message by forking before it`

### Task 4: LangGraph resettable branch mode

**Files:**
- Modify: `libs/langgraph/src/runtime/create-session.ts` (`branch = {...}` ~3010, `refreshHistoryPage` ~1644, `readHistory` ~3557–3600, submit guard ~3093)
- Test: create `libs/langgraph/src/runtime/branch-mode.spec.ts`

**Interfaces:**
- Produces: private `leaveBranch()` and `enterBranch(leaf: ThreadState)` used by Task 5. Behavior: a run started from a fork or from branch mode, once settled in success or a pause, leaves branch mode and calls `refreshHistoryPage()`. An error or abort leaves branch mode untouched.

- [ ] **Step 1: Failing tests** — with `historyState: true`: after `regenerate` settles, a second `regenerate` works and `snapshot.branchTree` shows the fork (two alternatives); after `edit` settles, a plain `submit` with `run.checkpointId` no longer throws 'A checkpoint branch starts its runs from its own checkpoint.'; after a fork run errors, the session is still in branch mode (next submit continues from the fork's checkpoint).
- [ ] **Step 2: Run** `npx nx test langgraph -- branch-mode` — FAIL.
- [ ] **Step 3: Implement.** Keep every existing branch-mode spec green; if one asserts the old one-way behavior, change it only where the spec's ruling requires and say so in the commit body.
- [ ] **Step 4: Run** `npx nx test langgraph && npx nx run langgraph:runtime-type-tests` — PASS.
- [ ] **Step 5: Commit** `fix(langgraph): leave checkpoint branch mode once a forked run settles`

### Task 5: LangGraph versions, `selectVersion`, window and branch restore

**Files:**
- Create: `libs/langgraph/src/runtime/message-versions.ts` (pure projection)
- Modify: `libs/langgraph/src/runtime/create-session.ts` (options ~290, checkpoint views ~1050–1070, snapshot publish ~1417, session type, assembly)
- Modify: `libs/langgraph/src/runtime/langgraph-snapshot.ts` (`versions` comes from core; no new field)
- Test: create `message-versions.spec.ts`, `select-version.spec.ts`

**Interfaces:**
- Consumes: `LangGraphBranchTree`, `selectBranch` (`checkpoint-tree.ts`); `enterBranch`/`leaveBranch` (Task 4); `getHistory` options (Task 2).
- Produces:
  - `projectMessageVersions(tree: LangGraphBranchTree, branch: string): Readonly<Record<string, AgentMessageVersions>>` — for each fork on the selected path whose alternatives each begin by adding a root user message, key = that user message's id on the selected path, `count` = alternatives, `index` = the selected one.
  - `versionPath(tree: LangGraphBranchTree, branch: string, messageId: string, index: number): string | undefined` — the selected path with that fork's choice set to alternative `index` and deeper choices dropped.
  - Options: `versionWindow?: number` (default `50`; the history page limit when `historyState: true`), `branch?: string` (restored after the first `load`).
  - `selectVersion(messageId, index)` and `snapshot.versions` present only when `historyState: true`.

- [ ] **Step 1: Failing projection tests** — fixtures: linear tree → `{}`; one fork with 3 alternatives, branch `''` → `{ u3: { index: 2, count: 3 } }` (newest selected); branch naming alternative 0 → key is alternative 0's user id, `index: 0`; nested forks → two entries; a fork whose alternatives do not start with a user message (tool fork) → no entry; `versionPath` for the 3-way fork index 1 → path naming alternative 1's first checkpoint id; deeper choices dropped.
- [ ] **Step 2: Failing session tests (`select-version.spec.ts`)** — after one edit: `snapshot.versions` has the user turn at `{ index: 1, count: 2 }`; `selectVersion(id, 0)` publishes the older transcript and `snapshot.branch`, starts no run; `submit after selectVersion forks from the selected leaf` (the run's checkpoint is that leaf; after it settles, branch mode is left, the head is the new run under alternative 0, and `versions` shows the edited turn at `{ index: 0, count: 2 }`); selecting the newest index leaves branch mode; rejection table: running, decision waiting, unknown id, index `-1` and `count`; `unresolvable branch falls back to head` (option `branch: 'missing'` → head transcript, no `snapshot.branch`); `branch` option resolving → that transcript after `load`; history read uses `limit: 50` by default and `versionWindow: 20` sends `limit: 20`; without `historyState`, `selectVersion` and `versions` are absent.
- [ ] **Step 3: Run** `npx nx test langgraph -- message-versions select-version` — FAIL.
- [ ] **Step 4: Implement.** The selected transcript comes from the chosen leaf checkpoint's values through the same projection `readHistory` uses for the head.
- [ ] **Step 5: Add the core-conformance case** in `core-conformance.spec.ts` so the LangGraph session's new members satisfy the core contract rules.
- [ ] **Step 6: Run** `npx nx test langgraph && npx nx run langgraph:runtime-type-tests && npx nx run langgraph:type-tests && npx nx lint langgraph` — PASS.
- [ ] **Step 7: Commit** `feat(langgraph): versions of a turn and selectVersion`

### Task 6: AG-UI `edit`

**Files:**
- Modify: `libs/ag-ui/src/runtime/create-session.ts` (type ~404–420, durability wrap ~490, `regeneratePrompt` ~683, command ~1563, client-tools owner variant if it also implements `regenerate`)
- Test: create `libs/ag-ui/src/runtime/edit.spec.ts`; extend `client-tools-retry.spec.ts` or `durability.spec.ts` for retry

**Interfaces:**
- Produces: `AgUiSession.edit?(messageId: string, content: string, options?: { readonly signal?: AbortSignal }): Promise<CompleteOutcome>`; no `versions`, no `selectVersion`.

- [ ] **Step 1: Failing tests** — `edit(u2, 'changed')`: the request's `messages` are every record before `u2` with their original ids, then one user message `'changed'` with a new id; the snapshot transcript matches while running; rejection table mirrors `regenerate`'s (running, decision waiting, disposed, non-user id, subagent record, `'  '`, blocker installed with a client-tool catalog); a failed edit can be sent again with `retry` and is not sent twice; `edit` is gated by durability like `regenerate`; dropped records' client-tool calls are forgotten; `versions`/`selectVersion` absent.
- [ ] **Step 2: Run** `npx nx test ag-ui -- edit` — FAIL.
- [ ] **Step 3: Implement** beside `regenerate`, sharing its admission path (`admit(..., 'edit')` or the label the code needs).
- [ ] **Step 4: Run** `npx nx test ag-ui && npx nx run ag-ui:runtime-type-tests && npx nx lint ag-ui` — PASS.
- [ ] **Step 5: Commit** `feat(ag-ui): edit a user message by truncating and resending`

### Task 7: Angular `Agent` wrapper and scripted session

**Files:**
- Modify: `libs/angular/src/agent.ts:196` (`OPTIONAL_MEMBERS`)
- Modify: `libs/angular/src/agent-overrides.ts` (an override can drop `edit`/`selectVersion` as it can `regenerate`)
- Modify: `libs/angular/src/testing/scripted-session.ts` (`edit?: boolean`, `versions?: Record<string, AgentMessageVersions>`)
- Test: `agent.spec.ts`, `agent-overrides.spec.ts`, `agent-optional-members.type-test.ts`

**Interfaces:**
- Consumes: Task 1 members. `versions` reaches the agent as `agent.versions()` automatically (snapshot fields become signals).
- Produces: `agent.edit?`, `agent.selectVersion?`, `agent.versions: Signal<Readonly<Record<string, AgentMessageVersions>> | undefined>`; scripted session records `['edit', id, content]` and `['selectVersion', id, index]`.

- [ ] **Step 1: Failing tests** — agent over a session without the members reads `edit`/`selectVersion` as `undefined`; with them, calls forward; override `{ edit: undefined }` hides it; type test proves both optional.
- [ ] **Step 2: Run** `npx nx test angular -- agent` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx nx test angular -- agent && npx nx run angular:type-tests` — PASS.
- [ ] **Step 5: Commit** `feat(angular): agent exposes edit, selectVersion and versions`

### Task 8: Angular chat UI

**Files:**
- Create: `libs/angular/chat/src/lib/primitives/chat-message-versions/chat-message-versions.component.ts` (+ spec)
- Create: `libs/angular/chat/src/lib/primitives/chat-message-editor/chat-message-editor.component.ts` (+ spec)
- Modify: `chat-message-actions.component.ts` (user-message variant with Edit: inputs `canEdit`, output `edit`)
- Modify: `compositions/chat/chat.component.ts` (user row ~337: Edit, editor, switcher; outputs `edit` and `branchChange`), `chat-popup.component.ts` and `chat-sidebar.component.ts` (forward the outputs as they forward `regenerate`)
- Modify: `libs/angular/chat/src/public-api.ts`
- Test: specs beside each component; `chat.component` spec

**Interfaces:**
- Consumes: Task 7 agent members.
- Produces: `ChatMessageVersionsComponent` (selector `chat-message-versions`; inputs `index: number`, `count: number`, `disabled: boolean`; output `select: number`), `ChatMessageEditorComponent` (selector `chat-message-editor`; input `content: string`, `notice?: string`; outputs `send: string`, `cancel: void`). `ChatComponent` outputs `edit: { messageId: string; content: string }` and `branchChange: string | undefined`.

- [ ] **Step 1: Failing primitive specs** — versions: buttons named "Previous version"/"Next version", text "2 of 3", Previous disabled at index 0, Next disabled at the last, both disabled with `disabled`, a polite live region announcing "Showing version {n} of {N}" after a change. Editor: textarea focused on open with the content; Escape emits `cancel`; Ctrl+Enter and Meta+Enter emit `send` with the text; Enter inserts a newline; Send disabled for whitespace; notice text shown when given.
- [ ] **Step 2: Failing composition specs** (with the scripted session) — Edit shown under finished root user messages only when `agent.edit` exists and the message is text-only; disabled while running; opening a second editor closes the first; send calls `agent.edit(id, text)` and focus moves to the edited message; cancel returns focus to the Edit button; on a session with `edit` but no `versions`, editing a message that has later turns shows "Later messages will be removed"; switcher shown under a user message with a `versions` entry, calls `agent.selectVersion(id, i)`, emits `branchChange` with the agent's `branch` after it changes; `editor closes when its message leaves the transcript`; `chat-popup` and `chat-sidebar` forward `edit` and `branchChange`.
- [ ] **Step 3: Run** `npx nx test angular -- chat-message-versions chat-message-editor chat.component` — FAIL.
- [ ] **Step 4: Implement** with existing `tp-message-actions` styling; export both primitives from `public-api.ts`.
- [ ] **Step 5: Run** `npx nx test angular && npx nx run angular:type-tests && npx nx run angular:nonstrict-types && npx nx lint angular && npx nx build angular` — PASS.
- [ ] **Step 6: Commit** `feat(angular): edit a sent message and switch versions in chat`

### Task 9: React chat UI

**Files:**
- Create: `libs/react/src/chat/message-versions.tsx`, `libs/react/src/chat/message-editor.tsx` (+ specs, type tests)
- Modify: `libs/react/src/chat/message-actions.tsx` (`BuiltInMessageActions.onEdit?: (messageId: string, content: string) => void`; user-message Edit action)
- Modify: `libs/react/src/chat/message-list.tsx` (user rows ~590–720), `chat.tsx` (~316: fill `onEdit` from `session.edit` as it fills `onRegenerate`; `onBranchChange?: (branch: string | undefined) => void`), `chat-popup.tsx`, `chat-sidebar.tsx` (pass through)
- Modify: `libs/react/src/chat/index.ts`

**Interfaces:**
- Consumes: Task 1 members on the session.
- Produces: `MessageVersions` (`{ index: number; count: number; disabled?: boolean; onSelect(index: number): void }`), `MessageEditor` (`{ content: string; notice?: string; onSend(text: string): void; onCancel(): void }`), `ChatProps.onBranchChange`.

- [ ] **Step 1: Failing specs** — the same assertions as Task 8 Steps 1–2, against the React components and `Chat` with the core fake session (`createFakeAgentSession` with `onEdit` and `versions`), including `editor closes when its message leaves the transcript` and the app-supplied `onEdit` overriding the built-in.
- [ ] **Step 2: Run** `npx nx test react -- message-versions message-editor chat` — FAIL.
- [ ] **Step 3: Implement** and export from `index.ts`.
- [ ] **Step 4: Run** `npx nx test react && npx nx run react:type-tests && npx nx lint react && npx nx build react` — PASS.
- [ ] **Step 5: Commit** `feat(react): edit a sent message and switch versions in chat`

### Task 10: Docs, parity and agent context

**Files:**
- Create: `apps/website/content/docs/angular/chat/guides/edit-and-versions.mdx`, `apps/website/content/docs/react/chat/guides/edit-and-versions.mdx`
- Modify: `apps/website/src/lib/docs-config.ts` (register both guides next to `thread-routing`, ~line 300)
- Modify: component reference pages that list `regenerate` (`angular/chat/components/chat.mdx`, `chat-popup.mdx`, `chat-sidebar.mdx`); LangGraph guide `angular/langgraph/guides/time-travel.mdx` (versions, `versionWindow`, `branch`)
- Modify: `scripts/react-parity/dispositions.json` (rows for the new primitives/commands)

- [ ] **Step 1: Write the guides** — what Edit does per backend (LangGraph keeps versions; AG-UI replaces later turns and the server decides what it does with the shorter history), the switcher, the reload recipe (save `branch` from `branchChange`/`onBranchChange` in the URL, pass it back as the session's `branch` option), the `versionWindow` trade-off, and the statement that edit and regenerate re-run tools and do not undo their side effects. No contractions.
- [ ] **Step 2: Run** `npm run generate-agent-context`, then `node scripts/react-parity/inventory.mjs --check --drift warn` and `node scripts/react-parity/verify-boundaries.mjs` — PASS.
- [ ] **Step 3: Run** the full website unit suite (`npx vitest run --config apps/website/vite.config.mts`) — `docs-content-rules.spec.ts` passes; compare any other failure with clean `origin/main` before calling it environmental.
- [ ] **Step 4: Commit** `docs: edit a sent message and switch versions` (exclude `baseline.json` and `content/api`).
