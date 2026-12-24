// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleFooter, ExampleLayout } from '../../../../shared/react-example';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { projectTextTranscript } from '@threadplane/ag-ui';
import { useAgent } from '@threadplane/react';
import {
  ApprovalCard,
  ChatInput,
  TextTranscript,
  type ApprovalRecordEntry,
  type ChatInputHandle,
} from '@threadplane/react/chat';
import { createConnectedApplication, type mafConnection } from './connection';
import type { Expense } from './approval-policy';

export const EXPENSE_PRESET =
  'This is a fictional demo expense. Please look up the meals expense policy, then submit this expense for approval: Blue Finch Bistro, category meals, $220.00, memo: Team dinner for 4 attendees; receipt attached.';

function ExpenseDetails({
  expense,
}: {
  readonly expense: Readonly<Partial<Expense>>;
}) {
  return (
    <dl className="expense-details">
      <dt>Vendor</dt>
      <dd>{expense.vendor ?? 'Not provided'}</dd>
      <dt>Category</dt>
      <dd>{expense.category ?? 'Not provided'}</dd>
      <dt>Amount (USD)</dt>
      <dd>
        {expense.amount_usd === undefined
          ? 'Not provided'
          : `$${expense.amount_usd.toFixed(2)}`}
      </dd>
      <dt>Memo</dt>
      <dd>{expense.memo ?? 'Not provided'}</dd>
    </dl>
  );
}

export function MafDemo({
  connection,
  onReady,
}: {
  readonly connection: ReturnType<typeof mafConnection>;
  readonly onReady: () => void;
}) {
  // Applications are lazy: construction allocates neither a thread nor a Session.
  // The stable owner survives StrictMode effect rehearsal; disposed applications do not.
  type Application = ReturnType<typeof createConnectedApplication>;
  const [owner] = useState<{
    current?: Application;
    connection: typeof connection;
  }>(() => ({ connection }));
  const [application, setApplication] = useState<Application | null>(null);
  useLayoutEffect(() => {
    if (!owner.current || owner.current.getSnapshot().status === 'disposed')
      owner.current = createConnectedApplication(owner.connection);
    const acquired = owner.current;
    setApplication(acquired);
    return () => {
      void acquired.dispose().catch(() => undefined);
    };
  }, [owner]);
  return application ? (
    <MafPresentation
      application={application}
      label={owner.connection.label}
      onReady={onReady}
    />
  ) : (
    <p role="status">Starting expense example…</p>
  );
}

