import Link from 'next/link';
import { Button } from '../../../components/ui/Button';
import { Container } from '../../../components/ui/Container';
import { createPageMetadata } from '../../../lib/site-metadata';
import '../../../styles/discovery.css';
import { ApprovalDemo } from './ApprovalDemo';
import styles from './strands.module.css';

export const metadata = createPageMetadata({
  title: 'Strands Agents UI for Angular, React and TypeScript | Threadplane',
  description:
    'Connect a Python Strands agent to your app with FastAPI and AG-UI. Run a local meeting approval, resume a paused tool and verify its receipt.',
  pathname: '/integrations/strands-agents',
  type: 'website',
});

const starter =
  'https://github.com/cacheplane/threadplane/tree/main/examples/strands';
const exampleFiles =
  'https://github.com/cacheplane/threadplane/blob/main/examples/strands/';
const source = exampleFiles + 'src/';
const clients = [
  [
    'TypeScript',
    'Create a session, subscribe to its snapshots and render the decision with DOM buttons.',
    source + 'main.ts',
  ],
  [
    'Angular',
    'Bind the approval to a signal. For chat, pass your session factory to provideAgent and read it with injectAgent.',
    '/docs/angular/runtimes/aws-strands/quickstart',
  ],
  [
    'React',
    'Read the same session with useSyncExternalStore or wrap your chat in AgentProvider.',
    '/docs/react/runtimes/aws-strands/quickstart',
  ],
];

