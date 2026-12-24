// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleFooter, ExampleLayout } from '../../../../shared/react-example';
import { useEffect, useRef, useState } from 'react';
import { useAgent } from '@threadplane/react';
import {
  ApprovalCard,
  ApprovalRecord,
  ChatInput,
  MessageEditor,
  type ApprovalRecordEntry,
  type ChatInputHandle,
} from '@threadplane/react/chat';
import type { RefundApproval } from './approval-policy';
import type { createInterruptsApplication } from './application';
import {
  createConnectedApplication,
  type interruptsConnection,
} from './connection';

export function InterruptsDemo({
  connection,
  onReady,
}: {
  readonly connection: ReturnType<typeof interruptsConnection>;
  readonly onReady: () => void;
}) {
  const [application] = useState(() => createConnectedApplication(connection));
  const [draft, setDraft] = useState('');
  // The sent message whose text is open in the editor, if any.
  const [editing, setEditing] = useState<string | null>(null);
  const snapshot = useAgent(application);
  // Answered approvals stay in the transcript as one-line records.
  const [records, setRecords] = useState<readonly ApprovalRecordEntry[]>([]);
  // Answering removes the card and its focused button; focus returns to the
  // composer as soon as the composer is enabled again.
  const composer = useRef<ChatInputHandle>(null);
  const [focusOwed, setFocusOwed] = useState(false);
  const pending = snapshot.approval !== undefined;
  const composerDisabled = !snapshot.canSubmit;
  useEffect(() => {
    if (!focusOwed || pending || composerDisabled) return;
    setFocusOwed(false);
    composer.current?.focus();
  }, [focusOwed, pending, composerDisabled]);
  function answered(verdict: ApprovalRecordEntry['verdict'], afterId?: string) {
    setRecords((previous) => [
      ...previous,
      { afterId, verdict, label: 'Issue refund' },
    ]);
    setFocusOwed(true);
  }
  useEffect(() => {
    onReady();
  }, [onReady]);
  useEffect(
    () => () => {
      void application.dispose();
    },
    [application]
  );
  useEffect(() => {
    setDraft('');
    setRecords([]);
    setFocusOwed(false);
    setEditing(null);
  }, [snapshot.viewGeneration]);
  /** Sends new text for a sent message and drops the records of the turns it replaces. */
  function edit(index: number, text: string) {
    const kept = new Set(snapshot.rows.slice(0, index).map((row) => row.id));
    setEditing(null);
    void application.edit(snapshot.rows[index].id, text);
    // Only an edit the application admitted replaces anything.
    if (!application.getSnapshot().busy) return;
    setRecords((previous) =>
      previous.filter(
        (record) => record.afterId !== undefined && kept.has(record.afterId)
      )
    );
  }
  const rowIds = new Set(snapshot.rows.map((row) => row.id));
  const recordsAfter = (id: string | undefined) =>
    records
      .filter((record) =>
        id === undefined
          ? record.afterId === undefined || !rowIds.has(record.afterId)
          : record.afterId === id
      )
      .map((record, index) => (
        <ApprovalRecord
          key={`record-${index}`}
          verdict={record.verdict}
          label={record.label}
        />
      ));
  const status = snapshot.busy
    ? snapshot.activity === 'replacing'
      ? 'Starting new conversation…'
      : 'Processing refund…'
    : snapshot.canRespond
    ? 'Awaiting your decision.'
    : !snapshot.canSubmit
    ? 'Start a new conversation to continue.'
    : snapshot.outcome === 'success'
    ? 'Refund decision complete.'
    : 'Ready.';
  return (
    <ExampleLayout
      example="ag-ui/interrupts"
      className="streaming-demo"
      about={
        <section aria-label="Runtime connection">
          <h3>Runtime connection</h3>
          <p>{connection.label}</p>
        </section>
      }
    >
      <header>
        <div>
          <h1>AG-UI approvals</h1>
        </div>
        <button
          type="button"
          disabled={snapshot.busy}
          onClick={() => {
            setRecords([]);
            setFocusOwed(false);
            void application.newConversation();
          }}
        >
          New conversation
        </button>
      </header>
      <p>
        Draft a fictional refund, review its amount, and approve, edit or cancel
        it. No real payment is issued. The conversation continues after each
        completed decision.
      </p>
      {/*
        Plain text rows, shown literally, each answered approval as a one-line
        record after the row it followed. A sent message offers Edit: the new
        text replaces that turn and every turn after it, here and on the
        server. Edit waits while an approval is pending or resuming.
      */}
      <section aria-label="Conversation">
        <ol role="list" className="interrupts-demo__rows">
          {snapshot.rows.map((row, index) => (
            <li key={row.id}>
              <strong>{row.role === 'user' ? 'User' : 'Assistant'}</strong>
              {row.id === editing ? (
                <MessageEditor
                  content={row.content}
                  notice={
                    snapshot.rows
                      .slice(index + 1)
                      .some((later) => later.role === 'user')
                      ? 'Later messages will be removed.'
                      : undefined
                  }
                  disabled={!snapshot.canSubmit}
                  onCancel={() => setEditing(null)}
                  onSend={(text) => edit(index, text)}
                />
              ) : (
                <p>{row.content}</p>
              )}
              {row.role === 'user' && row.id !== editing && (
                <button
                  type="button"
                  className="interrupts-demo__edit"
                  aria-label="Edit message"
                  disabled={!snapshot.canSubmit}
                  onClick={() => setEditing(row.id)}
                >
                  Edit
                </button>
              )}
              {recordsAfter(row.id)}
            </li>
          ))}
        </ol>
        {recordsAfter(undefined)}
        {snapshot.approval && (
          <RefundCard
            key={snapshot.approval.pause}
            approval={snapshot.approval}
            application={application}
            disabled={snapshot.busy || !snapshot.canRespond}
            onAnswered={answered}
          />
        )}
      </section>
      <ExampleFooter>
        {snapshot.error && <p role="alert">{snapshot.error}</p>}
        <ChatInput
          ref={composer}
          label="Message"
          placeholder="Ask a fictional refund request…"
          value={draft}
          onValueChange={setDraft}
          disabled={composerDisabled}
          busy={snapshot.busy}
          onStop={snapshot.busy ? () => void application.stop() : undefined}
          onSubmit={(text) => {
            if (!application.getSnapshot().canSubmit) return false;
            void application.submit(text);
            if (!application.getSnapshot().busy) return false;
            return true;
          }}
        />
        <p role="status">{status}</p>
      </ExampleFooter>
    </ExampleLayout>
  );
}

