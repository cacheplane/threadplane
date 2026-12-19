# ag-ui-maf

FastAPI app hosting the Microsoft Agent Framework runtime on Railway, separately
from `ag-ui-dev`.

Why separate: `agent-framework-ag-ui` 1.2.1 through 1.4.0 declared
`ag-ui-protocol>=0.1.19,<0.2` while every LangGraph and Strands runtime was on
`ag-ui-protocol` 1.0.0. One Python process cannot import both, so the generator
(`scripts/generate-ag-ui-deployment-config.ts`) writes this directory from the
`microsoft-agent-framework` topic alone.

That cap is gone: the pinned `agent-framework-ag-ui` 1.8.2 declares
`ag-ui-protocol>=0.1.19,<1.1` and this service runs on 1.0.0. Merging it back is
now possible but has not been done. To merge, delete this directory, drop its
entry from `DEPLOYMENTS` in the generator, and remove the `AG_UI_MAF_URL` route in
`scripts/ag-ui-proxy.ts`.

See the [shared Railway configuration](../railway/threadplane-ag-ui/.railway/railway.ts)
for the build, health check and restart settings.

| File / dir | Source | Edit? |
| --- | --- | --- |
| `Dockerfile`, `entrypoint.sh`, `README.md` | hand-written | yes |
| `server.py`, `requirements.txt`, `deps/` | generated | no |

Regenerate with `npx tsx scripts/generate-ag-ui-deployment-config.ts` (writes both deployments).
Railway service name: `ag-ui-maf`. The Vercel proxy reads its URL from `AG_UI_MAF_URL`.
