#!/usr/bin/env bash
set -euo pipefail

# Use the same PostgreSQL 16 Alpine index on both registries.
digest=sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93
postgres_image="public.ecr.aws/docker/library/postgres@$digest"
if ! docker pull "$postgres_image"; then
  postgres_image="docker.io/library/postgres@$digest"
  docker pull "$postgres_image"
fi

# The verifier uses postgres:16 without a host volume. Start as postgres
# directly so the integration image does not need the gosu helper.
docker build -t postgres:16 - <<EOF
FROM $postgres_image
RUN apk upgrade --no-cache && rm /usr/local/bin/gosu
USER postgres
EOF
