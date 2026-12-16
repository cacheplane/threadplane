# AgentCore signing proxy

Keep AWS credentials on the server. This is a small Node handler that takes the AG-UI `POST` from your own origin, signs it with Signature Version 4 using the server's credentials, forwards it to the runtime, and streams the reply back.

It has no dependencies. `sigv4.mjs` is the signer, `proxy.mjs` is the handler, and `server.mjs` runs the handler on its own port for local development.

The public guide is [Bedrock and AgentCore](../../../../apps/website/content/docs/angular/runtimes/aws-strands/agentcore.mdx).

## Run it against a deployed runtime

```bash
export AGENTCORE_RUNTIME_ARN='arn:aws:bedrock-agentcore:<region>:<account-id>:runtime/<runtime-id>'
export AWS_REGION='<region>'
export ALLOWED_ORIGINS=http://localhost:4331
export PORT=5331
eval "$(aws configure export-credentials --format env)"
npx nx serve cockpit-runtimes-aws-strands-agentcore-proxy
```

Run both commands from the repo root in separate terminals. The loopback server trusts one local developer. Requests to the hosted runtime can incur charges. The Angular server proxies `/agent` to port 5331.

```bash
npx nx serve cockpit-runtimes-aws-strands-angular --port 4331
```

`credentialsFromEnv()` reads the standard AWS environment variables. In a deployed server, pass your own `credentials` function, such as the AWS SDK's default provider chain, so the role's rotating credentials are used.

## Test

```bash
npx nx test cockpit-runtimes-aws-strands-agentcore-proxy
```

The suite checks the signer against two vectors from the AWS Signature Version 4 test suite and exercises the handler against a scripted upstream. It makes no AWS call.

## Before hosting

Mount the handler in your own server and supply `authorizeThread(req, threadId)`. Authenticate the caller and verify access to that thread on every request, including resumes. Return a stable tenant-scoped user ID for allowed requests or null to refuse. The proxy combines that ID with the thread when it derives the runtime session. Never use the local server’s fixed identity outside loopback. Enforce rate limits before signing.

## Tear down what you deployed

```bash
aws bedrock-agentcore-control delete-agent-runtime --agent-runtime-id <runtime-id>
aws ecr delete-repository --repository-name <repository> --force
aws iam delete-role-policy --role-name <execution-role> --policy-name <policy-name>
aws iam delete-role --role-name <execution-role>
aws logs delete-log-group --log-group-name /aws/bedrock-agentcore/runtimes/<runtime-id>-DEFAULT
```
