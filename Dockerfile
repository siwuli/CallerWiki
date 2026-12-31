# CallerWiki Wiki P2 image. The CallerWiki app itself has no third-party npm dependencies.
# The pinned AtomicStrata llm-wiki-compiler 1.8.0 runtime is installed on Linux
# from its own lockfile; Windows node_modules from the checkout are never copied.
# Rebuild periodically to pick up upstream Node base-image security fixes.
FROM node:24.19.0-bookworm-slim

ENV NODE_ENV=production \
    CALLERWIKI_ALLOW_NON_LOOPBACK=1

WORKDIR /app

RUN groupadd --system --gid 10001 callerwiki \
    && useradd --system --uid 10001 --gid callerwiki --home-dir /app --shell /usr/sbin/nologin callerwiki \
    && mkdir -p /data \
    && chown -R 10001:10001 /data

COPY --chown=10001:10001 package.json ./
COPY --chown=10001:10001 compiler-runtime/package.json compiler-runtime/package-lock.json ./compiler-runtime/
RUN npm ci --omit=dev --prefix ./compiler-runtime --ignore-scripts --no-audit --no-fund \
    && chown -R 10001:10001 /app/compiler-runtime
COPY --chown=10001:10001 src ./src
COPY --chown=10001:10001 assets ./assets
COPY --chown=10001:10001 scripts ./scripts

USER 10001:10001
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]

# Container-internal 0.0.0.0 is paired with a compose publication bound only to
# host loopback (127.0.0.1:8787:8787). The CLI itself defaults to 127.0.0.1.
ENTRYPOINT ["node", "src/server.ts", "serve", "--data", "/data", "--mode", "production", "--host", "0.0.0.0", "--port", "8787"]
