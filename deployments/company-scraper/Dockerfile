FROM node:22-slim AS source
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /upstream
RUN git init && git remote add origin https://github.com/firecrawl/firecrawl.git \
    && git fetch --depth 1 origin eceb0b1a8a5782f5e4cfacf88a01c9732977d941 \
    && git checkout --detach FETCH_HEAD
COPY upstream.patch /tmp/upstream.patch
RUN git apply --check /tmp/upstream.patch && git apply /tmp/upstream.patch

FROM node:22-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true \
    PLAYWRIGHT_BROWSERS_PATH=/usr/local/share/playwright PORT=3003
WORKDIR /usr/src/app
COPY --from=source /upstream/apps/playwright-service-ts/ ./
COPY --from=source /upstream/LICENSE /usr/src/app/UPSTREAM-LICENSE
# Corepack uses the project's packageManager in preference to its global default.
RUN npm pkg set packageManager=pnpm@11.29.1 \
    && corepack enable \
    && pnpm install --frozen-lockfile \
    && pnpm exec playwright install chromium --with-deps \
    && chmod -R a+rX /usr/local/share/playwright
COPY company-handler.cjs ./
RUN pnpm run build && cp company-handler.cjs dist/company-handler.cjs
ENV BLOCK_MEDIA=true
USER node
EXPOSE 3003
CMD ["node", "dist/api.js"]