function MafPresentation({
  application,
  label,
  onReady,
}: {
  readonly application: ReturnType<typeof createConnectedApplication>;
  readonly label: ReturnType<typeof mafConnection>['label'];
  readonly onReady: () => void;
}) {
  const [draft, setDraft] = useState('');
  const snapshot = useAgent(application);
  const generation = snapshot.generation;
  const approval = snapshot.approval;
  const rows = projectTextTranscript(snapshot.rows);
  // Answered approvals stay in the transcript as one-line records.
  const [records, setRecords] = useState<readonly ApprovalRecordEntry[]>([]);
  // Answering removes the card and its focused button; focus returns to the
  // composer as soon as the composer is enabled again.
  const composer = useRef<ChatInputHandle>(null);
  const [focusOwed, setFocusOwed] = useState(false);
  const pending = approval !== undefined;
  const composerDisabled = !snapshot.canSend;
  useEffect(() => {
    if (!focusOwed || pending || composerDisabled) return;
    setFocusOwed(false);
    composer.current?.focus();
  }, [focusOwed, pending, composerDisabled]);
  function decide(action: 'approve' | 'decline') {
    if (!approval) return;
    const before = application.getSnapshot();
    const afterId = projectTextTranscript(before.rows).at(-1)?.id;
    void application.decide(approval, action, generation);
    // Record only a decision the application admitted.
    if (before.busy || !application.getSnapshot().busy) return;
    setRecords((previous) => [
      ...previous,
      { afterId, verdict: action === 'approve' ? 'approved' : 'declined' },
    ]);
    setFocusOwed(true);
  }
  useEffect(() => {
    if (application.getSnapshot().status !== 'disposed') onReady();
  }, [application, onReady]);
  useEffect(() => {
    setDraft('');
    setRecords([]);
    setFocusOwed(false);
  }, [generation]);
  const status = {
    ready: 'Ready.',
    running: 'Working on the expense…',
    pending: 'Awaiting your decision.',
    approved: 'Fictional expense approved.',
    declined: 'Expense declined.',
    unconfirmed: 'Expense unconfirmed. Start a new conversation.',
    'cleanup-failed':
      'Conversation cleanup failed. Reload the example to continue.',
    replacing: 'Starting new conversation…',
    disposed: 'Conversation closed.',
  }[snapshot.status];
  return (
    <ExampleLayout
      className="maf-demo"
      example="runtimes/microsoft-agent-framework"
      inspector={
        <>
          {!snapshot.draft && (
            <section>
              <h2>Expense draft</h2>
              <p>
                Details appear here when the agent prepares a draft. Review and
                decide in Chat.
              </p>
            </section>
          )}
          {snapshot.draft && (
            <section
              aria-label="Predictive expense draft"
              className="predictive-draft"
            >
              <h2>Predictive expense draft</h2>
              <p>
                Read-only preview. Decisions use the separate expense approval.
              </p>
              <ExpenseDetails expense={snapshot.draft} />
            </section>
          )}
          {snapshot.result !== null && (
            <section
              aria-label="Observed backend result"
              className="backend-result"
            >
              <h2>Observed backend result</h2>
              <p>The expense tool returned this exact text:</p>
              <pre>{snapshot.result}</pre>
            </section>
          )}
        </>
      }
    >
      <header>
        <div>
          <h1>Microsoft Agent Framework expenses</h1>
        </div>
        <button
          type="button"
          disabled={
            snapshot.status === 'replacing' ||
            snapshot.status === 'disposed' ||
            snapshot.status === 'cleanup-failed'
          }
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
        Review a fictional expense, then approve or decline it. No real expense
        is submitted.
      </p>
      <p className="preview-note">AG-UI · {label}</p>
      <button
        type="button"
        className="preset"
        disabled={!snapshot.canSend}
        onClick={() => setDraft(EXPENSE_PRESET)}
      >
        Team dinner for 4
      </button>
      <TextTranscript
        messages={rows}
        label="Conversation"
        approvalRecords={records}
      >
        {approval && (
          <ApprovalCard
            title="Expense approval"
            disabled={snapshot.busy || !snapshot.canRespond}
            actions={[
              {
                id: 'approve',
                label: 'Approve',
                onSelect: () => decide('approve'),
              },
              {
                id: 'decline',
                label: 'Decline',
                onSelect: () => decide('decline'),
              },
            ]}
          >
            <ExpenseDetails expense={approval.expense} />
            <p>
              This decision applies only to the fictional expense shown here.
            </p>
          </ApprovalCard>
        )}
      </TextTranscript>
      <ExampleFooter>
        {snapshot.error && <p role="alert">{snapshot.error}</p>}
        <section aria-label="Compose message">
          <ChatInput
            ref={composer}
            label="Message"
            placeholder="Ask about a fictional expense…"
            value={draft}
            onValueChange={setDraft}
            disabled={composerDisabled}
            busy={snapshot.busy}
            onStop={
              snapshot.busy && snapshot.status !== 'replacing'
                ? () => {
                    void application.stop();
                  }
                : undefined
            }
            onSubmit={(text) => {
              void application.submit(text, generation);
              const current = application.getSnapshot();
              return (
                current.generation === generation &&
                current.busy &&
                current.status === 'running'
              );
            }}
          />
        </section>
        <p role="status">{status}</p>
      </ExampleFooter>
    </ExampleLayout>
  );
}