function RefundCard({
  approval,
  application,
  disabled,
  onAnswered,
}: {
  readonly approval: RefundApproval;
  readonly application: ReturnType<typeof createInterruptsApplication>;
  readonly disabled: boolean;
  readonly onAnswered: (
    verdict: ApprovalRecordEntry['verdict'],
    afterId?: string
  ) => void;
}) {
  const [edited, setEdited] = useState(String(approval.amount));
  const amount = edited.trim() ? Number(edited) : NaN;
  const validAmount = Number.isFinite(amount) && amount >= 0;
  function respond(action: 'approve' | 'edit' | 'cancel', value?: number) {
    const before = application.getSnapshot();
    if (action === 'edit') void application.respond(approval, action, value);
    else void application.respond(approval, action);
    // Record only a decision the application admitted.
    if (before.busy || !application.getSnapshot().busy) return;
    onAnswered(
      action === 'cancel' ? 'declined' : 'approved',
      before.rows.at(-1)?.id
    );
  }
  return (
    <ApprovalCard
      title="Refund approval"
      disabled={disabled}
      actions={[
        {
          id: 'approve',
          label: 'Issue refund',
          onSelect: () => respond('approve'),
        },
        {
          id: 'edit',
          label: 'Edit and approve',
          disabled: !validAmount,
          onSelect: () => {
            if (validAmount) respond('edit', amount);
          },
        },
        {
          id: 'cancel',
          label: "Don't refund",
          onSelect: () => respond('cancel'),
        },
      ]}
    >
      <dl>
        <dt>Customer</dt>
        <dd>{approval.customerId}</dd>
        <dt>Amount</dt>
        <dd>${approval.amount.toFixed(2)}</dd>
        <dt>Reason</dt>
        <dd>{approval.reason}</dd>
      </dl>
      <label>
        Edited amount (USD)
        <input
          type="number"
          min="0"
          step="0.01"
          value={edited}
          disabled={disabled}
          onChange={(event) => setEdited(event.target.value)}
        />
      </label>
      {!validAmount && <p>Enter a finite amount of zero or more.</p>}
    </ApprovalCard>
  );
}
