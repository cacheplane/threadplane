# Live generative UI evaluation

A small suite that runs real turns against the `examples/chat` agent and checks the generative UI it publishes.
It is the runnable companion to the Live Evaluation guide, for [Angular](https://threadplane.ai/docs/angular/langgraph/guides/live-evaluation) and [React](https://threadplane.ai/docs/react/langgraph/guides/live-evaluation).
The [Trajectory Judge page](https://threadplane.ai/docs/shared/langgraph/guides/trajectory-judge) covers the judge on its own.

It calls a paid model and a hosted judge, so it is not part of `test`, `lint` or any CI job.

## Run it

```bash
OPENAI_API_KEY=... LANGSMITH_API_KEY=... npx nx run examples-chat-evals:eval
```

- `OPENAI_API_KEY` runs the agent. The suite starts `langgraph dev` in `examples/chat/python` on a free port and stops it afterwards.
- `AGENT_URL` points the suite at an agent that is already running, in place of starting one.
- `LANGSMITH_API_KEY` calls the judge, raven-1, through the LangSmith gateway. An organization admin has to turn raven-1 on first. `OPENROUTER_API_KEY` is used in its place when set.
- `LANGSMITH_WORKSPACE_ID` is sent to the gateway as `X-Tenant-Id` when set. A key with a single workspace worked without it.

Every prompt is made up. The run and the questions are sent to the judge.

The suite creates real threads. `langgraph dev` keeps them in `examples/chat/python/.langgraph_api`, so they show up in the demo's thread list afterwards.

## Files

| File | What it holds |
| --- | --- |
| `genui-eval.ts` | The functions the guide walks through: `lastTurn`, `toTrajectory`, `findSurface`, `validateSurface`, `surfaceComponents`, `GENUI_QUESTIONS`, `judge`. Copy this one. |
| `genui-eval.spec.ts` | Offline checks of the surface helpers. They need no agent and no keys, and run first. |
| `genui.eval.spec.ts` | Eight prompts in both generative UI modes: exact checks and counts first, then the judge. |
| `calibration.eval.spec.ts` | Removes one field at a time from a live form and prints what the judge makes of it. |
| `agent-server.ts` | Starts and stops the example agent for the suite. |

`npx nx run examples-chat-evals:typecheck` type-checks the folder without calling anything.
