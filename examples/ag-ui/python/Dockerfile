# Multi-stage build for the AG-UI demo backend (examples/ag-ui).
FROM python:3.12-alpine@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc AS builder
WORKDIR /build
COPY requirements.txt .
# Strip uv's editable self-reference (`-e .` / local file:// paths): the build
# context here is only requirements.txt, and the app's own `src/` is imported
# directly by uvicorn (`src.server:app`) from the runner's /app — no editable
# install is needed. Without this, pip tries to install the local project and
# fails ("does not appear to be a Python project").
RUN grep -vE '^-e |^\. |^\.$|file://' requirements.txt > /tmp/deps.txt \
  && pip install --user --no-cache-dir -r /tmp/deps.txt

FROM python:3.12-alpine@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc
WORKDIR /app
RUN apk upgrade --no-cache && apk add --no-cache bash curl libgcc \
  && python -m pip uninstall -y pip
COPY --from=builder /root/.local /root/.local
ENV PATH=/root/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
COPY src ./src
COPY entrypoint.sh .
RUN chmod +x entrypoint.sh
EXPOSE 8000
CMD ["./entrypoint.sh"]
