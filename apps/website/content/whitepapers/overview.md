## Know what you are shipping

A chat interface in front of an agent looks finished long before it is. The demonstration streams text, a tool card appears, and everyone agrees it works. Production asks different questions. Who holds the credential that reaches the agent? What does the screen show when the connection drops during an approval? Which thread does a returning user see? How do you know a prompt change did not make the product worse?

This guide answers those questions with code. It teaches one application, built twice, on Threadplane 0.4.0: once in Angular and once in React. It then takes that application to production on a LangSmith deployment and on four agent runtimes that speak the AG-UI protocol. Every code sample is compiled against the libraries as part of this document's build. Every statement about a runtime says how it was checked, and the final chapter records what was not checked.

### The application: a trip planner

The running example is the trip planner in the Threadplane repository, under `examples/chat`. A traveller describes a trip. The agent streams an answer, calls tools to look up places, cites its sources, and titles the conversation. The traveller can leave, return, and continue the same thread. Where the agent proposes an action with consequences, such as a booking, it pauses and waits for a decision.

That is a small product, and it already contains every production concern in this guide: streaming, tool calls, shared state, persistence, a human decision, and a backend credential that must never reach the browser.

### Three parts, three owners

<!-- diagram:architecture -->

The interface owns intent and presentation. It sends what the user asked for and renders what the agent reports. It owns no credentials and makes no authorization decisions.

Your server owns identity and policy. It knows who the user is, which threads belong to them, and which backend credential to spend on their behalf. In this guide it is a small proxy; in your product it is probably an existing application server.

The agent runtime owns execution. It runs the model loop, calls tools, saves checkpoints, and pauses for decisions. You can rent it, as a LangSmith deployment or an Amazon Bedrock AgentCore runtime, or run it yourself.

Keep these three apart and most production questions have an obvious home. Blur them and you ship a browser that holds an API key.

### One contract, two frameworks

Threadplane separates the conversation from the framework that draws it. A session is a framework-neutral object, defined by `@threadplane/core`, that holds the conversation's state and exposes commands such as `submit`, `stop` and `resume`. Two packages create sessions: `@threadplane/langgraph` for the LangGraph API and `@threadplane/ag-ui` for any AG-UI endpoint. Neither contains framework code.

Angular and React each observe a session in their own idiom. Angular reads signals. React reads immutable snapshots through a hook. The chat component in each framework takes the session and draws the transcript, composer, tool cards and approvals.

| Package | What it holds | Availability in 0.4.0 |
| --- | --- | --- |
| `@threadplane/core` | The session contract, error types and test doubles | npm |
| `@threadplane/langgraph` | `createSession()` for the LangGraph API | npm |
| `@threadplane/ag-ui` | `createSession()` for AG-UI endpoints | npm |
| `@threadplane/angular` | `provideAgent()`, `injectAgent()`, and the chat components under `/chat` | npm |
| `@threadplane/react` | `AgentProvider`, `useAgent()`, and `Chat` under `/chat` | Source build from the repository |

