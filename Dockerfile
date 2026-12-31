# CallerWiki container image. The default/final caller target has no
# third-party runtime dependencies: it never runs npm and never bundles the
# optional compiler runtime.
#
#   docker build --target caller -t callerwiki:0.3.0-caller .
#
# The optional compiler is a user-supplied external integration; see
# docs/compiler-operations.md and deploy/compose.compiler.yaml.
ARG NODE_IMAGE=node:24.19.0-bookworm-slim
FROM ${NODE_IMAGE} AS base

ENV NODE_ENV=production \
    CALLERWIKI_ALLOW_NON_LOOPBACK=1

WORKDIR /app

# One fixed non-root runtime identity. /data is owned by that identity.
RUN groupadd --system --gid 10001 callerwiki \
    && useradd --system --uid 10001 --gid callerwiki --home-dir /app --shell /usr/sbin/nologin callerwiki \
    && mkdir -p /data \
    && chown -R 10001:10001 /data /app

FROM base AS runtime
ARG CALLERWIKI_VERSION=0.3.0
LABEL org.opencontainers.image.title="CallerWiki" \
      org.opencontainers.image.version="${CALLERWIKI_VERSION}" \
      org.opencontainers.image.description="Evidence-first self-hosted wiki; caller models use MCP without server-side model credentials"

COPY --chown=10001:10001 package.json ./
COPY --chown=10001:10001 src ./src
COPY --chown=10001:10001 assets ./assets
COPY --chown=10001:10001 scripts ./scripts

USER 10001:10001
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/health/ready').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]

# Container-internal 0.0.0.0 is paired with a compose publication bound only to
# host loopback (127.0.0.1:8787:8787). The CLI itself defaults to 127.0.0.1.
ENTRYPOINT ["node", "src/server.ts", "serve", "--data", "/data", "--mode", "production", "--host", "0.0.0.0", "--port", "8787"]

# Default/final stage. It intentionally has no compiler-runtime directory, so a
# missing server model is explicit and can never silently become deterministic mock.
FROM runtime AS caller
