# AgentCore signing proxy

A browser cannot hold AWS credentials, so it cannot sign a request to an agent on Amazon Bedrock AgentCore Runtime. This is a small Node handler that takes the AG-UI `POST` from your own origin, signs it with Signature Version 4 using the server's credentials, forwards it to the runtime, and streams the reply back.

It has no dependencies. `sigv4.mjs` is the signer, `proxy.mjs` is the handler, and `server.mjs` runs the handler on its own port for local development.

The public guide is [Bedrock and AgentCore](../../../../apps/website/content/docs/angular/runtimes/aws-strands/agentcore.mdx).

## Run it against a deployed runtime

```bash
export AGENTCORE_RUNTIME_ARN=arn:aws:bedrock-agentcore:<region>:<account-id>:runtime/<runtime-id>
export AWS_REGION=<region>
export ALLOWED_ORIGINS=http://localhost:4331
export PORT=5331
eval "$(aws configure export-credentials --format env)"
node server.mjs
```

Port 5331 is the backend port the Angular Strands example proxies `/agent` to, so the example then talks to the hosted agent with no change:

```bash
npx nx serve cockpit-runtimes-aws-strands-angular --port 4331
```

`credentialsFromEnv()` reads the standard AWS environment variables. In a deployed server, pass your own `credentials` function, such as the AWS SDK's default provider chain, so the role's rotating credentials are used.

## Test

```bash
npx nx test cockpit-runtimes-aws-strands-agentcore-proxy
```

The suite checks the signer against two vectors from the AWS Signature Version 4 test suite and exercises the handler against a scripted upstream. It makes no AWS call.

## What it does not do

It checks the request origin, which is not authentication. Mount it behind the same session check as your other API routes. It also has no rate limit.

## Tear down what you deployed

```bash
aws bedrock-agentcore-control delete-agent-runtime --agent-runtime-id <runtime-id>
aws ecr delete-repository --repository-name <repository> --force
aws iam delete-role-policy --role-name <execution-role> --policy-name <policy-name>
aws iam delete-role --role-name <execution-role>
aws logs delete-log-group --log-group-name /aws/bedrock-agentcore/runtimes/<runtime-id>-DEFAULT
```
