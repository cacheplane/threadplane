import type { Product } from './ProductPage';

type Note = [question: string, answer: string, path: string];
const notes: Record<Product, { title: string; topics: Note[] }> = {
  chat: {
    title: 'Connecting chat to your app',
    topics: [
      [
        'What do I store in the URL?',
        'Put the thread ID in the route. When someone opens a saved link, check access on the server and load the thread before enabling the composer. A transcript alone can’t resume a pending tool call.',
        'chat/guides/thread-routing',
      ],
      [
        'What if the stream stops halfway through a booking?',
        'Keep the partial reply on screen. Read error.recovery. Offer Retry for “retry”, Check status for “check” and the error detail alone for “none”. Sending the request again could book a second ticket.',
        'chat/guides/error-handling',
      ],
      [
        'Can I keep my existing message list?',
        'Yes. Start with the composer or a single tool view. Use the full Chat component when you want one component to coordinate the transcript, composer and approvals.',
        'chat/concepts/primitives-vs-compositions',
      ],
    ],
  },
  a2ui: {
    title: 'Shipping a surface',
    topics: [
      [
        'How does the agent know which controls are available?',
        'Pass runtime.capabilities as a2uiRendererCapabilities when you create the session. Have the agent check the catalog ID before sending a surface. A client with only the Basic catalog needs a Basic layout.',
        'a2ui/guides/adapters-and-validation',
      ],
      [
        'Where should I validate a booking?',
        'Use a required check to catch a missing passenger name in the form. When the action reaches your server, check the passenger, fare and seat availability again before you reserve anything.',
        'a2ui/guides/adapters-and-validation',
      ],
      [
        'What happens to edits when the agent sends a new price?',
        'Keep the same surface ID and update the price path. Replacing the whole model can discard the passenger details someone just typed. Test the update with a half-completed form.',
        'a2ui/guides/data-model',
      ],
    ],
  },
  'answer-ui': {
    title: 'Running answers in your app',
    topics: [
      [
        'Can a saved conversation run code on open?',
        'Chat asks before running an unfamiliar restored block. Use accepts to make that decision for each message if your app can verify the source. User messages and tool results stay inert.',
        'render/guides/answer-ui#which-blocks-run-by-themselves',
      ],
      [
        'Can I serve the engine from my own origin?',
        'Copy the runtime assets into your public directory with the Answer UI CLI and configure the asset location. Refresh the files when you upgrade so the worker and engine match.',
        'render/guides/answer-ui#serve-the-engine-files-yourself',
      ],
      [
        'What should an older client receive?',
        'Check which formats the client supports before prompting the model. Return Markdown when the client can’t render answer-ui-v1. A savings answer can still give the monthly deposit and time to reach the goal.',
        'render/guides/answer-ui#prompt-and-validate-on-the-server',
      ],
    ],
  },
  render: {
    title: 'Designing a registry',
    topics: [
      [
        'What if the agent requests a view I haven’t shipped?',
        'Check the types in the spec against your registry. Angular skips unregistered types. React can show a tree-level fallback. A registered view waiting for data can show its own loading fallback.',
        'render/guides/registry',
      ],
      [
        'Who gets to save a trip?',
        'A spec names an action and supplies parameters. Your handler decides how to call your API. Validate the payload and check permissions on the server before writing anything.',
        'render/guides/events',
      ],
      [
        'When should I use A2UI instead?',
        'Use json-render when you own the spec and want to map it to your design system. Choose A2UI when an agent already sends surface messages against a versioned catalog.',
        'render/concepts/json-render-vs-a2ui',
      ],
    ],
  },
  'ag-ui': {
    title: 'Deploying an AG-UI endpoint',
    topics: [
      [
        'Why does the whole reply arrive at once?',
        'Check the response at the browser and at the agent. If events arrive progressively at the agent but together in the browser, look for buffering in the proxy or hosting layer.',
        'ag-ui/guides/troubleshooting',
      ],
      [
        'Where do credentials go?',
        'Send the browser request to an endpoint you control. Verify the app session there, attach the agent credentials on the server and forward the event stream as it arrives.',
        'ag-ui/guides/deployment',
      ],
      [
        'Does a thread ID give me history?',
        'A thread ID identifies a conversation. Configure replay for server-recorded events or persistence for app-owned storage. Test reopening a conversation in a fresh tab against the backend you plan to ship.',
        'ag-ui/guides/deployment',
      ],
    ],
  },
  langgraph: {
    title: 'What survives a reload?',
    topics: [
      [
        'How do I reopen a thread?',
        'Store the thread ID with the conversation. Use a persistent checkpointer on the server, authorize access to that thread and load its state when the user returns. The in-memory example above lasts only for this page visit.',
        'langgraph/guides/persistence',
      ],
      [
        'Can a resumed node repeat a side effect?',
        'Yes. A node with an interrupt starts again when you resume it. Put the approval before the write and give the write an idempotency key so a retry can’t charge someone twice.',
        'langgraph/guides/interrupts',
      ],
      [
        'Which version should I show after a fork?',
        'Two branches can share a thread ID. Save the selected checkpoint reference and use it to restore the branch in your UI. Set historyState to true if you also need the saved state values.',
        'langgraph/guides/time-travel',
      ],
    ],
  },
};

export function ProductionNotes({ slug }: { slug: Product }) {
  const { title, topics } = notes[slug];
  return (
    <section className="pd-wrap pd-notes" aria-labelledby="pd-decisions">
      <h2 id="pd-decisions">{title}</h2>
      <div>
        {topics.map(([question, answer, path]) => (
          <article key={question}>
            <h3>{question}</h3>
            <p>
              {answer
                .split(
                  /(runtime\.capabilities|a2uiRendererCapabilities|answer-ui-v1|accepts|error\.recovery|historyState)/
                )
                .map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}
            </p>
            <div className="pd-references">
              {['Angular', 'React'].map((fw) => {
                const comparison = path.endsWith('json-render-vs-a2ui');
                const ref =
                  path.endsWith('primitives-vs-compositions') &&
                  fw === 'Angular';
                return (
                  <a
                    key={fw}
                    href={
                      '/docs/' +
                      fw.toLowerCase() +
                      '/' +
                      (ref ? 'chat/components/chat' : path)
                    }
                    aria-label={
                      comparison
                        ? 'json-render vs A2UI in ' + fw
                        : ref
                        ? 'ChatComponent reference'
                        : fw + ' guide · ' + question
                    }
                  >
                    {ref ? 'ChatComponent reference' : fw + ' guide'}{' '}
                    <span aria-hidden="true">↗</span>
                  </a>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