export default function StrandsPage() {
  return (
    <Container className="discovery">
      <div className="discovery-lead">
        <div>
          <h1>Give your Strands agent a user interface.</h1>
          <p>
            Stream a Python agent into Angular, React or TypeScript over AG-UI.
            Pause a tool for approval and show the person what actually
            happened.
          </p>
          <div className="workflow-actions">
            <Button href="#local">Run locally</Button>
            <Button variant="secondary" href="#connect">
              Connect your agent
            </Button>
          </div>
        </div>
        <ApprovalDemo />
      </div>
      <ol className="discovery-steps">
        {clients.map(([name, body, href], index) => (
          <li key={name}>
            <span aria-hidden="true">0{index + 1}</span>
            <h2>{name}</h2>
            <p>{body}</p>
            <Link href={href}>
              Open {name} {index === 0 ? 'source' : 'guide'} ↗
            </Link>
          </li>
        ))}
      </ol>
      <section id="local" className={styles.section}>
        <h2>Run an approval locally</h2>
        <div>
          <p>
            Use Node 24.15+ (24.x) and Python 3.12 with uv. Download the{' '}
            <a href={starter}>standalone example</a> or check out just that
            folder. The scripted model needs no API key or AWS account.
          </p>
          <pre tabIndex={0} aria-label="Start the offline agent">
            <code>{`git clone --depth 1 --filter=blob:none --sparse https://github.com/cacheplane/threadplane.git
cd threadplane
git sparse-checkout set examples/strands
cd examples/strands
uv run --no-project --python 3.12 --with-requirements requirements.txt uvicorn server:app --port 5491`}</code>
          </pre>
          <p>
            In a second terminal, open the same <code>examples/strands</code>{' '}
            folder and start the clients.
          </p>
          <pre tabIndex={0} aria-label="Start the browser clients">
            <code>{`npm ci
npm run dev`}</code>
          </pre>
          <p>
            Open the local URL, choose a framework and select{' '}
            <strong>Request meeting</strong>. Reload while the tool waits, then
            choose <strong>Decline</strong>. Expect one resumed POST and a
            Declined receipt. Start a new thread to approve. Only one thread can
            book that slot.
          </p>
        </div>
      </section>
      <section id="guest-form" className={styles.section}>
        <h2>Send an A2UI 1.0 form through Strands</h2>
        <div>
          <p>
            With the same servers running, open <code>/guest-angular.html</code>{' '}
            or <code>/guest-react.html</code>. Choose{' '}
            <strong>Request form</strong> and reload while the tool waits. Leave
            Guest empty to see the required check. Enter Ada, change the meeting
            title to Research and set Tuesday start to 14:30. Choose{' '}
            <strong>Request approval</strong>.
          </p>
          <p>
            The Strands tool sends a Basic form in the first interrupt. The{' '}
            <a href={source + 'guest.ts'}>shared client</a> returns your edits
            in the AG-UI resume payload. A second interrupt asks you to review{' '}
            <strong>Research · Tuesday 14:30 · Ada</strong>. Reload, confirm the
            details and choose Approve or Decline. The client verifies the
            server receipt against the thread, surface, edited details and
            decision. Use fictional names. The browser and local server store
            the proposal.
          </p>
        </div>
      </section>
      <section id="connect" className={styles.section}>
        <h2>Connect an existing agent</h2>
        <div>
          <p>
            Keep your provider dependencies. Install the tested bridge in your
            Python environment and replace <code>my_agent</code> with the module
            that exports your configured Strands Agent.
          </p>
          <pre tabIndex={0} aria-label="Install the bridge">
            <code>
              uv pip install strands-agents==1.72.0 ag-ui-strands==1.2.1
              ag-ui-protocol==1.0.1 fastapi==0.170.9 uvicorn==0.58.0
            </code>
          </pre>
          <pre tabIndex={0} aria-label="FastAPI server.py">
            <code>{`from fastapi import FastAPI
from ag_ui_strands import StrandsAgent, add_strands_fastapi_endpoint
from my_agent import agent

app = FastAPI()
bridge = StrandsAgent(agent=agent, name="assistant")
add_strands_fastapi_endpoint(app, bridge, "/agent")`}</code>
          </pre>
          <p>
            Run <code>python -m uvicorn server:app --port 5491</code>. Proxy{' '}
            <code>/agent</code> to that server without buffering the stream.
            Keep credentials server-side and authorize every thread and receipt
            request.
          </p>
          <p>Install matching versions of the adapter and core package.</p>
          <pre tabIndex={0} aria-label="Install the TypeScript session">
            <code>
              npm install --save-exact @threadplane/ag-ui@0.4.0
              @threadplane/core@0.4.0
            </code>
          </pre>
          <pre tabIndex={0} aria-label="Connect a TypeScript client">
            <code>{`import { createSession } from '@threadplane/ag-ui';

const session = createSession({ url: '/agent' });
const unsubscribe = session.subscribe(() => {
  console.log(session.getSnapshot().messages);
});
await session.submit('What can you help me with?');
// When leaving the page, unsubscribe and dispose the session.`}</code>
          </pre>
          <p>
            Look for a streaming POST with RUN_STARTED and RUN_FINISHED. To
            pause for approval, call <code>tool_context.interrupt</code> inside
            your Strands tool.
          </p>
        </div>
      </section>
      <section id="approval" className={styles.section}>
        <h2>Resume a tool once</h2>
        <div>
          <h3>Match the proposal</h3>
          <p>
            The <a href={exampleFiles + 'server.py'}>reserve tool</a> puts the
            slot and tool call ID in the interrupt reason. Read the pending
            decision with <code>interruptSession(session.getSnapshot())</code>.
            Match the interrupt’s <code>metadata.reason</code> to the original
            tool call before showing the buttons. Repeat that check on click.
          </p>
          <h3>Send the decision</h3>
          <p>
            The <a href={source + 'approval.ts'}>approval client</a> saves the
            decision ID before sending. It passes the original pause ID and
            interrupt ID to the same session. AG-UI starts a new run on the same
            thread. The payload here belongs to the reserve tool.
          </p>
          <pre tabIndex={0} aria-label="Resume the validated reservation">
            <code>{`const outcome = await session.resume(
  [{
    interruptId: proposal.interruptId,
    status: 'resolved',
    value: { approved, decisionId: proposal.decisionId }
  }],
  { pause: proposal.pause }
);`}</code>
          </pre>
          <h3>Recover after a reload</h3>
          <p>
            The <a href={source + 'session.ts'}>session store</a> keeps the
            thread ID and session record in the tab. The server keeps a Strands
            checkpoint. After <code>await session.ready</code>, restore the
            pending proposal only if no decision was sent.
          </p>
          <p>
            A successful resume still needs a matching tool result. If the
            stream breaks after sending, read{' '}
            <code>
              GET /receipt/{'{thread}'}/{'{decision}'}
            </code>
            . Check the thread, decision, slot and result. A missing receipt
            means the outcome is unknown. Never replay the decision
            automatically. The starter stores each receipt with the booking in
            one transaction. Your application supplies this endpoint and
            controls access to it.
          </p>
        </div>
      </section>
      <section className={styles.section}>
        <h2>Troubleshooting</h2>
        <div>
          <h3>Missing createSession</h3>
          <p>
            Run <code>npm ls @threadplane/ag-ui @threadplane/core</code>. Check
            both versions against the pins above.
          </p>
          <h3>The card disappeared after a restart</h3>
          <p>
            Restore the original thread ID, browser record and server
            checkpoint. The example uses session storage and a Strands snapshot
            manager. A browser record alone cannot resume a tool.
          </p>
          <h3>The response ended early</h3>
          <p>
            Choose <strong>Check receipt</strong> to read the stored outcome.
            Confirm only a matching tool result on a successful resumed run or a
            verified server receipt. A pending snapshot cannot prove the
            outcome.
          </p>
          <h3>An A2UI form is missing</h3>
          <p>
            In the standalone guest example, check the interrupt reason on{' '}
            <code>/guest-agent</code> for a Basic <code>createSurface</code>{' '}
            frame. In the full scheduler, check the renderer’s{' '}
            <code>a2ui_renderer_capabilities</code> state. The scheduler emits{' '}
            <code>a2ui_operations</code> only when the renderer advertises the
            1.0 Basic catalog. Apply each versioned operation to the session
            that requested it.
          </p>
        </div>
      </section>
      <nav className="discovery-reading" aria-label="Further reading">
        <h2>Explore the scheduler</h2>
        <div>
          <Link href="/docs/angular/runtimes/aws-strands/overview?mode=run">
            Angular meeting scheduler ↗
          </Link>
          <Link href="/docs/react/runtimes/aws-strands/overview?mode=run">
            React meeting scheduler ↗
          </Link>
          <Link href="/docs/react/runtimes/aws-strands/how-it-connects">
            Trace an interrupt and its result ↗
          </Link>
          <Link href="/docs/angular/runtimes/aws-strands/agentcore">
            Deploy with Bedrock and AgentCore ↗
          </Link>
          <Link href="/docs/choosing-an-adapter">Compare AG-UI backends ↗</Link>
        </div>
      </nav>
    </Container>
  );
}
