# Strands on Amazon Bedrock and AgentCore Runtime: example, browser access, docs

## Intent

A developer whose agent runs on AWS should be able to put a Threadplane chat UI in front of it and know exactly what that takes. Today the Strands example runs only on OpenAI, nothing in the repo exercises Bedrock or AgentCore, and the docs say no AWS credentials are involved. The 0.4.0 production guide will cite this work, so every claim in it has to be something we ran.

## Goals

- The Strands example runs on a Bedrock model by configuration, with OpenAI still the default.
- The same agent deploys to AgentCore Runtime under its AG-UI protocol, with no protocol code of our own.
- Both ways a browser can reach a deployed runtime are implemented, tested against a real runtime, and documented: a same-origin signing proxy, and the runtime's JWT authorizer.
- One public docs page, written for any AWS account and any identity provider.
- A README in the example for contributors.

## Non-goals

- No always-on AWS deployment and no CI job that calls AWS. Live verification is manual and recorded in the PR.
- No React docs page in this change; the React docs tree is being edited elsewhere.
- No change to `libs/ag-ui`, unless a test proves a defect.
- No hosted-demo wiring (`scripts/ag-ui-proxy.ts`, Vercel, Railway).

## Anti-goals

- Docs that describe our account, region restrictions, resource names or profiles. Anything account-specific stays in the PR description.
- A documented path we did not run.
- A browser example that holds AWS credentials.

## Constraints

- Docs prose: no contractions (CI gate), Brian's voice checklist, no emoji, no fabricated anecdotes, no competitor names.
- Fixture-replay suites must be unaffected: the default provider stays OpenAI.
- The deployment generator copies the example into `deployments/ag-ui-dev/deps`, so it is regenerated in the same change.
- Never commit `scripts/react-parity/baseline.json` or `apps/website/content/api`.

## Approaches

**Where the signing proxy lives**

1. *A small standalone proxy in the example* (picked). One dependency-light Node module beside the example, unit-tested, embedded in the docs page from source. It is generic, runs anywhere Node runs, and the docs show the real file. Cost: one more piece in the example.
2. *Extend the production demo proxy.* Makes the hosted demo runnable on AgentCore, but ties the lesson to our infrastructure and needs standing AWS credentials and cost.
3. *A snippet in the docs only.* Cheapest, but untested code in public docs.

**How the JWT path is tested**

A temporary Cognito user pool and app client stand in for "your identity provider". The docs describe the requirement in provider-neutral terms (an OIDC discovery URL and allowed audiences or clients) and name Cognito only as one option. The pool is deleted after verification.

## Design

**Example (`cockpit/runtimes/aws-strands/python`)**

- `STRANDS_MODEL_PROVIDER` selects `openai` (default) or `bedrock`; `BEDROCK_MODEL_ID` and `AWS_REGION` configure Bedrock. Done.
- `src/agentcore.py` serves `POST /invocations` and `GET /ping` through `create_strands_app`. Done.
- `Dockerfile.agentcore` builds the ARM64 image. Done.
- Tests for the provider switch and the routes. Done.

**Signing proxy (`cockpit/runtimes/aws-strands/agentcore-proxy/`)**

- A Node HTTP handler: accepts the AG-UI `POST` from the browser on a same-origin path, signs it with SigV4 for the `bedrock-agentcore` service using the server's own AWS credential chain, forwards it to the runtime's invocation URL, and streams the response back unbuffered.
- It sets the runtime session header from the AG-UI `threadId`, padded or hashed to meet the header's minimum length, so one conversation stays on one runtime session.
- It enforces an origin allowlist and a body size cap, forwards only the headers it needs, and passes an abort through when the browser disconnects.
- Unit tests cover signing inputs, session-id derivation, origin rejection, the size cap, streaming pass-through and abort. A live check drives the full approval flow through it from the Angular example.

**JWT path**

- The runtime is configured with a custom JWT authorizer. The browser obtains an access token from the identity provider and the session sends it as a bearer header: `createSession({ url, headers })`.
- Verified against the real runtime from the Angular example, including an expired or missing token.
- The docs state the trade: no proxy to run, but the runtime URL and token are in the browser, CORS and token refresh are the application's job, and SigV4 and JWT are alternatives on one runtime.

**Docs page (`apps/website/content/docs/angular/runtimes/aws-strands/agentcore.mdx`)**

Sections: goals; run the agent on Bedrock locally; what AgentCore Runtime expects; build and deploy; choose how the browser reaches it (proxy or JWT, with the cost of each); connect the session (Angular code, with the React call noted as identical in shape); approvals and shared state; what we verified and on which versions; troubleshooting (credentials resolved at import, login-session profiles, region and model access, session header length); conclusion; what is next. The existing overview and quickstart get a one-line pointer, and the "no AWS credentials" wording is scoped to the default provider.

**README** in the example: the commands a contributor runs, and how to tear resources down.

## Left to the builder

- Exact file names inside the proxy folder and whether it is an Nx project.
- How the Angular example is pointed at the proxy for the live check (a local-only connection setting, not a committed default).
- Wording, within the voice rules.
