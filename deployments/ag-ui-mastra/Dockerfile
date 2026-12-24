# ag-ui-mastra: Node hosting service for the Mastra AG-UI runtime (Lane B).
# Mirrors the ag-ui-dev deployment pattern: slim runtime image, /ok
# health check in the shared Railway project, watchdog entrypoint.
FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS builder
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Copy only the Node executable, leaving package managers in the build stage.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
WORKDIR /app

# curl is needed by entrypoint.sh's watchdog.
RUN apk upgrade --no-cache && apk add --no-cache bash curl libstdc++ ca-certificates
COPY --from=builder /usr/local/bin/node /usr/local/bin/node

COPY --from=builder /build/node_modules ./node_modules
COPY . .
RUN chmod +x entrypoint.sh

ENV NODE_ENV=production
EXPOSE 8321
CMD ["./entrypoint.sh"]