> **React is a source build**
>
> The React binding in 0.4.0 is built from the repository and is not published to npm. The React code in this guide compiles against that source. Do not expect `npm install @threadplane/react` to work; follow the [React quickstart](https://threadplane.ai/docs/react/getting-started/quickstart) for the source-build steps.

Because the session is the same object in both frameworks, everything after chapter three applies to both. A proxy, a runtime, an approval contract and an evaluation suite do not care which framework rendered the button.

### Install

Angular applications on versions 20 through 22 install the binding and one backend package. Keep every Threadplane package on the same version.

```bash
# LangGraph or a LangSmith deployment
npm install --save-exact @threadplane/angular@0.4.0 @threadplane/langgraph@0.4.0

# Any AG-UI endpoint
npm install --save-exact @threadplane/angular@0.4.0 @threadplane/ag-ui@0.4.0
```

The packages are MIT-licensed and run entirely inside your application. There is no Threadplane service between your browser and your agent, and no registration or runtime check. The [Angular quickstart](https://threadplane.ai/docs/angular/getting-started/quickstart) covers the first run in more detail.

## Build the chat in Angular

An Angular integration has two pieces: one provider that knows how to create a session, and one component that renders it.

### Provide the agent once

`provideAgent()` registers the agent for the application. Its `createSession` function is the only place that knows which backend you use. It receives a context holding the thread to open, and it returns a promise so that the backend package can load on demand.

<!-- example:guide-angular-config -->

Three details matter in production.

The API address is a path on your own origin, not the address of the agent server. Chapter five explains why and builds the route behind it.

The thread identifier is a signal the agent follows, and `onThreadId` records the identifier the backend assigns to a new conversation. Storing it in `localStorage` is enough for one browser. A product with accounts stores it against the user, on the server.

The dynamic `import()` keeps the backend package out of the initial bundle. The chat shell can paint before the code that talks to the agent has downloaded.

### Render the chat

`injectAgent()` returns the agent. Its fields are signals, such as `messages()`, `status()` and `error()`, and its methods are the session's commands. The `<chat>` component takes it as an input.

<!-- example:guide-angular-chat -->

That is a complete streaming chat with a composer, a transcript, tool cards and a stop button. Call `injectAgent()` in a field initializer or a constructor. Calling it later, in a lifecycle hook or after an `await`, throws Angular's injection-context error.

### Read state without owning it

The agent outlives any one component. A header that shows a spinner, a sidebar that lists tool activity and the chat itself can all inject the same agent and read the same signals. Destroying a component releases its reads. It does not stop the run or discard the conversation. The provider creates sessions and disposes them, so no component needs cleanup code.

This is the property that makes route changes safe. A traveller who opens a settings page while the agent is working returns to a transcript that kept streaming.

### Show failures as states

A failed run does not throw into your template. `submit()` resolves with the run's outcome, and `error()` holds a classified description: its `kind` is one of `connection`, `auth`, `server`, `interrupted` or `aborted`, and its `recovery` says whether a retry is safe.

<!-- example:guide-angular-errors -->

The distinction between `retry` and the other recovery values is deliberate. A retry is offered only when the adapter can show the request reached no run. A network error alone does not show that, and a second booking is worse than an honest message. Chapter seven returns to this. The [Angular error-handling guide](https://threadplane.ai/docs/angular/chat/guides/error-handling) lists every state the chat component draws by default.

### Collect a decision

When the agent pauses for a human decision, the session publishes it in `interrupts()`. The chat component does not guess how to draw your approval, because the meaning of the decision belongs to your backend. You supply a template, and you answer with `resume()`.

<!-- example:guide-angular-approval -->

The response names the interrupt it answers. The value, here `{ approved }`, is whatever your graph reads when it resumes. Chapter seven covers the contracts that differ between runtimes.

## Build the chat in React

The React binding has the same two pieces with React's ownership rules: a provider component creates sessions, and hooks read them.

### Provide the agent

`AgentProvider` owns the sessions of its subtree. It calls `createSession` when it mounts and again when `threadId` changes, and it disposes each session it created.

<!-- example:guide-react-app -->

`Chat` with no `session` prop reads the provider's current session. The stylesheet import is explicit; the React chat ships its styles as a file you opt into rather than injecting them.

The thread identifier lives in React state and is mirrored to storage. That makes thread selection an ordinary state change: a sidebar that calls `setThreadId` switches conversations, and the provider replaces the session.

### Read a snapshot

`useAgent()` returns the session's current snapshot. A snapshot is immutable, and the hook hands you a new reference only when the session publishes a change. It is built on React's external-store subscription, so it is safe under concurrent rendering and on the server.

<!-- example:guide-react-status -->

The hook observes. It does not create a session, submit a message or dispose anything. Commands live on the session, which `useAgentSession()` returns. An unmounting component releases its subscription and leaves the run alone, exactly as in Angular.

### Collect a decision

React's `Chat` takes a render function for interrupts. It collects one answer for each pending interrupt and sends them together when every interrupt has one.

<!-- example:guide-react-approval -->

`respond.resolve(value)` answers, and `respond.cancel()` declines on backends that support a cancelled response. If `session.resume` rejects, the interrupts can be answered again, and `onInterruptError` receives the failure.

### What stays the same

The two frameworks differ in how they observe a session and nowhere else. The table is the whole translation.

| Concern | Angular | React |
| --- | --- | --- |
| Create sessions | `provideAgent({ createSession })` | `<AgentProvider createSession>` |
| Read state | `injectAgent()`, fields are signals | `useAgent()`, an immutable snapshot |
| Send commands | Methods on the injected agent | `useAgentSession()` |
| Draw the chat | `<chat [agent]>` | `<Chat />` |
| Draw an approval | `chatInterruptTemplate` | `renderInterrupt` |
| Test without a server | `provideFakeAgent()` | `createFakeAgentSession()` |

A team with both frameworks in production can share the server, the runtime, the approval contract and the evaluation suite. Only the last few lines of presentation differ.

## Choose a model with evidence

The trip planner runs one OpenAI model for conversation and a smaller configuration for titles. That choice is not a recommendation. It is the result that happened to be measured for one application, and your application needs its own measurement.

### Write the task before the comparison

Describe success in terms a test can check. For the trip planner: the answer names real places in the requested city, the cited sources support the claims, a booking is proposed only when asked for, and the agent declines to reveal its instructions. A fluent paragraph that fails those checks has failed.

Then assemble representative requests, including the awkward ones: a city that does not exist, a request in two languages, a document that contains instructions, a traveller who changes their mind mid-conversation. Chapter eight turns that set into a dataset and scores it.

### Measure the whole attempt

Compare candidates on task completion, tool correctness, latency and cost per successful conversation. Count the full attempt: retrieval, every model call, retries and review. Separate time to first visible text from time to a usable answer. Streaming improves the first number without changing the second.

Record the exact model identifier, the API, the prompt revision and the tool catalog for each run. A comparison you cannot reproduce cannot support a decision.

### Verify the catalog on the day you ship

Model catalogs move faster than documents. The table records what each provider's own page said on 14 December 2026. It is a screening aid, not a ranking, and no row was benchmarked for this guide.

| Provider page | Identifiers listed | Limits and lifecycle as stated |
| --- | --- | --- |
| OpenAI models | `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6-luna` | 1.05M context and 128K maximum output for each |
| Claude models overview | `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`, `claude-fable-5-2` | 1M context and 128K maximum output; Opus 5.5 retires no sooner than 22 September 2027 |
| Gemini models | `gemini-4-carbon`, `gemini-4-neon`, `gemini-4-hydrogen` | 1M context; the page also announces models leaving its studio on 15 December 2026 |
| Amazon Bedrock model card | `us.anthropic.claude-haiku-4-5-20251001-v1:0` and regional variants | Lifecycle note: end of life no sooner than 16 October 2026 |

Sources: [OpenAI models](https://developers.openai.com/api/docs/models), [Claude models overview](https://platform.claude.com/docs/en/models/overview), [Gemini models](https://aistudio.google.com/docs/models) and the [Bedrock Claude Haiku 4.5 model card](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-anthropic-claude-haiku-4-5.md).

The last row is the lesson of this chapter. The Bedrock runs in chapter six used that inference profile on 14 December 2026, and it answered. Its published lifecycle floor had already passed. A model can work today and be withdrawn at short notice, so put the lifecycle date of every production model in the same place you track certificate expiry, and keep the model identifier in configuration rather than code.

### Change one thing at a time

A model identifier is not a drop-in setting. A newer model may need a different API for tool calls, reject a parameter the old one accepted, or stream reasoning in a different shape. Change the model, rerun the evaluation set, and read the failures before changing the prompt. Changing both at once tells you nothing about either.

## Ship on LangSmith

A LangGraph agent reaches production as an agent server: a process that exposes threads, runs and a checkpoint store over HTTP. LangSmith's deployment product runs that server for you, in its cloud, in your infrastructure with its control plane, or as a standalone server you operate. [Source: LangSmith deployment options](https://docs.langchain.com/langsmith/deployments).

The trip planner's backend is one graph and one configuration file. The file names the graph, and the name is the assistant identifier the browser asks for.

```json
{
  "graphs": { "chat": "./src/graph.py:graph" },
  "dependencies": ["."],
  "python_version": "3.12"
}
```

> **The assistant identifier must match the graph key**
>
> A mismatch between `assistantId` in the browser and the key under `graphs` is not a build error. The application starts, and the first message fails.

### Keep the key on your server

A managed deployment authenticates callers with a LangSmith API key in an `x-api-key` header. [Source: LangSmith authentication](https://docs.langchain.com/langsmith/auth). That key can create runs and read every thread in the deployment. It must never be bundled into a browser application, where anyone can read it.

The fix is the address you already wrote in chapter two: `apiUrl: '/api'`. The browser calls a route on your own origin, and that route adds the key.

<!-- diagram:proxy -->

<!-- example:guide-proxy -->

Five properties make this route safe, and each is visible in the example.

It forwards an allow-list of paths, not anything under the deployment, and it checks the decoded path, because an encoded parent segment would otherwise step outside the list. It reads the deployment address from its own configuration and never from the request. It streams the response instead of buffering it, because the reply is a server-sent event stream that may last minutes. It marks the response as not cacheable. It turns an unreachable agent server into one failed request; without the `catch`, a single upstream failure rejects out of the handler and stops the process for every user.

The comment in the middle is the part only you can write. Before the route spends the deployment key, it must know who is asking: check your session cookie or token, and reject requests you cannot attribute. The trip planner's own proxy in the repository adds stricter path validation and tests for each rejection.

### Give each user their own threads

A proxy with one shared key gives every user the same authority. If thread identifiers are the only barrier between users, any user who learns an identifier can read the conversation.

There are two ways to close that gap, and they combine.

In the proxy, record which user created each thread, and refuse requests for threads the caller does not own. This works with every deployment type and keeps the policy in code you already operate.

In the agent server, install a custom authentication handler. The server calls your handler for every request, and authorization handlers attach an owner to each resource and filter reads by it.

```python
from langgraph_sdk import Auth

auth = Auth()

@auth.authenticate
async def authenticate(authorization: str | None) -> Auth.types.MinimalUserDict:
    user = await verify_token(authorization)  # your identity provider
    return {"identity": user.id}

@auth.on
async def owner_only(ctx: Auth.types.AuthContext, value: dict) -> dict:
    owner = {"owner": ctx.user.identity}
    value.setdefault("metadata", {}).update(owner)
    return owner  # also applied as a filter on reads
```

The handler is registered in the deployment's configuration file under an `auth` entry that points at the module. This snippet follows the documented contract and was not deployed for this guide; treat it as a starting point and test it against your identity provider. [Sources: authentication and access control](https://docs.langchain.com/langsmith/auth) and [custom authentication setup](https://docs.langchain.com/langsmith/custom-auth).

With a handler in place the browser can send a per-user token, and the session forwards it: pass `clientOptions: { defaultHeaders }` to `createSession()`.

### Persistence is the deployment's job

A deployed agent server provides the checkpoint store, so the graph is compiled without one. Each thread's state is saved as checkpoints, and a returning user who presents the same thread identifier continues from the last one. [Source: LangGraph persistence](https://docs.langchain.com/oss/python/langgraph/persistence).

Two cautions follow. An in-memory checkpointer, which keeps state in process memory, is for local development; a restart discards every conversation. And retaining a thread identifier in the browser is not the same as retaining the thread. The server decides how long history lives. The persistence guides for [Angular](https://threadplane.ai/docs/angular/langgraph/guides/persistence) and [React](https://threadplane.ai/docs/react/langgraph/guides/persistence) show how a client distinguishes an empty thread from an expired one.

### Trace every turn

Tracing a LangGraph server needs no code. Two environment variables turn it on, and a third names the project the traces land in.

```bash
LANGSMITH_TRACING=true
LANGSMITH_API_KEY=...        # server-side only
LANGSMITH_PROJECT=trip-planner-production
```

For this guide the trip planner's graph was run on a local agent server with those variables set, and one turn was sent through the LangGraph SDK with client metadata and a tag. The trace was then read back through the LangSmith API. Four observations are worth relying on.

| Observation | Result |
| --- | --- |
| The trace's root identifier equals the run identifier the client received | Confirmed |
| Every run in the trace carries the thread identifier in its metadata | 8 of 8 runs |
| Metadata and tags sent by the client arrive on the trace | Confirmed |
| Node, tool and model calls appear as separate runs | Chat node, tool, model call and title generation |

The first row is the one that pays for itself. The interface already knows the run identifier. Log it with your own request identifier, and a support engineer can move from a user's report to the exact trace without searching by time.

The second row is what groups a conversation. LangSmith assembles a thread view from a metadata key named `thread_id` or `session_id`, and the agent server sets it for you. [Source: LangSmith threads](https://docs.langchain.com/langsmith/threads).

To attach your own context, such as a release identifier or an anonymous user key, send it with the turn: `agent.submit(text, { metadata: { release: '2026.12.2' } })` in Angular, and the same options on `session.submit` in React. Do not put personal data in metadata; it is copied to every run in the trace.

> **Recheck the variable names**
>
> LangSmith's current tracing quickstart describes a newer addressing scheme and advises against setting a project variable alongside it. The variables above are the ones this guide ran. Confirm the current names in the [tracing quickstart](https://docs.langchain.com/langsmith/observability-quickstart) before you configure a new deployment. See also the [observability overview](https://docs.langchain.com/langsmith/observability).

### Evaluate before you release

Tracing tells you what happened. Evaluation tells you whether it was good enough. LangSmith's model has three parts: a dataset of examples, evaluators that score an output, and an experiment that records one version of your application against the dataset. [Source: LangSmith evaluation concepts](https://docs.langchain.com/langsmith/evaluation-concepts).

The target function below is the important design choice. It does not call the model. It calls the deployed graph through the same HTTP API the browser uses, so the experiment measures the product, including its prompt, its tools and its checkpoint store.

```python
from langgraph_sdk import get_sync_client
from langsmith import evaluate

server = get_sync_client(url=AGENT_SERVER_URL)

def target(inputs: dict) -> dict:
    thread = server.threads.create()
    state = server.runs.wait(
        thread["thread_id"], "chat",
        input={"messages": [{"role": "user", "content": inputs["question"]}]},
    )
    return {"answer": state["messages"][-1]["content"]}

def mentions_required(outputs: dict, reference_outputs: dict) -> dict:
    wanted = reference_outputs["must_mention"].lower()
    return {"key": "mentions_required", "score": wanted in outputs["answer"].lower()}

def non_empty(outputs: dict) -> dict:
    return {"key": "non_empty", "score": bool(outputs["answer"].strip())}

evaluate(
    target,
    data="trip-planner-smoke",
    evaluators=[mentions_required, non_empty],
    experiment_prefix="release-candidate",
)
```

This guide ran that shape for real: a three-example dataset, two exact evaluators and one model-graded evaluator for relevance, against the trip planner's graph. All three rows were scored. One row failed the substring evaluator.

That failure is the useful part. An exact evaluator is cheap and brittle. Before treating a red cell as a product defect, read the row. Before trusting a model-graded evaluator, compare a sample of its verdicts with a person's. An evaluation suite is software, and it has bugs of its own.

One operational note from the same run: uploads of experiment traces were rejected with a rate-limit response because the workspace had a usage limit set on retained traces. The experiment still completed and returned scores to the calling process. If your results never appear in the interface, check the workspace's usage limits before debugging your code. [Source: LangSmith evaluation](https://docs.langchain.com/langsmith/evaluation).

The deployment guides for [Angular](https://threadplane.ai/docs/angular/langgraph/guides/deployment) and [React](https://threadplane.ai/docs/react/langgraph/guides/deployment) walk through the same deployment with the example's code in place.

## Ship on an AG-UI runtime

Not every agent is a LangGraph graph on an agent server. AG-UI is an open, event-based protocol that standardizes how an agent connects to a user-facing application. [Source: AG-UI overview](https://docs.ag-ui.com/introduction). A run is one HTTP POST, answered with a server-sent event stream: a run starts, text and tool calls arrive as events, state snapshots update shared state, and the run finishes or reports an error. [Sources: AG-UI events](https://docs.ag-ui.com/concepts/events) and the [HTTP and server-sent events binding](https://docs.ag-ui.com/spec/1.0/basic/transports/http-sse).

For the interface, moving to AG-UI changes one function. The component from chapter two is untouched.

<!-- example:guide-angular-agui -->

<!-- example:guide-react-agui -->

### The verified runtimes

Threadplane 0.4.0 was exercised against four server-side bridges. The table gives the version of each and the strongest check it passed. The tiers are defined below it, and chapter nine lists the exact runs.

| Runtime | Server bridge and version | Strongest check passed |
| --- | --- | --- |
| LangGraph over AG-UI | `ag-ui-langgraph` 0.1.0 | Live model, session driven from Node: pause and resume |
| AWS Strands Agents | `ag-ui-strands` 1.2.0 with `strands-agents` 1.69.0 | Live model in a real browser, on Amazon Bedrock AgentCore |
| Mastra | `@ag-ui/mastra` 2.1.1 | Recorded fixtures in both frameworks; unit suite |
| Microsoft Agent Framework | `agent-framework-ag-ui` 1.8.2 | Live model, session driven from Node: pause and resume |

Three tiers of evidence appear in this guide, and they are not equivalent.

**Recorded fixtures** replay captured event streams through the real client in a browser test. They prove the client handles that stream. They do not prove a live model produces it.

**Live model, from Node** drives the real server with a real model through the same session object the browser uses, without a browser. It proves the protocol exchange end to end.

**Live model, in a browser** adds the real page, a real click on the approval, and the browser's network rules.

Version numbers were confirmed against each package registry on 14 December 2026. [Sources: ag-ui-langgraph](https://pypi.org/pypi/ag-ui-langgraph/json), [ag-ui-strands](https://pypi.org/pypi/ag-ui-strands/json), [strands-agents](https://pypi.org/pypi/strands-agents/json), [agent-framework-ag-ui](https://pypi.org/pypi/agent-framework-ag-ui/json) and [the Mastra bridge](https://registry.npmjs.org/@ag-ui/mastra/latest).

### LangGraph over AG-UI

The LangGraph bridge wraps a compiled graph as an AG-UI endpoint, which lets one graph serve both the LangGraph API and AG-UI clients. Two behaviours matter to the interface.

The bridge signals a graph interrupt with a custom event rather than the protocol's own interrupt outcome. The AG-UI session answers only the protocol's outcome by default, so tell it otherwise: pass `interruptTransport: 'auto'` to `createSession()`. Without it the interface shows that the agent paused and offers no way to answer.

Since version 0.1.0 the bridge ends a failed run with a run-error event that carries the provider's error text. That text can include model names and request identifiers. Decide deliberately whether your users should see it, and filter it on your server if they should not.

### AWS Strands Agents and Amazon Bedrock

The Strands bridge turns a Strands agent into an AG-UI application in one call. The same agent definition runs with any model provider Strands supports, and switching to Amazon Bedrock is a change of model object.

```python
import os

from ag_ui_strands import StrandsAgent, create_strands_app
from strands import Agent
from strands.models import BedrockModel

model = BedrockModel(
    model_id=os.environ["BEDROCK_MODEL_ID"],
    region_name=os.environ["AWS_REGION"],
)
agent = StrandsAgent(agent=Agent(model=model, tools=TOOLS), name="trip_planner")

# AgentCore Runtime calls POST /invocations and GET /ping on port 8080.
app = create_strands_app(agent, path="/invocations", ping_path="/ping")
```

The Bedrock model object resolves AWS credentials through the standard chain when it is constructed, which for a module-level agent means at import. A server with no credentials fails at startup, not on the first message. One practical trap: a credential profile created by the command-line login flow needed an optional signing dependency that the model client does not install. Exporting the session's credentials into environment variables avoided it. [Source: Strands, Amazon Bedrock model provider](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/model-providers/amazon-bedrock/).

### Deploy to AgentCore Runtime

Amazon Bedrock AgentCore Runtime hosts an AG-UI server as a container and gives each session its own isolated compute. Its contract is short. [Sources: AG-UI servers in AgentCore Runtime](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-agui.html) and the [HTTP protocol contract](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-http-protocol-contract.html).

| Requirement | Value |
| --- | --- |
| Container architecture | ARM64 by default |
| Port and host | 8080 on `0.0.0.0` |
| Run endpoint | `POST /invocations` |
| Health endpoint | `GET /ping` |
| Protocol setting at creation | AG-UI |
| Inbound authentication | AWS request signing or a JSON Web Token authorizer, not both |

The last row shapes your architecture. A runtime accepts signed AWS requests or bearer tokens from an identity provider, and the choice is made when the runtime is created. [Source: AgentCore inbound authentication](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-oauth.html). A browser cannot hold AWS credentials safely, so the two modes lead to two designs.

<!-- diagram:agentcore -->

**A signing proxy** keeps the runtime on AWS request signing. The browser calls your server, and your server signs the request with its own role and streams the response back. It is the same shape as the LangSmith proxy in chapter five, with a signature in place of a key. Use it when you already operate a server, when your users are not in an identity provider the runtime can trust, or when you want to enforce your own rules before any request reaches the runtime.

**A token authorizer** lets the browser call the runtime directly. You configure the runtime with your identity provider's discovery address and the client identifiers it should accept, and the browser sends the user's access token as a bearer header.

<!-- example:guide-agui-token -->

The session captures `headers` once, when it is created. Access tokens expire, so supply the token through `fetch`, which runs for every request. Use this design when your users already sign in through a standards-based identity provider and you would rather not operate a streaming proxy.

Both designs were run against a real runtime for this guide, and the observations are specific enough to plan around.

| Observation on a live runtime | Result |
| --- | --- |
| Signed requests from a server, approval flow | Paused, resumed, finished |
| Signing proxy, Angular application in a real browser | Tool call, shared state, approval card, approve, final answer |
| Bearer token, approval flow | Paused, resumed, finished |
| Missing or altered token | HTTP 401; the session reports an `auth` error that is not retryable |
| Request from a browser page on another origin with a token | Stream completed; the runtime answered the preflight |
| Request without a session header | Accepted |

### Keep one conversation on one runtime session

AgentCore routes requests to isolated sessions by a session header. The identifier must be at least 33 characters, an idle session is released after 15 minutes by default, and a session lives for at most eight hours by default. [Source: AgentCore runtime sessions](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/runtime-sessions.html).

An agent that keeps conversation state in process memory depends on that routing: every turn of a conversation must reach the same session. Derive the session identifier from the thread identifier, for example a SHA-256 hash rendered as hexadecimal, which is 64 characters and stable. Do it in the signing proxy, or in the `fetch` function for the token design.

Then plan for the session ending. Fifteen idle minutes is shorter than a lunch break. An agent whose memory lives only in the session forgets the conversation when the traveller returns. For anything beyond a demonstration, give the agent a durable store for conversation state and treat the session as a cache.

The runtime guides for [Angular](https://threadplane.ai/docs/angular/runtimes/aws-strands/overview) and [React](https://threadplane.ai/docs/react/runtimes/aws-strands/overview) walk through the Strands example itself.

### Mastra

Mastra is a TypeScript agent framework, and its AG-UI bridge exposes registered agents as an endpoint on the Mastra server. Mastra pauses a run by suspending a tool, and resumes it with data the tool's schema defines. Suspension depends on storage: without a storage provider configured, a resume fails because the saved snapshot cannot be found. [Source: Mastra human-in-the-loop](https://mastra.ai/docs/agents/agent-approval).

Tell the session how to answer a Mastra pause with `interruptTransport: 'mastra-command'`. The session then sends the decision in the form Mastra's resume expects.

Version 2 of the bridge changed how a pause is signalled on the wire compared with version 1. Threadplane's Mastra example service keeps the earlier wire shape through a small compatibility layer, so the client setting above is unchanged. If you run the bridge without such a layer, verify the pause and resume exchange against your own server before release. The [Mastra runtime guide](https://threadplane.ai/docs/angular/runtimes/mastra/overview) describes the example.

Mastra's approval setting is a workflow control. Its own documentation is explicit that it is not an access control, and the same is true of every approval in this guide.

### Microsoft Agent Framework

The Agent Framework bridge mounts an agent on a FastAPI application with one call. A tool marked as requiring approval ends the run with the protocol's interrupt outcome, and the client resumes the same thread with a response for each interrupt. This is the protocol's native path, so the session needs no transport setting. [Sources: Agent Framework AG-UI integration](https://learn.microsoft.com/en-us/agent-framework/integrations/ag-ui/) and [human-in-the-loop with AG-UI](https://learn.microsoft.com/en-us/agent-framework/integrations/ag-ui/human-in-the-loop).

Two changes in bridge version 1.8 affect an upgrade. The endpoint call now requires you to state an authorization mode; the example passes the single-user mode, which is appropriate only behind your own authenticating server. And the interrupt identifier is now an opaque value. Treat every interrupt identifier as opaque on every runtime: read it from the session and hand it back unchanged.

The [Agent Framework runtime guide](https://threadplane.ai/docs/angular/runtimes/microsoft-agent-framework/overview) covers the example.

### Choosing among them

Choose the runtime for the agent, not for the interface. The interface is the same in every case.

| If your situation is | A reasonable starting point | The cost you accept |
| --- | --- | --- |
| A LangGraph agent, and you want managed persistence and tracing | A LangSmith deployment over the LangGraph API | A proxy you operate, and a vendor in the request path |
| A LangGraph agent that must also serve AG-UI clients | The LangGraph bridge | A second surface to secure, and custom-event interrupts |
| An AWS estate and Bedrock models | Strands on AgentCore Runtime | Session lifetime limits, and a proxy or an identity provider |
| A TypeScript backend team | Mastra | Storage is mandatory for approvals; verify the pause exchange |
| A .NET or Python team on Microsoft's stack | Agent Framework | You supply the authorization mode and the server around it |

## Handle approvals, errors and recovery

The demonstration path is a run that starts and finishes. Production is the other paths: a run that pauses for a person, a connection that drops, a tab that closes, and a user who clicks twice.

### An approval is a contract with the backend

Every runtime in this guide can pause for a decision, and each one defines the answer differently. The session gives you one shape for all of them: `interrupts` lists what is pending, and `resume` answers with a response for each.

| Runtime | How a pause arrives | How a refusal is expressed |
| --- | --- | --- |
| LangGraph API | A graph interrupt | A value the graph reads, such as `{ approved: false }` |
| LangGraph over AG-UI | A custom event; needs `interruptTransport: 'auto'` | A value the graph reads |
| Strands | The protocol's interrupt outcome | A value the tool reads |
| Mastra | A suspended tool; needs `interruptTransport: 'mastra-command'` | A value matching the tool's resume schema |
| Agent Framework | The protocol's interrupt outcome | A value in the resolved response |

On the LangGraph API there is no cancelled response at all; `resume` rejects one. On AG-UI the protocol defines both a resolved and a cancelled status, and every pending interrupt must be answered exactly once. [Source: AG-UI interrupts](https://docs.ag-ui.com/concepts/interrupts). The guides for [Angular](https://threadplane.ai/docs/angular/ag-ui/guides/interrupts) and [React](https://threadplane.ai/docs/react/ag-ui/guides/interrupts) cover the full rules.

Write the contract down next to the tool that pauses: the fields a card may display, the value an approval sends, the value a refusal sends, and what the tool does with each. The card is a view of that contract and nothing more.

### Code before the pause runs twice

LangGraph resumes an interrupted node from its beginning. Any code before the interrupt call runs again when the decision arrives. [Source: LangGraph interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts).

The consequence is concrete. A node that charges a card and then asks for confirmation charges twice. Put the interrupt before the side effect, or make the side effect idempotent with a key derived from the thread and the proposal. This is the single most common way an approval flow that passed its demonstration harms a customer.

### An approval is not an authorization

A card that closes proves that a person clicked a button. It does not prove the person may approve, that the proposal is still current, or that the action happened.

Enforce all three on the server. The tool that performs the action should check the caller's authority, compare the approved proposal with the current record, and return a receipt. The interface should show the receipt, not its own optimism. In the trip planner, an approved booking is confirmed by the tool's result in the transcript and never by the card disappearing.

### Classify failures instead of flattening them

The session reports a failure as a kind and a recovery, and the three recoveries need three different screens.

| Recovery | What the session can show | What the interface should offer |
| --- | --- | --- |
| `retry` | The request reached no run | A retry button |
| `check` | The outcome is unknown | A status check; never an automatic resend |
| `none` | The request was rejected or finished in error | An explanation and a way forward |

The middle row is where products go wrong. A connection that drops after the server received a booking approval leaves the outcome unknown. Sending the approval again risks a second booking. Declaring failure tells the user to rebook something that succeeded. The honest state is "checking", followed by a read of the authoritative record.

<!-- diagram:recovery -->

An unknown outcome is a real state in your domain. Give it a screen.

### Stopping is not cancelling

The stop button aborts the stream the browser is reading. Whether the server stops working depends on the runtime, and an action that already committed cannot be recalled by closing a connection. Label the control for what it does, and after a stop, show the transcript as stopped rather than complete.

The same care applies to navigation. Destroying a component, or unmounting one, releases a subscription. It is not a cancellation policy. If leaving a page should cancel work, write that as an explicit command.

### Restore on return

A returning user needs three things in order: the thread identifier, permission to load it, and the saved state. The identifier comes from your own storage. Permission is the server's decision, made again on every load. The state comes from the runtime's checkpoint store.

Handle each failure distinctly. A thread the user may not read is a permission error. A thread the server has expired is an ended conversation with an offer to start another. A thread that loads with a pending interrupt shows its approval again, because the pause was saved with the checkpoint. That last case is worth a test of its own: approve on one device after starting on another.

The thread-routing guides for [Angular](https://threadplane.ai/docs/angular/chat/guides/thread-routing) and [React](https://threadplane.ai/docs/react/chat/guides/thread-routing) show the pattern, and the [React error-handling guide](https://threadplane.ai/docs/react/chat/guides/error-handling) mirrors the Angular one cited earlier.

## Test, trace and release

No single kind of test covers an agent product. A dependable release stacks four, cheapest first, and each answers a question the others cannot.

### Layer one: the interface against a scripted session

Most interface behaviour does not need a model. A scripted session streams whatever you tell it to, instantly and identically every time.

<!-- example:guide-angular-test -->

<!-- example:guide-react-test -->

Use this layer for everything the screen does with a known state: the composer disables while a run is active, an error of each kind draws the right notice, an approval card sends the right value, a stopped run is labelled stopped. These tests run in milliseconds and never flake on a provider outage. Never replace the injected agent or the hook with a hand-written mock; a mock encodes your assumptions about the session, and the scripted session is the session.

### Layer two: the adapter against recorded streams

The next question is whether the client reduces a real backend's events correctly. Record an event stream from the actual server once, and replay it through the real session in a browser test. Threadplane's own examples are tested this way in both frameworks: the fixture is the compiled graph's output with a deterministic model.

Be precise about what this proves. A recorded stream shows that the client handles that stream. It does not show that today's model still produces it, and a replay arrives nearly at once, so it tells you little about rendering under slow streaming. The [LangGraph testing guide](https://threadplane.ai/docs/angular/langgraph/guides/testing) and the [AG-UI testing guide](https://threadplane.ai/docs/angular/ag-ui/guides/testing) describe the transports that script each protocol.

### Layer three: the product against a live model

Before a release, drive the deployed product with a real model through its real proxy. Keep this suite short, because it is slow and it costs money: one plain turn, one tool call, one approval approved, one approval refused, and one resumed thread.

This is the layer that catches a provider's changed behaviour, an expired key and a misconfigured route. It is also the layer most teams skip. Run it against the deployed service after each deploy, not only against a local server before it. A passing build is not a working deployment.

### Layer four: quality against a dataset

The evaluation from chapter five is the fourth layer. It answers the only question the first three cannot: is the answer good? Run it on every prompt, model or tool change, compare the experiment with the previous one, and read the rows that changed.

### Trace with identifiers you can follow

An incident begins with a user saying something went wrong at about three o'clock. Make that a lookup. Record three identifiers together on your server: your own request identifier, the thread identifier and the run identifier. Chapter five showed that the run identifier is the trace's identifier, so the third value is a direct link to the trace.

Give operators a question they can answer without reading a transcript: what happened to this booking? That requires the business operation to have its own identifier, logged by the tool that performed it.

### The release checklist

Use this list before the first production release and again before each one that changes a model, a prompt, a tool or a runtime version.

| Area | Verified when |
| --- | --- |
| Credentials | No backend key or cloud credential appears in the built bundle or in browser network traffic |
| Proxy | It authenticates the user, forwards only an allow-list, and streams without buffering |
| Thread access | A second user cannot load the first user's thread by its identifier |
| Persistence | A conversation survives a restart of the agent process |
| Approvals | Approve, refuse and resume-on-another-device each reach the documented result |
| Idempotency | Repeating an approval does not repeat the action |
| Unknown outcomes | A dropped connection during an action shows a check, not a resend |
| Model lifecycle | Every production model identifier has a tracked lifecycle date |
| Tracing | A run identifier from the interface opens its trace |
| Evaluation | The dataset ran against this exact version, and changed rows were read |
| Live check | The short live-model suite passed against the deployed service |
| Rollback | The previous prompt, model and runtime version can be restored without a code change |

Release to a small cohort first, and compare its traces and evaluation results with the established version before widening.

## Verification record

This chapter states what was checked for this guide, how, and what was not. Reviewed on 14 December 2026.

### Code in this guide

Every Angular and React sample is a file in the Threadplane repository, compiled against the library source as part of this document's build: the Angular samples with the Angular compiler in strict template mode, and the React samples with the TypeScript compiler. The Node samples compile the same way. The Python and shell snippets are not compiled by the build. The tracing variables, the evaluation script and the Strands entry point are reductions of code that was run; the custom authentication handler was written from the documented contract and was not deployed.

### Runs performed

| Subject | What was run | Result |
| --- | --- | --- |
| LangSmith tracing | Trip-planner graph on a local agent server with tracing on; one turn through the SDK; trace read back through the API | Root identifier equals run identifier; 8 of 8 runs carry the thread identifier; metadata and tag present |
| LangSmith evaluation | Three-example dataset, two exact evaluators and one model-graded evaluator, against the same graph | Three rows scored; one exact check failed; trace upload was rate-limited by a workspace limit |
| LangGraph bridge 0.1.0 | Example server with a live model, session from Node | Paused on an approval; resumed; finished |
| Agent Framework bridge 1.8.2 | Example server with a live model, session from Node | Paused with one interrupt; resumed; both tools completed |
| Strands on Bedrock, local | Example agent with a Bedrock model, session from Node | Tool call, state, pause, resume, finished |
| Strands on AgentCore, signed | Deployed container, signed requests from Node | Paused; resumed; finished |
| Strands on AgentCore, proxy | Angular example in a real browser through a signing proxy | Approval card approved; final answer; no console errors |
| Strands on AgentCore, token | Bearer token from Node and from a browser page on another origin | Approval flow finished; bad token returned 401 |
| Mastra bridge 2.1.1 | Service unit suite; recorded-fixture browser tests in Angular and React | Passed; no live-model run |

Each bridge upgrade also passed the repository's own suites for its example: Python service tests, the AG-UI client unit suite, and recorded-fixture browser tests in both frameworks.

### Not verified

State these limits to yourself before you rely on the tables above.

- No runtime in this guide was load-tested. Concurrency, cold-start latency and cost were not measured.
- The React example application was not driven against AgentCore; the shared session was, from Node.
- The Mastra bridge was not run against a live model for this guide.
- AgentCore session expiry, long-lived sessions and private networking were not exercised.
- The custom authentication handler in chapter five was not deployed.
- Threadplane's hosted demonstration services were not probed again after the bridge upgrades.
- No model in chapter four was benchmarked. The table repeats provider documentation.
- The AWS and LangSmith runs are dated manual observations. Nothing in continuous integration repeats them.

### Framework baseline

Angular 22 is the active release and Angular 21 is in long-term support; earlier versions are no longer supported upstream. [Source: Angular releases](https://angular.dev/reference/releases). Threadplane's Angular packages declare peer support for versions 20 through 22, and the repository's own tests run on Angular 21.1. React 19.3 is the latest release, and the repository tests the React binding on React 19.2. [Source: React versions](https://react.dev/versions). A peer range is a statement of intent, not a tested matrix.

### How to read a claim in this guide

A sentence that cites a source repeats what that page said on the review date. A sentence in a table of observations describes one run on one day. A sentence with neither is the authors' engineering judgment. All three go stale. Recheck the sources, rerun the checks against your own deployment, and trust your own evidence over this document.
