FROM node:22-trixie-slim@sha256:45721e27b64d8e502e2f73c1662ecc4ec1e21da6c750402cbff7b508b4e42298 AS node
FROM node AS source
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /upstream
RUN git init && git remote add origin https://github.com/firecrawl/firecrawl.git \
    && git fetch --depth 1 origin eceb0b1a8a5782f5e4cfacf88a01c9732977d941 \
    && git checkout --detach FETCH_HEAD
COPY upstream.patch /tmp/upstream.patch
RUN git apply --check /tmp/upstream.patch && git apply /tmp/upstream.patch

FROM node AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
WORKDIR /usr/src/app
COPY --from=source /upstream/apps/playwright-service-ts/ ./
COPY --from=source /upstream/LICENSE /usr/src/app/UPSTREAM-LICENSE
# Corepack uses the project's packageManager in preference to its global default.
RUN npm pkg set packageManager=pnpm@11.29.1 \
    && corepack enable \
    && pnpm install --frozen-lockfile
COPY company-handler.cjs ./
RUN pnpm run build && cp company-handler.cjs dist/company-handler.cjs

FROM build AS production
RUN pnpm prune --prod

# Chromium needs glibc. Use a supported Ubuntu release with the newer libxml2.
FROM ubuntu:26.04@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd
ENV PLAYWRIGHT_BROWSERS_PATH=/usr/local/share/playwright PORT=3003 BLOCK_MEDIA=true
WORKDIR /usr/src/app
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=production /usr/src/app/node_modules ./node_modules
# Node runs directly, so the base image's bundled Pebble supervisor is unused.
RUN rm -f /usr/bin/pebble \
    && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y \
    && apt-get install -y --no-install-recommends ca-certificates libstdc++6 \
    && node node_modules/playwright/cli.js install chromium --only-shell --with-deps \
    && rm -rf /var/lib/apt/lists/* \
    && chmod -R a+rX /usr/local/share/playwright \
    && groupmod -n node ubuntu && usermod -l node -d /home/node -m ubuntu
COPY --from=build /usr/src/app/dist ./dist
COPY --from=build /usr/src/app/UPSTREAM-LICENSE ./
# Explicit primary group excludes Ubuntu's supplementary login groups.
USER node:node
EXPOSE 3003
CMD ["node", "dist/api.js"]
