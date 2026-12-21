# Multi-stage build for the ag-ui-maf FastAPI runtime.
# Stage 1 installs Python deps into a user-site so we can copy them
# into a slim runner without build tooling.
FROM python:3.12-alpine@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc AS builder
WORKDIR /build
COPY requirements.txt .
RUN pip install --user --no-cache-dir -r requirements.txt

FROM python:3.12-alpine@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc
WORKDIR /app

# curl is needed by entrypoint.sh's watchdog.
RUN apk upgrade --no-cache && apk add --no-cache bash curl libgcc \
  && python -m pip uninstall -y pip

COPY --from=builder /root/.local /root/.local
ENV PATH=/root/.local/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

COPY deps ./deps
COPY server.py entrypoint.sh ./
RUN chmod +x entrypoint.sh

EXPOSE 8000
CMD ["./entrypoint.sh"]
